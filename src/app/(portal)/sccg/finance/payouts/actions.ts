"use server";

import { revalidatePath } from "next/cache";
import { requireSccgAccess } from "@/lib/admin-guard";
import { Repository } from "@/lib/repository";
import {
  approveExpertPayment,
  approvePayout,
  createExpertPayment,
  createPayout,
  getExpertPayments,
  getPayouts,
  markExpertPaymentPaid,
  markPayoutPaid,
} from "@/lib/sharepoint";
import { getSchoolBatches, getSchoolTeachers } from "@/lib/firestore-services";
import type {
  Expert,
  ExpertPayment,
  Payout,
  SchoolBatch,
  SchoolTeacher,
  Session,
} from "@/types";

export async function fetchFinancePayoutsDataAction(): Promise<{
  success: boolean;
  data?: {
    payouts: Payout[];
    expertPayments: ExpertPayment[];
    experts: Expert[];
    sessions: Session[];
    schoolTeachers: SchoolTeacher[];
    schoolBatches: SchoolBatch[];
  };
  error?: string;
}> {
  try {
    await requireSccgAccess();
    const [payouts, expertPayments, experts, sessions, schoolTeachers, schoolBatches] =
      await Promise.all([
        getPayouts().catch(() => [] as Payout[]),
        getExpertPayments().catch(() => [] as ExpertPayment[]),
        Repository.experts.getAll().catch(() => [] as Expert[]),
        Repository.sessions.getAll().catch(() => [] as Session[]),
        getSchoolTeachers().catch(() => [] as SchoolTeacher[]),
        getSchoolBatches().catch(() => [] as SchoolBatch[]),
      ]);

    return {
      success: true,
      data: {
        payouts,
        expertPayments,
        experts,
        sessions,
        schoolTeachers,
        schoolBatches,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to load payouts data." };
  }
}

export async function updatePayoutStatusAction(input: {
  source: "payout" | "expertPayment";
  id: string;
  action: "approve" | "paid";
}): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireSccgAccess();
    if (input.source === "payout") {
      if (input.action === "approve") {
        await approvePayout(input.id);
      } else {
        await markPayoutPaid(input.id);
      }
    } else {
      if (input.action === "approve") {
        await approveExpertPayment(input.id, user.email || user.name || "SCCG Admin");
      } else {
        await markExpertPaymentPaid(input.id);
      }
    }
    revalidatePath("/sccg/finance/payouts");
    revalidatePath("/sccg/session-tracker");
    revalidatePath("/sccg/expert-payments");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update payout status." };
  }
}

export async function createNewFinancePayoutAction(input: {
  recipientId: string;
  recipientName: string;
  category: "Career Consultancy" | "Language Class" | "Partner Commission";
  amountBdt: number;
  conversionRate: number;
  batchCode?: string;
  status: "paid" | "approved" | "pending";
  dateIso: string;
  notes?: string;
}): Promise<{ success: boolean; expertPayment?: ExpertPayment; payout?: Payout; error?: string }> {
  try {
    const user = await requireSccgAccess();
    const amountBdt = Math.round(Number(input.amountBdt) || 0);
    if (amountBdt <= 0) return { success: false, error: "Amount must be greater than 0." };
    const rate = Number(input.conversionRate) > 0 ? Number(input.conversionRate) : 140;
    const amountEur = Number((amountBdt / rate).toFixed(2));
    const iso = input.dateIso ? new Date(input.dateIso).toISOString() : new Date().toISOString();
    const refTag = `PAY-${Date.now().toString(36).toUpperCase()}`;

    const fullNotes = [
      input.category,
      input.batchCode ? `Batch: ${input.batchCode}` : "",
      input.notes?.trim() || "",
      `Converted: €${amountEur.toFixed(2)} @ ${rate} BDT/EUR`,
    ]
      .filter(Boolean)
      .join(" · ");

    let createdExpertPayment: ExpertPayment | undefined;
    if (input.category !== "Partner Commission") {
      createdExpertPayment = await createExpertPayment({
        expertId: input.recipientId,
        expertName: input.recipientName,
        sessionId: input.batchCode ? `BATCH-${input.batchCode}-${refTag}` : refTag,
        customerId: input.category === "Language Class" ? "LANGUAGE-SCHOOL" : "CAREER-CONSULTANCY",
        customerName:
          input.category === "Language Class"
            ? `Language School${input.batchCode ? ` (${input.batchCode})` : ""}`
            : `Career Consultancy (${Math.round(amountBdt / 2000)} sessions)`,
        partnerId: "SCCG",
        serviceType: input.category,
        amount: amountBdt,
        currency: "BDT",
        amountEur,
        conversionRate: rate,
        status: input.status === "pending" ? "eligible" : input.status,
        eligibleAt: iso,
        approvedAt: input.status !== "pending" ? iso : undefined,
        paidAt: input.status === "paid" ? iso : undefined,
        approvedBy: user.email || user.name || "SCCG Admin",
        notes: fullNotes,
        createdAt: iso,
      });
    }

    const createdPayout = await createPayout({
      recipientId: input.recipientId,
      recipientName: input.recipientName,
      recipientType: input.category === "Partner Commission" ? "partner" : "expert",
      relatedOrderId: createdExpertPayment?.sessionId || refTag,
      relatedOrderNumber: createdExpertPayment?.sessionId || refTag,
      gross: amountBdt,
      deductions: 0,
      net: amountBdt,
      currency: "BDT",
      status: input.status,
      payoutDate: input.status === "paid" ? iso : undefined,
      notes: fullNotes,
      createdAt: iso,
    });

    revalidatePath("/sccg/finance/payouts");
    revalidatePath("/sccg/session-tracker");
    revalidatePath("/sccg/expert-payments");
    return {
      success: true,
      expertPayment: createdExpertPayment,
      payout: createdPayout,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to create payout." };
  }
}
