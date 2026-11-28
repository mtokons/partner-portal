"use server";

import { revalidatePath } from "next/cache";
import { requireSccgAccess } from "@/lib/admin-guard";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { Repository } from "@/lib/repository";
import {
  getCandidates,
  getExpenses,
  getExpertPanelLookupMap,
  getExpertPayments,
  getFinancials,
  getInstallments,
  getInvoices,
  getPartners,
  getPayouts,
  getSalesOrders,
  getSccgExpenseRecords,
  getSccgIncomeRecords,
  getSccgLegacyExpertPaymentRecords,
  getTransactions,
  createSccgIncomeRecord,
  createSccgExpenseRecord,
  type SccgCustodianKey,
  type SccgExpenseRecord,
  type SccgIncomeRecord,
  type SccgLegacyExpertPaymentRecord,
} from "@/lib/sharepoint";
import {
  getSchoolBatches,
  getSchoolCourses,
  getSchoolEnrollments,
  getSchoolTeachers,
} from "@/lib/firestore-services";
import type {
  Candidate,
  Expense,
  Expert,
  ExpertPayment,
  Financial,
  Installment,
  Invoice,
  Partner,
  Payout,
  SalesOrder,
  SchoolBatch,
  SchoolCourse,
  SchoolEnrollment,
  SchoolTeacher,
  Session,
  Transaction,
} from "@/types";

