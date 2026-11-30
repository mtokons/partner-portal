import "server-only";
import crypto from "node:crypto";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { buildMouSections, buildMouTitle, getMouTemplate } from "./templates";
import type {
  MouFormData,
  MouHistoryEntry,
  MouSection,
  MouSignature,
  MouSignatureInput,
  PartnerMou,
  PartnerMouView,
} from "./types";

const COLLECTION = "partnerMous";
const MAX_IMAGE_BYTES = 450_000;

function db() {
  return getAdminFirestore();
}

function now() {
  return new Date().toISOString();
}

function plain<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function toView(mou: PartnerMou): PartnerMouView {
  const { reviewToken: _token, ...rest } = mou;
  void _token;
  return rest;
}

export function computeDocumentHash(input: {
  mouNumber: string;
  version: number;
  sections: MouSection[];
  data: MouFormData;
}): string {
  const canonical = JSON.stringify({
    mouNumber: input.mouNumber,
    version: input.version,
    partner: input.data.partner,
    sccgSignatory: { name: input.data.sccgSignatoryName, title: input.data.sccgSignatoryTitle },
    terms: input.data.terms,
    sections: input.sections,
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

function normalizeFormData(data: MouFormData): MouFormData {
  const trim = (s?: string) => String(s || "").trim();
  return {
    templateId: getMouTemplate(data.templateId).id,
    partnerId: trim(data.partnerId),
    partner: {
      legalName: trim(data.partner.legalName),
      shortName: trim(data.partner.shortName) || trim(data.partner.legalName).split(/\s+/)[0] || "",
      addressLines: String(data.partner.addressLines || "").trim(),
      registrationLabel: trim(data.partner.registrationLabel) || "Registration No.",
      registrationNumber: trim(data.partner.registrationNumber),
      country: trim(data.partner.country),
      signatoryName: trim(data.partner.signatoryName),
      signatoryTitle: trim(data.partner.signatoryTitle),
      contactEmail: trim(data.partner.contactEmail).toLowerCase(),
      contactPhone: trim(data.partner.contactPhone),
    },
    sccgSignatoryName: trim(data.sccgSignatoryName),
    sccgSignatoryTitle: trim(data.sccgSignatoryTitle),
    terms: {
      ...data.terms,
      commissionPercent: Math.max(0, Math.min(100, Number(data.terms.commissionPercent) || 0)),
      termYears: Math.max(1, Math.round(Number(data.terms.termYears) || 1)),
      renewalYears: Math.max(1, Math.round(Number(data.terms.renewalYears) || 1)),
      noticeDays: Math.max(1, Math.round(Number(data.terms.noticeDays) || 30)),
      paymentDueDay: Math.max(1, Math.min(31, Math.round(Number(data.terms.paymentDueDay) || 10))),
      deferralPercent: Math.max(0, Math.min(100, Number(data.terms.deferralPercent) || 0)),
      disputeWindowDays: Math.max(1, Math.round(Number(data.terms.disputeWindowDays) || 14)),
      nonCircumventionMonths: Math.max(0, Math.round(Number(data.terms.nonCircumventionMonths) || 0)),
    },
    options: { ...data.options },
    customClauses: (data.customClauses || [])
      .map((c) => ({ title: trim(c.title), body: String(c.body || "").trim() }))
      .filter((c) => c.title || c.body),
  };
}

export function validateFormData(data: MouFormData): string | null {
  if (!data.partner.legalName) return "Partner legal name is required.";
  if (!data.partner.contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.partner.contactEmail)) {
    return "A valid partner contact email is required (used to send the MoU for review).";
  }
  if (!data.terms.effectiveDate) return "Effective date is required.";
  return null;
}

function validateSignature(sig: MouSignatureInput): string | null {
  if (!sig.name?.trim()) return "Signatory name is required.";
  if (!sig.signatureImage?.startsWith("data:image/")) return "A signature is required.";
  if (sig.signatureImage.length > MAX_IMAGE_BYTES) return "Signature image is too large.";
  if (sig.stampImage && (!sig.stampImage.startsWith("data:image/") || sig.stampImage.length > MAX_IMAGE_BYTES)) {
    return "Company stamp must be an image under ~300 KB.";
  }
  return null;
}

async function nextMouNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const ref = db().collection("counters").doc(`partnerMou-${year}`);
  const seq = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const value = (snap.exists ? Number(snap.data()?.value) || 0 : 0) + 1;
    tx.set(ref, { value, updatedAt: now() }, { merge: true });
    return value;
  });
  return `SCCG-MOU-${year}-${String(seq).padStart(4, "0")}`;
}

