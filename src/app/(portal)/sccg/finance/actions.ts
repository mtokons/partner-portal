"use server";

import { requirePermission } from "@/lib/permissions";
import { requireSccgAdmin } from "@/lib/admin-guard";
import { writeAuditLog } from "@/lib/audit-log";
import { Repository } from "@/lib/repository";
import { getWithdrawalRequests, updateWithdrawalRequestStatus } from "@/lib/withdrawals";
import {
  createExpense,
  createNotification,
  createSccgExpenseRecord,
  createSccgIncomeRecord,
  createTransaction,
  getCandidates,
  getCustomers,
  getExpenses,
  getFinancials,
  getPartners,
  getTransactions,
  type SccgCustodianKey,
} from "@/lib/sharepoint";
import type { ExpertPayment, Transaction, WithdrawalRequest, WithdrawalStatus } from "@/types";

export interface FinanceSummary {
  sccgRevenue: number;
  partnerRevenue: number;
  paid: number;
  outstanding: number;
  expenses: number;
  refundTotal: number;
  partnerCount: number;
  customerCount: number;
}

export async function fetchFinanceSummaryAction(): Promise<{ success: boolean; data?: FinanceSummary; error?: string }> {
  try {
    await requirePermission("payment.view");
    const [financials, transactions, partners, customers, candidates, expenses] = await Promise.all([
      getFinancials(), getTransactions(), getPartners(), getCustomers(), getCandidates(), getExpenses(),
    ]);
    const paid = financials.reduce((total, item) => total + item.paid, 0);
    const outstanding = financials.reduce((total, item) => total + item.outstanding, 0);
    const refundTotal = transactions.filter((item) => item.type === "refund").reduce((total, item) => total + item.amount, 0);
    const partnerRevenue = candidates.reduce((total, item) => total + (item.partnerShare || 0), 0);
    const sccgRevenue = candidates.reduce((total, item) => total + (item.sccgShare || 0), 0);
    return {
      success: true,
      data: {
        sccgRevenue,
        partnerRevenue,
        paid,
        outstanding,
        expenses: expenses.reduce((total, item) => total + (item.amountEur ?? item.amount), 0),
        refundTotal,
        partnerCount: partners.length,
        customerCount: customers.length,
      },
    };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to load finance overview" };
  }
}

export async function fetchExpertPaymentsAction(): Promise<{ success: boolean; data?: ExpertPayment[]; withdrawals?: WithdrawalRequest[]; error?: string }> {
  try {
    await requireSccgAdmin();
    const [payments, withdrawals] = await Promise.all([
      Repository.expertPayments.getAll(),
      getWithdrawalRequests().catch(() => [] as WithdrawalRequest[]),
    ]);
    return { success: true, data: payments, withdrawals };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to load expert payments" };
  }
}

export async function approveExpertPaymentAction(paymentId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireSccgAdmin();
    const payment = (await Repository.expertPayments.getAll()).find((item) => item.id === paymentId);
    if (!payment) return { success: false, error: "Expert payment not found" };
    await Repository.expertPayments.approve(paymentId, user.id);
    await createNotification({ userId: payment.expertId, userType: "expert", type: "payment_approved", title: "Payment approved", message: `Your ${payment.currency} ${payment.amount.toFixed(2)} payment has been approved.`, read: false, relatedId: paymentId, createdAt: new Date().toISOString() });
    await writeAuditLog({ action: "expert_payment.approve", actorId: user.id, actorEmail: user.email, targetId: paymentId, targetType: "expertPayment" });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to approve expert payment" };
  }
}

export async function markExpertPaymentPaidAction(paymentId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireSccgAdmin();
    const payment = (await Repository.expertPayments.getAll()).find((item) => item.id === paymentId);
    if (!payment) return { success: false, error: "Expert payment not found" };
    await Repository.expertPayments.markPaid(paymentId);
    await createNotification({ userId: payment.expertId, userType: "expert", type: "payment_received", title: "Payment sent", message: `Your ${payment.currency} ${payment.amount.toFixed(2)} payment has been marked paid.`, read: false, relatedId: paymentId, createdAt: new Date().toISOString() });
    await writeAuditLog({ action: "expert_payment.mark_paid", actorId: user.id, actorEmail: user.email, targetId: paymentId, targetType: "expertPayment" });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to mark expert payment paid" };
  }
}