export interface PowerBiReportConfig {
  id: string;
  title: string;
  embedUrl: string;
  workspaceName?: string;
  pageName?: string;
  description?: string;
  filterTable?: string;
  filterColumn?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface PowerBiSettingsDoc {
  reports: PowerBiReportConfig[];
  activeReportId?: string;
  updatedAt?: string;
}

export interface PowerBiDatasetPayload {
  candidates: Candidate[];
  expenses: Expense[];
  partners: Partner[];
  orders: SalesOrder[];
  installments: Installment[];
  invoices: Invoice[];
  financials: Financial[];
  transactions: Transaction[];
  payouts: Payout[];
  sessions: Session[];
  experts: Expert[];
  expertPayments: ExpertPayment[];
  schoolTeachers: SchoolTeacher[];
  schoolBatches: SchoolBatch[];
  schoolCourses: SchoolCourse[];
  schoolEnrollments: SchoolEnrollment[];
  sccgIncomeRecords: SccgIncomeRecord[];
  sccgExpenseRecords: SccgExpenseRecord[];
  sccgLegacyExpertPayments: SccgLegacyExpertPaymentRecord[];
  embedSettings: PowerBiSettingsDoc;
}

const SETTINGS_COLLECTION = "portalSettings";
const POWER_BI_DOC_ID = "powerBiReports";

const DEFAULT_POWER_BI_REPORTS: PowerBiReportConfig[] = [
  {
    id: "sccg-income-vs-expense-default",
    title: "Income Vs Expense - SCCG Reports",
    embedUrl:
      "https://app.powerbi.com/reportEmbed?reportId=c4310338-7b8d-4d75-bfd9-40c759d65d72&autoAuth=true&pageName=9887f06104349c77a0e1",
    workspaceName: "SCCG Reports (admin@mysccg.de · My Workspace)",
    pageName: "9887f06104349c77a0e1",
    description:
      "Official Microsoft Power BI Report: Income Vs Expense - SCCG Reports (Report ID: c4310338-7b8d-4d75-bfd9-40c759d65d72, Page: 9887f06104349c77a0e1) · Authenticated via admin@mysccg.de",
    updatedAt: "2026-11-01T00:00:00.000Z",
    updatedBy: "admin@mysccg.de",
  },
];

function normalizePowerBiUrl(rawUrl: string): {
  embedUrl: string;
  directWebUrl: string;
  reportId?: string;
  pageName?: string;
} {
  let clean = rawUrl.trim();
  const srcMatch = clean.match(/src=["']([^"']+)["']/i);
  if (srcMatch?.[1]) {
    clean = srcMatch[1].trim();
  }

  // Match app.powerbi.com/groups/{groupId}/reports/{reportId}/{pageName}
  const webMatch = clean.match(
    /app\.powerbi\.com\/groups\/([^/]+)\/reports\/([0-9a-fA-F-]{36})(?:\/([^?&/]+))?/i
  );
  if (webMatch) {
    const groupId = webMatch[1];
    const reportId = webMatch[2];
    const pageSection = webMatch[3] && webMatch[3] !== "ReportSection" ? webMatch[3] : undefined;
    const embedParams = new URLSearchParams();
    embedParams.set("reportId", reportId);
    embedParams.set("autoAuth", "true");
    if (groupId && groupId.toLowerCase() !== "me") {
      embedParams.set("groupId", groupId);
    }
    if (pageSection) {
      embedParams.set("pageName", pageSection);
    }
    return {
      embedUrl: `https://app.powerbi.com/reportEmbed?${embedParams.toString()}`,
      directWebUrl: `https://app.powerbi.com/groups/${groupId}/reports/${reportId}${pageSection ? `/${pageSection}` : ""}?experience=power-bi`,
      reportId,
      pageName: pageSection,
    };
  }

  // Match reportEmbed?reportId=...
  const embedIdMatch = clean.match(/[?&]reportId=([0-9a-fA-F-]{36})/i);
  const pageMatch = clean.match(/[?&]pageName=([^&]+)/i);
  if (embedIdMatch) {
    const reportId = embedIdMatch[1];
    const pageName = pageMatch?.[1] ? decodeURIComponent(pageMatch[1]) : undefined;
    return {
      embedUrl: clean,
      directWebUrl: `https://app.powerbi.com/groups/me/reports/${reportId}${pageName ? `/${pageName}` : ""}?experience=power-bi`,
      reportId,
      pageName,
    };
  }

  return {
    embedUrl: clean,
    directWebUrl: clean,
  };
}

export async function getPowerBiEmbedSettings(): Promise<PowerBiSettingsDoc> {
  try {
    const db = getAdminFirestore();
    const snap = await db.collection(SETTINGS_COLLECTION).doc(POWER_BI_DOC_ID).get();
    if (!snap.exists) {
      return {
        reports: DEFAULT_POWER_BI_REPORTS,
        activeReportId: DEFAULT_POWER_BI_REPORTS[0].id,
      };
    }
    const data = snap.data() as PowerBiSettingsDoc | undefined;
    const savedReports = Array.isArray(data?.reports) ? data!.reports : [];
    const hasDefault = savedReports.some(
      (r) =>
        r.id === "sccg-income-vs-expense-default" ||
        r.embedUrl.includes("c4310338-7b8d-4d75-bfd9-40c759d65d72")
    );
    const mergedReports = hasDefault
      ? savedReports
      : [...DEFAULT_POWER_BI_REPORTS, ...savedReports];
    return {
      reports: mergedReports,
      activeReportId: data?.activeReportId || mergedReports[0]?.id,
      updatedAt: data?.updatedAt,
    };
  } catch {
    return {
      reports: DEFAULT_POWER_BI_REPORTS,
      activeReportId: DEFAULT_POWER_BI_REPORTS[0].id,
    };
  }
}

export async function savePowerBiReportConfigAction(input: {
  id?: string;
  title: string;
  embedUrl: string;
  workspaceName?: string;
  pageName?: string;
  description?: string;
  filterTable?: string;
  filterColumn?: string;
}): Promise<{ success: boolean; settings?: PowerBiSettingsDoc; error?: string }> {
  try {
    const user = await requireSccgAccess();
    const title = input.title.trim();
    const rawUrl = input.embedUrl.trim();
    if (!title) return { success: false, error: "Report title is required." };
    if (!rawUrl) return { success: false, error: "Power BI Embed URL or iframe src is required." };

    // Allow user to paste either a full <iframe src="..."> snippet, a direct Power BI Workspace URL, or a reportEmbed URL
    const normalized = normalizePowerBiUrl(rawUrl);
    const cleanUrl = normalized.embedUrl;

    const db = getAdminFirestore();
    const docRef = db.collection(SETTINGS_COLLECTION).doc(POWER_BI_DOC_ID);
    const current = await getPowerBiEmbedSettings();
    const nowIso = new Date().toISOString();
    const reportId = input.id?.trim() || `pbi-${Date.now().toString(36)}`;

    const nextReport: PowerBiReportConfig = {
      id: reportId,
      title,
      embedUrl: cleanUrl,
      workspaceName: input.workspaceName?.trim() || "SCCG Reports (admin@mysccg.de)",
      pageName: input.pageName?.trim() || normalized.pageName || "",
      description: input.description?.trim() || "",
      filterTable: input.filterTable?.trim() || "",
      filterColumn: input.filterColumn?.trim() || "",
      updatedAt: nowIso,
      updatedBy: user.email || user.name || "admin@mysccg.de",
    };

    const existingIdx = current.reports.findIndex((r) => r.id === reportId);
    const updatedReports = [...current.reports];
    if (existingIdx >= 0) {
      updatedReports[existingIdx] = nextReport;
    } else {
      updatedReports.push(nextReport);
    }

    const payload: PowerBiSettingsDoc = {
      reports: updatedReports,
      activeReportId: reportId,
      updatedAt: nowIso,
    };

    await docRef.set(payload, { merge: true });
    revalidatePath("/sccg/finance/reports");
    revalidatePath("/sccg/power-bi");
    return { success: true, settings: payload };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to save Power BI report configuration." };
  }
}

export async function deletePowerBiReportConfigAction(
  reportId: string
): Promise<{ success: boolean; settings?: PowerBiSettingsDoc; error?: string }> {
  try {
    await requireSccgAccess();
    const db = getAdminFirestore();
    const docRef = db.collection(SETTINGS_COLLECTION).doc(POWER_BI_DOC_ID);
    const current = await getPowerBiEmbedSettings();
    const updatedReports = current.reports.filter((r) => r.id !== reportId);
    const payload: PowerBiSettingsDoc = {
      reports: updatedReports,
      activeReportId: updatedReports[0]?.id || "",
      updatedAt: new Date().toISOString(),
    };
    await docRef.set(payload, { merge: true });
    revalidatePath("/sccg/finance/reports");
    revalidatePath("/sccg/power-bi");
    return { success: true, settings: payload };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to delete Power BI report." };
  }
}

export async function fetchPowerBiDatasetAction(): Promise<{
  success: boolean;
  data?: PowerBiDatasetPayload;
  error?: string;
}> {
  try {
    await requireSccgAccess();
    const expertLookupMap = await getExpertPanelLookupMap().catch(() => new Map<string, string>());
    const [
      candidates,
      expenses,
      partners,
      orders,
      installments,
      invoices,
      financials,
      transactions,
      payouts,
      sessions,
      experts,
      expertPayments,
      schoolTeachers,
      schoolBatches,
      schoolCourses,
      schoolEnrollments,
      sccgIncomeRecords,
      sccgExpenseRecords,
      sccgLegacyExpertPayments,
      embedSettings,
    ] = await Promise.all([
      getCandidates().catch(() => [] as Candidate[]),
      getExpenses().catch(() => [] as Expense[]),
      getPartners().catch(() => [] as Partner[]),
      getSalesOrders().catch(() => [] as SalesOrder[]),
      getInstallments().catch(() => [] as Installment[]),
      getInvoices().catch(() => [] as Invoice[]),
      getFinancials().catch(() => [] as Financial[]),
      getTransactions().catch(() => [] as Transaction[]),
      getPayouts().catch(() => [] as Payout[]),
      Repository.sessions.getAll().catch(() => [] as Session[]),
      Repository.experts.getAll().catch(() => [] as Expert[]),
      getExpertPayments().catch(() => [] as ExpertPayment[]),
      getSchoolTeachers().catch(() => [] as SchoolTeacher[]),
      getSchoolBatches().catch(() => [] as SchoolBatch[]),
      getSchoolCourses().catch(() => [] as SchoolCourse[]),
      getSchoolEnrollments().catch(() => [] as SchoolEnrollment[]),
      getSccgIncomeRecords(expertLookupMap).catch(() => [] as SccgIncomeRecord[]),
      getSccgExpenseRecords().catch(() => [] as SccgExpenseRecord[]),
      getSccgLegacyExpertPaymentRecords(expertLookupMap).catch(() => [] as SccgLegacyExpertPaymentRecord[]),
      getPowerBiEmbedSettings(),
    ]);

    return {
      success: true,
      data: {
        candidates,
        expenses,
        partners,
        orders,
        installments,
        invoices,
        financials,
        transactions,
        payouts,
        sessions,
        experts,
        expertPayments,
        schoolTeachers,
        schoolBatches,
        schoolCourses,
        schoolEnrollments,
        sccgIncomeRecords,
        sccgExpenseRecords,
        sccgLegacyExpertPayments,
        embedSettings,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to load Power BI dataset." };
  }
}

export async function quickRecordGatewayIncomeAction(input: {
  incomeType: string;
  incomeDate: string;
  details: string;
  amountBdt: number;
  conversionRate: number;
  gateway: "BD Bank Account" | "Paypal" | "Bkash";
  custodianKey: SccgCustodianKey;
  expertSharePct?: number;
  comments?: string;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    await requireSccgAccess();
    if (!input.details.trim() || !Number.isFinite(input.amountBdt) || input.amountBdt <= 0) {
      return { success: false, error: "Valid details and BDT amount are required." };
    }
    const id = await createSccgIncomeRecord({
      title: input.details.trim(),
      incomeType: input.incomeType || "Consultation Service",
      incomeDate: input.incomeDate || new Date().toISOString().slice(0, 10),
      details: input.details.trim(),
      amountBdt: input.amountBdt,
      conversionRate: input.conversionRate || 125,
      gateway: input.gateway,
      custodianKey: input.custodianKey,
      expertSharePct: input.expertSharePct ?? 0.4,
      comments: input.comments,
    });
    if (!id) {
      return { success: false, error: "SharePoint rejected the income record. Please verify SharePoint connection and fields." };
    }
    revalidatePath("/sccg/power-bi");
    revalidatePath("/sccg/finance/reports");
    revalidatePath("/sccg/finance/income");
    return { success: true, id };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to record income." };
  }
}

export async function quickRecordGatewayExpenseAction(input: {
  expenseType: string;
  expenseSubCategory?: string;
  expenseDate: string;
  details: string;
  amountEur: number;
  conversionRate: number;
  custodianKey: SccgCustodianKey;
  comments?: string;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    await requireSccgAccess();
    if (!input.details.trim() || !Number.isFinite(input.amountEur) || input.amountEur <= 0) {
      return { success: false, error: "Valid details and EUR amount are required." };
    }
    const id = await createSccgExpenseRecord({
      title: input.details.trim(),
      expenseType: input.expenseType || "OPEX",
      expenseSubCategory: input.expenseSubCategory,
      expenseDate: input.expenseDate || new Date().toISOString().slice(0, 10),
      details: input.details.trim(),
      amountEur: input.amountEur,
      conversionRate: input.conversionRate || 125,
      custodianKey: input.custodianKey,
      comments: input.comments,
    });
    if (!id) {
      return { success: false, error: "SharePoint rejected the expense record. Please verify SharePoint connection and fields." };
    }
    revalidatePath("/sccg/power-bi");
    revalidatePath("/sccg/finance/reports");
    revalidatePath("/sccg/finance/expenses");
    return { success: true, id };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to record expense." };
  }
}
