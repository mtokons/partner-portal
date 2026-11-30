// Pure pricing rules for promo + referral codes (no server dependencies, safe for client use).
//
// Order of application:
//   1. Promo code discount  → applied to the original price.
//   2. Referral code discount → applied to the price after the promo discount.
// The referrer's commission is calculated on the same base as the referral discount
// (the price after the promo), so "allocation = buyer discount % + commission %".

export type PricingDiscountType = "none" | "percentage" | "percent" | "fixed_eur";
export type PricingCommissionType = "percentage" | "percent" | "fixed_eur" | "fixed_bdt";

export interface PromoTerms {
  discountType: PricingDiscountType;
  discountValue: number;
}

export interface ReferralTerms extends PromoTerms {
  commissionType: PricingCommissionType;
  commissionRate: number;
}

export interface StackedPricing {
  subtotalEur: number;
  promoDiscountEur: number;
  afterPromoEur: number;
  referralDiscountEur: number;
  totalAfterDiscountsEur: number;
  commissionBaseEur: number;
  commissionEur: number;
  commissionBdt: number;
}

export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

const isPercent = (t?: string) => t === "percentage" || t === "percent";

export function computeDiscountEur(baseEur: number, type: PricingDiscountType, value: number): number {
  const base = Math.max(0, Number(baseEur) || 0);
  const v = Math.max(0, Number(value) || 0);
  if (!v || type === "none") return 0;
  if (isPercent(type)) return round2(base * (Math.min(v, 100) / 100));
  if (type === "fixed_eur") return round2(Math.min(base, v));
  return 0;
}

export function computeCommission(
  baseEur: number,
  type: PricingCommissionType,
  rate: number,
  eurToBdt: number
): { eur: number; bdt: number } {
  const base = Math.max(0, Number(baseEur) || 0);
  const r = Math.max(0, Number(rate) || 0);
  const fx = eurToBdt > 0 ? eurToBdt : 130;
  if (!r || !base) return { eur: 0, bdt: 0 };
  if (isPercent(type)) {
    const eur = round2(base * (r / 100));
    return { eur, bdt: Math.round(eur * fx) };
  }
  if (type === "fixed_eur") return { eur: round2(r), bdt: Math.round(r * fx) };
  if (type === "fixed_bdt") return { eur: round2(r / fx), bdt: Math.round(r) };
  return { eur: 0, bdt: 0 };
}

export function computeStackedPricing(input: {
  subtotalEur: number;
  promo?: PromoTerms | null;
  referral?: ReferralTerms | null;
  eurToBdt?: number;
}): StackedPricing {
  const subtotalEur = round2(Math.max(0, Number(input.subtotalEur) || 0));
  const promoDiscountEur = input.promo
    ? computeDiscountEur(subtotalEur, input.promo.discountType, input.promo.discountValue)
    : 0;
  const afterPromoEur = round2(subtotalEur - promoDiscountEur);
  const referralDiscountEur = input.referral
    ? computeDiscountEur(afterPromoEur, input.referral.discountType, input.referral.discountValue)
    : 0;
  const totalAfterDiscountsEur = round2(afterPromoEur - referralDiscountEur);
  const commission = input.referral
    ? computeCommission(afterPromoEur, input.referral.commissionType, input.referral.commissionRate, input.eurToBdt ?? 130)
    : { eur: 0, bdt: 0 };

  return {
    subtotalEur,
    promoDiscountEur,
    afterPromoEur,
    referralDiscountEur,
    totalAfterDiscountsEur,
    commissionBaseEur: afterPromoEur,
    commissionEur: commission.eur,
    commissionBdt: commission.bdt,
  };
}

/**
 * Split a referrer's commission allocation between the client discount and the referrer.
 * e.g. allocation 20%, client discount 15% → referrer keeps 5% on that purchase.
 */
export function splitAllocation(
  allocationPct: number,
  buyerDiscountPct: number
): { ok: true; buyerDiscountPct: number; commissionPct: number } | { ok: false; error: string } {
  const allocation = round2(Number(allocationPct) || 0);
  const discount = round2(Number(buyerDiscountPct) || 0);
  if (allocation <= 0) return { ok: false, error: "You have no commission allocation available for custom codes." };
  if (discount < 1) return { ok: false, error: "Client discount must be at least 1%." };
  if (discount > allocation) {
    return { ok: false, error: `Client discount cannot exceed your ${allocation}% commission allocation.` };
  }
  return { ok: true, buyerDiscountPct: discount, commissionPct: round2(allocation - discount) };
}
