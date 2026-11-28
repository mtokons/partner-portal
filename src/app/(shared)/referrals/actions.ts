"use server";

import { revalidatePath } from "next/cache";
import { getEffectiveSession } from "@/lib/effective-user";
import {
  createOrUpdatePromoterProfile,
  getPromoterDashboardByEmail,
  requestPromoterPayout,
  type PromoterPayoutMethod,
} from "@/lib/referral-system";
import { getServiceCatalog } from "@/lib/sharepoint";

export async function fetchMyPromoterDashboardAction() {
  const session = await getEffectiveSession();
  const email = session?.user?.email || "guest@mysccg.de";
  const name = session?.user?.name || email.split("@")[0];
  const roleRaw = (session?.user as any)?.role || "candidate";
  const role =
    roleRaw === "partner"
      ? "partner"
      : roleRaw === "customer"
      ? "customer"
      : roleRaw === "sccg" || roleRaw === "admin"
      ? "staff"
      : "candidate";

  const [dashboard, catalog] = await Promise.all([
    getPromoterDashboardByEmail(email, name, role),
    getServiceCatalog().catch(() => []),
  ]);

  return {
    ...dashboard,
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