function randomCode(len: number): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

// ── Reads ───────────────────────────────────────────────────────────

export async function listMous(): Promise<PartnerMou[]> {
  const snap = await db().collection(COLLECTION).orderBy("createdAt", "desc").get();
  return snap.docs.map((d) => plain<PartnerMou>({ id: d.id, ...d.data() }));
}

export async function listMousForPartner(params: { partnerId?: string; email?: string }): Promise<PartnerMou[]> {
  const results = new Map<string, PartnerMou>();
  const queries: Promise<FirebaseFirestore.QuerySnapshot>[] = [];
  if (params.partnerId) queries.push(db().collection(COLLECTION).where("partnerId", "==", params.partnerId).get());
  if (params.email) {
    queries.push(db().collection(COLLECTION).where("partner.contactEmail", "==", params.email.toLowerCase().trim()).get());
  }
  for (const snap of await Promise.all(queries)) {
    snap.docs.forEach((d) => results.set(d.id, plain<PartnerMou>({ id: d.id, ...d.data() })));
  }
  return Array.from(results.values())
    .filter((m) => Boolean(m.sentAt) && m.status !== "void")
    .sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
}

export async function getMouById(id: string): Promise<PartnerMou | null> {
  if (!id) return null;
  const snap = await db().collection(COLLECTION).doc(id).get();
  return snap.exists ? plain<PartnerMou>({ id: snap.id, ...snap.data() }) : null;
}

async function getOneBy(field: string, value: string): Promise<PartnerMou | null> {
  if (!value) return null;
  const snap = await db().collection(COLLECTION).where(field, "==", value).limit(1).get();
  if (snap.empty) return null;
  const d = snap.docs[0];
  return plain<PartnerMou>({ id: d.id, ...d.data() });
}

export const getMouByToken = (token: string) => getOneBy("reviewToken", token);
export const getMouByVerificationCode = (code: string) => getOneBy("verificationCode", code.toUpperCase());

// ── Writes ──────────────────────────────────────────────────────────

function historyEntry(by: string, action: string, note?: string): MouHistoryEntry {
  return plain({ at: now(), by, action, note });
}

export async function createMou(raw: MouFormData, createdBy: string): Promise<PartnerMou> {
  const data = normalizeFormData(raw);
  const error = validateFormData(data);
  if (error) throw new Error(error);

  const mouNumber = await nextMouNumber();
  const sections = buildMouSections(data);
  const version = 1;
  const doc: Omit<PartnerMou, "id"> = {
    ...data,
    mouNumber,
    verificationCode: randomCode(10),
    reviewToken: crypto.randomBytes(24).toString("base64url"),
    templateName: getMouTemplate(data.templateId).name,
    title: buildMouTitle(data),
    status: "draft",
    version,
    sections,
    documentHash: computeDocumentHash({ mouNumber, version, sections, data }),
    sccgSignature: null,
    partnerSignature: null,
    revisionRequests: [],
    history: [historyEntry(createdBy, "Draft created", `Template: ${getMouTemplate(data.templateId).name}`)],
    createdBy,
    createdAt: now(),
    updatedAt: now(),
  };
  const ref = await db().collection(COLLECTION).add(plain(doc));
  return { id: ref.id, ...doc };
}

