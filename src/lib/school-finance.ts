import type { SchoolBatch, SchoolCourse, SchoolEnrollment } from "@/types";

export const DEFAULT_EUR_TO_BDT_RATE = 142;

export type ShareAdjustmentMode = "proportional" | "full-fee" | "custom";

export interface StudentPaymentShareInput {
  /** Standard course fee in EUR (e.g. 140) */
  standardFeeEur: number;
  /** Exchange rate: 1 EUR = X BDT (e.g. 142) */
  exchangeRate: number;
  /** Currency the student pays in ("BDT" for most students, or "EUR") */
  paymentCurrency: "BDT" | "EUR";
  /** Agreed/expected fee for this student in the chosen currency (allows discounts / paying less) */
  agreedFeeInCurrency: number;
  /** Actual amount paid so far by the student in the chosen currency */
  paidAmountInCurrency: number;
  /** Payment status override (auto-resolved if omitted) */
  paymentStatus?: "paid" | "partial" | "pending" | "unpaid" | "refunded";
  /** Teacher share percentage (default 70) */
  teacherSharePercent?: number;
  /** Coordinator share percentage (default 5 if coordinator exists, or 0) */
  coordinatorSharePercent?: number;
  /** How teacher & coordinator shares are adjusted when client pays less */
  shareMode?: ShareAdjustmentMode;
  /** Custom override for teacher share in the chosen currency (used when shareMode === "custom") */
  customTeacherShareInCurrency?: number;
  /** Custom override for coordinator share in the chosen currency (used when shareMode === "custom") */
  customCoordinatorShareInCurrency?: number;
}

export interface ComputedStudentShares {
  paymentCurrency: "BDT" | "EUR";
  exchangeRate: number;
  totalFeeEur: number;
  totalFeeBdt: number;
  discountAmountEur: number;
  discountAmountBdt: number;
  netFeeEur: number;
  netFeeBdt: number;
  amountPaidEur: number;
  amountPaidBdt: number;
  amountRemainingEur: number;
  amountRemainingBdt: number;
  paymentStatus: "paid" | "partial" | "pending" | "unpaid" | "refunded";
  shareMode: ShareAdjustmentMode;
  teacherSharePercent: number;
  coordinatorSharePercent: number;
  teacherShareEur: number;
  teacherShareBdt: number;
  coordinatorShareEur: number;
  coordinatorShareBdt: number;
  sccgShareEur: number;
  sccgShareBdt: number;
}

function round2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function roundInt(n: number): number {
  return Math.round(Number(n || 0));
}

export function getDefaultCourseFeeBdt(feeEur: number, rate = DEFAULT_EUR_TO_BDT_RATE): number {
  const safeRate = rate > 0 ? rate : DEFAULT_EUR_TO_BDT_RATE;
  return Math.round((Number(feeEur || 0) * safeRate) / 100) * 100 || Math.round(Number(feeEur || 0) * safeRate);
}

/**
 * Computes normalized EUR & BDT amounts, discount/less-payment amounts,
 * and exact Teacher / Coordinator / SCCG shares for a student enrollment.
 */
