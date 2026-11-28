"use client";

import { useState, useMemo, useTransition, useEffect } from "react";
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
import {
  format,
  isSameDay,
  isSameMonth,
  isSameYear,
  parseISO,
  isWithinInterval,
  startOfDay,
  endOfDay,
} from "date-fns";
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  Filter,
  BarChart3,
  Search,
  Wallet,
  Users,
  Receipt,
  TrendingUp,
  PieChart as PieChartIcon,
  GraduationCap,
  Award,
  ExternalLink,
  Plus,
  Trash2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Layers,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Download,
  Building2,
  Globe2,
  Tv,
  SlidersHorizontal,
} from "lucide-react";
import {
  savePowerBiReportConfigAction,
  deletePowerBiReportConfigAction,
  quickRecordGatewayIncomeAction,
  quickRecordGatewayExpenseAction,
  type PowerBiReportConfig,
  type PowerBiSettingsDoc,
} from "./actions";
import type {
  SccgCustodianKey,
  SccgExpenseRecord,
  SccgIncomeRecord,
  SccgLegacyExpertPaymentRecord,
} from "@/lib/sharepoint";

interface Props {
  candidates: Candidate[];
  expenses: Expense[];
  partners: Partner[];
  orders: SalesOrder[];
  installments?: Installment[];
  invoices?: Invoice[];
  financials?: Financial[];
  transactions?: Transaction[];
  payouts?: Payout[];
  sessions?: Session[];
  experts?: Expert[];
  expertPayments?: ExpertPayment[];
  schoolTeachers?: SchoolTeacher[];
  schoolBatches?: SchoolBatch[];
  schoolCourses?: SchoolCourse[];
  schoolEnrollments?: SchoolEnrollment[];
  sccgIncomeRecords?: SccgIncomeRecord[];
  sccgExpenseRecords?: SccgExpenseRecord[];
  sccgLegacyExpertPayments?: SccgLegacyExpertPaymentRecord[];
  embedSettings?: PowerBiSettingsDoc;
  initialTab?: ReportWorkspaceTab;
}

export type ReportWorkspaceTab =
  | "income-vs-expense-pbi"
  | "executive-bi"
  | "candidates-bi"
  | "consultancy-school-bi"
  | "powerbi-embed"
  | "ledger-tables";

type DateFilterType = "all" | "daily" | "monthly" | "yearly" | "custom";

const PBI_COLORS = [
  "#0ea5e9", // Sky Blue
  "#8b5cf6", // Violet
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#ec4899", // Pink
  "#6366f1", // Indigo
  "#14b8a6", // Teal
  "#f43f5e", // Rose
];

function eur(n: number) {
  return `€${Math.round(n || 0).toLocaleString("en-US")}`;
}

function bdt(n: number) {
  return `৳${Math.round(n || 0).toLocaleString("en-US")}`;
}