export async function updateMouContent(id: string, raw: MouFormData, by: string): Promise<PartnerMou> {
  const current = await getMouById(id);
  if (!current) throw new Error("MoU not found");
  if (!["draft", "changes-requested"].includes(current.status)) {
    throw new Error("Only drafts or MoUs with requested changes can be edited. Recall the MoU to draft first.");
  }
  const data = normalizeFormData(raw);
  const error = validateFormData(data);
  if (error) throw new Error(error);

  const hadSignatures = Boolean(current.sccgSignature || current.partnerSignature);
  const version = current.sentAt || hadSignatures ? current.version + 1 : current.version;
  const sections = buildMouSections(data);
  const revisionRequests = (current.revisionRequests || []).map((r) =>
    r.resolvedAt ? r : { ...r, resolvedAt: now() }
  );

  const updates: Partial<PartnerMou> = {
    ...data,
    templateName: getMouTemplate(data.templateId).name,
    title: buildMouTitle(data),
    status: "draft",
    version,
    sections,
    documentHash: computeDocumentHash({ mouNumber: current.mouNumber, version, sections, data }),
    sccgSignature: null,
    partnerSignature: null,
    revisionRequests,
    history: [
      ...(current.history || []),
      historyEntry(by, `Content updated (v${version})`, hadSignatures ? "Existing signatures were cleared because the content changed." : undefined),
    ],
    updatedAt: now(),
  };
  await db().collection(COLLECTION).doc(id).update(plain(updates));
  return { ...current, ...updates } as PartnerMou;
}

interface SignMeta {
  by: string;
  email?: string;
  userId?: string;
  ip?: string;
  userAgent?: string;
  expectedHash: string;
}

function buildSignature(sig: MouSignatureInput, meta: SignMeta, documentHash: string): MouSignature {
  return plain({
    name: sig.name.trim(),
    title: (sig.title || "").trim(),
    email: meta.email,
    signatureImage: sig.signatureImage,
    stampImage: sig.stampImage || undefined,
    method: sig.method === "typed" ? "typed" : "drawn",
    signedAt: now(),
    ip: meta.ip,
    userAgent: meta.userAgent?.slice(0, 300),
    userId: meta.userId,
    documentHash,
  });
}

export async function signAsSccg(id: string, sig: MouSignatureInput, meta: SignMeta): Promise<PartnerMou> {
  const current = await getMouById(id);
  if (!current) throw new Error("MoU not found");
  if (["executed", "void", "changes-requested"].includes(current.status)) {
    throw new Error(`MoU cannot be signed while status is "${current.status}".`);
  }
  if (meta.expectedHash !== current.documentHash) {
    throw new Error("The document changed since you opened it. Please reload and review again before signing.");
  }
  const err = validateSignature(sig);
  if (err) throw new Error(err);

  const sccgSignature = buildSignature(sig, meta, current.documentHash);
  const partnerSigned = current.partnerSignature?.documentHash === current.documentHash;
  const executed = partnerSigned;
  const updates: Partial<PartnerMou> = {
    sccgSignature,
    sccgSignatoryName: sccgSignature.name,
    sccgSignatoryTitle: sccgSignature.title,
    status: executed ? "executed" : current.status,
    executedAt: executed ? now() : current.executedAt,
    history: [
      ...(current.history || []),
      historyEntry(meta.by, "Digitally signed on behalf of SCCG", `${sccgSignature.name}${sccgSignature.title ? `, ${sccgSignature.title}` : ""}`),
      ...(executed ? [historyEntry("system", "MoU fully executed", "Both parties have signed.")] : []),
    ],
    updatedAt: now(),
  };
  await db().collection(COLLECTION).doc(id).update(plain(updates));
  return { ...current, ...updates } as PartnerMou;
}

