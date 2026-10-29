/**
 * Country-aware phone normalization for WhatsApp (E.164 digits, no "+").
 * Adds the dial code from the participant's country of residence when it is missing.
 */

// dial code -> country names / aliases (lowercase)
const DIAL_CODES: Record<string, string[]> = {
  "880": ["bangladesh", "bd"],
  "49": ["germany", "deutschland", "de"],
  "91": ["india", "in"],
  "92": ["pakistan"],
  "94": ["sri lanka"],
  "977": ["nepal"],
  "975": ["bhutan"],
  "960": ["maldives"],
  "93": ["afghanistan"],
  "98": ["iran"],
  "964": ["iraq"],
  "90": ["turkey", "türkiye", "turkiye"],
  "968": ["oman", "sultan of oman", "sultanate of oman"],
  "971": ["united arab emirates", "uae", "dubai", "abu dhabi"],
  "966": ["saudi arabia", "ksa"],
  "974": ["qatar"],
  "965": ["kuwait"],
  "973": ["bahrain"],
  "962": ["jordan"],
  "961": ["lebanon"],
  "972": ["israel"],
  "20": ["egypt"],
  "212": ["morocco"],
  "213": ["algeria"],
  "216": ["tunisia"],
  "234": ["nigeria"],
  "233": ["ghana"],
  "254": ["kenya"],
  "255": ["tanzania"],
  "256": ["uganda"],
  "251": ["ethiopia"],
  "27": ["south africa"],
  "86": ["china", "peoples republic of china"],
  "852": ["hong kong"],
  "81": ["japan"],
  "82": ["south korea", "korea"],
  "60": ["malaysia"],
  "65": ["singapore"],
  "62": ["indonesia"],
  "66": ["thailand"],
  "84": ["vietnam"],
  "63": ["philippines"],
  "95": ["myanmar"],
  "61": ["australia"],
  "64": ["new zealand"],
  "1": ["united states", "usa", "us", "united states of america", "canada"],
  "44": ["united kingdom", "uk", "england", "great britain", "scotland", "wales"],
  "353": ["ireland"],
  "33": ["france"],
  "39": ["italy"],
  "34": ["spain"],
  "351": ["portugal"],
  "31": ["netherlands", "holland"],
  "32": ["belgium"],
  "352": ["luxembourg"],
  "41": ["switzerland"],
  "43": ["austria"],
  "45": ["denmark"],
  "46": ["sweden"],
  "47": ["norway"],
  "358": ["finland"],
  "354": ["iceland"],
  "48": ["poland"],
  "420": ["czech republic", "czechia"],
  "421": ["slovakia"],
  "36": ["hungary"],
  "40": ["romania"],
  "359": ["bulgaria"],
  "30": ["greece"],
  "385": ["croatia"],
  "386": ["slovenia"],
  "381": ["serbia"],
  "387": ["bosnia and herzegovina", "bosnia"],
  "355": ["albania"],
  "380": ["ukraine"],
  "7": ["russia", "kazakhstan"],
  "375": ["belarus"],
  "370": ["lithuania"],
  "371": ["latvia"],
  "372": ["estonia"],
  "995": ["georgia"],
  "374": ["armenia"],
  "994": ["azerbaijan"],
  "998": ["uzbekistan"],
  "52": ["mexico"],
  "55": ["brazil"],
  "54": ["argentina"],
  "56": ["chile"],
  "57": ["colombia"],
  "51": ["peru"],
};

const NAME_TO_CODE: Map<string, string> = new Map();
for (const [code, names] of Object.entries(DIAL_CODES)) {
  for (const name of names) NAME_TO_CODE.set(name, code);
}
const DIAL_CODES_BY_LENGTH_DESC = Object.keys(DIAL_CODES).sort((a, b) => b.length - a.length);

/** Dial code (digits) for a free-text country / location, or "" when unknown. */
export function dialCodeForCountry(location?: string | null): string {
  const raw = String(location || "").trim().toLowerCase();
  if (!raw) return "";
  const cleaned = raw.replace(/[.()]/g, " ").replace(/\s+/g, " ").trim();
  const direct = NAME_TO_CODE.get(cleaned);
  if (direct) return direct;
  // Longest country name contained in the text (e.g. "Dhaka, Bangladesh")
  let best = "";
  let bestLen = 0;
  for (const [name, code] of NAME_TO_CODE) {
    if (name.length < 4 || name.length <= bestLen) continue;
    if (cleaned.includes(name)) {
      best = code;
      bestLen = name.length;
    }
  }
  return best;
}

export type PhoneFixStatus =
  | "ok" // already had a valid international number
  | "code-added" // country code added from location
  | "needs-review"; // could not determine a valid number

export interface NormalizedPhone {
  /** E.164 digits without "+"; empty when it could not be resolved */
  phone: string;
  status: PhoneFixStatus;
  note?: string;
}

const MIN_DIGITS = 8;
const MAX_DIGITS = 15;

/**
 * Build an international WhatsApp number from the sheet value and the country of residence.
 * - "+" / "00" prefix: trusted; a trunk "0" right after the country code is removed (+49 0171... -> 49171...).
 * - Starts with "0": national format; leading 0 replaced by the country's dial code.
 * - Already starts with the country's dial code (and is long enough): kept.
 * - Otherwise: the country's dial code is prepended.
 */
export function normalizePhoneForCountry(rawPhone: unknown, location?: string | null): NormalizedPhone {
  const text = String(rawPhone ?? "").trim();
  if (!text) return { phone: "", status: "needs-review", note: "No number" };

  const hasPlus = text.startsWith("+");
  let digits = text.replace(/\D/g, "");
  if (!digits) return { phone: "", status: "needs-review", note: "No digits in number" };

  const countryCode = dialCodeForCountry(location);
  const explicitInternational = hasPlus || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);

  const stripTrunkZero = (d: string, code: string) =>
    d.startsWith(code) && d[code.length] === "0" ? code + d.slice(code.length + 1) : d;

  let result = "";
  let status: PhoneFixStatus = "ok";

  if (explicitInternational) {
    const code = DIAL_CODES_BY_LENGTH_DESC.find((c) => digits.startsWith(c));
    result = code ? stripTrunkZero(digits, code) : digits;
  } else if (digits.startsWith("0")) {
    if (!countryCode) return { phone: "", status: "needs-review", note: "Local number but country unknown" };
    result = countryCode + digits.replace(/^0+/, "");
    status = "code-added";
  } else if (countryCode && digits.startsWith(countryCode) && digits.length >= countryCode.length + 7) {
    result = stripTrunkZero(digits, countryCode);
  } else if (countryCode) {
    result = countryCode + digits;
    status = "code-added";
  } else {
    // No "+" and no known country: only accept when it already starts with a known dial code
    const code = DIAL_CODES_BY_LENGTH_DESC.find((c) => digits.startsWith(c) && digits.length >= c.length + 7);
    if (!code) return { phone: "", status: "needs-review", note: "Country code missing and country unknown" };
    result = stripTrunkZero(digits, code);
  }

  if (result.length < MIN_DIGITS || result.length > MAX_DIGITS) {
    return { phone: "", status: "needs-review", note: `Invalid length (${result.length} digits)` };
  }
  return { phone: result, status };
}
