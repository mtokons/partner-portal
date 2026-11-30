import { describe, it, expect } from "vitest";
import {
  calculateStudentPaymentAndShares,
  resolveEnrollmentFinancials,
  summarizeBatchFinancials,
} from "@/lib/school-finance";
import type { SchoolBatch, SchoolEnrollment } from "@/types";

describe("school-finance: BDT student payment, discounts, and perfect share adjustments", () => {
  it("calculates proportional 70/5/25 shares in BDT when client pays less than standard fee", () => {
    // Standard fee €140 @ 142 BDT = ৳19,880. Client pays less: ৳15,000 BDT.
    const res = calculateStudentPaymentAndShares({
      standardFeeEur: 140,
      exchangeRate: 142,
      paymentCurrency: "BDT",
      agreedFeeInCurrency: 15000,
      paidAmountInCurrency: 15000,
      teacherSharePercent: 70,
      coordinatorSharePercent: 5,
      shareMode: "proportional",
    });

    expect(res.paymentStatus).toBe("paid");
    expect(res.totalFeeBdt).toBe(19880);
    expect(res.netFeeBdt).toBe(15000);
    expect(res.discountAmountBdt).toBe(4880);
    expect(res.teacherShareBdt).toBe(10500); // 70% of 15,000
    expect(res.coordinatorShareBdt).toBe(750); // 5% of 15,000
    expect(res.sccgShareBdt).toBe(3750); // 25% of 15,000
    expect(res.teacherShareBdt + res.coordinatorShareBdt + res.sccgShareBdt).toBe(15000);
  });

  it("protects full standard teacher & coordinator shares when shareMode is full-fee (SCCG absorbs discount)", () => {
    // Standard €100 @ 140 = ৳14,000. Client pays ৳12,000.
    const res = calculateStudentPaymentAndShares({
      standardFeeEur: 100,
      exchangeRate: 140,
      paymentCurrency: "BDT",
      agreedFeeInCurrency: 12000,
      paidAmountInCurrency: 12000,
      teacherSharePercent: 70,
      coordinatorSharePercent: 5,
      shareMode: "full-fee",
    });

    expect(res.teacherShareBdt).toBe(9800); // 70% of full 14,000
    expect(res.coordinatorShareBdt).toBe(700); // 5% of full 14,000
    expect(res.sccgShareBdt).toBe(1500); // 12,000 - 9,800 - 700
  });

  it("supports custom exact share overrides and partial BDT payments", () => {
    const res = calculateStudentPaymentAndShares({
      standardFeeEur: 140,
      exchangeRate: 142,
      paymentCurrency: "BDT",
      agreedFeeInCurrency: 16000,
      paidAmountInCurrency: 8000,
      shareMode: "custom",
      customTeacherShareInCurrency: 5500,
      customCoordinatorShareInCurrency: 500,
    });

    expect(res.paymentStatus).toBe("partial");
    expect(res.amountRemainingBdt).toBe(8000);
    expect(res.teacherShareBdt).toBe(5500);
    expect(res.coordinatorShareBdt).toBe(500);
    expect(res.sccgShareBdt).toBe(2000);
  });

  it("summarizes mixed BDT discounted and legacy EUR enrollments across a batch", () => {
    const batch = {
      id: "batch_1",
      courseFeeEur: 140,
      teacherSharePercent: 70,
      coordinatorSharePercent: 5,
      coordinatorId: "coord_1",
    } as SchoolBatch;

    const e1 = {
      id: "enr_1",
      paymentCurrency: "BDT",
      exchangeRate: 140,
      totalFee: 140,
      netFee: 100,
      netFeeBdt: 14000,
      amountPaidBdt: 14000,
      paymentStatus: "paid",
      shareMode: "proportional",
    } as SchoolEnrollment;

    const e2 = {
      id: "enr_2",
      totalFee: 140,
      netFee: 140,
      amountPaid: 140,
      paymentStatus: "paid",
    } as SchoolEnrollment;

    const resolvedLegacy = resolveEnrollmentFinancials(e2, batch, null, 140);
    expect(resolvedLegacy.amountPaidBdt).toBe(19600);
    expect(resolvedLegacy.teacherShareBdt).toBe(13720);

    const sum = summarizeBatchFinancials([e1, e2], batch, null, 140);
    expect(sum.enrolledCount).toBe(2);
    expect(sum.paidCount).toBe(2);
    expect(sum.discountedCount).toBe(1);
    expect(sum.collectedBdt).toBe(14000 + 19600);
    expect(sum.teacherShareBdt).toBe(9800 + 13720);
    expect(sum.coordinatorShareBdt).toBe(700 + 980);
  });
});
