import { describe, it, expect } from "vitest";
import { computeStackedPricing, splitAllocation } from "@/lib/referral-pricing";

describe("referral pricing", () => {
  it("applies the promo to the original price, then the referral to the discounted price", () => {
    const p = computeStackedPricing({
      subtotalEur: 140,
      promo: { discountType: "percentage", discountValue: 10 },
      referral: { discountType: "percentage", discountValue: 5, commissionType: "percentage", commissionRate: 15 },
      eurToBdt: 140,
    });
    expect(p.promoDiscountEur).toBe(14);
    expect(p.afterPromoEur).toBe(126);
    expect(p.referralDiscountEur).toBe(6.3);
    expect(p.totalAfterDiscountsEur).toBe(119.7);
    // Commission is on the same base as the referral discount (price after promo)
    expect(p.commissionEur).toBe(18.9);
    expect(p.commissionBdt).toBe(2646);
  });

  it("custom 15% code from a 20% allocation leaves the referrer 5% (€140 product)", () => {
    const split = splitAllocation(20, 15);
    expect(split).toEqual({ ok: true, buyerDiscountPct: 15, commissionPct: 5 });
    if (!split.ok) return;
    const p = computeStackedPricing({
      subtotalEur: 140,
      referral: { discountType: "percentage", discountValue: split.buyerDiscountPct, commissionType: "percentage", commissionRate: split.commissionPct },
    });
    expect(p.totalAfterDiscountsEur).toBe(119);
    expect(p.commissionEur).toBe(7);
    expect(p.referralDiscountEur + p.commissionEur).toBe(28); // full 20% allocation
  });

  it("rejects custom discounts outside 1%..allocation", () => {
    expect(splitAllocation(20, 21).ok).toBe(false);
    expect(splitAllocation(20, 0).ok).toBe(false);
    expect(splitAllocation(0, 5).ok).toBe(false);
    expect(splitAllocation(20, 20)).toEqual({ ok: true, buyerDiscountPct: 20, commissionPct: 0 });
  });

  it("caps fixed discounts at the remaining price", () => {
    const p = computeStackedPricing({
      subtotalEur: 50,
      promo: { discountType: "fixed_eur", discountValue: 40 },
      referral: { discountType: "fixed_eur", discountValue: 30, commissionType: "percentage", commissionRate: 10 },
    });
    expect(p.promoDiscountEur).toBe(40);
    expect(p.referralDiscountEur).toBe(10);
    expect(p.totalAfterDiscountsEur).toBe(0);
  });
});
