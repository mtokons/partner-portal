"use server";

import { revalidatePath } from "next/cache";
import { requireSccgAccess } from "@/lib/admin-guard";
import { writeAuditLog } from "@/lib/audit-log";
import {
  approveReferralPayout,
  createOrUpdatePromoterProfile,
  createPromoterCode,
  deletePromoterCodeById,
  deletePromoterProfile,
  deleteReferralConversionById,
  deleteReferralPayoutById,
  getReferralSystemData,
  recordPromoterConversion,
  togglePromoterCodeStatus,
  togglePromoterHold,
  toggleReferralConversionHold,
  toggleReferralPayoutHold,
  updatePromoterCodeById,
  updatePromoterProfileById,
  updateReferralConversionById,
  updateReferralPayoutById,
  type BuyerDiscountType,
  type CommissionRewardType,
  type PromoterPayoutMethod,
  type PromoterRole,
  type PromoterTier,
  type ReferralConversionStatus,
} from "@/lib/referral-system";
import { createExpense, createSccgExpenseRecord } from "@/lib/sharepoint";

export async function fetchReferralAdminDataAction() {
  await requireSccgAccess();
  return getReferralSystemData();
}

export async function createPromoterWithCodeAction(input: {
  codeKind?: "referral" | "promo";
  promoterName: string;
  promoterEmail: string;
  promoterPhone?: string;
  promoterRole?: "candidate" | "customer" | "partner" | "influencer" | "staff";
  code: string;
  campaignName: string;
  productScope: string;
  commissionType: CommissionRewardType;
  commissionRate: number;
  buyerDiscountType: "percentage" | "fixed_eur" | "none";
  buyerDiscountValue: number;
  payoutMethod?: PromoterPayoutMethod;
  payoutAccountDetails?: string;
  maxUses?: number | null;
  expiresAt?: string | null;
}) {
  const user = await requireSccgAccess();

  // SCCG promotion: a plain discount code with no promoter and no commission.
  if (input.codeKind === "promo") {
    if (!input.code) return { success: false, error: "Promotion code is required." };
    const codeRecord = await createPromoterCode({
      code: input.code,
      promoterId: "SCCG-PROMOTIONS",
      promoterName: "SCCG Promotion",
      promoterEmail: "",
      campaignName: input.campaignName || "SCCG Promotion",
      productScope: input.productScope || "ALL",
      commissionType: "percentage",
      commissionRate: 0,
      buyerDiscountType: input.buyerDiscountType,
      buyerDiscountValue: Number(input.buyerDiscountValue) || 0,
      maxUses: input.maxUses ?? null,
      expiresAt: input.expiresAt ?? null,
      createdByEmail: user.email,
      codeKind: "promo",
      codeOrigin: "admin",
      rejectIfExists: true,
    });
    await writeAuditLog({
      action: "referral.code.create",
      actorId: user.id,
      actorEmail: user.email,
      targetId: codeRecord.id,
      targetType: "promoter_code",
      metadata: { code: codeRecord.code, codeKind: "promo", discount: codeRecord.buyerDiscountValue },
    });
    revalidatePath("/sccg/referrals");
    revalidatePath("/admin/referrals");
    revalidatePath("/admin/promo-codes");
    return { success: true, profile: null, codeRecord };
  }

  if (!input.promoterEmail || !input.promoterName || !input.code) {
    return { success: false, error: "Promoter name, email, and promo code are required." };
  }

  const profile = await createOrUpdatePromoterProfile({
    name: input.promoterName,
    email: input.promoterEmail,
    phone: input.promoterPhone,
    role: input.promoterRole || "influencer",
    defaultCommissionType: input.commissionType,
    defaultCommissionRate: Number(input.commissionRate) || 10,
    buyerDiscountPct: input.buyerDiscountType === "percentage" ? Number(input.buyerDiscountValue) || 0 : 0,
    payoutMethod: input.payoutMethod || "bkash",
    payoutAccountDetails: input.payoutAccountDetails || "",
  });

  const codeRecord = await createPromoterCode({
    code: input.code,
    promoterId: profile.id,
    promoterName: profile.name,
    promoterEmail: profile.email,
    campaignName: input.campaignName || "Product & Service Referral Campaign",
    productScope: input.productScope || "ALL",
    commissionType: input.commissionType,
    commissionRate: Number(input.commissionRate) || 10,
    buyerDiscountType: input.buyerDiscountType,
    buyerDiscountValue: Number(input.buyerDiscountValue) || 0,
    maxUses: input.maxUses ?? null,
    expiresAt: input.expiresAt ?? null,
    createdByEmail: user.email,
  });

  await writeAuditLog({
    action: "referral.code.create",
    actorId: user.id,
    actorEmail: user.email,
    targetId: codeRecord.id,
    targetType: "promoter_code",
    metadata: {
      code: codeRecord.code,
      promoterEmail: profile.email,
      commissionType: codeRecord.commissionType,
      commissionRate: codeRecord.commissionRate,
    },
  });

  revalidatePath("/sccg/referrals");
  revalidatePath("/admin/referrals");
  revalidatePath("/admin/promo-codes");
  revalidatePath("/referrals");

  return { success: true, profile, codeRecord };
}