export async function updateExpertPaymentAdminAction(
  paymentId: string,
  payload: {
    status: ExpertPayment["status"];
    notes?: string;
    amount?: number;
    currency?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireSccgAdmin();
    const payment = (await Repository.expertPayments.getAll()).find((item) => item.id === paymentId);
    if (!payment) return { success: false, error: "Expert payment not found" };

    await Repository.expertPayments.update(paymentId, {
      status: payload.status,
      notes: payload.notes,
      amount: payload.amount,
      currency: payload.currency,
      adminId: user.id,
    });

    const commentText = payload.notes ? ` Note: ${payload.notes}` : "";
    await createNotification({
      userId: payment.expertId,
      userType: "expert",
      type: payload.status === "paid" ? "payment_received" : "payment_approved",
      title: `Session Honorarium ${payload.status.toUpperCase()}`,
      message: `Your session honorarium (${payload.currency || payment.currency} ${(payload.amount ?? payment.amount).toLocaleString()}) status was updated to "${payload.status}".${commentText}`,
      read: false,
      relatedId: paymentId,
      createdAt: new Date().toISOString(),
    }).catch(() => {});

    await writeAuditLog({
      action: "expert_payment.update",
      actorId: user.id,
      actorEmail: user.email,
      targetId: paymentId,
      targetType: "expertPayment",
      metadata: payload,
    });

    const { revalidatePath } = await import("next/cache");
    revalidatePath("/sccg/expert-payments");
    revalidatePath("/expert/payments");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to update expert payment" };
  }
}

export async function updateWithdrawalRequestAdminAction(
  withdrawalId: string,
  payload: {
    status: WithdrawalStatus;
    adminComment?: string;
    paymentReference?: string;
    amount?: number;
    currency?: "BDT" | "EUR";
    paymentMethodType?: "bank_transfer" | "ewallet";
    paymentMethodDetails?: string;
  }
): Promise<{ success: boolean; request?: WithdrawalRequest; error?: string }> {
  try {
    const user = await requireSccgAdmin();
    const updated = await updateWithdrawalRequestStatus(withdrawalId, payload.status, {
      adminComment: payload.adminComment,
      paymentReference: payload.paymentReference,
      amount: payload.amount,
      currency: payload.currency,
      paymentMethodType: payload.paymentMethodType,
      paymentMethodDetails: payload.paymentMethodDetails,
      processedBy: user.email || user.name || user.id,
    });

    const commentSuffix = payload.adminComment ? ` Admin comment: ${payload.adminComment}` : "";
    const refSuffix = payload.paymentReference ? ` (Ref: ${payload.paymentReference})` : "";

    await createNotification({
      userId: updated.expertId,
      userType: "expert",
      type: payload.status === "paid" ? "payment_received" : "payment_approved",
      title: `Withdrawal Request ${payload.status.toUpperCase()}`,
      message: `Your withdrawal request of ${updated.currency} ${updated.amount.toLocaleString()} is now "${payload.status}"${refSuffix}.${commentSuffix}`,
      read: false,
      relatedId: withdrawalId,
      createdAt: new Date().toISOString(),
    }).catch(() => {});

    await writeAuditLog({
      action: "withdrawal_request.update",
      actorId: user.id,
      actorEmail: user.email,
      targetId: withdrawalId,
      targetType: "withdrawalRequest",
      metadata: payload,
    });

    const { revalidatePath } = await import("next/cache");
    revalidatePath("/sccg/expert-payments");
    revalidatePath("/expert/payments");
    return { success: true, request: updated };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to update withdrawal request" };
  }
}

export async function fetchRefundRequestsAction(): Promise<{ success: boolean; data?: Transaction[]; error?: string }> {
  try {
    await requirePermission("payment.refund");
    const transactions = await getTransactions();
    return { success: true, data: transactions.filter((transaction) => transaction.type === "refund-request" || transaction.type === "refund") };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to load refunds" };
  }
}

export async function issueRefundAction(requestId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requirePermission("payment.refund");
    const transactions = await getTransactions();
    const request = transactions.find((transaction) => transaction.id === requestId);
    if (!request) return { success: false, error: "Refund request not found" };
    if (request.type !== "refund-request" || request.amount <= 0) return { success: false, error: "Invalid refund request" };
    if (transactions.some((transaction) => transaction.type === "refund" && transaction.reference.startsWith(`REFUND-${request.id}-`))) {
      return { success: false, error: "This refund request has already been issued" };
    }
    await createTransaction({
      clientId: request.clientId,
      partnerId: request.partnerId,
      type: "refund",
      amount: request.amount,
      reference: `REFUND-${request.id}-${Date.now()}`,
      orderId: request.orderId,
      description: `Issued against request ${request.reference}. ${request.description || ""}`.trim(),
      date: new Date().toISOString(),
    });
    await createNotification({ userId: request.clientId, userType: "customer", type: "payment_received", title: "Refund issued", message: `A refund of EUR ${request.amount.toFixed(2)} has been issued for ${request.reference}.`, read: false, relatedId: request.id, createdAt: new Date().toISOString() });
    await writeAuditLog({ action: "payment.refund", actorId: user.id, actorEmail: user.email, targetId: request.id, targetType: "refundRequest", metadata: { amount: request.amount, reference: request.reference } });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to issue refund" };
  }
}