export function calculateStudentPaymentAndShares(
  input: StudentPaymentShareInput
): ComputedStudentShares {
  const rate = Number(input.exchangeRate) > 0 ? Number(input.exchangeRate) : DEFAULT_EUR_TO_BDT_RATE;
  const standardEur = Math.max(0, Number(input.standardFeeEur) || 0);
  const standardBdt = roundInt(standardEur * rate);

  const currency = input.paymentCurrency === "EUR" ? "EUR" : "BDT";
  const rawAgreed = Math.max(0, Number(input.agreedFeeInCurrency) || 0);
  const rawPaid = Math.max(0, Number(input.paidAmountInCurrency) || 0);

  let netFeeEur: number;
  let netFeeBdt: number;
  let amountPaidEur: number;
  let amountPaidBdt: number;

  if (currency === "BDT") {
    netFeeBdt = roundInt(rawAgreed);
    netFeeEur = round2(netFeeBdt / rate);
    amountPaidBdt = roundInt(rawPaid);
    amountPaidEur = round2(amountPaidBdt / rate);
  } else {
    netFeeEur = round2(rawAgreed);
    netFeeBdt = roundInt(netFeeEur * rate);
    amountPaidEur = round2(rawPaid);
    amountPaidBdt = roundInt(amountPaidEur * rate);
  }

  const discountAmountEur = Math.max(0, round2(standardEur - netFeeEur));
  const discountAmountBdt = Math.max(0, roundInt(standardBdt - netFeeBdt));

  const amountRemainingEur = Math.max(0, round2(netFeeEur - amountPaidEur));
  const amountRemainingBdt = Math.max(0, roundInt(netFeeBdt - amountPaidBdt));

  // Determine paymentStatus automatically if not explicitly refunded
  let paymentStatus: ComputedStudentShares["paymentStatus"];
  if (input.paymentStatus === "refunded") {
    paymentStatus = "refunded";
  } else if (
    (currency === "BDT" && amountPaidBdt >= netFeeBdt && netFeeBdt > 0) ||
    (currency === "EUR" && amountPaidEur >= netFeeEur && netFeeEur > 0) ||
    (netFeeBdt === 0 && netFeeEur === 0 && input.paymentStatus === "paid")
  ) {
    paymentStatus = "paid";
  } else if (amountPaidBdt > 0 || amountPaidEur > 0) {
    paymentStatus = "partial";
  } else {
    paymentStatus = input.paymentStatus === "unpaid" ? "unpaid" : "pending";
  }

  const teacherPct = Math.max(0, Math.min(100, Number(input.teacherSharePercent ?? 70)));
  const coordPct = Math.max(0, Math.min(100, Number(input.coordinatorSharePercent ?? 5)));
  const shareMode: ShareAdjustmentMode = input.shareMode || "proportional";

  // Base collected amount for share calculation:
  // If paid/partial -> actual collected amount; if pending -> 0 collected so far,
  // EXCEPT we compute the student's share allocation based on actual paid amount when > 0,
  // or if paid status is set with paidAmount === 0 we treat agreed netFee as paid.
  const effectiveCollectedBdt = amountPaidBdt;
  const effectiveCollectedEur = amountPaidEur;

  let teacherShareBdt = 0;
  let teacherShareEur = 0;
  let coordinatorShareBdt = 0;
  let coordinatorShareEur = 0;

  if (paymentStatus !== "refunded") {
    if (shareMode === "custom") {
      const customT = Math.max(0, Number(input.customTeacherShareInCurrency ?? 0));
      const customC = Math.max(0, Number(input.customCoordinatorShareInCurrency ?? 0));
      if (currency === "BDT") {
        teacherShareBdt = roundInt(customT);
        teacherShareEur = round2(teacherShareBdt / rate);
        coordinatorShareBdt = roundInt(customC);
        coordinatorShareEur = round2(coordinatorShareBdt / rate);
      } else {
        teacherShareEur = round2(customT);
        teacherShareBdt = roundInt(teacherShareEur * rate);
        coordinatorShareEur = round2(customC);
        coordinatorShareBdt = roundInt(coordinatorShareEur * rate);
      }
    } else if (shareMode === "full-fee") {
      // Teacher & Coordinator get their full standard % (SCCG absorbs the client's discount),
      // scaled by collection progress if partially paid / pending.
      const collectionRatio =
        netFeeBdt > 0
          ? Math.min(1, effectiveCollectedBdt / netFeeBdt)
          : paymentStatus === "paid"
          ? 1
          : 0;
      if (currency === "BDT") {
        teacherShareBdt = roundInt(((standardBdt * teacherPct) / 100) * collectionRatio);
        teacherShareEur = round2(teacherShareBdt / rate);
        coordinatorShareBdt = roundInt(((standardBdt * coordPct) / 100) * collectionRatio);
        coordinatorShareEur = round2(coordinatorShareBdt / rate);
      } else {
        teacherShareEur = round2(((standardEur * teacherPct) / 100) * collectionRatio);
        teacherShareBdt = roundInt(teacherShareEur * rate);
        coordinatorShareEur = round2(((standardEur * coordPct) / 100) * collectionRatio);
        coordinatorShareBdt = roundInt(coordinatorShareEur * rate);
      }
    } else {
      // "proportional" (default): Teacher & Coordinator shares adjust proportionally to actual client payment
      if (currency === "BDT") {
        teacherShareBdt = roundInt((effectiveCollectedBdt * teacherPct) / 100);
        teacherShareEur = round2(teacherShareBdt / rate);
        coordinatorShareBdt = roundInt((effectiveCollectedBdt * coordPct) / 100);
        coordinatorShareEur = round2(coordinatorShareBdt / rate);
      } else {
        teacherShareEur = round2((effectiveCollectedEur * teacherPct) / 100);
        teacherShareBdt = roundInt(teacherShareEur * rate);
        coordinatorShareEur = round2((effectiveCollectedEur * coordPct) / 100);
        coordinatorShareBdt = roundInt(coordinatorShareEur * rate);
      }
    }
  }

  const sccgShareBdt = roundInt(effectiveCollectedBdt - teacherShareBdt - coordinatorShareBdt);
  const sccgShareEur = round2(effectiveCollectedEur - teacherShareEur - coordinatorShareEur);

  return {
    paymentCurrency: currency,
    exchangeRate: rate,
    totalFeeEur: standardEur,
    totalFeeBdt: standardBdt,
    discountAmountEur,
    discountAmountBdt,
    netFeeEur,
    netFeeBdt,
    amountPaidEur,
    amountPaidBdt,
    amountRemainingEur,
    amountRemainingBdt,
    paymentStatus,
    shareMode,
    teacherSharePercent: teacherPct,
    coordinatorSharePercent: coordPct,
    teacherShareEur,
    teacherShareBdt,
    coordinatorShareEur,
    coordinatorShareBdt,
    sccgShareEur,
    sccgShareBdt,
  };
}