export async function markMouSent(id: string, by: string): Promise<PartnerMou> {
  const current = await getMouById(id);
  if (!current) throw new Error("MoU not found");
  if (!["draft", "sent"].includes(current.status)) {
    throw new Error(`MoU cannot be sent while status is "${current.status}".`);
  }
  const updates: Partial<PartnerMou> = {
    status: "sent",
    sentAt: now(),
    history: [
      ...(current.history || []),
      historyEntry(by, current.status === "sent" ? "Review link re-sent to partner" : "Sent to partner for review & signature", current.partner.contactEmail),
    ],
    updatedAt: now(),
  };
  await db().collection(COLLECTION).doc(id).update(plain(updates));
  return { ...current, ...updates } as PartnerMou;
}

export async function recallMouToDraft(id: string, by: string): Promise<PartnerMou> {
  const current = await getMouById(id);
  if (!current) throw new Error("MoU not found");
  if (current.status !== "sent") throw new Error("Only MoUs awaiting the partner can be recalled.");
  const updates: Partial<PartnerMou> = {
    status: "draft",
    history: [...(current.history || []), historyEntry(by, "Recalled to draft for editing")],
    updatedAt: now(),
  };
  await db().collection(COLLECTION).doc(id).update(plain(updates));
  return { ...current, ...updates } as PartnerMou;
}

export async function requestMouChanges(id: string, comment: string, by: string): Promise<PartnerMou> {
  const current = await getMouById(id);
  if (!current) throw new Error("MoU not found");
  if (current.status !== "sent") throw new Error("Changes can only be requested while the MoU is under review.");
  const text = comment.trim();
  if (text.length < 5) throw new Error("Please describe the requested changes.");
  const updates: Partial<PartnerMou> = {
    status: "changes-requested",
    revisionRequests: [
      ...(current.revisionRequests || []),
      { at: now(), by, comment: text.slice(0, 5000), version: current.version },
    ],
    history: [...(current.history || []), historyEntry(by, "Partner requested changes", text.slice(0, 280))],
    updatedAt: now(),
  };
  await db().collection(COLLECTION).doc(id).update(plain(updates));
  return { ...current, ...updates } as PartnerMou;
}

export async function signAsPartner(id: string, sig: MouSignatureInput, meta: SignMeta): Promise<PartnerMou> {
  const current = await getMouById(id);
  if (!current) throw new Error("MoU not found");
  if (current.status !== "sent") throw new Error("This MoU is not open for signature.");
  if (meta.expectedHash !== current.documentHash) {
    throw new Error("The document was updated by SCCG. Please reload and review the latest version before signing.");
  }
  const err = validateSignature(sig);
  if (err) throw new Error(err);

  const partnerSignature = buildSignature(sig, meta, current.documentHash);
  const sccgSigned = current.sccgSignature?.documentHash === current.documentHash;
  const updates: Partial<PartnerMou> = {
    partnerSignature,
    status: sccgSigned ? "executed" : "sent",
    executedAt: sccgSigned ? now() : undefined,
    history: [
      ...(current.history || []),
      historyEntry(meta.by, `Digitally signed by ${current.partner.legalName}`, `${partnerSignature.name}${partnerSignature.title ? `, ${partnerSignature.title}` : ""}`),
      ...(sccgSigned ? [historyEntry("system", "MoU fully executed", "Both parties have signed.")] : []),
    ],
    updatedAt: now(),
  };
  await db().collection(COLLECTION).doc(id).update(plain(updates));
  return { ...current, ...updates } as PartnerMou;
}

export async function voidMou(id: string, by: string, reason: string): Promise<void> {
  const current = await getMouById(id);
  if (!current) throw new Error("MoU not found");
  if (current.status === "executed") throw new Error("Executed MoUs cannot be voided here.");
  await db().collection(COLLECTION).doc(id).update(
    plain({
      status: "void",
      history: [...(current.history || []), historyEntry(by, "MoU voided", reason || undefined)],
      updatedAt: now(),
    })
  );
}

export async function deleteMouDraft(id: string): Promise<void> {
  const current = await getMouById(id);
  if (!current) return;
  if (current.status !== "draft" || current.sentAt) throw new Error("Only unsent drafts can be deleted.");
  await db().collection(COLLECTION).doc(id).delete();
}
