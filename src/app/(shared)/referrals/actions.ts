"use server";

import { revalidatePath } from "next/cache";
import { getEffectiveSession } from "@/lib/effective-user";
import {
  createCustomReferralCode,
  createOrUpdatePromoterProfile,
  getCommissionAllocationPct,
  getPromoterDashboardByEmail,
  requestPromoterPayout,
  setOwnCustomCodeActive,
  type PromoterPayoutMethod,
  type PromoterRole,
} from "@/lib/referral-system";
import { getServiceCatalog } from "@/lib/sharepoint";
import { logActivity } from "@/lib/activity-log";

function promoterRoleFor(roleRaw: string): PromoterRole {
  if (roleRaw.startsWith("partner")) return "partner";
  if (roleRaw === "customer") return "customer";
  if (["sccg", "sccg-admin", "sccg-staff", "admin", "project-admin"].includes(roleRaw)) return "staff";
  return "candidate";
}

export async function fetchMyPromoterDashboardAction() {
  const session = await getEffectiveSession();
  const email = session?.user?.email || "guest@mysccg.de";
  const name = session?.user?.name || email.split("@")[0];
  const role = promoterRoleFor(String((session?.user as { role?: string } | undefined)?.role || "candidate"));

  const [dashboard, catalog] = await Promise.all([
    getPromoterDashboardByEmail(email, name, role),
    getServiceCatalog().catch(() => []),
  ]);
  const allocationPct = await getCommissionAllocationPct(dashboard.profile, role);

  return {
    ...dashboard,
    allocationPct,
    catalog: catalog
      .filter((c) => c.active !== false)
      .slice(0, 12)
      .map((c) => ({
        id: c.id,
        title: c.title,
        category: c.category || "Service",
        priceEur: c.priceEur ?? c.price ?? 0,
      })),
  };
}

export async function updateMyPromoterPayoutDetailsAction(input: {
  payoutMethod: PromoterPayoutMethod;
  payoutAccountDetails: string;
  phone?: string;
}) {
  const session = await getEffectiveSession();
  const email = session?.user?.email;
  if (!email) {
    return { success: false, error: "Not authenticated" };
  }
  const profile = await createOrUpdatePromoterProfile({
    email,
    name: session?.user?.name || email,
    phone: input.phone,
    payoutMethod: input.payoutMethod,
    payoutAccountDetails: input.payoutAccountDetails,
  });
  revalidatePath("/referrals");
  return { success: true, profile };
}

export async function submitMyPromoterWithdrawalAction(input: {
  amountEur: number;
  payoutMethod: PromoterPayoutMethod;
  payoutAccountDetails: string;
}) {
  const session = await getEffectiveSession();
  const email = session?.user?.email;
  if (!email) {
    return { success: false, error: "Not authenticated" };
  }
  try {
    const req = await requestPromoterPayout({
      promoterEmail: email,
      amountEur: input.amountEur,
      payoutMethod: input.payoutMethod,
      payoutAccountDetails: input.payoutAccountDetails,
    });
    revalidatePath("/referrals");
    revalidatePath("/sccg/referrals");
    return { success: true, request: req };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to request payout" };
  }
}

/**
 * Issue a custom referral code for a client. The client discount is taken from the
 * caller's own commission allocation (e.g. 20% allocation, 15% discount → 5% commission).
 */
export async function createMyCustomCodeAction(input: {
  buyerDiscountPct: number;
  code?: string;
  clientName?: string;
  clientEmail?: string;
  maxUses?: number | null;
  expiresAt?: string | null;
}) {
  const session = await getEffectiveSession();
  const user = session?.user as { email?: string | null; name?: string | null; role?: string; id?: string } | undefined;
  if (!user?.email) return { success: false as const, error: "Not authenticated" };

  try {
    const result = await createCustomReferralCode({
      ownerEmail: user.email,
      ownerName: user.name || undefined,
      role: promoterRoleFor(String(user.role || "candidate")),
      buyerDiscountPct: Number(input.buyerDiscountPct),
      code: input.code,
      clientName: input.clientName,
      clientEmail: input.clientEmail,
      maxUses: input.maxUses && input.maxUses > 0 ? Math.floor(input.maxUses) : null,
      expiresAt: input.expiresAt || null,
    });

    await logActivity({
      actorEmail: user.email,
      actorId: user.id,
      actorName: user.name || undefined,
      actorRole: user.role,
      action: "referral_code_create",
      description: `Created custom referral code ${result.code.code}: client discount ${result.code.buyerDiscountValue}% / own commission ${result.commissionPct}% (allocation ${result.allocationPct}%)${input.clientName ? ` for ${input.clientName}` : ""}`,
      targetId: result.code.id,
      targetEmail: input.clientEmail || undefined,
      targetName: input.clientName || undefined,
      console: user.role?.startsWith("partner") ? "partner" : user.role,
    });

    revalidatePath("/referrals");
    revalidatePath("/sccg/referrals");
    return { success: true as const, code: result.code, commissionPct: result.commissionPct };
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : "Failed to create code" };
  }
}

export async function toggleMyCustomCodeAction(codeId: string, active: boolean) {
  const session = await getEffectiveSession();
  const user = session?.user as { email?: string | null; name?: string | null; role?: string; id?: string } | undefined;
  if (!user?.email) return { success: false as const, error: "Not authenticated" };
  try {
    await setOwnCustomCodeActive(user.email, codeId, active);
    await logActivity({
      actorEmail: user.email,
      actorId: user.id,
      actorName: user.name || undefined,
      actorRole: user.role,
      action: "referral_code_update",
      description: `${active ? "Resumed" : "Paused"} custom referral code ${codeId.replace(/^CODE-/, "")}`,
      targetId: codeId,
      console: user.role?.startsWith("partner") ? "partner" : user.role,
    });
    revalidatePath("/referrals");
    revalidatePath("/sccg/referrals");
    return { success: true as const };
  } catch (err) {
    return { success: false as const, error: err instanceof Error ? err.message : "Failed to update code" };
  }
}

