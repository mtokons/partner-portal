import "server-only";
import type { Partner } from "@/types";
import { approvePartnerOnboarding, createPartner, getPartnerByEmail, getPartnerById } from "@/lib/sharepoint";
import { getAdminFirestore } from "@/lib/firebase-admin";

/**
 * Partners no longer go through an admin approval step: any partner account that signs in
 * gets an active, approved partner record (created if missing). Suspended partners stay suspended.
 * Returns null only if the record cannot be loaded/created (e.g. SharePoint unavailable).
 *
 * SharePoint's email lookup is not reliable right after a write, and layouts/pages render in
 * parallel, so creation is guarded by a Firestore claim (email → partnerId). Only the request
 * that wins the claim creates the record; every other request reuses its partnerId.
 */
const PROVISIONING_COLLECTION = "partnerProvisioning";
const STALE_CLAIM_MS = 2 * 60 * 1000;
const inFlight = new Map<string, Promise<Partner | null>>();

export async function getOrProvisionPartner(input: {
  email: string;
  name?: string | null;
  company?: string | null;
}): Promise<Partner | null> {
  const email = (input.email || "").trim().toLowerCase();
  if (!email) return null;

  const pending = inFlight.get(email);
  if (pending) return pending;
  const promise = provisionPartner(email, input).finally(() => inFlight.delete(email));
  inFlight.set(email, promise);
  return promise;
}

async function activate(partner: Partner): Promise<Partner> {
  if (partner.status === "suspended") return partner;
  if (partner.onboardingStatus !== "approved" || partner.status !== "active") {
    await approvePartnerOnboarding(partner.id).catch(() => {});
    return { ...partner, onboardingStatus: "approved", status: "active" };
  }
  return partner;
}

async function partnerFromMarker(partnerId: unknown): Promise<Partner | null> {
  if (!partnerId) return null;
  const p = await getPartnerById(String(partnerId)).catch(() => null);
  return p && !Array.isArray(p) && p.id ? p : null;
}

async function provisionPartner(
  email: string,
  input: { name?: string | null; company?: string | null }
): Promise<Partner | null> {
  const existing = await getPartnerByEmail(email).catch(() => null);
  if (existing) return activate(existing);

  const marker = getAdminFirestore().collection(PROVISIONING_COLLECTION).doc(email);
  const snap = await marker.get().catch(() => null);
  const data = snap?.exists ? snap.data() : undefined;
  const known = await partnerFromMarker(data?.partnerId);
  if (known) return activate(known);

  // Claim the right to create; a stale claim (crashed request) may be taken over.
  const claimed = await marker
    .create({ status: "creating", at: Date.now() })
    .then(() => true)
    .catch(() => false);
  if (!claimed) {
    if (data?.status === "creating" && Date.now() - Number(data.at || 0) > STALE_CLAIM_MS) {
      await marker.set({ status: "creating", at: Date.now() });
    } else {
      // Another request is creating it — wait for its partnerId.
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 700));
        const again = await marker.get().catch(() => null);
        const found = await partnerFromMarker(again?.data()?.partnerId);
        if (found) return activate(found);
      }
      return (await getPartnerByEmail(email).catch(() => null)) || null;
    }
  }

  try {
    const created = await createPartner({
      name: input.name?.trim() || email.split("@")[0],
      email,
      passwordHash: "",
      role: "partner",
      status: "active",
      company: input.company?.trim() || "",
      phone: "",
      partnerType: "individual",
      commissionTier: "standard",
      onboardingStatus: "approved",
    });
    if (created?.id) {
      await marker.set({ status: "done", partnerId: created.id, at: Date.now() });
      return created;
    }
    await marker.delete().catch(() => {});
    return null;
  } catch {
    await marker.delete().catch(() => {});
    return null;
  }
}

/** For partner pages: the signed-in user's partner record, provisioned if missing. Throws only if SharePoint is unreachable. */
export async function requirePartnerProfile(user: {
  email?: string | null;
  name?: string | null;
  company?: string | null;
}): Promise<Partner> {
  const partner = user.email
    ? await getOrProvisionPartner({ email: user.email, name: user.name, company: user.company })
    : null;
  if (!partner) throw new Error("Your partner profile could not be loaded right now. Please refresh in a moment.");
  return partner;
}