export interface PartnerPerformanceRow {
  partnerId: string;
  partnerName: string;
  revenue: number;
  paid: number;
  outstanding: number;
  refundTotal: number;
}

export async function fetchPartnerPerformanceAction(): Promise<{ success: boolean; data?: PartnerPerformanceRow[]; error?: string }> {
  try {
    await requirePermission("partner.performance.view");
    const [partners, financials, transactions] = await Promise.all([getPartners(), getFinancials(), getTransactions()]);
    const rows = partners.map((partner) => {
      const partnerFinancials = financials.filter((item) => item.partnerId === partner.id);
      const partnerTransactions = transactions.filter((item) => item.partnerId === partner.id && item.type === "refund");
      return {
        partnerId: partner.id,
        partnerName: partner.name,
        revenue: partnerFinancials.reduce((total, item) => total + item.revenue, 0),
        paid: partnerFinancials.reduce((total, item) => total + item.paid, 0),
        outstanding: partnerFinancials.reduce((total, item) => total + item.outstanding, 0),
        refundTotal: partnerTransactions.reduce((total, item) => total + item.amount, 0),
      };
    }).sort((a, b) => b.revenue - a.revenue);
    return { success: true, data: rows };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to load partner performance" };
  }
}

export async function createSccgExpenseAction(formData: FormData): Promise<void> {
  const user = await requirePermission("payment.record");
  const category = String(formData.get("category") || "").trim();
  const subCategory = String(formData.get("subCategory") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const rawAmountEur = Number(formData.get("amount"));
  const rawAmountBdt = Number(formData.get("amountBdt"));
  const conversionRate = Number(formData.get("conversionRate")) || 130;
  const custodianKeyRaw = String(formData.get("custodianKey") || "hasnain").trim();
  const custodianKey: SccgCustodianKey =
    custodianKeyRaw === "rabiul" ? "rabiul" : custodianKeyRaw === "admin_hasnain" ? "admin_hasnain" : "hasnain";
  const gateway = String(
    formData.get("gateway") || (custodianKey === "rabiul" ? "Bkash" : "BD Bank Account")
  ).trim();
  const date = String(formData.get("date") || "").trim();

  const amountEur =
    Number.isFinite(rawAmountEur) && rawAmountEur > 0
      ? rawAmountEur
      : Number.isFinite(rawAmountBdt) && rawAmountBdt > 0
      ? Number((rawAmountBdt / conversionRate).toFixed(2))
      : 0;
  const amountBdt =
    Number.isFinite(rawAmountBdt) && rawAmountBdt > 0
      ? rawAmountBdt
      : Math.round(amountEur * conversionRate);

  if (!category || !description || !date || amountEur <= 0) {
    throw new Error("Valid expense details are required");
  }

  const custodianEmail = custodianKey === "rabiul" ? "rabiul@mysccg.de" : "hasnain@mysccg.de";
  const enrichedDesc = `${description} [Paid by ${custodianEmail} via ${gateway} · ৳${amountBdt.toLocaleString()}]`;

  const [expense] = await Promise.all([
    createExpense({
      partnerId: "SCCG-DIRECT",
      category,
      amount: amountEur,
      amountEur,
      conversionRate,
      description: enrichedDesc,
      date,
      isOnHold: false,
    }),
    createSccgExpenseRecord({
      title: description,
      expenseType: category,
      expenseSubCategory: subCategory || undefined,
      expenseDate: date,
      details: description,
      amountEur,
      conversionRate,
      custodianKey,
      comments: `Paid via ${gateway} (${custodianEmail})`,
    }).catch(() => null),
  ]);

  await writeAuditLog({
    action: "finance.expense.create",
    actorId: user.id,
    actorEmail: user.email,
    targetId: expense.id,
    targetType: "expense",
    metadata: { amountEur, amountBdt, category, custodianKey, gateway },
  });

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/sccg/finance");
  revalidatePath("/sccg/finance/expenses");
  revalidatePath("/sccg/finance/reports");
  revalidatePath("/sccg/power-bi");
}

export async function recordIncomeAction(formData: FormData): Promise<void> {
  const user = await requirePermission("payment.record");
  const clientId = String(formData.get("clientId") || "SCCG-DIRECT").trim();
  const paymentType = String(formData.get("paymentType") || "payment").trim() as "payment" | "purchase";
  const incomeCategory = String(formData.get("incomeCategory") || "Consultation Service").trim();
  const rawAmountEur = Number(formData.get("amount"));
  const rawAmountBdt = Number(formData.get("amountBdt"));
  const conversionRate = Number(formData.get("conversionRate")) || 130;
  const expertSharePct = Number(formData.get("expertSharePct") ?? 40);
  const custodianKeyRaw = String(formData.get("custodianKey") || "hasnain").trim();
  const custodianKey: SccgCustodianKey =
    custodianKeyRaw === "rabiul" ? "rabiul" : custodianKeyRaw === "admin_hasnain" ? "admin_hasnain" : "hasnain";
  const gateway = String(
    formData.get("gateway") || (custodianKey === "rabiul" ? "Bkash" : "BD Bank Account")
  ).trim();
  const reference = String(formData.get("reference") || "").trim();
  const date = String(formData.get("date") || "").trim();
  const description = String(formData.get("description") || "").trim();

  const amountEur =
    Number.isFinite(rawAmountEur) && rawAmountEur > 0
      ? rawAmountEur
      : Number.isFinite(rawAmountBdt) && rawAmountBdt > 0
      ? Number((rawAmountBdt / conversionRate).toFixed(2))
      : 0;
  const amountBdt =
    Number.isFinite(rawAmountBdt) && rawAmountBdt > 0
      ? rawAmountBdt
      : Math.round(amountEur * conversionRate);

  if (!reference || !date || amountEur <= 0) {
    throw new Error("Valid income details are required");
  }

  const custodianEmail = custodianKey === "rabiul" ? "rabiul@mysccg.de" : "hasnain@mysccg.de";
  const enrichedDesc = `${description || reference} [Received by ${custodianEmail} via ${gateway} · ৳${amountBdt.toLocaleString()}]`;

  const [tx] = await Promise.all([
    createTransaction({
      clientId,
      clientName: (await getCustomers().catch(() => [])).find((c) => c.id === clientId)?.name,
      partnerId: "SCCG-DIRECT",
      type: paymentType,
      amount: amountEur,
      amountEur,
      conversionRate,
      reference,
      description: enrichedDesc,
      date,
    }),
    createSccgIncomeRecord({
      title: reference,
      incomeType: incomeCategory,
      incomeDate: date,
      details: description || reference,
      amountBdt,
      conversionRate,
      gateway,
      custodianKey,
      expertSharePct: Number.isFinite(expertSharePct) ? expertSharePct / 100 : 0.4,
      clientId,
      comments: `Ref: ${reference} (${custodianEmail} via ${gateway})`,
    }).catch(() => null),
  ]);

  // Notify client about payment confirmation
  if (clientId && clientId !== "SCCG-DIRECT") {
    const typeLabel = paymentType === "payment" ? "full payment" : "installment / partial payment";
    await createNotification({
      userId: clientId,
      userType: "customer",
      type: "payment_received",
      title: "Payment Confirmation",
      message: `Your ${typeLabel} of EUR ${amountEur.toFixed(2)} / BDT ${amountBdt.toLocaleString()} (ref: ${reference}, gateway: ${gateway}) has been recorded and confirmed. Thank you!`,
      read: false,
      relatedId: tx.id,
      createdAt: new Date().toISOString(),
    }).catch(() => {});
  }

  await writeAuditLog({
    action: "finance.income.record",
    actorId: user.id,
    actorEmail: user.email,
    targetId: tx.id,
    targetType: "transaction",
    metadata: { amountEur, amountBdt, reference, type: paymentType, clientId, custodianKey, gateway },
  });

  const { revalidatePath } = await import("next/cache");
  revalidatePath("/sccg/finance");
  revalidatePath("/sccg/finance/income");
  revalidatePath("/sccg/finance/payments");
  revalidatePath("/sccg/finance/reports");
  revalidatePath("/sccg/power-bi");
}

export async function revalidateFinanceViewsAction(): Promise<{ success: boolean }> {
  try {
    const { revalidatePath } = await import("next/cache");
    revalidatePath("/sccg/finance");
    revalidatePath("/sccg/finance/income");
    revalidatePath("/sccg/finance/invoices");
    revalidatePath("/sccg/finance/payments");
    revalidatePath("/sccg/finance/payouts");
    revalidatePath("/sccg/expert-payments");
    revalidatePath("/sccg/refunds");
    revalidatePath("/sccg/finance/expenses");
    revalidatePath("/sccg/finance/reports");
    revalidatePath("/sccg/partner-performance");
    return { success: true };
  } catch (err: any) {
    return { success: false };
  }
}