/**
 * Resolves normalized financial metrics for an existing SchoolEnrollment
 * (handles legacy EUR-only enrollments seamlessly as well as BDT enrollments).
 */
export function resolveEnrollmentFinancials(
  enrollment: SchoolEnrollment,
  batch?: SchoolBatch | null,
  course?: SchoolCourse | null,
  fallbackRate = DEFAULT_EUR_TO_BDT_RATE
): ComputedStudentShares {
  const rate =
    Number(enrollment.exchangeRate) > 0
      ? Number(enrollment.exchangeRate)
      : fallbackRate > 0
      ? fallbackRate
      : DEFAULT_EUR_TO_BDT_RATE;

  const standardEur =
    Number(batch?.courseFeeEur) ||
    Number(course?.courseFee) ||
    Number(enrollment.totalFee) ||
    500;

  const currency: "BDT" | "EUR" = enrollment.paymentCurrency || "EUR";

  // Legacy enrollments had default netFee = 500 even when batch fee changed, unless customized
  const hasExplicitBdt = enrollment.netFeeBdt !== undefined || enrollment.amountPaidBdt !== undefined;
  let agreedInCurrency: number;
  let paidInCurrency: number;

  if (currency === "BDT" && hasExplicitBdt) {
    agreedInCurrency =
      enrollment.netFeeBdt !== undefined
        ? Number(enrollment.netFeeBdt)
        : Math.round((Number(enrollment.netFee) || standardEur) * rate);
    if (enrollment.amountPaidBdt !== undefined) {
      paidInCurrency = Number(enrollment.amountPaidBdt);
    } else if (enrollment.paymentStatus === "paid") {
      paidInCurrency = agreedInCurrency;
    } else {
      paidInCurrency = Math.round(Number(enrollment.amountPaid || 0) * rate);
    }
  } else {
    const legacyNetEur =
      enrollment.discountAmount && enrollment.discountAmount > 0
        ? Number(enrollment.netFee)
        : enrollment.netFee && enrollment.netFee !== 500
        ? Number(enrollment.netFee)
        : standardEur;

    agreedInCurrency = currency === "BDT" ? Math.round(legacyNetEur * rate) : legacyNetEur;

    if (enrollment.paymentStatus === "paid" && !(Number(enrollment.amountPaid) > 0)) {
      paidInCurrency = agreedInCurrency;
    } else {
      const paidEur = Number(enrollment.amountPaid || 0);
      paidInCurrency = currency === "BDT" ? Math.round(paidEur * rate) : paidEur;
    }
  }

  const defaultTeacherPct =
    enrollment.teacherSharePercent ??
    (batch?.teacherSharePercent !== undefined ? batch.teacherSharePercent : 70);
  const hasCoordinator = Boolean(batch?.coordinatorId || batch?.coordinatorName);
  const defaultCoordPct =
    enrollment.coordinatorSharePercent ??
    (batch?.coordinatorSharePercent !== undefined
      ? batch.coordinatorSharePercent
      : hasCoordinator
      ? 5
      : 0);

  const shareMode: ShareAdjustmentMode = enrollment.shareMode || "proportional";

  const customTeacher =
    shareMode === "custom"
      ? currency === "BDT"
        ? enrollment.teacherShareBdt ?? Math.round((enrollment.teacherShareEur || 0) * rate)
        : enrollment.teacherShareEur ?? (enrollment.teacherShareBdt || 0) / rate
      : undefined;

  const customCoord =
    shareMode === "custom"
      ? currency === "BDT"
        ? enrollment.coordinatorShareBdt ?? Math.round((enrollment.coordinatorShareEur || 0) * rate)
        : enrollment.coordinatorShareEur ?? (enrollment.coordinatorShareBdt || 0) / rate
      : undefined;

  return calculateStudentPaymentAndShares({
    standardFeeEur: standardEur,
    exchangeRate: rate,
    paymentCurrency: currency,
    agreedFeeInCurrency: agreedInCurrency,
    paidAmountInCurrency: paidInCurrency,
    paymentStatus: enrollment.paymentStatus,
    teacherSharePercent: defaultTeacherPct,
    coordinatorSharePercent: defaultCoordPct,
    shareMode,
    customTeacherShareInCurrency: customTeacher,
    customCoordinatorShareInCurrency: customCoord,
  });
}

