import "server-only";
import { SECTOR_VOCABULARY } from "@/lib/stakeholder-constants";

export interface StakeholderExtraction {
  companyName: string;
  contactPersonName: string;
  contactEmail: string;
  contactPhone: string;
  designation: string;
  address: string;
  website: string;
  segmentGuess: "job" | "ausbildung" | "both";
  sectorGuesses: string[];
  rawText: string;
}

const EMPTY: StakeholderExtraction = {
  companyName: "", contactPersonName: "", contactEmail: "", contactPhone: "",
  designation: "", address: "", website: "", segmentGuess: "job", sectorGuesses: [], rawText: "",
};

/** Deterministic placeholder used when GEMINI_API_KEY is absent so dev/CI always runs keyless. */
const MOCK: StakeholderExtraction = {
  companyName: "Sample GmbH (mock — set GEMINI_API_KEY for real extraction)",
  contactPersonName: "Jane Doe",
  contactEmail: "jane.doe@example.com",
  contactPhone: "+49 151 0000000",
  designation: "HR Manager",
  address: "",
  website: "",
  segmentGuess: "job",
  sectorGuesses: ["IT"],
  rawText: "MOCK extraction — no GEMINI_API_KEY configured.",
};

/** Strip markdown code fences and parse the first JSON object found. */
function parseJsonLoose<T>(text: string): T {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.search(/[[{]/);
  if (start > 0) t = t.slice(start);
  const lastObj = t.lastIndexOf("}");
  const lastArr = t.lastIndexOf("]");
  const end = Math.max(lastObj, lastArr);
  if (end >= 0) t = t.slice(0, end + 1);
  return JSON.parse(t) as T;
}

function normalize(parsed: Partial<StakeholderExtraction>, rawFallback: string): StakeholderExtraction {
  const segment = parsed.segmentGuess === "ausbildung" || parsed.segmentGuess === "both" ? parsed.segmentGuess : "job";
  return {
    ...EMPTY,
    ...parsed,
    segmentGuess: segment,
    sectorGuesses: Array.isArray(parsed.sectorGuesses) ? parsed.sectorGuesses.filter(Boolean) : [],
    rawText: parsed.rawText || rawFallback,
  };
}

/**
 * Extract company + contact details from a photo of a business card, flyer, or
 * booth poster taken at a job fair. Mocks keylessly so dev/CI always run.
 */
const RETRYABLE_STATUSES = new Set([429, 500, 503]);
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = [500, 1500];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Try each key's retry loop in turn; a key is only abandoned for a retryable (429/500/503) failure. */
function getApiKeys(): string[] {
  return [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_FALLBACK].filter((k): k is string => !!k);
}

async function callWithKey(key: string, model: string, body: string): Promise<{ ok: true; text: string } | { ok: false; error: Error; retryable: boolean }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    } catch (err) {
      lastError = err instanceof Error ? err : new Error("Gemini vision request failed");
      if (attempt < MAX_ATTEMPTS - 1) { await sleep(RETRY_DELAY_MS[attempt]); continue; }
      return { ok: false, error: lastError, retryable: true };
    }
    if (!res.ok) {
      const detail = await res.text();
      const retryable = RETRYABLE_STATUSES.has(res.status);
      lastError = new Error(`Gemini vision ${res.status}: ${detail}`);
      if (retryable && attempt < MAX_ATTEMPTS - 1) { await sleep(RETRY_DELAY_MS[attempt]); continue; }
      return { ok: false, error: lastError, retryable };
    }
    const j = await res.json();
    const text: string = j?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return { ok: true, text };
  }
  return { ok: false, error: lastError || new Error("Gemini vision extraction failed"), retryable: true };
}

export async function extractStakeholderFromImage(base64Data: string, mimeType: string): Promise<StakeholderExtraction> {
  const keys = getApiKeys();
  if (keys.length === 0) {
    return { ...MOCK };
  }
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const prompt = `You are reading a photo taken at a job/vocational-training (Ausbildung) fair — it may be a business ` +
    `card, company flyer, or booth poster, in English or German. Extract the company and contact details.\n\n` +
    `Return STRICT JSON only, matching this shape (use "" / [] when a field is not visible, never invent data):\n` +
    `{\n` +
    `  "companyName": string,\n` +
    `  "contactPersonName": string,\n` +
    `  "contactEmail": string,\n` +
    `  "contactPhone": string,\n` +
    `  "designation": string,\n` +
    `  "address": string,\n` +
    `  "website": string,\n` +
    `  "segmentGuess": "job" | "ausbildung" | "both",\n` +
    `  "sectorGuesses": string[] (pick from: ${SECTOR_VOCABULARY.join(", ")}),\n` +
    `  "rawText": string (full transcription of all visible text)\n` +
    `}`;
  const body = JSON.stringify({
    contents: [{ parts: [
      { inline_data: { mime_type: mimeType, data: base64Data } },
      { text: prompt },
    ] }],
    generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
  });

  let lastError: Error | null = null;
  for (let i = 0; i < keys.length; i++) {
    const result = await callWithKey(keys[i], model, body);
    if (result.ok) {
      try {
        return normalize(parseJsonLoose<Partial<StakeholderExtraction>>(result.text), result.text);
      } catch {
        return { ...EMPTY, rawText: result.text };
      }
    }
    lastError = result.error;
    // Only fall through to the next key on a retryable (overload/quota) failure.
    if (!result.retryable || i === keys.length - 1) {
      throw lastError.message.includes("503")
        ? new Error("The AI extraction service is temporarily overloaded. Please try again in a moment, or fill in the details manually below.")
        : lastError;
    }
  }
  throw lastError || new Error("Gemini vision extraction failed");
}