export async function togglePromoterCodeStatusAction(codeId: string, active: boolean) {
  await requireSccgAccess();
  await togglePromoterCodeStatus(codeId, active);
  revalidatePath("/sccg/referrals");
  revalidatePath("/admin/referrals");
  revalidatePath("/admin/promo-codes");
  revalidatePath("/referrals");
  return { success: true };
}

export async function manualRecordConversionAction(input: {
  code: string;
  buyerName: string;
  buyerEmail: string;
  productId: string;
  productTitle: string;
  productCategory: "service" | "product" | "package" | "language_course";
  orderAmountEur: number;
  orderAmountBdt?: number;
  paymentGateway?: string;
  receivedByAccount?: string;
  autoApproveCommission?: boolean;
}) {
  const user = await requireSccgAccess();
  const { autoApproveCommission, ...rest } = input;
  const conversion = await recordPromoterConversion({
    ...rest,
    status: autoApproveCommission === false ? "pending" : "approved",
  });

  if (!conversion) {
    return { success: false, error: "Promo code not found or inactive." };
  }

  await writeAuditLog({
    action: "referral.conversion.record",
    actorId: user.id,
    actorEmail: user.email,
    targetId: conversion.id,
    targetType: "referral_conversion",
    metadata: {
      code: conversion.code,
      promoterEmail: conversion.promoterEmail,
      buyerEmail: conversion.buyerEmail,
      commissionEarnedEur: conversion.commissionEarnedEur,
    },
  });

  revalidatePath("/sccg/referrals");
  revalidatePath("/admin/referrals");
  revalidatePath("/referrals");
  return { success: true, conversion };
}

export async function processPromoterPayoutAction(input: {
  payoutId: string;
  status: "approved" | "paid" | "rejected";
  paidByAccount?: "rabiul@mysccg.de" | "hasnain@mysccg.de";
  transactionReference?: string;
  notes?: string;
}) {
  const user = await requireSccgAccess();
  const updated = await approveReferralPayout(
    input.payoutId,
    input.status,
    input.paidByAccount,
    input.transactionReference,
    input.notes
  );

  if (!updated) {
    return { success: false, error: "Payout request not found." };
  }

  // When marked as PAID, automatically record in SCCG Expenses & SharePoint SCCG Expenses for custodian Cash-in-Hand!
  if (input.status === "paid") {
    const custodianKey = input.paidByAccount === "rabiul@mysccg.de" ? "rabiul" : "hasnain";
    const gateway = custodianKey === "rabiul" ? "Bkash" : "BD Bank Account";
    const dateStr = new Date().toISOString().slice(0, 10);
    const desc = `Promoter Commission Payout to ${updated.promoterName} (${updated.promoterEmail}) — Ref: ${
      input.transactionReference || updated.id
    }`;

    await Promise.all([
      createExpense({
        partnerId: "SCCG-DIRECT",
        category: "Marketing and Promotions",
        amount: updated.amountEur,
        amountEur: updated.amountEur,
        conversionRate: 130,
        description: `${desc} [Paid by ${input.paidByAccount || "hasnain@mysccg.de"} via ${gateway}]`,
        date: dateStr,
        isOnHold: false,
      }).catch(() => null),
      createSccgExpenseRecord({
        title: `Promoter Commission: ${updated.promoterName}`,
        expenseType: "Marketing and Promotions",
        expenseSubCategory: "Referral Commission",
        expenseDate: dateStr,
        details: desc,
        amountEur: updated.amountEur,
        conversionRate: 130,
        custodianKey,
        comments: `Promoter payout via ${updated.payoutMethod} (${updated.payoutAccountDetails})`,
      }).catch(() => null),
    ]);
  }

  revalidatePath("/sccg/referrals");
  revalidatePath("/admin/referrals");
  revalidatePath("/referrals");
  revalidatePath("/sccg/power-bi");
  revalidatePath("/sccg/finance/reports");

  return { success: true, payout: updated };
}