export interface BatchFinancialSummary {
  enrolledCount: number;
  paidCount: number;
  partialCount: number;
  pendingCount: number;
  discountedCount: number;
  standardExpectedEur: number;
  standardExpectedBdt: number;
  agreedNetEur: number;
  agreedNetBdt: number;
  totalDiscountEur: number;
  totalDiscountBdt: number;
  collectedEur: number;
  collectedBdt: number;
  remainingEur: number;
  remainingBdt: number;
  teacherShareEur: number;
  teacherShareBdt: number;
  coordinatorShareEur: number;
  coordinatorShareBdt: number;
  sccgShareEur: number;
  sccgShareBdt: number;
}

export function summarizeBatchFinancials(
  enrollments: SchoolEnrollment[],
  batch?: SchoolBatch | null,
  course?: SchoolCourse | null,
  fallbackRate = DEFAULT_EUR_TO_BDT_RATE
): BatchFinancialSummary {
  const summary: BatchFinancialSummary = {
    enrolledCount: enrollments.length,
    paidCount: 0,
    partialCount: 0,
    pendingCount: 0,
    discountedCount: 0,
    standardExpectedEur: 0,
    standardExpectedBdt: 0,
    agreedNetEur: 0,
    agreedNetBdt: 0,
    totalDiscountEur: 0,
    totalDiscountBdt: 0,
    collectedEur: 0,
    collectedBdt: 0,
    remainingEur: 0,
    remainingBdt: 0,
    teacherShareEur: 0,
    teacherShareBdt: 0,
    coordinatorShareEur: 0,
    coordinatorShareBdt: 0,
    sccgShareEur: 0,
    sccgShareBdt: 0,
  };

  for (const e of enrollments) {
    const fin = resolveEnrollmentFinancials(e, batch, course, fallbackRate);
    if (fin.paymentStatus === "paid") summary.paidCount++;
    else if (fin.paymentStatus === "partial") summary.partialCount++;
    else summary.pendingCount++;

    if (fin.discountAmountBdt > 50 || fin.discountAmountEur > 0.5) {
      summary.discountedCount++;
    }

    summary.standardExpectedEur = round2(summary.standardExpectedEur + fin.totalFeeEur);
    summary.standardExpectedBdt = roundInt(summary.standardExpectedBdt + fin.totalFeeBdt);
    summary.agreedNetEur = round2(summary.agreedNetEur + fin.netFeeEur);
    summary.agreedNetBdt = roundInt(summary.agreedNetBdt + fin.netFeeBdt);
    summary.totalDiscountEur = round2(summary.totalDiscountEur + fin.discountAmountEur);
    summary.totalDiscountBdt = roundInt(summary.totalDiscountBdt + fin.discountAmountBdt);
    summary.collectedEur = round2(summary.collectedEur + fin.amountPaidEur);
    summary.collectedBdt = roundInt(summary.collectedBdt + fin.amountPaidBdt);
    summary.remainingEur = round2(summary.remainingEur + fin.amountRemainingEur);
    summary.remainingBdt = roundInt(summary.remainingBdt + fin.amountRemainingBdt);
    summary.teacherShareEur = round2(summary.teacherShareEur + fin.teacherShareEur);
    summary.teacherShareBdt = roundInt(summary.teacherShareBdt + fin.teacherShareBdt);
    summary.coordinatorShareEur = round2(summary.coordinatorShareEur + fin.coordinatorShareEur);
    summary.coordinatorShareBdt = roundInt(summary.coordinatorShareBdt + fin.coordinatorShareBdt);
    summary.sccgShareEur = round2(summary.sccgShareEur + fin.sccgShareEur);
    summary.sccgShareBdt = roundInt(summary.sccgShareBdt + fin.sccgShareBdt);
  }

  return summary;
}