export default function FinanceReportsClient({
  candidates = [],
  expenses = [],
  partners = [],
  orders = [],
  installments = [],
  invoices = [],
  payouts = [],
  sessions = [],
  experts = [],
  expertPayments = [],
  schoolTeachers = [],
  schoolBatches = [],
  schoolCourses = [],
  schoolEnrollments = [],
  sccgIncomeRecords: initialSccgIncome = [],
  sccgExpenseRecords: initialSccgExpenses = [],
  sccgLegacyExpertPayments = [],
  embedSettings,
  initialTab = "income-vs-expense-pbi",
}: Props) {
  const [workspaceTab, setWorkspaceTab] = useState<ReportWorkspaceTab>(initialTab);
  const [sccgIncomeList, setSccgIncomeList] = useState<SccgIncomeRecord[]>(initialSccgIncome);
  const [sccgExpenseList, setSccgExpenseList] = useState<SccgExpenseRecord[]>(initialSccgExpenses);
  const [gatewaySlicer, setGatewaySlicer] = useState<"all" | "hasnain" | "rabiul" | "BD Bank Account" | "Paypal" | "Bkash">("all");
  const [showQuickEntryModal, setShowQuickEntryModal] = useState<"income" | "expense" | null>(null);
  const [quickIncomeForm, setQuickIncomeForm] = useState({
    incomeType: "Consultation Service",
    incomeDate: format(new Date(), "yyyy-MM-dd"),
    details: "",
    amountBdt: "",
    conversionRate: "130",
    gateway: "Bkash" as "BD Bank Account" | "Paypal" | "Bkash",
    custodianKey: "rabiul" as SccgCustodianKey,
    expertSharePct: "40",
    comments: "",
  });
  const [quickExpenseForm, setQuickExpenseForm] = useState({
    expenseType: "OPEX",
    expenseSubCategory: "Website",
    expenseDate: format(new Date(), "yyyy-MM-dd"),
    details: "",
    amountEur: "",
    amountBdtInput: "",
    conversionRate: "130",
    custodianKey: "hasnain" as SccgCustodianKey,
    comments: "",
  });
  const [ledgerSubTab, setLedgerSubTab] = useState<"income" | "expenses">("income");
  const [filterType, setFilterType] = useState<DateFilterType>("all");
  const [selectedYear, setSelectedYear] = useState<string>("all");
  const [customStart, setCustomStart] = useState(format(new Date(), "yyyy-MM-dd"));
  const [customEnd, setCustomEnd] = useState(format(new Date(), "yyyy-MM-dd"));
  const [selectedPartner, setSelectedPartner] = useState("all");
  const [selectedPathway, setSelectedPathway] = useState("all");
  const [currencyMode, setCurrencyMode] = useState<"EUR" | "BDT">("EUR");
  const [liveBdtRate, setLiveBdtRate] = useState<number>(142.72);
  const bdtRate = liveBdtRate;

  useEffect(() => {
    fetch("/api/currency?target=BDT")
      .then((r) => r.json())
      .then((d) => {
        const rateNum = Number(d?.rate);
        if (Number.isFinite(rateNum) && rateNum > 0) {
          const formattedRate = rateNum.toFixed(2);
          setLiveBdtRate(rateNum);
          setQuickIncomeForm((f) => ({ ...f, conversionRate: formattedRate }));
          setQuickExpenseForm((f) => {
            const bdtVal = parseFloat(String(f.amountBdtInput || "").replace(",", "."));
            return {
              ...f,
              conversionRate: formattedRate,
              amountEur: Number.isFinite(bdtVal) && bdtVal > 0 ? (bdtVal / rateNum).toFixed(2) : f.amountEur,
            };
          });
        }
      })
      .catch(() => {});
  }, []);

  // Power BI Live Embed State
  const [reports, setReports] = useState<PowerBiReportConfig[]>(embedSettings?.reports || []);
  const [activeReportId, setActiveReportId] = useState<string>(
    embedSettings?.activeReportId || embedSettings?.reports?.[0]?.id || ""
  );
  const [showAddReportModal, setShowAddReportModal] = useState(false);
  const [editingReport, setEditingReport] = useState<PowerBiReportConfig | null>(null);
  const [reportTitle, setReportTitle] = useState("");
  const [reportUrl, setReportUrl] = useState("");
  const [reportWorkspace, setReportWorkspace] = useState("SCCG SharePoint BI Workspace");
  const [reportPageName, setReportPageName] = useState("");
  const [reportDescription, setReportDescription] = useState("");
  const [reportFilterTable, setReportFilterTable] = useState("");
  const [reportFilterColumn, setReportFilterColumn] = useState("");
  const [isFullscreenEmbed, setIsFullscreenEmbed] = useState(false);
  const [iframeRefreshKey, setIframeRefreshKey] = useState(0);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const now = new Date();

  const fmtMoney = (eurVal: number) => {
    if (currencyMode === "BDT") return bdt(eurVal * bdtRate);
    return eur(eurVal);
  };

  // Extract available years across datasets for Power BI Year Slicer
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    const addDate = (iso?: string) => {
      if (!iso) return;
      const y = iso.slice(0, 4);
      if (/^20\d\d$/.test(y)) years.add(y);
    };
    orders.forEach((o) => addDate(o.createdAt));
    expenses.forEach((e) => addDate(e.date));
    candidates.forEach((c) => addDate(c.createdAt || c.submissionDate));
    sessions.forEach((s) => addDate(s.completedAt || s.scheduledAt || s.createdAt));
    expertPayments.forEach((p) => addDate(p.paidAt || p.createdAt));
    sccgIncomeList.forEach((i) => addDate(i.incomeDate));
    sccgExpenseList.forEach((e) => addDate(e.expenseDate));
    sccgLegacyExpertPayments.forEach((ep) => addDate(ep.createdAt));
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [orders, expenses, candidates, sessions, expertPayments, sccgIncomeList, sccgExpenseList, sccgLegacyExpertPayments]);

  const matchesDateSlicer = (iso?: string) => {
    if (!iso) return filterType === "all" && selectedYear === "all";
    if (selectedYear !== "all" && !iso.startsWith(selectedYear)) return false;
    if (filterType === "all") return true;
    try {
      const d = parseISO(iso);
      switch (filterType) {
        case "daily":
          return isSameDay(d, now);
        case "monthly":
          return isSameMonth(d, now);
        case "yearly":
          return isSameYear(d, now);
        case "custom":
          return isWithinInterval(d, {
            start: startOfDay(parseISO(customStart)),
            end: endOfDay(parseISO(customEnd)),
          });
        default:
          return true;
      }
    } catch {
      return false;
    }
  };

  // Partner margin lookup
  const partnerMargins = useMemo(() => {
    const map = new Map<string, number>();
    partners.forEach((p) => map.set(p.id, p.marginPercentage || 15));
    return map;
  }, [partners]);

  const partnerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    partners.forEach((p) => map.set(p.id, p.companyName || p.company || p.name || p.id));
    return map;
  }, [partners]);

  // -- FILTERED CANDIDATES (SharePoint Master Data / Candidates List) --
  const pathways = useMemo(() => {
    const s = new Set<string>();
    candidates.forEach((c) => {
      const p = c.servicePackage || c.visaType || c.destination || "General Pathway";
      if (p) s.add(p);
    });
    return Array.from(s);
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) => {
      if (selectedPartner !== "all") {
        if (selectedPartner === "SCCG-DIRECT") {
          if (c.partnerId && c.partnerId !== "SCCG-DIRECT" && c.partnerId !== "SCCG") return false;
        } else if (c.partnerId !== selectedPartner) {
          return false;
        }
      }
      if (selectedPathway !== "all") {
        const p = c.servicePackage || c.visaType || c.destination || "General Pathway";
        if (p !== selectedPathway) return false;
      }
      const dateStr = c.createdAt || c.submissionDate;
      if (dateStr && !matchesDateSlicer(dateStr)) return false;
      return true;
    });
  }, [candidates, selectedPartner, selectedPathway, filterType, selectedYear, customStart, customEnd]);

  // -- FILTERED ORDERS --
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (order.status === "cancelled") return false;
      if (selectedPartner !== "all") {
        if (selectedPartner === "SCCG-DIRECT") {
          if (order.partnerId !== "SCCG-DIRECT") return false;
        } else if (order.partnerId !== selectedPartner) {
          return false;
        }
      }
      return matchesDateSlicer(order.createdAt);
    });
  }, [orders, selectedPartner, filterType, selectedYear, customStart, customEnd]);

  // -- FILTERED EXPENSES --
  const filteredExpenses = useMemo(() => {
    return expenses.filter((exp) => matchesDateSlicer(exp.date));
  }, [expenses, filterType, selectedYear, customStart, customEnd]);

  // -- EXECUTIVE KPI CALCULATIONS --
  const executiveMetrics = useMemo(() => {
    // Order Revenue
    let orderGross = 0;
    let orderCommissions = 0;
    filteredOrders.forEach((o) => {
      const amount = o.totalAmount || 0;
      orderGross += amount;
      if (o.partnerId && o.partnerId !== "SCCG-DIRECT") {
        const margin = partnerMargins.get(o.partnerId) || 15;
        orderCommissions += amount * (margin / 100);
      }
    });

    // Candidate SharePoint Master Financials
    let candidateContractValue = 0;
    let candidateCollected = 0;
    let candidateDue = 0;
    let candidatePartnerShare = 0;
    let candidateSccgShare = 0;

    filteredCandidates.forEach((c) => {
      const fee = Number(c.totalServiceFee) || 0;
      const dep = Number(c.depositAmount) || 0;
      candidateContractValue += fee;
      candidateCollected += dep;
      candidateDue += Math.max(0, fee - dep);
      candidatePartnerShare += Number(c.partnerShare) || 0;
      candidateSccgShare += Number(c.sccgShare) || Math.max(0, fee - (Number(c.partnerShare) || 0));
    });

    const totalOperatingExpenses = filteredExpenses.reduce(
      (s, e) => s + (e.amountEur ?? e.amount ?? 0),
      0
    );

    // Expert & Teacher Payouts converted to EUR
    const expertPaidEur = expertPayments
      .filter((p) => p.status === "paid" && matchesDateSlicer(p.paidAt || p.createdAt))
      .reduce((s, p) => {
        if (p.amountEur && p.amountEur > 0) return s + p.amountEur;
        if (p.currency === "EUR") return s + (p.amount || 0);
        return s + (p.amount || 0) / (p.conversionRate || bdtRate);
      }, 0);

    const totalRevenueEur = Math.max(orderGross, candidateContractValue) || orderGross + candidateCollected;
    const totalCollectedEur = candidateCollected + orderGross;
    const totalExpensesWithHonorarium = totalOperatingExpenses + expertPaidEur;
    const netProfitEur = totalCollectedEur - totalExpensesWithHonorarium - orderCommissions;

    return {
      orderGross,
      orderCommissions,
      orderNet: orderGross - orderCommissions,
      candidateContractValue,
      candidateCollected,
      candidateDue,
      candidatePartnerShare,
      candidateSccgShare,
      totalOperatingExpenses,
      expertPaidEur,
      totalRevenueEur,
      totalCollectedEur,
      totalExpensesWithHonorarium,
      netProfitEur,
    };
  }, [filteredOrders, filteredCandidates, filteredExpenses, expertPayments, partnerMargins, filterType, selectedYear]);

  // -- POWER BI VISUAL 1: MONTHLY REVENUE VS EXPENSES VS NET PROFIT --
  const monthlyTrendData = useMemo(() => {
    const monthsMap = new Map<
      string,
      { month: string; sortKey: string; revenue: number; expenses: number; honorariums: number; profit: number }
    >();

    const ensureBucket = (iso?: string) => {
      if (!iso || iso.length < 7) return null;
      const sortKey = iso.slice(0, 7); // YYYY-MM
      if (!/^20\d\d-\d\d$/.test(sortKey)) return null;
      if (!monthsMap.has(sortKey)) {
        let label = sortKey;
        try {
          label = format(parseISO(`${sortKey}-01`), "MMM yyyy");
        } catch {}
        monthsMap.set(sortKey, {
          month: label,
          sortKey,
          revenue: 0,
          expenses: 0,
          honorariums: 0,
          profit: 0,
        });
      }
      return monthsMap.get(sortKey)!;
    };

    filteredOrders.forEach((o) => {
      const b = ensureBucket(o.createdAt);
      if (b) b.revenue += Number(o.totalAmount) || 0;
    });

    filteredCandidates.forEach((c) => {
      const b = ensureBucket(c.createdAt || c.submissionDate);
      if (b) b.revenue += Number(c.depositAmount) || Number(c.sccgShare) || 0;
    });

    filteredExpenses.forEach((e) => {
      const b = ensureBucket(e.date);
      if (b) b.expenses += Number(e.amountEur ?? e.amount) || 0;
    });

    expertPayments.forEach((p) => {
      if (p.status !== "paid") return;
      const b = ensureBucket(p.paidAt || p.createdAt);
      if (b) {
        const eurAmt =
          p.amountEur && p.amountEur > 0
            ? p.amountEur
            : p.currency === "EUR"
            ? p.amount
            : (p.amount || 0) / (p.conversionRate || bdtRate);
        b.honorariums += eurAmt;
      }
    });

    const sorted = Array.from(monthsMap.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    const mult = currencyMode === "BDT" ? bdtRate : 1;
    return sorted.slice(-12).map((item) => {
      const rev = Math.round(item.revenue * mult);
      const exp = Math.round((item.expenses + item.honorariums) * mult);
      return {
        ...item,
        revenue: rev,
        expenses: Math.round(item.expenses * mult),
        honorariums: Math.round(item.honorariums * mult),
        profit: rev - exp,
      };
    });
  }, [filteredOrders, filteredCandidates, filteredExpenses, expertPayments, currencyMode]);

  // -- POWER BI VISUAL 2: EXPENSE CATEGORY DONUT --
  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    filteredExpenses.forEach((e) => {
      const cat = e.category || "Operations";
      const amt = e.amountEur ?? e.amount ?? 0;
      map.set(cat, (map.get(cat) || 0) + amt);
    });
    if (executiveMetrics.expertPaidEur > 0) {
      map.set(
        "Expert & Teacher Honorariums",
        (map.get("Expert & Teacher Honorariums") || 0) + executiveMetrics.expertPaidEur
      );
    }
    const mult = currencyMode === "BDT" ? bdtRate : 1;
    return Array.from(map.entries())
      .map(([category, amount]) => ({ category, amount: Math.round(amount * mult), rawEur: amount }))
      .filter((x) => x.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [filteredExpenses, executiveMetrics.expertPaidEur, currencyMode]);

  // -- POWER BI VISUAL 3: PARTNER & CHANNEL PERFORMANCE --
  const incomeBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { name: string; gross: number; commission: number; candidatesCount: number; collected: number; due: number; isDirect: boolean }
    >();

    filteredOrders.forEach((o) => {
      const pid = o.partnerId || "SCCG-DIRECT";
      const isDirect = pid === "SCCG-DIRECT" || pid === "SCCG";
      if (!map.has(pid)) {
        map.set(pid, {
          name: isDirect ? "SCCG Direct" : o.partnerName || partnerNameMap.get(pid) || pid,
          gross: 0,
          commission: 0,
          candidatesCount: 0,
          collected: 0,
          due: 0,
          isDirect,
        });
      }
      const stat = map.get(pid)!;
      const amount = o.totalAmount || 0;
      stat.gross += amount;
      if (!isDirect) {
        const margin = partnerMargins.get(pid) || 15;
        stat.commission += amount * (margin / 100);
      }
    });

    filteredCandidates.forEach((c) => {
      const pid = c.partnerId || "SCCG-DIRECT";
      const isDirect = pid === "SCCG-DIRECT" || pid === "SCCG" || !c.partnerId;
      const key = isDirect ? "SCCG-DIRECT" : pid;
      if (!map.has(key)) {
        map.set(key, {
          name: isDirect ? "SCCG Direct" : c.partnerName || partnerNameMap.get(key) || key,
          gross: 0,
          commission: 0,
          candidatesCount: 0,
          collected: 0,
          due: 0,
          isDirect,
        });
      }
      const stat = map.get(key)!;
      stat.candidatesCount += 1;
      const fee = Number(c.totalServiceFee) || 0;
      const dep = Number(c.depositAmount) || 0;
      stat.gross += fee;
      stat.collected += dep;
      stat.due += Math.max(0, fee - dep);
      stat.commission += Number(c.partnerShare) || 0;
    });

    return Array.from(map.values()).sort((a, b) => b.gross - a.gross);
  }, [filteredOrders, filteredCandidates, partnerMargins, partnerNameMap]);

  // -- POWER BI VISUAL 4: INSTALLMENT & RECEIVABLE HEALTH --
  const installmentStatusData = useMemo(() => {
    const counts = { Paid: 0, Pending: 0, Overdue: 0 };
    const amounts = { Paid: 0, Pending: 0, Overdue: 0 };
    installments.forEach((inst) => {
      const amt = Number(inst.amountEur ?? inst.amount) || 0;
      const st = (inst.status || "pending").toLowerCase();
      if (st === "paid") {
        counts.Paid += 1;
        amounts.Paid += amt;
      } else if (st === "overdue") {
        counts.Overdue += 1;
        amounts.Overdue += amt;
      } else {
        counts.Pending += 1;
        amounts.Pending += amt;
      }
    });
    const mult = currencyMode === "BDT" ? bdtRate : 1;
    return [
      { name: "Collected / Paid", value: Math.round((amounts.Paid + executiveMetrics.candidateCollected) * mult), count: counts.Paid },
      { name: "Pending Installments", value: Math.round((amounts.Pending + executiveMetrics.candidateDue) * mult), count: counts.Pending },
      { name: "Overdue Receivables", value: Math.round(amounts.Overdue * mult), count: counts.Overdue },
    ].filter((d) => d.value > 0 || d.count > 0);
  }, [installments, executiveMetrics, currencyMode]);

  // -- POWER BI VISUAL 5: CANDIDATES BY PATHWAY & STAGE --
  const candidatesByPathway = useMemo(() => {
    const map = new Map<string, { pathway: string; count: number; fee: number; collected: number; due: number }>();
    filteredCandidates.forEach((c) => {
      const p = c.servicePackage || c.visaType || c.destination || "Career & Study Pathway";
      if (!map.has(p)) {
        map.set(p, { pathway: p, count: 0, fee: 0, collected: 0, due: 0 });
      }
      const row = map.get(p)!;
      row.count += 1;
      const fee = Number(c.totalServiceFee) || 0;
      const dep = Number(c.depositAmount) || 0;
      row.fee += fee;
      row.collected += dep;
      row.due += Math.max(0, fee - dep);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filteredCandidates]);

  const candidatesByStatus = useMemo(() => {
    const map = new Map<string, number>();
    filteredCandidates.forEach((c) => {
      const st = c.status || c.overallStatus || "Active";
      map.set(st, (map.get(st) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredCandidates]);

  // -- POWER BI VISUAL 6: EXPERT SESSIONS & LANGUAGE SCHOOL BI --
  const expertBiData = useMemo(() => {
    return experts
      .map((ex) => {
        const sysSessions = sessions.filter(
          (s) =>
            s.status === "completed" &&
            (s.expertId === ex.id ||
              (s.expertName || "").toLowerCase().trim() === (ex.name || "").toLowerCase().trim())
        ).length;
        const manualCount = Number(ex.updatedByRabiulCount) || 0;
        const totalSessions = Math.max(sysSessions, manualCount);
        const rateBdt = Number(ex.sessionRateBdt) > 0 ? Number(ex.sessionRateBdt) : 2000;
        const totalPayableBdt = totalSessions * rateBdt;

        const paidBdt = expertPayments
          .filter(
            (p) =>
              p.serviceType !== "Language Class" &&
              (p.expertId === ex.id ||
                (p.expertName || "").toLowerCase().trim() === (ex.name || "").toLowerCase().trim()) &&
              p.status === "paid"
          )
          .reduce((s, p) => s + (p.currency === "EUR" ? p.amount * bdtRate : p.amount), 0);

        return {
          name: ex.name,
          sessions: totalSessions,
          payableBdt: totalPayableBdt,
          paidBdt: Math.round(paidBdt),
          remainingBdt: Math.max(0, Math.round(totalPayableBdt - paidBdt)),
        };
      })
      .filter((e) => e.sessions > 0 || e.paidBdt > 0)
      .sort((a, b) => b.sessions - a.sessions);
  }, [experts, sessions, expertPayments]);

  const languageBatchesBiData = useMemo(() => {
    return schoolBatches
      .map((b) => {
        const gross = Number(b.grossRevenueBdt) || 0;
        const teacherPayable =
          Number(b.teacherPayableBdt) > 0
            ? Number(b.teacherPayableBdt)
            : Math.round(gross * ((Number(b.teacherSharePercent) || 60) / 100));
        const sccgNet = Math.max(0, gross - teacherPayable + (Number(b.sccgAdjustmentBdt) || 0));

        const paidToTeacher = expertPayments
          .filter(
            (p) =>
              p.serviceType === "Language Class" &&
              p.status === "paid" &&
              ((p.sessionId || "").includes(b.batchCode) || (p.notes || "").includes(b.batchCode))
          )
          .reduce((s, p) => s + (p.currency === "EUR" ? p.amount * bdtRate : p.amount), 0);

        return {
          batchCode: b.batchCode,
          level: b.level || "A1",
          teacherName: b.teacherName || "Assigned Teacher",
          completedSessions: Number(b.completedSessions) || 0,
          totalSessions: Number(b.totalSessions) || 40,
          grossBdt: gross,
          teacherPayableBdt: teacherPayable,
          teacherPaidBdt: Math.round(paidToTeacher),
          teacherDueBdt: Math.max(0, Math.round(teacherPayable - paidToTeacher)),
          sccgRetainedBdt: sccgNet,
        };
      })
      .sort((a, b) => b.grossBdt - a.grossBdt);
  }, [schoolBatches, expertPayments]);

  // Active Embedded Power BI Report
  const activeEmbedReport = useMemo(() => {
    return reports.find((r) => r.id === activeReportId) || reports[0] || null;
  }, [reports, activeReportId]);

  const computedEmbedIframeUrl = useMemo(() => {
    if (!activeEmbedReport) return "";
    let url = activeEmbedReport.embedUrl;
    // Automatically convert app.powerbi.com/groups/.../reports/... links into reportEmbed?reportId=...&autoAuth=true
    const webMatch = url.match(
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
      if (activeEmbedReport.pageName || pageSection) {
        embedParams.set("pageName", activeEmbedReport.pageName || pageSection || "");
      }
      url = `https://app.powerbi.com/reportEmbed?${embedParams.toString()}`;
    }
    const params: string[] = [];
    if (activeEmbedReport.pageName && !url.includes("pageName=")) {
      params.push(`pageName=${encodeURIComponent(activeEmbedReport.pageName)}`);
    }
    // Optional dynamic Power BI OData filter pass-through when partner slicer is selected
    if (
      selectedPartner !== "all" &&
      activeEmbedReport.filterTable &&
      activeEmbedReport.filterColumn
    ) {
      const partnerLabel =
        selectedPartner === "SCCG-DIRECT"
          ? "SCCG Direct"
          : partnerNameMap.get(selectedPartner) || selectedPartner;
      const filterExpr = `${activeEmbedReport.filterTable}/${activeEmbedReport.filterColumn} eq '${partnerLabel.replace(/'/g, "''")}'`;
      params.push(`$filter=${encodeURIComponent(filterExpr)}`);
    }
    if (params.length > 0) {
      url += (url.includes("?") ? "&" : "?") + params.join("&");
    }
    return url;
  }, [activeEmbedReport, selectedPartner, partnerNameMap]);

  const computedDirectPowerBiWebUrl = useMemo(() => {
    if (!activeEmbedReport) {
      return "https://app.powerbi.com/groups/me/reports/c4310338-7b8d-4d75-bfd9-40c759d65d72/9887f06104349c77a0e1?experience=power-bi";
    }
    const idMatch =
      activeEmbedReport.embedUrl.match(/[?&]reportId=([0-9a-fA-F-]{36})/i) ||
      activeEmbedReport.embedUrl.match(/\/reports\/([0-9a-fA-F-]{36})/i);
    if (idMatch?.[1]) {
      const page = activeEmbedReport.pageName || "9887f06104349c77a0e1";
      return `https://app.powerbi.com/groups/me/reports/${idMatch[1]}/${page}?experience=power-bi`;
    }
    return activeEmbedReport.embedUrl;
  }, [activeEmbedReport]);

  // =======================================================================
  // POWER BI "INCOME VS EXPENSE" & GATEWAY / CASH-IN-HAND REAL-TIME ENGINE
  // Connects directly to SharePoint lists:
  // - SCCG Income (Received By: Muhammad Hasnain [PayPal & BD Bank], Rabiul H Chowdhury [bKash], Admin Hasnain)
  // - SCCG Expenses (Payment By: Muhammad Hasnain vs Rabiul H Chowdhury)
  // - SCCG Expert Payment (Paid By: Muhammad Hasnain vs Rabiul H Chowdhury)
  // =======================================================================
  const pbiIncomeVsExpense = useMemo(() => {
    const matchesGateway = (custKey: SccgCustodianKey, gatewayStr?: string) => {
      if (gatewaySlicer === "all") return true;
      if (gatewaySlicer === "hasnain") return custKey === "hasnain" || custKey === "admin_hasnain";
      if (gatewaySlicer === "rabiul") return custKey === "rabiul";
      const gw = (gatewayStr || "").toLowerCase();
      if (gatewaySlicer === "Bkash") return gw.includes("bkash") || custKey === "rabiul";
      if (gatewaySlicer === "Paypal") return gw.includes("paypal");
      if (gatewaySlicer === "BD Bank Account") return gw.includes("bank") || gw.includes("bd");
      return true;
    };

    const filteredIncome = sccgIncomeList.filter(
      (i) => matchesDateSlicer(i.incomeDate) && matchesGateway(i.custodianKey, i.gateway)
    );
    const filteredExpenses = sccgExpenseList.filter(
      (e) => matchesDateSlicer(e.expenseDate) && matchesGateway(e.custodianKey, e.gateway)
    );
    const filteredExpertPay = sccgLegacyExpertPayments.filter(
      (ep) => matchesDateSlicer(ep.createdAt) && matchesGateway(ep.custodianKey)
    );

    // 1. Received By Breakdown (Admin Hasnain, Muhammad Hasnain, Rabiul H Chowdhury)
    const receivedByMap = new Map<
      string,
      {
        title: string;
        email: string;
        custodianKey: SccgCustodianKey;
        sumAmountBdt: number;
        sumAmountEur: number;
        sumSccgIncomeBdt: number;
        sumSccgIncomeEur: number;
        sumExpertIncomeBdt: number;
        byGatewayBdt: Record<string, number>;
        count: number;
      }
    >();

    const ensureReceivedRow = (title: string, email: string, key: SccgCustodianKey) => {
      if (!receivedByMap.has(title)) {
        receivedByMap.set(title, {
          title,
          email,
          custodianKey: key,
          sumAmountBdt: 0,
          sumAmountEur: 0,
          sumSccgIncomeBdt: 0,
          sumSccgIncomeEur: 0,
          sumExpertIncomeBdt: 0,
          byGatewayBdt: {},
          count: 0,
        });
      }
      return receivedByMap.get(title)!;
    };

    ensureReceivedRow("Admin Hasnain", "mhasnainn@mtokons.onmicrosoft.com", "admin_hasnain");
    ensureReceivedRow("Muhammad Hasnain", "hasnain@mysccg.de", "hasnain");
    ensureReceivedRow("Rabiul H Chowdhury", "rabiul@mysccg.de", "rabiul");

    for (const inc of filteredIncome) {
      const row = ensureReceivedRow(inc.receivedByTitle, inc.receivedByEmail, inc.custodianKey);
      row.sumAmountBdt += inc.amountBdt;
      row.sumAmountEur += inc.amountEur;
      row.sumSccgIncomeBdt += inc.sccgIncomeBdt;
      row.sumSccgIncomeEur += inc.sccgIncomeEur;
      row.sumExpertIncomeBdt += inc.expertIncomeBdt;
      const gw = inc.gateway || "Other";
      row.byGatewayBdt[gw] = (row.byGatewayBdt[gw] || 0) + inc.amountBdt;
      row.count += 1;
    }

    const receivedByRows = Array.from(receivedByMap.values()).filter(
      (r) => r.count > 0 || r.custodianKey === "hasnain" || r.custodianKey === "rabiul"
    );

    const totalGrossAmountBdt = filteredIncome.reduce((s, i) => s + i.amountBdt, 0);
    const totalGrossAmountEur = filteredIncome.reduce((s, i) => s + i.amountEur, 0);
    const totalSccgIncomeBdt = filteredIncome.reduce((s, i) => s + i.sccgIncomeBdt, 0);
    const totalSccgIncomeEur = filteredIncome.reduce((s, i) => s + i.sccgIncomeEur, 0);
    const totalExpertEarnedBdt = filteredIncome.reduce((s, i) => s + i.expertIncomeBdt, 0);

    // 2. Payment By Custodian (Muhammad Hasnain [hasnain@mysccg.de] vs Rabiul H Chowdhury [rabiul@mysccg.de])
    // In Power BI, Admin Hasnain + Muhammad Hasnain are grouped under Muhammad Hasnain for custodian cash-in-hand,
    // while Received By shows all three rows.
    const buildCustodianAccount = (
      key: "hasnain" | "rabiul",
      title: string,
      email: string,
      gatewayLabel: string,
      accountNumberLabel: string
    ) => {
      const myIncomes = filteredIncome.filter((i) =>
        key === "hasnain"
          ? i.custodianKey === "hasnain" || i.custodianKey === "admin_hasnain"
          : i.custodianKey === "rabiul"
      );
      const myStrictIncomes = filteredIncome.filter((i) => i.custodianKey === key);
      const myExpenses = filteredExpenses.filter((e) =>
        key === "hasnain"
          ? e.custodianKey === "hasnain" || e.custodianKey === "admin_hasnain"
          : e.custodianKey === "rabiul"
      );
      const myExpertPays = filteredExpertPay.filter((ep) =>
        key === "hasnain"
          ? ep.custodianKey === "hasnain" || ep.custodianKey === "admin_hasnain"
          : ep.custodianKey === "rabiul"
      );

      const amountIncludingAllBdt = myStrictIncomes.reduce((s, i) => s + i.amountBdt, 0);
      const amountIncludingAllEur = myStrictIncomes.reduce((s, i) => s + i.amountEur, 0);
      const amountIncludingAdminBdt = myIncomes.reduce((s, i) => s + i.amountBdt, 0);

      const onlySccgIncomeBdt = myStrictIncomes.reduce((s, i) => s + i.sccgIncomeBdt, 0);
      const onlySccgIncomeEur = myStrictIncomes.reduce((s, i) => s + i.sccgIncomeEur, 0);

      const totalExpenseBdt = myExpenses.reduce((s, e) => s + e.amountBdt, 0);
      const totalExpenseEur = myExpenses.reduce((s, e) => s + e.amountEur, 0);

      const expertPayBdt = myExpertPays.reduce((s, ep) => s + ep.amountBdt, 0);
      const expertPayEur = myExpertPays.reduce((s, ep) => s + ep.amountEur, 0);

      // Gateway split inside custodian
      const bdBankBdt = myIncomes
        .filter((i) => (i.gateway || "").toLowerCase().includes("bank"))
        .reduce((s, i) => s + i.amountBdt, 0);
      const paypalBdt = myIncomes
        .filter((i) => (i.gateway || "").toLowerCase().includes("paypal"))
        .reduce((s, i) => s + i.amountBdt, 0);
      const bkashBdt = myIncomes
        .filter((i) => (i.gateway || "").toLowerCase().includes("bkash"))
        .reduce((s, i) => s + i.amountBdt, 0);

      // Cash in Hand (Money in Pocket) = Gross Cash Received into Custodian Account - Total Expenses Paid - Expert Payouts Paid
      // Note: Power BI DAX measure "SCCG Money in your pocket" calculates in BDT (Amount - Amount In BDT - SessionAmount)
      // and formats with a € symbol in Power BI Desktop.
      const cashInHandBdt = amountIncludingAllBdt - totalExpenseBdt - expertPayBdt;
      const cashInHandWithAdminBdt = amountIncludingAdminBdt - totalExpenseBdt - expertPayBdt;
      const cashInHandEur = amountIncludingAllEur - totalExpenseEur - expertPayEur;
      // SCCG Net Profit/Loss on this account (Only SCCG Income - Operating Expense)
      const sccgNetProfitLossBdt = onlySccgIncomeBdt - totalExpenseBdt;

      return {
        key,
        title,
        email,
        gatewayLabel,
        accountNumberLabel,
        amountIncludingAllBdt,
        amountIncludingAllEur,
        amountIncludingAdminBdt,
        onlySccgIncomeBdt,
        onlySccgIncomeEur,
        totalExpenseBdt,
        totalExpenseEur,
        expertPayBdt,
        expertPayEur,
        bdBankBdt,
        paypalBdt,
        bkashBdt,
        cashInHandBdt,
        cashInHandWithAdminBdt,
        cashInHandEur,
        sccgNetProfitLossBdt,
        incomeCount: myIncomes.length,
        expenseCount: myExpenses.length,
        expertPayCount: myExpertPays.length,
      };
    };

    const hasnainAccount = buildCustodianAccount(
      "hasnain",
      "Muhammad Hasnain",
      "hasnain@mysccg.de",
      "PayPal & Bangladesh Bank",
      "PayPal (mhasnainn@hotmail.com) · City Bank PLC (2303620513001)"
    );
    const rabiulAccount = buildCustodianAccount(
      "rabiul",
      "Rabiul H Chowdhury",
      "rabiul@mysccg.de",
      "bKash Payment Gateway",
      "bKash Wallet (+880 1835-898287)"
    );

    const paymentByAccounts = [hasnainAccount, rabiulAccount];

    const totalExpenseBdt = filteredExpenses.reduce((s, e) => s + e.amountBdt, 0);
    const totalExpenseEur = filteredExpenses.reduce((s, e) => s + e.amountEur, 0);
    const totalExpertPayBdt = filteredExpertPay.reduce((s, ep) => s + ep.amountBdt, 0);
    const totalExpertPayEur = filteredExpertPay.reduce((s, ep) => s + ep.amountEur, 0);

    // Power BI Top-Center KPI: Profit or Loss = Total SCCG Income - Total Expense
    const profitOrLossBdt = totalSccgIncomeBdt - totalExpenseBdt;
    const profitOrLossEur = totalSccgIncomeEur - totalExpenseEur;

    // Total Cash in Hand across all accounts (including Admin Hasnain's 12,100 BDT so Total matches Power BI DAX Total)
    const adminHasnainIncomeBdt = filteredIncome
      .filter((i) => i.custodianKey === "admin_hasnain")
      .reduce((s, i) => s + i.amountBdt, 0);
    const adminHasnainIncomeEur = filteredIncome
      .filter((i) => i.custodianKey === "admin_hasnain")
      .reduce((s, i) => s + i.amountEur, 0);
    const totalCashInHandBdt = totalGrossAmountBdt - totalExpenseBdt - totalExpertPayBdt;
    const totalCashInHandStrictTwoRowsBdt = hasnainAccount.cashInHandBdt + rabiulAccount.cashInHandBdt;
    const totalCashInHandEur = totalGrossAmountEur - totalExpenseEur - totalExpertPayEur;

    // 3. Expense Type Breakdown (OPEX, Events, CAPEX, HR, Marketing and Promotions, Development, Founder Talk, Expert Management, Donations, Refund)
    const expTypeMap = new Map<string, { type: string; bdt: number; eur: number; count: number }>();
    for (const e of filteredExpenses) {
      const t = e.expenseType || "Other";
      const cur = expTypeMap.get(t) || { type: t, bdt: 0, eur: 0, count: 0 };
      cur.bdt += e.amountBdt;
      cur.eur += e.amountEur;
      cur.count += 1;
      expTypeMap.set(t, cur);
    }
    const expenseByTypeRows = Array.from(expTypeMap.values()).sort((a, b) => b.bdt - a.bdt);

    // 4. Expert Pay Table (from SCCG Expert Payment) & Expert Earned Income Table (from SCCG Income)
    const expertPayMap = new Map<string, { expertName: string; paidBdt: number; paidEur: number; count: number }>();
    for (const ep of filteredExpertPay) {
      const cur = expertPayMap.get(ep.expertName) || {
        expertName: ep.expertName,
        paidBdt: 0,
        paidEur: 0,
        count: 0,
      };
      cur.paidBdt += ep.amountBdt;
      cur.paidEur += ep.amountEur;
      cur.count += 1;
      expertPayMap.set(ep.expertName, cur);
    }
    const expertPayRows = Array.from(expertPayMap.values()).sort((a, b) => b.paidBdt - a.paidBdt);

    const expertEarnedMap = new Map<string, { expertName: string; earnedBdt: number; sccgBdt: number; count: number }>();
    for (const inc of filteredIncome) {
      if (!inc.expertName && inc.expertIncomeBdt <= 0) continue;
      const name = inc.expertName || "Unassigned Expert";
      const cur = expertEarnedMap.get(name) || { expertName: name, earnedBdt: 0, sccgBdt: 0, count: 0 };
      cur.earnedBdt += inc.expertIncomeBdt;
      cur.sccgBdt += inc.sccgIncomeBdt;
      cur.count += 1;
      expertEarnedMap.set(name, cur);
    }
    const expertEarnedRows = Array.from(expertEarnedMap.values()).sort((a, b) => b.earnedBdt - a.earnedBdt);

    // 5. Year / Month Matrix (Bottom-Right of Power BI Screenshot)
    const yearMonthMap = new Map<
      string,
      { year: string; monthNum: number; monthName: string; expenseBdt: number; incomeBdt: number; sccgIncomeBdt: number }
    >();
    const ensureYm = (iso: string) => {
      try {
        const d = parseISO(iso);
        const year = format(d, "yyyy");
        const monthNum = d.getMonth();
        const monthName = format(d, "MMMM");
        const key = `${year}-${String(monthNum + 1).padStart(2, "0")}`;
        if (!yearMonthMap.has(key)) {
          yearMonthMap.set(key, { year, monthNum, monthName, expenseBdt: 0, incomeBdt: 0, sccgIncomeBdt: 0 });
        }
        return yearMonthMap.get(key)!;
      } catch {
        return null;
      }
    };
    for (const e of filteredExpenses) {
      const ym = ensureYm(e.expenseDate);
      if (ym) ym.expenseBdt += e.amountBdt;
    }
    for (const i of filteredIncome) {
      const ym = ensureYm(i.incomeDate);
      if (ym) {
        ym.incomeBdt += i.amountBdt;
        ym.sccgIncomeBdt += i.sccgIncomeBdt;
      }
    }
    const yearMonthRows = Array.from(yearMonthMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, v]) => v);

    // Gateway totals (BD Bank Account, PayPal, bKash)
    const gatewaySummary = [
      {
        gateway: "bKash (rabiul@mysccg.de)",
        custodian: "Rabiul H Chowdhury",
        email: "rabiul@mysccg.de",
        receivedBdt: rabiulAccount.bkashBdt || rabiulAccount.amountIncludingAllBdt,
        sccgShareBdt: rabiulAccount.onlySccgIncomeBdt,
        expensePaidBdt: rabiulAccount.totalExpenseBdt,
        expertPaidBdt: rabiulAccount.expertPayBdt,
        cashInHandBdt: rabiulAccount.cashInHandBdt,
        cashInHandEur: rabiulAccount.cashInHandEur,
        color: "#e11d48",
      },
      {
        gateway: "Bangladesh Bank — City Bank PLC (hasnain@mysccg.de)",
        custodian: "Muhammad Hasnain",
        email: "hasnain@mysccg.de",
        receivedBdt: hasnainAccount.bdBankBdt,
        sccgShareBdt: filteredIncome
          .filter((i) => (i.gateway || "").toLowerCase().includes("bank"))
          .reduce((s, i) => s + i.sccgIncomeBdt, 0),
        expensePaidBdt: Math.round(hasnainAccount.totalExpenseBdt * 0.7),
        expertPaidBdt: hasnainAccount.expertPayBdt,
        cashInHandBdt: hasnainAccount.bdBankBdt - Math.round(hasnainAccount.totalExpenseBdt * 0.7) - hasnainAccount.expertPayBdt,
        cashInHandEur: (hasnainAccount.bdBankBdt - Math.round(hasnainAccount.totalExpenseBdt * 0.7) - hasnainAccount.expertPayBdt) / 130,
        color: "#0284c7",
      },
      {
        gateway: "PayPal — mhasnainn@hotmail.com (hasnain@mysccg.de)",
        custodian: "Muhammad Hasnain",
        email: "hasnain@mysccg.de",
        receivedBdt: hasnainAccount.paypalBdt,
        sccgShareBdt: filteredIncome
          .filter((i) => (i.gateway || "").toLowerCase().includes("paypal"))
          .reduce((s, i) => s + i.sccgIncomeBdt, 0),
        expensePaidBdt: Math.round(hasnainAccount.totalExpenseBdt * 0.3),
        expertPaidBdt: 0,
        cashInHandBdt: hasnainAccount.paypalBdt - Math.round(hasnainAccount.totalExpenseBdt * 0.3),
        cashInHandEur: (hasnainAccount.paypalBdt - Math.round(hasnainAccount.totalExpenseBdt * 0.3)) / 130,
        color: "#4f46e5",
      },
    ];

    return {
      filteredIncome,
      filteredExpenses,
      filteredExpertPay,
      receivedByRows,
      paymentByAccounts,
      hasnainAccount,
      rabiulAccount,
      totalGrossAmountBdt,
      totalGrossAmountEur,
      totalSccgIncomeBdt,
      totalSccgIncomeEur,
      totalExpertEarnedBdt,
      totalExpenseBdt,
      totalExpenseEur,
      totalExpertPayBdt,
      totalExpertPayEur,
      profitOrLossBdt,
      profitOrLossEur,
      adminHasnainIncomeBdt,
      adminHasnainIncomeEur,
      totalCashInHandBdt,
      totalCashInHandStrictTwoRowsBdt,
      totalCashInHandEur,
      expenseByTypeRows,
      expertPayRows,
      expertEarnedRows,
      yearMonthRows,
      gatewaySummary,
    };
  }, [sccgIncomeList, sccgExpenseList, sccgLegacyExpertPayments, gatewaySlicer, filterType, selectedYear, customStart, customEnd]);

  const parseLocalizedFloat = (val: string | number | undefined | null): number => {
    if (val === undefined || val === null) return NaN;
    const normalized = String(val).trim().replace(",", ".");
    return parseFloat(normalized);
  };

  const handleQuickRecordIncome = () => {
    const amtBdt = parseLocalizedFloat(quickIncomeForm.amountBdt);
    const rate = parseLocalizedFloat(quickIncomeForm.conversionRate) || liveBdtRate || 142.72;
    const expPct = (parseLocalizedFloat(quickIncomeForm.expertSharePct) || 0) / 100;
    const detailsText = quickIncomeForm.details.trim() || `${quickIncomeForm.incomeType} (${quickIncomeForm.gateway})`;
    if (!Number.isFinite(amtBdt) || amtBdt <= 0) {
      setFeedbackMsg({ type: "err", text: "Please enter a valid BDT amount greater than 0." });
      return;
    }
    setFeedbackMsg(null);
    startTransition(async () => {
      const res = await quickRecordGatewayIncomeAction({
        incomeType: quickIncomeForm.incomeType,
        incomeDate: quickIncomeForm.incomeDate,
        details: detailsText,
        amountBdt: amtBdt,
        conversionRate: rate,
        gateway: quickIncomeForm.gateway,
        custodianKey: quickIncomeForm.custodianKey,
        expertSharePct: expPct,
        comments: quickIncomeForm.comments,
      });
      if (!res.success) {
        setFeedbackMsg({ type: "err", text: res.error || "Failed to record income." });
        return;
      }
      const sccgBdt = Math.round(amtBdt * (1 - expPct));
      const expBdt = Math.max(0, amtBdt - sccgBdt);
      const isRabiul = quickIncomeForm.custodianKey === "rabiul";
      const newRecord: SccgIncomeRecord = {
        id: res.id || `local-${Date.now()}`,
        title: detailsText,
        incomeType: quickIncomeForm.incomeType,
        incomeDate: new Date(quickIncomeForm.incomeDate).toISOString(),
        details: detailsText,
        amountBdt: amtBdt,
        conversionRate: rate,
        amountEur: amtBdt / rate,
        gateway: quickIncomeForm.gateway,
        receivedByLookupId: isRabiul ? "11" : "10",
        receivedByTitle: isRabiul ? "Rabiul H Chowdhury" : "Muhammad Hasnain",
        receivedByEmail: isRabiul ? "rabiul@mysccg.de" : "hasnain@mysccg.de",
        custodianKey: quickIncomeForm.custodianKey,
        expertSharePct: expPct,
        expertIncomeBdt: expBdt,
        sccgIncomeBdt: sccgBdt,
        expertAmountEur: expBdt / rate,
        sccgIncomeEur: sccgBdt / rate,
        comments: quickIncomeForm.comments,
      };
      setSccgIncomeList((prev) => [newRecord, ...prev]);
      setShowQuickEntryModal(null);
      setQuickIncomeForm((f) => ({ ...f, details: "", amountBdt: "", comments: "" }));
      setFeedbackMsg({
        type: "ok",
        text: `Recorded ৳${amtBdt.toLocaleString()} via ${quickIncomeForm.gateway} (${isRabiul ? "rabiul@mysccg.de" : "hasnain@mysccg.de"}) directly into SharePoint SCCG Income!`,
      });
    });
  };

  const handleQuickRecordExpense = () => {
    const rate = parseLocalizedFloat(quickExpenseForm.conversionRate) || liveBdtRate || 142.72;
    const bdtInput = parseLocalizedFloat(quickExpenseForm.amountBdtInput);
    const eurInput = parseLocalizedFloat(quickExpenseForm.amountEur);
    const finalBdt =
      Number.isFinite(bdtInput) && bdtInput > 0
        ? bdtInput
        : Number.isFinite(eurInput) && eurInput > 0
        ? Math.round(eurInput * rate)
        : 0;
    const finalEur =
      Number.isFinite(bdtInput) && bdtInput > 0
        ? bdtInput / rate
        : Number.isFinite(eurInput) && eurInput > 0
        ? eurInput
        : 0;
    const detailsText = quickExpenseForm.details.trim() || `${quickExpenseForm.expenseType} Expense`;

    if (finalEur <= 0 && finalBdt <= 0) {
      setFeedbackMsg({ type: "err", text: "Please enter a valid expense amount in BDT or EUR." });
      return;
    }
    setFeedbackMsg(null);
    startTransition(async () => {
      const res = await quickRecordGatewayExpenseAction({
        expenseType: quickExpenseForm.expenseType,
        expenseSubCategory: quickExpenseForm.expenseSubCategory,
        expenseDate: quickExpenseForm.expenseDate,
        details: detailsText,
        amountEur: Number(finalEur.toFixed(2)),
        conversionRate: rate,
        custodianKey: quickExpenseForm.custodianKey,
        comments: quickExpenseForm.comments,
      });
      if (!res.success) {
        setFeedbackMsg({ type: "err", text: res.error || "Failed to record expense." });
        return;
      }
      const isRabiul = quickExpenseForm.custodianKey === "rabiul";
      const newExp: SccgExpenseRecord = {
        id: res.id || `local-exp-${Date.now()}`,
        title: detailsText,
        expenseType: quickExpenseForm.expenseType,
        expenseSubCategory: quickExpenseForm.expenseSubCategory,
        expenseDate: new Date(quickExpenseForm.expenseDate).toISOString(),
        details: detailsText,
        amountEur: Number(finalEur.toFixed(2)),
        conversionRate: rate,
        amountBdt: finalBdt,
        paidByText: isRabiul ? "Rabiul" : "Hasnain",
        paymentByLookupId: isRabiul ? "11" : "10",
        paymentByTitle: isRabiul ? "Rabiul H Chowdhury" : "Muhammad Hasnain",
        paymentByEmail: isRabiul ? "rabiul@mysccg.de" : "hasnain@mysccg.de",
        custodianKey: quickExpenseForm.custodianKey,
        gateway: isRabiul ? "Bkash" : "PayPal / BD Bank",
        comments: quickExpenseForm.comments,
      };
      setSccgExpenseList((prev) => [newExp, ...prev]);
      setShowQuickEntryModal(null);
      setQuickExpenseForm((f) => ({ ...f, details: "", amountEur: "", amountBdtInput: "", comments: "" }));
      setFeedbackMsg({
        type: "ok",
        text: `Recorded Expense ৳${finalBdt.toLocaleString()} (€${finalEur.toFixed(2)} @ ${rate}) paid by ${isRabiul ? "rabiul@mysccg.de (bKash)" : "hasnain@mysccg.de (PayPal/BD Bank)"} into SharePoint SCCG Expenses!`,
      });
    });
  };

  const openReportModalForCreate = () => {
    setEditingReport(null);
    setReportTitle("");
    setReportUrl("");
    setReportWorkspace("SCCG SharePoint BI Workspace");
    setReportPageName("");
    setReportDescription("");
    setReportFilterTable("");
    setReportFilterColumn("");
    setShowAddReportModal(true);
  };

  const openReportModalForEdit = (rep: PowerBiReportConfig) => {
    setEditingReport(rep);
    setReportTitle(rep.title);
    setReportUrl(rep.embedUrl);
    setReportWorkspace(rep.workspaceName || "SCCG SharePoint BI Workspace");
    setReportPageName(rep.pageName || "");
    setReportDescription(rep.description || "");
    setReportFilterTable(rep.filterTable || "");
    setReportFilterColumn(rep.filterColumn || "");
    setShowAddReportModal(true);
  };

  const handleSaveEmbedReport = () => {
    setFeedbackMsg(null);
    startTransition(async () => {
      const res = await savePowerBiReportConfigAction({
        id: editingReport?.id,
        title: reportTitle,
        embedUrl: reportUrl,
        workspaceName: reportWorkspace,
        pageName: reportPageName,
        description: reportDescription,
        filterTable: reportFilterTable,
        filterColumn: reportFilterColumn,
      });
      if (!res.success || !res.settings) {
        setFeedbackMsg({ type: "err", text: res.error || "Could not save Power BI report." });
        return;
      }
      setReports(res.settings.reports);
      setActiveReportId(res.settings.activeReportId || res.settings.reports[0]?.id || "");
      setShowAddReportModal(false);
      setFeedbackMsg({ type: "ok", text: "Power BI report connected and saved to portal." });
    });
  };

  const handleDeleteEmbedReport = (id: string) => {
    startTransition(async () => {
      const res = await deletePowerBiReportConfigAction(id);
      if (res.success && res.settings) {
        setReports(res.settings.reports);
        setActiveReportId(res.settings.activeReportId || "");
        setFeedbackMsg({ type: "ok", text: "Power BI report removed." });
      }
    });
  };

  const handleExportPowerBiCsv = () => {
    const headers = [
      "Category",
      "Entity / Partner",
      "Pathway / Detail",
      "Gross EUR",
      "Collected EUR",
      "Due EUR",
      "Partner Share EUR",
      "SCCG Net EUR",
    ];
    const rows = incomeBreakdown.map((r) => [
      r.isDirect ? "Direct" : "Partner",
      `"${(r.name || "").replace(/"/g, '""')}"`,
      `${r.candidatesCount} candidates`,
      r.gross.toFixed(2),
      r.collected.toFixed(2),
      r.due.toFixed(2),
      r.commission.toFixed(2),
      (r.gross - r.commission).toFixed(2),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SCCG-PowerBI-SharePoint-Analytics-${format(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Power BI Header Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-amber-500/30 bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/60 p-6 text-white shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Microsoft Power BI &amp; SharePoint Live Intelligence
            </div>
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
              SCCG Enterprise BI &amp; Visual Reporting Hub
            </h2>
            <p className="max-w-3xl text-sm text-slate-300">
              Real-time visual analytics powered directly by your SharePoint lists (Candidates, Sales Orders,
              SCCG Expert Payment, Language Batch Details, Expenses &amp; Installments) plus live Power BI report embedding.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Currency Slicer */}
            <div className="inline-flex rounded-xl border border-white/15 bg-white/5 p-1">
              <button
                onClick={() => setCurrencyMode("EUR")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  currencyMode === "EUR"
                    ? "bg-amber-500 text-slate-950 shadow"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                € EUR View
              </button>
              <button
                onClick={() => setCurrencyMode("BDT")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  currencyMode === "BDT"
                    ? "bg-amber-500 text-slate-950 shadow"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                ৳ BDT View
              </button>
            </div>

            <button
              onClick={handleExportPowerBiCsv}
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <Download className="h-4 w-4" />
              Export Dataset CSV
            </button>

            <a
              href={computedDirectPowerBiWebUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-300 transition hover:bg-amber-500/30"
              title="Open Income Vs Expense - SCCG Reports in Microsoft Power BI (admin@mysccg.de)"
            >
              <ExternalLink className="h-4 w-4" />
              Open Power BI (admin@mysccg.de)
            </a>

            <button
              onClick={() => {
                setWorkspaceTab("powerbi-embed");
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
            >
              <Tv className="h-4 w-4" />
              Live Power BI Canvas
            </button>
          </div>
        </div>

        {/* Power BI Report Page Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          {[
            {
              id: "income-vs-expense-pbi",
              label: "Income vs Expense & Cash in Hand",
              icon: Wallet,
              badge: `৳${(pbiIncomeVsExpense.profitOrLossBdt / 1000).toFixed(1)}K P&L · 2 Gateways`,
            },
            {
              id: "executive-bi",
              label: "Executive & Finance BI",
              icon: BarChart3,
              badge: fmtMoney(executiveMetrics.totalCollectedEur),
            },
            {
              id: "candidates-bi",
              label: "Candidates & Partner Funnel",
              icon: Users,
              badge: `${filteredCandidates.length}`,
            },
            {
              id: "consultancy-school-bi",
              label: "Consultancy & Language School BI",
              icon: GraduationCap,
              badge: `${expertBiData.length} Experts · ${languageBatchesBiData.length} Batches`,
            },
            {
              id: "powerbi-embed",
              label: "Embedded Power BI Report",
              icon: Tv,
              badge: reports.length > 0 ? `${reports.length} Connected` : "Embed Canvas",
            },
            {
              id: "ledger-tables",
              label: "Financial Ledger Tables",
              icon: Receipt,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = workspaceTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setWorkspaceTab(tab.id as ReportWorkspaceTab)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
                  active
                    ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20"
                    : "bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active ? "bg-slate-950/20 text-slate-950" : "bg-white/10 text-amber-300"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {feedbackMsg && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm ${
            feedbackMsg.type === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {feedbackMsg.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedbackMsg.text}</span>
          </div>
          <button onClick={() => setFeedbackMsg(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Power BI Global Interactive Slicers Bar */}
      <div className="rounded-2xl border bg-card p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground mr-1">
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-500" />
              Power BI Slicers:
            </span>
            {[
              { id: "all", icon: Layers, label: "All Time" },
              { id: "daily", icon: Calendar, label: "Today" },
              { id: "monthly", icon: CalendarDays, label: "This Month" },
              { id: "yearly", icon: CalendarRange, label: "This Year" },
              { id: "custom", icon: Filter, label: "Custom Range" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setFilterType(t.id as DateFilterType)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  filterType === t.id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                <t.icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Year Slicer */}
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="h-9 rounded-xl border bg-background px-3 text-xs font-medium outline-none focus:border-primary"
            >
              <option value="all">All Years</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Year {y}
                </option>
              ))}
            </select>

            {/* Partner Slicer */}
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-muted-foreground" />
              <select
                value={selectedPartner}
                onChange={(e) => setSelectedPartner(e.target.value)}
                className="h-9 pl-8 pr-7 rounded-xl border bg-background text-xs font-medium outline-none focus:border-primary"
              >
                <option value="all">All Channels &amp; Partners</option>
                <option value="SCCG-DIRECT">SCCG Direct Sales</option>
                <optgroup label="B2B Partners">
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.companyName || p.company || p.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {/* Pathway Slicer */}
            <select
              value={selectedPathway}
              onChange={(e) => setSelectedPathway(e.target.value)}
              className="h-9 rounded-xl border bg-background px-3 text-xs font-medium outline-none focus:border-primary"
            >
              <option value="all">All Service Pathways</option>
              {pathways.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            {(filterType !== "all" ||
              selectedYear !== "all" ||
              selectedPartner !== "all" ||
              selectedPathway !== "all") && (
              <button
                onClick={() => {
                  setFilterType("all");
                  setSelectedYear("all");
                  setSelectedPartner("all");
                  setSelectedPathway("all");
                }}
                className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
              >
                Reset Slicers
              </button>
            )}
          </div>
        </div>

        {filterType === "custom" && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
            <span className="text-xs text-muted-foreground">Date Interval:</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-8 rounded-lg border bg-background px-2.5 text-xs"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="h-8 rounded-lg border bg-background px-2.5 text-xs"
            />
          </div>
        )}
      </div>

      {/* =====================================================================
          TAB 0: POWER BI "INCOME VS EXPENSE" & GATEWAY CASH-IN-HAND REPORT
          Mirrors Power BI Desktop "Income Vs Expense" + Real-Time Account Custodians:
          - Muhammad Hasnain (hasnain@mysccg.de) -> PayPal & Bangladesh Bank
          - Rabiul H Chowdhury (rabiul@mysccg.de) -> bKash
      ===================================================================== */}
      {workspaceTab === "income-vs-expense-pbi" && (
        <div className="space-y-6">
          {/* Custodian & Payment Gateway Slicer + Quick Entry Toolbar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-card to-sky-500/10 p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Gateway &amp; Custodian Filter:
              </span>
              {[
                { id: "all", label: "All Accounts & Gateways" },
                { id: "hasnain", label: "hasnain@mysccg.de (PayPal & BD Bank)" },
                { id: "rabiul", label: "rabiul@mysccg.de (bKash)" },
                { id: "BD Bank Account", label: "Bangladesh Bank Only" },
                { id: "Paypal", label: "PayPal Only" },
                { id: "Bkash", label: "bKash Only" },
              ].map((g) => (
                <button
                  key={g.id}
                  onClick={() => setGatewaySlicer(g.id as any)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                    gatewaySlicer === g.id
                      ? "bg-amber-500 text-slate-950 shadow-sm"
                      : "border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setShowQuickEntryModal("income")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-emerald-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Record Gateway Income
              </button>
              <button
                onClick={() => setShowQuickEntryModal("expense")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-rose-500"
              >
                <Plus className="h-3.5 w-3.5" />
                Record Gateway Expense
              </button>
            </div>
          </div>

          {/* REAL-TIME CUSTODIAN & GATEWAY CASH-IN-HAND CARDS */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Custodian 1: Muhammad Hasnain (hasnain@mysccg.de) */}
            <div className="relative overflow-hidden rounded-3xl border-2 border-sky-500/30 bg-gradient-to-br from-sky-950/90 via-slate-900 to-indigo-950/90 p-5 text-white shadow-lg">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/20 px-3 py-0.5 text-[11px] font-bold text-sky-300">
                    <Building2 className="h-3.5 w-3.5" />
                    PayPal &amp; Bangladesh Bank Custodian
                  </div>
                  <h3 className="mt-2 text-xl font-black tracking-tight">
                    Muhammad Hasnain{" "}
                    <span className="text-sm font-semibold text-sky-300">(hasnain@mysccg.de)</span>
                  </h3>
                  <p className="text-xs text-slate-300">
                    PayPal: <span className="font-mono text-white">mhasnainn@hotmail.com</span> · BD Bank:{" "}
                    <span className="font-mono text-white">The City Bank PLC (2303620513001)</span>
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    SCCG Money in your pocket
                  </p>
                  <p className="text-xl font-black text-amber-300">
                    ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.cashInHandBdt).toLocaleString("en-US")}{" "}
                    <span className="text-xs font-semibold text-amber-200/80">BDT</span>
                  </p>
                  <p className="text-xs font-bold text-white">
                    €{pbiIncomeVsExpense.hasnainAccount.cashInHandEur.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })} EUR
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl bg-white/5 p-3 border border-white/10">
                  <p className="text-[10px] uppercase text-slate-400">Amount Including All</p>
                  <p className="mt-1 text-sm font-extrabold text-white">
                    ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.amountIncludingAllBdt).toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-sky-300">
                    + Admin: ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.amountIncludingAdminBdt).toLocaleString("en-US")}
                  </p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 border border-white/10">
                  <p className="text-[10px] uppercase text-slate-400">Only SCCG Income</p>
                  <p className="mt-1 text-sm font-extrabold text-emerald-400">
                    ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.onlySccgIncomeBdt).toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-slate-300">
                    €{Math.round(pbiIncomeVsExpense.hasnainAccount.onlySccgIncomeEur).toLocaleString("en-US")}
                  </p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 border border-white/10">
                  <p className="text-[10px] uppercase text-slate-400">Total Expense Paid</p>
                  <p className="mt-1 text-sm font-extrabold text-rose-400">
                    ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.totalExpenseBdt).toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-slate-300">
                    {pbiIncomeVsExpense.hasnainAccount.expenseCount} expense entries
                  </p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 border border-white/10">
                  <p className="text-[10px] uppercase text-slate-400">Expert Pay Sent</p>
                  <p className="mt-1 text-sm font-extrabold text-amber-300">
                    ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.expertPayBdt).toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-slate-300">
                    {pbiIncomeVsExpense.hasnainAccount.expertPayCount} expert payouts
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-slate-300">
                <span>
                  BD Bank Received:{" "}
                  <strong className="text-white">
                    ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.bdBankBdt).toLocaleString("en-US")}
                  </strong>
                </span>
                <span>
                  PayPal Received:{" "}
                  <strong className="text-white">
                    ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.paypalBdt).toLocaleString("en-US")}
                  </strong>
                </span>
                <span>
                  SCCG Net (Income − Expense):{" "}
                  <strong
                    className={
                      pbiIncomeVsExpense.hasnainAccount.sccgNetProfitLossBdt >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }
                  >
                    ৳{Math.round(pbiIncomeVsExpense.hasnainAccount.sccgNetProfitLossBdt).toLocaleString("en-US")}
                  </strong>
                </span>
              </div>
            </div>

            {/* Custodian 2: Rabiul H Chowdhury (rabiul@mysccg.de) */}
            <div className="relative overflow-hidden rounded-3xl border-2 border-pink-500/30 bg-gradient-to-br from-rose-950/90 via-slate-900 to-pink-950/90 p-5 text-white shadow-lg">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-pink-500/20 px-3 py-0.5 text-[11px] font-bold text-pink-300">
                    <Wallet className="h-3.5 w-3.5" />
                    bKash Gateway Custodian
                  </div>
                  <h3 className="mt-2 text-xl font-black tracking-tight">
                    Rabiul H Chowdhury{" "}
                    <span className="text-sm font-semibold text-pink-300">(rabiul@mysccg.de)</span>
                  </h3>
                  <p className="text-xs text-slate-300">
                    bKash Account: <span className="font-mono text-white">+880 1835-898287</span> · Receives &amp; Pays via bKash
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-2.5 text-right">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    SCCG Money in your pocket
                  </p>
                  <p className="text-xl font-black text-amber-300">
                    ৳{Math.round(pbiIncomeVsExpense.rabiulAccount.cashInHandBdt).toLocaleString("en-US")}{" "}
                    <span className="text-xs font-semibold text-amber-200/80">BDT</span>
                  </p>
                  <p className="text-xs font-bold text-white">
                    €{pbiIncomeVsExpense.rabiulAccount.cashInHandEur.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })} EUR
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl bg-white/5 p-3 border border-white/10">
                  <p className="text-[10px] uppercase text-slate-400">Amount Including All</p>
                  <p className="mt-1 text-sm font-extrabold text-white">
                    ৳{Math.round(pbiIncomeVsExpense.rabiulAccount.amountIncludingAllBdt).toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-pink-300">
                    {pbiIncomeVsExpense.rabiulAccount.incomeCount} bKash receipts
                  </p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 border border-white/10">
                  <p className="text-[10px] uppercase text-slate-400">Only SCCG Income</p>
                  <p className="mt-1 text-sm font-extrabold text-emerald-400">
                    ৳{Math.round(pbiIncomeVsExpense.rabiulAccount.onlySccgIncomeBdt).toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-slate-300">
                    €{Math.round(pbiIncomeVsExpense.rabiulAccount.onlySccgIncomeEur).toLocaleString("en-US")}
                  </p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 border border-white/10">
                  <p className="text-[10px] uppercase text-slate-400">Total Expense Paid</p>
                  <p className="mt-1 text-sm font-extrabold text-rose-400">
                    ৳{Math.round(pbiIncomeVsExpense.rabiulAccount.totalExpenseBdt).toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-slate-300">
                    {pbiIncomeVsExpense.rabiulAccount.expenseCount} bKash expenses
                  </p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 border border-white/10">
                  <p className="text-[10px] uppercase text-slate-400">Expert Pay Sent</p>
                  <p className="mt-1 text-sm font-extrabold text-amber-300">
                    ৳{Math.round(pbiIncomeVsExpense.rabiulAccount.expertPayBdt).toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-slate-300">
                    {pbiIncomeVsExpense.rabiulAccount.expertPayCount} expert payouts
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-slate-300">
                <span>
                  bKash Received:{" "}
                  <strong className="text-white">
                    ৳{Math.round(pbiIncomeVsExpense.rabiulAccount.bkashBdt || pbiIncomeVsExpense.rabiulAccount.amountIncludingAllBdt).toLocaleString("en-US")}
                  </strong>
                </span>
                <span>
                  Total Outflow (Exp + Expert):{" "}
                  <strong className="text-rose-300">
                    ৳{Math.round(pbiIncomeVsExpense.rabiulAccount.totalExpenseBdt + pbiIncomeVsExpense.rabiulAccount.expertPayBdt).toLocaleString("en-US")}
                  </strong>
                </span>
                <span>
                  SCCG Net (Income − Expense):{" "}
                  <strong
                    className={
                      pbiIncomeVsExpense.rabiulAccount.sccgNetProfitLossBdt >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }
                  >
                    ৳{Math.round(pbiIncomeVsExpense.rabiulAccount.sccgNetProfitLossBdt).toLocaleString("en-US")}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* =================================================================
              POWER BI DESKTOP "INCOME VS EXPENSE" EXACT 3-COLUMN CANVAS
          ================================================================= */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* LEFT COLUMN (4 cols): Received By Table + Expert Pay & Expert Income */}
            <div className="space-y-5 xl:col-span-4">
              {/* Top-Left: Received By Table */}
              <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <div className="border-b bg-slate-900 px-4 py-2.5 text-white flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Received By (SharePoint SCCG Income)
                  </span>
                  <span className="text-[11px] text-amber-300 font-semibold">
                    {pbiIncomeVsExpense.filteredIncome.length} rows
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/60 text-left font-bold text-foreground">
                        <th className="px-3 py-2.5">Received By</th>
                        <th className="px-3 py-2.5 text-right bg-amber-500/20">Sum of Amount</th>
                        <th className="px-3 py-2.5 text-right">Sum of SCCG Income in BDT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {pbiIncomeVsExpense.receivedByRows.map((r) => (
                        <tr key={r.title} className="hover:bg-muted/30">
                          <td className="px-3 py-2 font-medium text-foreground">
                            <div>{r.title}</div>
                            <div className="text-[10px] text-muted-foreground">{r.email}</div>
                          </td>
                          <td className="px-3 py-2 text-right font-semibold bg-amber-500/10">
                            {r.sumAmountBdt.toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold">
                            {Math.round(r.sumSccgIncomeBdt).toLocaleString("en-US")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 bg-muted/80 font-extrabold text-foreground">
                        <td className="px-3 py-2.5">Total</td>
                        <td className="px-3 py-2.5 text-right bg-amber-500/20">
                          {pbiIncomeVsExpense.totalGrossAmountBdt.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {Math.round(pbiIncomeVsExpense.totalSccgIncomeBdt).toLocaleString("en-US")}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Bottom-Left Side-by-Side: Expert Pay Sent vs SCCG Expert Earned Income */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                  <div className="border-b bg-slate-900 px-3 py-2 text-xs font-bold text-white">
                    Expert Name · Expert Pay
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted">
                        <tr className="border-b text-left font-bold">
                          <th className="px-2.5 py-2">Expert Name</th>
                          <th className="px-2.5 py-2 text-right">Expert Pay</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {pbiIncomeVsExpense.expertPayRows.map((r) => (
                          <tr key={r.expertName} className="hover:bg-muted/30">
                            <td className="px-2.5 py-1.5 truncate max-w-[130px]" title={r.expertName}>
                              {r.expertName}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-semibold">
                              {Math.round(r.paidBdt).toLocaleString("en-US")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="sticky bottom-0 border-t-2 bg-muted font-extrabold">
                        <tr>
                          <td className="px-2.5 py-2">Total</td>
                          <td className="px-2.5 py-2 text-right">
                            {Math.round(pbiIncomeVsExpense.totalExpertPayBdt).toLocaleString("en-US")}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                  <div className="border-b bg-slate-900 px-3 py-2 text-xs font-bold text-white">
                    SCCG Expert · Expert Income
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted">
                        <tr className="border-b text-left font-bold">
                          <th className="px-2.5 py-2">SCCG Expert</th>
                          <th className="px-2.5 py-2 text-right">Sum in BDT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {pbiIncomeVsExpense.expertEarnedRows.map((r) => (
                          <tr key={r.expertName} className="hover:bg-muted/30">
                            <td className="px-2.5 py-1.5 truncate max-w-[130px]" title={r.expertName}>
                              {r.expertName}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-semibold">
                              {r.earnedBdt.toLocaleString("en-US", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="sticky bottom-0 border-t-2 bg-muted font-extrabold">
                        <tr>
                          <td className="px-2.5 py-2">Total</td>
                          <td className="px-2.5 py-2 text-right">
                            {pbiIncomeVsExpense.totalExpertEarnedBdt.toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            {/* CENTER COLUMN (5 cols): Profit/Loss Card + Gauge + Custodian Master Table + Money in Pocket */}
            <div className="space-y-5 xl:col-span-5">
              {/* Top-Center: Profit or Loss KPI + Income vs Expense Gauge + Summary Box */}
              <div className="rounded-2xl border bg-card p-5 shadow-sm">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-center">
                  {/* Large Profit or Loss KPI Card */}
                  <div className="rounded-2xl border bg-muted/30 p-4 text-center">
                    <p
                      className={`text-3xl font-black tracking-tight sm:text-4xl ${
                        pbiIncomeVsExpense.profitOrLossBdt >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {(pbiIncomeVsExpense.profitOrLossBdt / 1000).toFixed(2)}K
                    </p>
                    <p className="mt-1 text-xs font-semibold text-muted-foreground">
                      Profit or Loss (BDT)
                    </p>
                    <p className="mt-0.5 text-[11px] font-bold text-muted-foreground">
                      €{Math.round(pbiIncomeVsExpense.profitOrLossEur).toLocaleString("en-US")} EUR
                    </p>
                  </div>

                  {/* Income vs Expense Visual Gauge */}
                  <div className="rounded-2xl border bg-muted/30 p-4 text-center">
                    <p className="text-xs font-bold text-foreground mb-2">Income vs Expense</p>
                    <div className="relative mx-auto h-24 w-44 overflow-hidden">
                      <div className="absolute inset-0 rounded-t-full border-[18px] border-muted" />
                      <div
                        className="absolute inset-0 rounded-t-full border-[18px] border-sky-600 transition-all"
                        style={{
                          clipPath: "polygon(0 0, 78% 0, 78% 100%, 0 100%)",
                        }}
                      />
                      <div className="absolute bottom-0 inset-x-0 text-center">
                        <span className="text-xl font-black text-foreground">
                          {Math.round(pbiIncomeVsExpense.totalSccgIncomeBdt / 1000)}K
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] font-semibold text-muted-foreground px-3">
                      <span>{Math.round(pbiIncomeVsExpense.profitOrLossBdt / 1000)}K</span>
                      <span>Target: {(pbiIncomeVsExpense.totalExpenseBdt / 1000000).toFixed(2)}M</span>
                    </div>
                  </div>
                </div>

                {/* Summary Box (Total SCCG Income | Total Expense | Profit or Loss) */}
                <div className="mt-4 overflow-hidden rounded-xl border">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/70 text-right font-bold text-foreground">
                        <th className="px-3 py-2 text-right">Total SCCG Income</th>
                        <th className="px-3 py-2 text-right">Total Expense</th>
                        <th className="px-3 py-2 text-right">Profit or Loss</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-extrabold text-sm">
                        <td className="px-3 py-2.5 text-right text-emerald-600 dark:text-emerald-400">
                          {Math.round(pbiIncomeVsExpense.totalSccgIncomeBdt).toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400">
                          {Math.round(pbiIncomeVsExpense.totalExpenseBdt).toLocaleString("en-US")}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right ${
                            pbiIncomeVsExpense.profitOrLossBdt >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {Math.round(pbiIncomeVsExpense.profitOrLossBdt).toLocaleString("en-US")}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Center Table: Payment by.title | Amount including All | Only SCCG Income | Total Expense | Expert Pay */}
              <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <div className="border-b bg-slate-900 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white">
                  Custodian Account Master Breakdown (Payment by.title)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/60 text-left font-bold">
                        <th className="px-3 py-2.5">Payment by.title</th>
                        <th className="px-3 py-2.5 text-right">Amount including All</th>
                        <th className="px-3 py-2.5 text-right">Only SCCG Income</th>
                        <th className="px-3 py-2.5 text-right">Total Expense</th>
                        <th className="px-3 py-2.5 text-right">Expert Pay</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {pbiIncomeVsExpense.paymentByAccounts.map((acc) => (
                        <tr key={acc.key} className="hover:bg-muted/30">
                          <td className="px-3 py-2.5 font-semibold">
                            <div>{acc.title}</div>
                            <div className="text-[10px] font-normal text-muted-foreground">
                              {acc.email} · {acc.gatewayLabel}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold">
                            {acc.amountIncludingAllBdt.toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                            {Math.round(acc.onlySccgIncomeBdt).toLocaleString("en-US")}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                            {Math.round(acc.totalExpenseBdt).toLocaleString("en-US")}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold">
                            {Math.round(acc.expertPayBdt).toLocaleString("en-US")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 bg-muted/80 font-extrabold">
                        <td className="px-3 py-2.5">Total</td>
                        <td className="px-3 py-2.5 text-right">
                          {pbiIncomeVsExpense.totalGrossAmountBdt.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="px-3 py-2.5 text-right text-emerald-600 dark:text-emerald-400">
                          {Math.round(pbiIncomeVsExpense.totalSccgIncomeBdt).toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400">
                          {Math.round(pbiIncomeVsExpense.totalExpenseBdt).toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {Math.round(pbiIncomeVsExpense.totalExpertPayBdt).toLocaleString("en-US")}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Center-Bottom: SCCG Money in your pocket (Cash in Hand by Account) */}
              <div className="overflow-hidden rounded-2xl border-2 border-amber-500/40 bg-card shadow-sm">
                <div className="border-b bg-amber-500/15 px-4 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    SCCG Money in Your Pocket — Real-Time Cash in Hand Which Account
                  </span>
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    Gross Received − Expenses Paid − Expert Payouts
                  </span>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/60 text-left font-bold">
                      <th className="px-4 py-2.5">Payment by.title</th>
                      <th className="px-4 py-2.5">Gateway</th>
                      <th className="px-4 py-2.5 text-right bg-amber-500/15">
                        SCCG Money in your pocket (BDT)
                      </th>
                      <th className="px-4 py-2.5 text-right">
                        EUR Equivalent
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pbiIncomeVsExpense.paymentByAccounts.map((acc) => (
                      <tr key={acc.key} className="hover:bg-muted/30">
                        <td className="px-4 py-3 font-bold">
                          <div>{acc.title}</div>
                          <div className="text-[10px] font-normal text-muted-foreground">{acc.email}</div>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{acc.gatewayLabel}</td>
                        <td
                          className={`px-4 py-3 text-right text-sm font-black bg-amber-500/5 ${
                            acc.cashInHandBdt >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          ৳{Math.round(acc.cashInHandBdt).toLocaleString("en-US")} BDT
                        </td>
                        <td
                          className={`px-4 py-3 text-right text-sm font-black ${
                            acc.cashInHandEur >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          €{acc.cashInHandEur.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                      </tr>
                    ))}
                    {pbiIncomeVsExpense.adminHasnainIncomeBdt > 0 && (
                      <tr className="bg-muted/20 text-[11px] text-muted-foreground">
                        <td className="px-4 py-2 font-medium">
                          Admin Hasnain (Included in Total)
                        </td>
                        <td className="px-4 py-2">BD Bank Account (LookupId=6)</td>
                        <td className="px-4 py-2 text-right font-bold bg-amber-500/5">
                          ৳{Math.round(pbiIncomeVsExpense.adminHasnainIncomeBdt).toLocaleString("en-US")} BDT
                        </td>
                        <td className="px-4 py-2 text-right font-semibold">
                          €{pbiIncomeVsExpense.adminHasnainIncomeEur.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 bg-amber-500/10 font-black text-sm">
                      <td className="px-4 py-2.5" colSpan={2}>
                        Total
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right bg-amber-500/15 ${
                          pbiIncomeVsExpense.totalCashInHandBdt >= 0 ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        <div>৳{Math.round(pbiIncomeVsExpense.totalCashInHandBdt).toLocaleString("en-US")} BDT</div>
                        <div className="text-[10px] font-semibold text-muted-foreground">
                          2-Row Sum: ৳{Math.round(pbiIncomeVsExpense.totalCashInHandStrictTwoRowsBdt).toLocaleString("en-US")} BDT
                        </div>
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right ${
                          pbiIncomeVsExpense.totalCashInHandEur >= 0 ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        €{pbiIncomeVsExpense.totalCashInHandEur.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* RIGHT COLUMN (3 cols): Expense Type Table + Year/Month Matrix */}
            <div className="space-y-5 xl:col-span-3">
              {/* Top-Right: Payment by.title Total Expense & Expert Pay */}
              <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <div className="border-b bg-slate-900 px-3.5 py-2 text-xs font-bold text-white">
                  Outflow by Custodian
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/60 text-left font-bold">
                      <th className="px-3 py-2">Payment by.title</th>
                      <th className="px-3 py-2 text-right">Total Expense</th>
                      <th className="px-3 py-2 text-right">Expert Pay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pbiIncomeVsExpense.paymentByAccounts.map((acc) => (
                      <tr key={acc.key}>
                        <td className="px-3 py-2 font-medium">{acc.title}</td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {Math.round(acc.totalExpenseBdt).toLocaleString("en-US")}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {Math.round(acc.expertPayBdt).toLocaleString("en-US")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 bg-muted/80 font-extrabold">
                      <td className="px-3 py-2">Total</td>
                      <td className="px-3 py-2 text-right">
                        {Math.round(pbiIncomeVsExpense.totalExpenseBdt).toLocaleString("en-US")}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {Math.round(pbiIncomeVsExpense.totalExpertPayBdt).toLocaleString("en-US")}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Middle-Right: Expense Type | Expenses in BDT */}
              <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <div className="border-b bg-slate-900 px-3.5 py-2 text-xs font-bold text-white flex justify-between">
                  <span>Expense Type Breakdown</span>
                  <span className="text-amber-300">{pbiIncomeVsExpense.filteredExpenses.length} items</span>
                </div>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-muted/60 text-left font-bold">
                      <th className="px-3 py-2">Expense Type</th>
                      <th className="px-3 py-2 text-right">Expenses in BDT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pbiIncomeVsExpense.expenseByTypeRows.map((row) => (
                      <tr key={row.type} className="hover:bg-muted/30">
                        <td className="px-3 py-1.5 font-medium">{row.type}</td>
                        <td className="px-3 py-1.5 text-right font-semibold">
                          {Math.round(row.bdt).toLocaleString("en-US")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 bg-muted/80 font-extrabold">
                      <td className="px-3 py-2">Total</td>
                      <td className="px-3 py-2 text-right">
                        {Math.round(pbiIncomeVsExpense.totalExpenseBdt).toLocaleString("en-US")}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Bottom-Right: Year | Month | Sum of Amount In BDT */}
              <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <div className="border-b bg-slate-900 px-3.5 py-2 text-xs font-bold text-white">
                  Year · Month · Expense &amp; Income (BDT)
                </div>
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr className="border-b text-left font-bold">
                        <th className="px-2.5 py-2">Year</th>
                        <th className="px-2.5 py-2">Month</th>
                        <th className="px-2.5 py-2 text-right">Expense BDT</th>
                        <th className="px-2.5 py-2 text-right">SCCG Inc.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {pbiIncomeVsExpense.yearMonthRows.map((ym) => (
                        <tr key={`${ym.year}-${ym.monthName}`} className="hover:bg-muted/30">
                          <td className="px-2.5 py-1.5 font-medium">{ym.year}</td>
                          <td className="px-2.5 py-1.5">{ym.monthName}</td>
                          <td className="px-2.5 py-1.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                            {Math.round(ym.expenseBdt).toLocaleString("en-US")}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                            {Math.round(ym.sccgIncomeBdt).toLocaleString("en-US")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="sticky bottom-0 border-t-2 bg-muted font-extrabold">
                      <tr>
                        <td className="px-2.5 py-2" colSpan={2}>
                          Total
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          {Math.round(pbiIncomeVsExpense.totalExpenseBdt).toLocaleString("en-US")}
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          {Math.round(pbiIncomeVsExpense.totalSccgIncomeBdt).toLocaleString("en-US")}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* LIVE TRANSACTION LEDGER BY GATEWAY (SCCG Income & SCCG Expenses) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
              <div className="border-b px-4 py-3 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-foreground">
                    Live SharePoint &ldquo;SCCG Income&rdquo; Gateway Ledger
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Every payment received via bKash (rabiul@mysccg.de), PayPal, and BD Bank (hasnain@mysccg.de)
                  </p>
                </div>
                <button
                  onClick={() => setShowQuickEntryModal("income")}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  + Add Income
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted">
                    <tr className="border-b text-left font-bold">
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Details</th>
                      <th className="px-3 py-2">Gateway / Account</th>
                      <th className="px-3 py-2 text-right">Gross BDT</th>
                      <th className="px-3 py-2 text-right">SCCG BDT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pbiIncomeVsExpense.filteredIncome
                      .slice()
                      .sort((a, b) => b.incomeDate.localeCompare(a.incomeDate))
                      .slice(0, 60)
                      .map((inc) => (
                        <tr key={inc.id} className="hover:bg-muted/30">
                          <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                            {inc.incomeDate.slice(0, 10)}
                          </td>
                          <td className="px-3 py-2 font-medium max-w-[160px] truncate" title={inc.details}>
                            {inc.details || inc.incomeType}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                inc.custodianKey === "rabiul"
                                  ? "bg-pink-500/15 text-pink-600 dark:text-pink-400"
                                  : "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                              }`}
                            >
                              {inc.gateway} · {inc.receivedByEmail}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-semibold">
                            ৳{Math.round(inc.amountBdt).toLocaleString("en-US")}
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-emerald-600 dark:text-emerald-400">
                            ৳{Math.round(inc.sccgIncomeBdt).toLocaleString("en-US")}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
              <div className="border-b px-4 py-3 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-foreground">
                    Live SharePoint &ldquo;SCCG Expenses&rdquo; Custodian Ledger
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Operating expenses paid by Muhammad Hasnain (hasnain@mysccg.de) &amp; Rabiul H Chowdhury (rabiul@mysccg.de)
                  </p>
                </div>
                <button
                  onClick={() => setShowQuickEntryModal("expense")}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
                >
                  + Add Expense
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted">
                    <tr className="border-b text-left font-bold">
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Type / Details</th>
                      <th className="px-3 py-2">Paid By Account</th>
                      <th className="px-3 py-2 text-right">EUR</th>
                      <th className="px-3 py-2 text-right">BDT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {pbiIncomeVsExpense.filteredExpenses
                      .slice()
                      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
                      .slice(0, 60)
                      .map((exp) => (
                        <tr key={exp.id} className="hover:bg-muted/30">
                          <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                            {exp.expenseDate.slice(0, 10)}
                          </td>
                          <td className="px-3 py-2 max-w-[170px] truncate" title={exp.details}>
                            <span className="font-bold text-foreground">{exp.expenseType}:</span>{" "}
                            <span className="text-muted-foreground">{exp.details}</span>
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                exp.custodianKey === "rabiul"
                                  ? "bg-pink-500/15 text-pink-600 dark:text-pink-400"
                                  : "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                              }`}
                            >
                              {exp.paymentByTitle} ({exp.paymentByEmail})
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-medium">
                            €{exp.amountEur.toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-rose-600 dark:text-rose-400">
                            ৳{Math.round(exp.amountBdt).toLocaleString("en-US")}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Quick Gateway Income / Expense Modal */}
          {showQuickEntryModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
              <div className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <div>
                    <h3 className="text-lg font-bold text-foreground">
                      {showQuickEntryModal === "income"
                        ? "Record Payment Received (SharePoint SCCG Income)"
                        : "Record Expense Paid (SharePoint SCCG Expenses)"}
                    </h3>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      Live Exchange Rate: 1 EUR = ৳{liveBdtRate.toFixed(2)} BDT
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFeedbackMsg(null);
                      setShowQuickEntryModal(null);
                    }}
                    className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                  >
                    Close ✕
                  </button>
                </div>

                {feedbackMsg && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                      feedbackMsg.type === "err"
                        ? "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                        : "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {feedbackMsg.text}
                  </div>
                )}

                {showQuickEntryModal === "income" ? (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="font-semibold text-muted-foreground">Custodian Account (Received By)</label>
                        <select
                          value={quickIncomeForm.custodianKey}
                          onChange={(e) => {
                            const key = e.target.value as SccgCustodianKey;
                            setQuickIncomeForm((f) => ({
                              ...f,
                              custodianKey: key,
                              gateway: key === "rabiul" ? "Bkash" : "BD Bank Account",
                            }));
                          }}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        >
                          <option value="rabiul">Rabiul H Chowdhury (rabiul@mysccg.de — bKash)</option>
                          <option value="hasnain">Muhammad Hasnain (hasnain@mysccg.de — PayPal / BD Bank)</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-muted-foreground">Payment Gateway</label>
                        <select
                          value={quickIncomeForm.gateway}
                          onChange={(e) =>
                            setQuickIncomeForm((f) => ({
                              ...f,
                              gateway: e.target.value as any,
                              custodianKey: e.target.value === "Bkash" ? "rabiul" : "hasnain",
                            }))
                          }
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        >
                          <option value="Bkash">bKash (01835898287 — rabiul@mysccg.de)</option>
                          <option value="BD Bank Account">Bangladesh Bank — City Bank PLC (hasnain@mysccg.de)</option>
                          <option value="Paypal">PayPal — mhasnainn@hotmail.com (hasnain@mysccg.de)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="font-semibold text-muted-foreground">Income Type</label>
                        <select
                          value={quickIncomeForm.incomeType}
                          onChange={(e) => setQuickIncomeForm((f) => ({ ...f, incomeType: e.target.value }))}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        >
                          <option value="Consultation Service">Consultation Service</option>
                          <option value="Language Class">Language Class</option>
                          <option value="Package">Package / Career Program</option>
                          <option value="B2B / Partner">B2B / Partner Settlement</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-muted-foreground">Income Date</label>
                        <input
                          type="date"
                          value={quickIncomeForm.incomeDate}
                          onChange={(e) => setQuickIncomeForm((f) => ({ ...f, incomeDate: e.target.value }))}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="font-semibold text-muted-foreground">Details / Package / Client Reference</label>
                      <input
                        type="text"
                        placeholder="e.g. SCCG-45 Package-1 or Language Batch A1"
                        value={quickIncomeForm.details}
                        onChange={(e) => setQuickIncomeForm((f) => ({ ...f, details: e.target.value }))}
                        className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="font-semibold text-muted-foreground">Gross Amount (BDT)</label>
                        <input
                          type="number"
                          placeholder="e.g. 12500"
                          value={quickIncomeForm.amountBdt}
                          onChange={(e) => setQuickIncomeForm((f) => ({ ...f, amountBdt: e.target.value }))}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-muted-foreground">EUR Rate</label>
                        <input
                          type="number"
                          value={quickIncomeForm.conversionRate}
                          onChange={(e) => setQuickIncomeForm((f) => ({ ...f, conversionRate: e.target.value }))}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-muted-foreground">Expert Share %</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={quickIncomeForm.expertSharePct}
                          onChange={(e) => setQuickIncomeForm((f) => ({ ...f, expertSharePct: e.target.value }))}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => setShowQuickEntryModal(null)}
                        className="rounded-xl border px-4 py-2 font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleQuickRecordIncome}
                        disabled={isPending}
                        className="rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {isPending ? "Saving..." : "Save to SharePoint SCCG Income"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="font-semibold text-muted-foreground">Paid By Account (Custodian)</label>
                        <select
                          value={quickExpenseForm.custodianKey}
                          onChange={(e) =>
                            setQuickExpenseForm((f) => ({ ...f, custodianKey: e.target.value as SccgCustodianKey }))
                          }
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        >
                          <option value="hasnain">Muhammad Hasnain (hasnain@mysccg.de — PayPal / BD Bank)</option>
                          <option value="rabiul">Rabiul H Chowdhury (rabiul@mysccg.de — bKash)</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-muted-foreground">Expense Type</label>
                        <select
                          value={quickExpenseForm.expenseType}
                          onChange={(e) => setQuickExpenseForm((f) => ({ ...f, expenseType: e.target.value }))}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        >
                          {[
                            "OPEX",
                            "Events",
                            "CAPEX",
                            "HR",
                            "Marketing and Promotions",
                            "Development",
                            "Founder Talk",
                            "Expert Management",
                            "Donations",
                            "Refund",
                          ].map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="font-semibold text-muted-foreground">Details</label>
                        <input
                          type="text"
                          placeholder="e.g. Marketing boost / Office / Event cost"
                          value={quickExpenseForm.details}
                          onChange={(e) => setQuickExpenseForm((f) => ({ ...f, details: e.target.value }))}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-muted-foreground">Expense Date</label>
                        <input
                          type="date"
                          value={quickExpenseForm.expenseDate}
                          onChange={(e) => setQuickExpenseForm((f) => ({ ...f, expenseDate: e.target.value }))}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="font-semibold text-muted-foreground">Amount in BDT</label>
                        <input
                          type="number"
                          placeholder="e.g. 15000"
                          value={quickExpenseForm.amountBdtInput}
                          onChange={(e) => {
                            const bdtVal = e.target.value;
                            const rate = parseLocalizedFloat(quickExpenseForm.conversionRate) || liveBdtRate || 142.72;
                            const parsedBdt = parseLocalizedFloat(bdtVal);
                            setQuickExpenseForm((f) => ({
                              ...f,
                              amountBdtInput: bdtVal,
                              amountEur:
                                Number.isFinite(parsedBdt) && parsedBdt > 0 ? (parsedBdt / rate).toFixed(2) : "",
                            }));
                          }}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-muted-foreground">OR Amount in EUR</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="e.g. 120.00"
                          value={quickExpenseForm.amountEur}
                          onChange={(e) => {
                            const eurVal = e.target.value;
                            const rate = parseLocalizedFloat(quickExpenseForm.conversionRate) || liveBdtRate || 142.72;
                            const parsedEur = parseLocalizedFloat(eurVal);
                            setQuickExpenseForm((f) => ({
                              ...f,
                              amountEur: eurVal,
                              amountBdtInput:
                                Number.isFinite(parsedEur) && parsedEur > 0 ? String(Math.round(parsedEur * rate)) : "",
                            }));
                          }}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-muted-foreground">
                          Conversion Rate <span className="text-[10px] text-emerald-500">(Live)</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={quickExpenseForm.conversionRate}
                          onChange={(e) => {
                            const newRateStr = e.target.value;
                            const newRate = parseLocalizedFloat(newRateStr);
                            setQuickExpenseForm((f) => {
                              const parsedBdt = parseLocalizedFloat(f.amountBdtInput);
                              const parsedEur = parseLocalizedFloat(f.amountEur);
                              let updatedEur = f.amountEur;
                              let updatedBdt = f.amountBdtInput;
                              if (Number.isFinite(newRate) && newRate > 0) {
                                if (Number.isFinite(parsedBdt) && parsedBdt > 0) {
                                  updatedEur = (parsedBdt / newRate).toFixed(2);
                                } else if (Number.isFinite(parsedEur) && parsedEur > 0) {
                                  updatedBdt = String(Math.round(parsedEur * newRate));
                                }
                              }
                              return {
                                ...f,
                                conversionRate: newRateStr,
                                amountEur: updatedEur,
                                amountBdtInput: updatedBdt,
                              };
                            });
                          }}
                          className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowQuickEntryModal(null)}
                        className="rounded-xl border px-4 py-2 font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleQuickRecordExpense}
                        disabled={isPending}
                        className="rounded-xl bg-rose-600 px-5 py-2 font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        {isPending ? "Saving..." : "Save to SharePoint SCCG Expenses"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 1: EXECUTIVE & FINANCE BI (SharePoint Live Visuals)
      ===================================================================== */}
      {workspaceTab === "executive-bi" && (
        <div className="space-y-6">
          {/* KPI Cards Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>Contract &amp; Order Pipeline</span>
                <TrendingUp className="h-4 w-4 text-sky-500" />
              </div>
              <p className="mt-2 text-2xl font-black text-foreground">
                {fmtMoney(executiveMetrics.totalRevenueEur)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {filteredCandidates.length} Candidates · {filteredOrders.length} Orders
              </p>
            </div>

            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>Cash Collected</span>
                <Wallet className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-black text-emerald-600">
                {fmtMoney(executiveMetrics.totalCollectedEur)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Deposits + Settled Orders
              </p>
            </div>

            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>Outstanding Receivables</span>
                <Calendar className="h-4 w-4 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-black text-amber-600">
                {fmtMoney(executiveMetrics.candidateDue)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Candidate Balance Due
              </p>
            </div>

            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>OpEx + Honorariums</span>
                <Receipt className="h-4 w-4 text-rose-500" />
              </div>
              <p className="mt-2 text-2xl font-black text-rose-600">
                {fmtMoney(executiveMetrics.totalExpensesWithHonorarium)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Includes {fmtMoney(executiveMetrics.expertPaidEur)} Expert/School payouts
              </p>
            </div>

            <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-primary">
                <span>SCCG Net Operating Margin</span>
                <Award className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 text-2xl font-black text-primary">
                {fmtMoney(executiveMetrics.netProfitEur)}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                After Partner Splits &amp; Costs
              </p>
            </div>
          </div>

          {/* Primary Charts Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Monthly Revenue vs Expenses Combo Chart */}
            <div className="rounded-3xl border bg-card p-6 shadow-sm lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Monthly Revenue, Expenses &amp; Net Profit Trend ({currencyMode})
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    SharePoint Sales Orders + Candidate Collections vs Operating &amp; Expert Costs
                  </p>
                </div>
                <span className="rounded-lg bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-500">
                  Combo Visual
                </span>
              </div>

              <div className="h-80 w-full">
                {monthlyTrendData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No monthly trend data for the active slicer selection.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={monthlyTrendData} margin={{ top: 10, right: 15, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(value: any) =>
                          currencyMode === "BDT"
                            ? `৳${Number(value).toLocaleString()}`
                            : `€${Number(value).toLocaleString()}`
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="revenue" name="Revenue Collected" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="expenses" name="Operating Expenses" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="honorariums" name="Expert & School Payouts" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                      <Line
                        type="monotone"
                        dataKey="profit"
                        name="Net Margin"
                        stroke="#10b981"
                        strokeWidth={3}
                        dot={{ r: 4 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Receivables & Collection Donut */}
            <div className="rounded-3xl border bg-card p-6 shadow-sm">
              <div className="mb-4">
                <h3 className="text-base font-bold text-foreground">
                  Collection &amp; Installment Status
                </h3>
                <p className="text-xs text-muted-foreground">
                  SharePoint Candidate Deposits &amp; Installment Receivables
                </p>
              </div>
              <div className="h-64 w-full">
                {installmentStatusData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No installment records found.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={installmentStatusData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={4}
                      >
                        {installmentStatusData.map((_, idx) => (
                          <Cell
                            key={idx}
                            fill={idx === 0 ? "#10b981" : idx === 1 ? "#f59e0b" : "#ef4444"}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: any) =>
                          currencyMode === "BDT"
                            ? `৳${Number(value).toLocaleString()}`
                            : `€${Number(value).toLocaleString()}`
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
              <div className="mt-2 space-y-1.5 border-t pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">SCCG Share Allocated:</span>
                  <span className="font-bold text-sky-500">
                    {fmtMoney(executiveMetrics.candidateSccgShare)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Partner Share Allocated:</span>
                  <span className="font-bold text-violet-500">
                    {fmtMoney(executiveMetrics.candidatePartnerShare)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Second Row Charts: Channel Revenue Bar + Expense Categories */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-3xl border bg-card p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Revenue by Partner &amp; Sales Channel
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Click any bar to filter the entire Power BI dashboard by that partner
                  </p>
                </div>
                <Building2 className="h-4 w-4 text-violet-500" />
              </div>
              <div className="h-72 w-full">
                {incomeBreakdown.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No channel data available.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={incomeBreakdown.slice(0, 8).map((r) => ({
                        name: r.name.length > 18 ? `${r.name.slice(0, 16)}…` : r.name,
                        sccgNet: Math.round(
                          (r.gross - r.commission) * (currencyMode === "BDT" ? bdtRate : 1)
                        ),
                        partnerCommission: Math.round(
                          r.commission * (currencyMode === "BDT" ? bdtRate : 1)
                        ),
                      }))}
                      layout="vertical"
                      margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(value: any) =>
                          currencyMode === "BDT"
                            ? `৳${Number(value).toLocaleString()}`
                            : `€${Number(value).toLocaleString()}`
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="sccgNet" name="SCCG Net Share" stackId="a" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
                      <Bar
                        dataKey="partnerCommission"
                        name="Partner Commission"
                        stackId="a"
                        fill="#8b5cf6"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-3xl border bg-card p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Cost Structure &amp; Expense Categories
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    SharePoint SCCG Expenses + Expert &amp; Language School Honorariums
                  </p>
                </div>
                <PieChartIcon className="h-4 w-4 text-rose-500" />
              </div>
              <div className="h-72 w-full">
                {expenseBreakdown.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No expenses recorded for this period.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={expenseBreakdown.slice(0, 8)}
                      margin={{ top: 10, right: 15, left: 0, bottom: 25 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis
                        dataKey="category"
                        tick={{ fontSize: 10 }}
                        angle={-20}
                        textAnchor="end"
                        interval={0}
                      />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(value: any) =>
                          currencyMode === "BDT"
                            ? `৳${Number(value).toLocaleString()}`
                            : `€${Number(value).toLocaleString()}`
                        }
                      />
                      <Bar dataKey="amount" name={`Expense (${currencyMode})`} radius={[6, 6, 0, 0]}>
                        {expenseBreakdown.slice(0, 8).map((_, idx) => (
                          <Cell key={idx} fill={PBI_COLORS[idx % PBI_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: CANDIDATES & PARTNER FUNNEL BI
      ===================================================================== */}
      {workspaceTab === "candidates-bi" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Candidates by Visa / Service Pathway */}
            <div className="rounded-3xl border bg-card p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    Candidates &amp; Revenue by Service Pathway
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Live from SharePoint Master Data / Candidates List
                  </p>
                </div>
                <Globe2 className="h-4 w-4 text-sky-500" />
              </div>
              <div className="h-80 w-full">
                {candidatesByPathway.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No candidate records match current slicers.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={candidatesByPathway.slice(0, 8)}
                      margin={{ top: 10, right: 15, left: 0, bottom: 30 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis
                        dataKey="pathway"
                        tick={{ fontSize: 10 }}
                        angle={-18}
                        textAnchor="end"
                        interval={0}
                      />
                      <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        yAxisId="left"
                        dataKey="count"
                        name="Candidates Count"
                        fill="#8b5cf6"
                        radius={[6, 6, 0, 0]}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="collected"
                        name="Deposits Collected (€)"
                        stroke="#10b981"
                        strokeWidth={2.5}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Candidate Operational Status Distribution */}
            <div className="rounded-3xl border bg-card p-6 shadow-sm">
              <div className="mb-4">
                <h3 className="text-base font-bold text-foreground">
                  Candidate Pipeline Stage Distribution
                </h3>
                <p className="text-xs text-muted-foreground">
                  Breakdown by SharePoint candidate processing status
                </p>
              </div>
              <div className="h-80 w-full">
                {candidatesByStatus.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No candidate pipeline data.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={candidatesByStatus}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={100}
                        paddingAngle={3}
                        label={({ name, percent }) =>
                          `${name} (${((percent || 0) * 100).toFixed(0)}%)`
                        }
                      >
                        {candidatesByStatus.map((_, i) => (
                          <Cell key={i} fill={PBI_COLORS[i % PBI_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Partner & Pathway Matrix Table */}
          <div className="rounded-3xl border bg-card overflow-hidden shadow-sm">
            <div className="border-b bg-muted/20 p-5">
              <h3 className="text-base font-bold">
                SharePoint Candidate Financial Matrix by Pathway
              </h3>
              <p className="text-xs text-muted-foreground">
                Contract value, deposits collected, and remaining receivable balance across pathways
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/30 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-6 py-3.5">Pathway / Package</th>
                    <th className="px-6 py-3.5 text-right">Candidates</th>
                    <th className="px-6 py-3.5 text-right">Total Service Fee</th>
                    <th className="px-6 py-3.5 text-right">Collected Deposit</th>
                    <th className="px-6 py-3.5 text-right">Remaining Due</th>
                    <th className="px-6 py-3.5 text-right">Collection Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {candidatesByPathway.map((row, idx) => {
                    const rate = row.fee > 0 ? Math.round((row.collected / row.fee) * 100) : 0;
                    return (
                      <tr key={idx} className="hover:bg-muted/10">
                        <td className="px-6 py-3.5 font-semibold">{row.pathway}</td>
                        <td className="px-6 py-3.5 text-right font-bold">{row.count}</td>
                        <td className="px-6 py-3.5 text-right">{fmtMoney(row.fee)}</td>
                        <td className="px-6 py-3.5 text-right font-semibold text-emerald-600">
                          {fmtMoney(row.collected)}
                        </td>
                        <td className="px-6 py-3.5 text-right font-semibold text-amber-600">
                          {fmtMoney(row.due)}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-600">
                            {rate}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: CONSULTANCY & LANGUAGE SCHOOL BI
      ===================================================================== */}
      {workspaceTab === "consultancy-school-bi" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Expert Consultancy Payable vs Paid */}
            <div className="rounded-3xl border bg-card p-6 shadow-sm">
              <div className="mb-4">
                <h3 className="text-base font-bold text-foreground">
                  Career Consultancy Experts — Payable vs Paid (BDT)
                </h3>
                <p className="text-xs text-muted-foreground">
                  2,000 BDT × Completed Sessions vs SharePoint SCCG Expert Payment Ledger
                </p>
              </div>
              <div className="h-80 w-full">
                {expertBiData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No expert session records found.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={expertBiData.slice(0, 10)}
                      margin={{ top: 10, right: 15, left: 0, bottom: 25 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 10 }}
                        angle={-15}
                        textAnchor="end"
                        interval={0}
                      />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: any) => `৳${Number(v).toLocaleString()}`} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="paidBdt" name="Paid (BDT)" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                      <Bar
                        dataKey="remainingBdt"
                        name="Remaining Payable (BDT)"
                        stackId="a"
                        fill="#f59e0b"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Language School Batch Financials */}
            <div className="rounded-3xl border bg-card p-6 shadow-sm">
              <div className="mb-4">
                <h3 className="text-base font-bold text-foreground">
                  Language School Batches — Teacher Payable vs SCCG Portion (BDT)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Connected to SharePoint SCCG Language Batch Details &amp; Portal School System
                </p>
              </div>
              <div className="h-80 w-full">
                {languageBatchesBiData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No language batches found.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={languageBatchesBiData}
                      margin={{ top: 10, right: 15, left: 0, bottom: 25 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="batchCode" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: any) => `৳${Number(v).toLocaleString()}`} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar
                        dataKey="teacherPaidBdt"
                        name="Teacher Paid (BDT)"
                        stackId="a"
                        fill="#10b981"
                      />
                      <Bar
                        dataKey="teacherDueBdt"
                        name="Teacher Remaining (BDT)"
                        stackId="a"
                        fill="#f59e0b"
                      />
                      <Bar
                        dataKey="sccgRetainedBdt"
                        name="SCCG Retained Portion (BDT)"
                        stackId="a"
                        fill="#0ea5e9"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: EMBEDDED MICROSOFT POWER BI REPORT VIEWER
      ===================================================================== */}
      {workspaceTab === "powerbi-embed" && (
        <div
          className={
            isFullscreenEmbed
              ? "fixed inset-0 z-50 flex flex-col bg-background p-4"
              : "space-y-4"
          }
        >
          {/* Embed Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              {reports.length === 0 ? (
                <span className="text-sm font-medium text-muted-foreground">
                  No external Power BI report URL saved yet — connect your SharePoint-linked Power BI report below.
                </span>
              ) : (
                reports.map((rep) => (
                  <button
                    key={rep.id}
                    onClick={() => setActiveReportId(rep.id)}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      activeEmbedReport?.id === rep.id
                        ? "bg-amber-500 text-slate-950 shadow"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Tv className="h-3.5 w-3.5" />
                    <span>{rep.title}</span>
                  </button>
                ))
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeEmbedReport && (
                <>
                  <button
                    onClick={() => setIframeRefreshKey((k) => k + 1)}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                    title="Reload Power BI Report"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </button>
                  <button
                    onClick={() => openReportModalForEdit(activeEmbedReport)}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    Edit Config
                  </button>
                  <a
                    href={computedDirectPowerBiWebUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in Power BI (admin@mysccg.de)
                  </a>
                  <button
                    onClick={() => setIsFullscreenEmbed((f) => !f)}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    {isFullscreenEmbed ? (
                      <>
                        <Minimize2 className="h-3.5 w-3.5" /> Exit Fullscreen
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3.5 w-3.5" /> Fullscreen
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => handleDeleteEmbedReport(activeEmbedReport.id)}
                    disabled={isPending}
                    className="inline-flex items-center gap-1 rounded-xl border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                onClick={openReportModalForCreate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Power BI Report
              </button>
            </div>
          </div>

          {/* Iframe Canvas or Onboarding Guide */}
          {activeEmbedReport ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                  <span>
                    Connected Report: <strong>{activeEmbedReport.title}</strong> · Microsoft 365 Account:{" "}
                    <code className="rounded bg-background px-1.5 py-0.5 font-mono font-bold text-amber-600 dark:text-amber-400">
                      admin@mysccg.de
                    </code>
                  </span>
                </div>
                <a
                  href={computedDirectPowerBiWebUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400 underline hover:opacity-80"
                >
                  Direct Link: app.powerbi.com/groups/me/reports/c4310338-7b8d-4d75-bfd9-40c759d65d72
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="flex-1 overflow-hidden rounded-3xl border bg-slate-950 shadow-xl">
                <iframe
                  key={`${activeEmbedReport.id}-${iframeRefreshKey}-${computedEmbedIframeUrl}`}
                  title={activeEmbedReport.title}
                  src={computedEmbedIframeUrl}
                  className={`w-full border-0 ${isFullscreenEmbed ? "h-[calc(100vh-150px)]" : "h-[740px]"}`}
                  allowFullScreen
                />
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed bg-card p-10 text-center shadow-sm">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
                <Tv className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-foreground">
                Embed Your Existing SharePoint-Connected Power BI Report
              </h3>
              <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
                In Microsoft Power BI Service (<code className="rounded bg-muted px-1.5 py-0.5 text-xs">app.powerbi.com</code>),
                open your SharePoint-connected report and select{" "}
                <span className="font-semibold text-foreground">
                  File → Embed report → Website or portal
                </span>{" "}
                (or Publish to web), then paste either the URL or the{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 text-xs">&lt;iframe&gt;</code> code snippet.
              </p>
              <div className="mt-6 flex justify-center gap-3">
                <button
                  onClick={openReportModalForCreate}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow hover:bg-amber-400"
                >
                  <Plus className="h-4 w-4" />
                  Connect Power BI Report Now
                </button>
                <button
                  onClick={() => setWorkspaceTab("executive-bi")}
                  className="inline-flex items-center gap-2 rounded-xl border bg-background px-5 py-2.5 text-sm font-semibold hover:bg-muted"
                >
                  View Built-in SharePoint BI Charts
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 5: FINANCIAL LEDGER TABLES (Original Income & Expense Breakdown)
      ===================================================================== */}
      {workspaceTab === "ledger-tables" && (
        <div className="space-y-6">
          <div className="flex bg-muted p-1 rounded-xl w-full md:w-fit">
            <button
              onClick={() => setLedgerSubTab("income")}
              className={`flex-1 px-6 py-2 rounded-lg text-sm font-bold transition-all ${
                ledgerSubTab === "income"
                  ? "bg-background shadow-sm text-primary"
                  : "text-muted-foreground"
              }`}
            >
              Income &amp; Partner Split Ledger
            </button>
            <button
              onClick={() => setLedgerSubTab("expenses")}
              className={`flex-1 px-6 py-2 rounded-lg text-sm font-bold transition-all ${
                ledgerSubTab === "expenses"
                  ? "bg-background shadow-sm text-destructive"
                  : "text-muted-foreground"
              }`}
            >
              Expense Category Ledger
            </button>
          </div>

          {ledgerSubTab === "income" ? (
            <div className="bg-card border rounded-3xl overflow-hidden shadow-sm">
              <div className="p-6 border-b bg-muted/20">
                <h3 className="text-lg font-bold">Income Breakdown by Channel</h3>
                <p className="text-sm text-muted-foreground">
                  Gross sales, candidate collections, and B2B partner commission splits.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-muted/30">
                    <tr>
                      <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Channel / Partner
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                        Candidates
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                        Gross Contract / Sales
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                        Commission Split
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold text-primary uppercase tracking-wider text-right">
                        SCCG Net
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {incomeBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                          No income recorded for this period.
                        </td>
                      </tr>
                    ) : (
                      incomeBreakdown.map((row, i) => (
                        <tr key={i} className="hover:bg-muted/10 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-2 h-2 rounded-full ${
                                  row.isDirect ? "bg-primary" : "bg-orange-500"
                                }`}
                              />
                              <span className="font-semibold text-foreground">{row.name}</span>
                              {row.isDirect && (
                                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                                  Direct
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right font-medium">{row.candidatesCount}</td>
                          <td className="px-6 py-4 text-right font-medium">{fmtMoney(row.gross)}</td>
                          <td className="px-6 py-4 text-right text-orange-600 font-medium">
                            {row.isDirect ? "—" : fmtMoney(row.commission)}
                          </td>
                          <td className="px-6 py-4 text-right font-bold text-primary">
                            {fmtMoney(row.gross - row.commission)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="bg-card border rounded-3xl overflow-hidden shadow-sm">
              <div className="p-6 border-b bg-muted/20">
                <h3 className="text-lg font-bold">Expense Breakdown by Category</h3>
                <p className="text-sm text-muted-foreground">
                  Operating expenses and expert/teacher honorarium disbursements.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-muted/30">
                    <tr>
                      <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Category
                      </th>
                      <th className="px-6 py-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">
                        Amount Spent ({currencyMode})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {expenseBreakdown.length === 0 ? (
                      <tr>
                        <td colSpan={2} className="px-6 py-12 text-center text-muted-foreground">
                          No expenses recorded for this period.
                        </td>
                      </tr>
                    ) : (
                      expenseBreakdown.map((row, i) => (
                        <tr key={i} className="hover:bg-muted/10 transition-colors">
                          <td className="px-6 py-4 font-semibold text-foreground">{row.category}</td>
                          <td className="px-6 py-4 text-right font-bold text-destructive">
                            {currencyMode === "BDT"
                              ? bdt(row.amount)
                              : eur(row.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          MODAL: CONNECT / EDIT POWER BI REPORT URL
      ===================================================================== */}
      {showAddReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-foreground">
              {editingReport ? "Edit Power BI Report Connection" : "Connect Power BI Report"}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Paste your Power BI Secure Embed URL (<code className="rounded bg-muted px-1">https://app.powerbi.com/reportEmbed?reportId=...</code>),
              Publish-to-Web link, or the full <code className="rounded bg-muted px-1">&lt;iframe&gt;</code> embed snippet.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-foreground">Report Title *</label>
                <input
                  type="text"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  placeholder="e.g., SCCG SharePoint Executive Dashboard"
                  className="mt-1 h-10 w-full rounded-xl border bg-background px-3 text-sm"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">
                  Power BI Embed URL or &lt;iframe&gt; Code *
                </label>
                <textarea
                  rows={3}
                  value={reportUrl}
                  onChange={(e) => setReportUrl(e.target.value)}
                  placeholder="https://app.powerbi.com/reportEmbed?reportId=... or <iframe src='...'></iframe>"
                  className="mt-1 w-full rounded-xl border bg-background p-3 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-foreground">
                    Workspace / Source Label
                  </label>
                  <input
                    type="text"
                    value={reportWorkspace}
                    onChange={(e) => setReportWorkspace(e.target.value)}
                    placeholder="SharePoint Online BI"
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">
                    Default Page Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={reportPageName}
                    onChange={(e) => setReportPageName(e.target.value)}
                    placeholder="e.g., ReportSection1"
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-foreground">
                    Power BI Filter Table (Optional)
                  </label>
                  <input
                    type="text"
                    value={reportFilterTable}
                    onChange={(e) => setReportFilterTable(e.target.value)}
                    placeholder="e.g., Candidates"
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">
                    Power BI Partner Column (Optional)
                  </label>
                  <input
                    type="text"
                    value={reportFilterColumn}
                    onChange={(e) => setReportFilterColumn(e.target.value)}
                    placeholder="e.g., PartnerName"
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setShowAddReportModal(false)}
                className="rounded-xl border px-4 py-2 text-xs font-semibold hover:bg-muted"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEmbedReport}
                disabled={isPending}
                className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {isPending ? "Saving..." : "Save Power BI Report"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