function revalidateReferralRoutes() {
  revalidatePath("/sccg/referrals");
  revalidatePath("/admin/referrals");
  revalidatePath("/admin/promo-codes");
  revalidatePath("/referrals");
}

export async function updatePromoterAction(
  promoterId: string,
  input: {
    name?: string;
    email?: string;
    phone?: string;
    role?: PromoterRole;
    tier?: PromoterTier;
    referralCode?: string;
    defaultCommissionType?: CommissionRewardType;
    defaultCommissionRate?: number;
    buyerDiscountPct?: number;
    commissionAllocationPct?: number;
    payoutMethod?: PromoterPayoutMethod;
    payoutAccountDetails?: string;
    active?: boolean;
  }
) {
  await requireSccgAccess();
  const updated = await updatePromoterProfileById(promoterId, input);
  revalidateReferralRoutes();
  return { success: Boolean(updated), promoter: updated };
}

export async function togglePromoterHoldAction(promoterId: string, active: boolean) {
  await requireSccgAccess();
  await togglePromoterHold(promoterId, active);
  revalidateReferralRoutes();
  return { success: true };
}

export async function deletePromoterAction(promoterId: string) {
  await requireSccgAccess();
  await deletePromoterProfile(promoterId);
  revalidateReferralRoutes();
  return { success: true };
}

export async function updatePromoterCodeAction(
  codeId: string,
  input: {
    code?: string;
    promoterName?: string;
    promoterEmail?: string;
    campaignName?: string;
    productScope?: string;
    commissionType?: CommissionRewardType;
    commissionRate?: number;
    buyerDiscountType?: BuyerDiscountType;
    buyerDiscountValue?: number;
    maxUses?: number | null;
    active?: boolean;
  }
) {
  await requireSccgAccess();
  const updated = await updatePromoterCodeById(codeId, input);
  revalidateReferralRoutes();
  return { success: Boolean(updated), codeRecord: updated };
}

export async function deletePromoterCodeAction(codeId: string) {
  await requireSccgAccess();
  await deletePromoterCodeById(codeId);
  revalidateReferralRoutes();
  return { success: true };
}

export async function updateConversionAction(
  conversionId: string,
  input: {
    code?: string;
    buyerName?: string;
    buyerEmail?: string;
    productTitle?: string;
    finalPaidEur?: number;
    finalPaidBdt?: number;
    commissionEarnedEur?: number;
    commissionEarnedBdt?: number;
    paymentGateway?: string;
    receivedByAccount?: string;
    status?: ReferralConversionStatus;
  }
) {
  await requireSccgAccess();
  const updated = await updateReferralConversionById(conversionId, input);
  revalidateReferralRoutes();
  return { success: Boolean(updated), conversion: updated };
}

export async function toggleConversionHoldAction(conversionId: string, hold: boolean) {
  await requireSccgAccess();
  await toggleReferralConversionHold(conversionId, hold);
  revalidateReferralRoutes();
  return { success: true };
}

export async function deleteConversionAction(conversionId: string) {
  await requireSccgAccess();
  await deleteReferralConversionById(conversionId);
  revalidateReferralRoutes();
  return { success: true };
}

export async function updatePayoutRequestAction(
  payoutId: string,
  input: {
    promoterName?: string;
    promoterEmail?: string;
    amountEur?: number;
    amountBdt?: number;
    payoutMethod?: PromoterPayoutMethod;
    payoutAccountDetails?: string;
    status?: "pending" | "on_hold" | "approved" | "paid" | "rejected";
    notes?: string;
  }
) {
  await requireSccgAccess();
  const updated = await updateReferralPayoutById(payoutId, input);
  revalidateReferralRoutes();
  return { success: Boolean(updated), payout: updated };
}

export async function togglePayoutHoldAction(payoutId: string, hold: boolean) {
  await requireSccgAccess();
  await toggleReferralPayoutHold(payoutId, hold);
  revalidateReferralRoutes();
  return { success: true };
}

export async function deletePayoutRequestAction(payoutId: string) {
  await requireSccgAccess();
  await deleteReferralPayoutById(payoutId);
  revalidateReferralRoutes();
  return { success: true };
}
