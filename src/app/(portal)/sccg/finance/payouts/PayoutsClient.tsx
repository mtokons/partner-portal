"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  GraduationCap,
  ListChecks,
  Plus,
  Search,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type {
  Expert,
  ExpertPayment,
  Payout,
  SchoolBatch,
  SchoolTeacher,
  Session,
} from "@/types";
import { createNewFinancePayoutAction, updatePayoutStatusAction } from "./actions";

const DEFAULT_RATE_BDT = 2000;

const norm = (s?: string) =>
  String(s || "")
    .replace(/\u00a0/g, " ")
    .replace(/^dr\.?\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

function fmtDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export default function PayoutsClient({
  initialPayouts,
  initialExpertPayments,
  initialExperts,
  initialSessions,
  initialSchoolTeachers,
  initialSchoolBatches,
}: {
  initialPayouts: Payout[];
  initialExpertPayments: ExpertPayment[];
  initialExperts: Expert[];
  initialSessions: Session[];
  initialSchoolTeachers: SchoolTeacher[];
  initialSchoolBatches: SchoolBatch[];
}) {
  const [payouts, setPayouts] = useState<Payout[]>(initialPayouts);
  const [expertPayments, setExpertPayments] = useState<ExpertPayment[]>(initialExpertPayments);
  const [activeTab, setActiveTab] = useState<"all" | "career" | "language" | "payable-balances">(
    "all"
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Record New Payout Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [category, setCategory] = useState<
    "Career Consultancy" | "Language Class" | "Partner Commission"
  >("Career Consultancy");
  const [recipientId, setRecipientId] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [amountBdt, setAmountBdt] = useState("10000");
  const [conversionRate, setConversionRate] = useState("142");
  const [batchCode, setBatchCode] = useState("");
  const [payStatus, setPayStatus] = useState<"paid" | "approved" | "pending">("paid");
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payNotes, setPayNotes] = useState("");

  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Deduplicate display experts
  const uniqueExperts = useMemo(() => {
    const byNorm = new Map<string, Expert>();
    const sorted = [...initialExperts].sort((a, b) => Number(a.id) - Number(b.id));
    for (const e of sorted) {
      const n = norm(e.name);
      if (!n || n === "qa expert" || n === "muhammad hasnain") continue;
      if (!byNorm.has(n)) byNorm.set(n, e);
    }
    return Array.from(byNorm.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [initialExperts]);

  // Career Consultancy vs Language Class payment split
  const careerPayments = useMemo(
    () =>
      expertPayments.filter(
        (p) =>
          (p.serviceType || "").toLowerCase() !== "language class" &&
          p.customerId !== "LANGUAGE-SCHOOL"
      ),
    [expertPayments]
  );

  const languagePayments = useMemo(
    () =>
      expertPayments.filter(
        (p) =>
          (p.serviceType || "").toLowerCase() === "language class" ||
          p.customerId === "LANGUAGE-SCHOOL"
      ),
    [expertPayments]
  );

  // Career Consultancy Expert Balances (2,000 BDT * totalSessions)
  const careerBalances = useMemo(() => {
    return uniqueExperts
      .map((exp) => {
        const eNorm = norm(exp.name);
        const completed = initialSessions.filter(
          (s) =>
            s.status === "completed" &&
            ((s.expertId && String(s.expertId) === String(exp.id)) ||
              (s.expertName && norm(s.expertName) === eNorm))
        ).length;
        const rabiul = Number(exp.updatedByRabiulCount || 0);
        const totalSessions = completed + rabiul;
        const rateBdt = Number(exp.sessionRateBdt || DEFAULT_RATE_BDT);
        const totalPayableBdt = totalSessions * rateBdt;
        const myPaid = careerPayments
          .filter(
            (p) =>
              p.status === "paid" &&
              (String(p.expertId) === String(exp.id) || norm(p.expertName) === eNorm)
          )
          .reduce((s, p) => s + Number(p.amount || 0), 0);
        const remainingBdt = Math.max(0, totalPayableBdt - myPaid);
        return {
          expert: exp,
          totalSessions,
          rateBdt,
          totalPayableBdt,
          paidBdt: myPaid,
          remainingBdt,
        };
      })
      .filter((r) => r.totalSessions > 0 || r.paidBdt > 0)
      .sort((a, b) => b.remainingBdt - a.remainingBdt || b.totalSessions - a.totalSessions);
  }, [uniqueExperts, initialSessions, careerPayments]);

  // Language Teacher Balances
  const teacherBalances = useMemo(() => {
    return initialSchoolTeachers.map((t) => {
      const tNorm = norm(t.name);
      const tBatches = initialSchoolBatches.filter(
        (b) =>
          b.teacherId === t.id ||
          (t.expertId && b.expertId && String(b.expertId) === String(t.expertId)) ||
          norm(b.teacherName) === tNorm
      );
      const completedSessions = tBatches.reduce(
        (s, b) => s + Number(b.completedSessions ?? (b.status === "completed" ? 24 : 12)),
        0
      );
      const basePayable = tBatches.reduce((s, b) => {
        if (b.teacherPayableBdt !== undefined) return s + Number(b.teacherPayableBdt);
        const pct = Number(b.teacherSharePercent ?? t.revenueSharePercent ?? 70);
        return s + Math.round((Number(b.grossRevenueBdt || 0) * pct) / 100);
      }, 0);
      const netPayableBdt = Math.max(0, basePayable - Number(t.sccgAdjustmentBdt || 0));
      const paidBdt = languagePayments
        .filter(
          (p) =>
            p.status === "paid" &&
            ((t.expertId && String(p.expertId) === String(t.expertId)) ||
              norm(p.expertName) === tNorm)
        )
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      const remainingBdt = Math.max(0, netPayableBdt - paidBdt);
      return {
        teacher: t,
        batchesCount: tBatches.length,
        completedSessions,
        netPayableBdt,
        paidBdt,
        remainingBdt,
      };
    });
  }, [initialSchoolTeachers, initialSchoolBatches, languagePayments]);

  // Summary KPIs
  const summary = useMemo(() => {
    const totalPaidBdt = expertPayments
      .filter((p) => p.status === "paid")
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalPaidEur = expertPayments
      .filter((p) => p.status === "paid")
      .reduce(
        (s, p) =>
          s +
          (p.amountEur !== undefined
            ? Number(p.amountEur)
            : Number(p.amount || 0) / Number(p.conversionRate || 140)),
        0
      );
    const careerPaidBdt = careerPayments
      .filter((p) => p.status === "paid")
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const languagePaidBdt = languagePayments
      .filter((p) => p.status === "paid")
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const careerRemainingBdt = careerBalances.reduce((s, r) => s + r.remainingBdt, 0);
    const languageRemainingBdt = teacherBalances.reduce((s, r) => s + r.remainingBdt, 0);

    return {
      totalPaidBdt,
      totalPaidEur,
      careerPaidBdt,
      languagePaidBdt,
      careerRemainingBdt,
      languageRemainingBdt,
      totalRemainingBdt: careerRemainingBdt + languageRemainingBdt,
    };
  }, [expertPayments, careerPayments, languagePayments, careerBalances, teacherBalances]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list =
      activeTab === "career"
        ? careerPayments
        : activeTab === "language"
        ? languagePayments
        : expertPayments;
    return list
      .filter((p) => {
        if (statusFilter !== "all" && p.status !== statusFilter) return false;
        if (!q) return true;
        return (
          (p.expertName || "").toLowerCase().includes(q) ||
          (p.customerName || "").toLowerCase().includes(q) ||
          (p.serviceType || "").toLowerCase().includes(q) ||
          (p.notes || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ta = new Date(a.paidAt || a.createdAt || 0).getTime();
        const tb = new Date(b.paidAt || b.createdAt || 0).getTime();
        return tb - ta;
      });
  }, [expertPayments, careerPayments, languagePayments, activeTab, search, statusFilter]);

  function handleStatusChange(id: string, action: "approve" | "paid") {
    startTransition(async () => {
      const res = await updatePayoutStatusAction({
        source: "expertPayment",
        id,
        action,
      });
      if (res.success) {
        setExpertPayments((prev) =>
          prev.map((p) =>
            p.id === id
              ? {
                  ...p,
                  status: action === "approve" ? "approved" : "paid",
                  paidAt: action === "paid" ? new Date().toISOString() : p.paidAt,
                }
              : p
          )
        );
        setBanner({
          type: "success",
          text: `Payment marked as ${action === "approve" ? "approved" : "paid"}.`,
        });
      } else {
        setBanner({ type: "error", text: res.error || "Failed to update status." });
      }
    });
  }

  function handleCreatePayout(e: React.FormEvent) {
    e.preventDefault();
    if (!recipientName.trim()) {
      setBanner({ type: "error", text: "Recipient name is required." });
      return;
    }
    const amt = Math.round(Number(amountBdt) || 0);
    const rate = Number(conversionRate) || 140;
    startTransition(async () => {
      const res = await createNewFinancePayoutAction({
        recipientId: recipientId || recipientName,
        recipientName: recipientName.trim(),
        category,
        amountBdt: amt,
        conversionRate: rate,
        batchCode: batchCode.trim() || undefined,
        status: payStatus,
        dateIso: payDate,
        notes: payNotes,
      });
      if (res.success) {
        if (res.expertPayment) {
          setExpertPayments((prev) => [res.expertPayment!, ...prev]);
        }
        if (res.payout) {
          setPayouts((prev) => [res.payout!, ...prev]);
        }
        setShowCreateModal(false);
        setPayNotes("");
        setBanner({
          type: "success",
          text: `Recorded ৳${amt.toLocaleString()} BDT (€${(amt / rate).toFixed(2)}) payout for ${recipientName}.`,
        });
      } else {
        setBanner({ type: "error", text: res.error || "Failed to create payout." });
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Disbursed (BDT)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            ৳{summary.totalPaidBdt.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {expertPayments.filter((p) => p.status === "paid").length} completed payouts
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Disbursed (EUR)</span>
            <CreditCard className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            €{summary.totalPaidEur.toFixed(2)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Converted from BDT disbursements
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Career Consultancy Paid</span>
            <Users className="w-4 h-4 text-blue-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-blue-600 dark:text-blue-400">
            ৳{summary.careerPaidBdt.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Rate: ৳2,000 BDT / session
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Language School Paid</span>
            <GraduationCap className="w-4 h-4 text-violet-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-violet-600 dark:text-violet-400">
            ৳{summary.languagePaidBdt.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {languagePayments.length} teacher batch payouts
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Outstanding Payable</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-600 dark:text-amber-400">
            ৳{summary.totalRemainingBdt.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Consultancy + Language School due
          </p>
        </div>
      </div>

      {/* Tabs + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="inline-flex flex-wrap rounded-xl bg-muted p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("all")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              activeTab === "all"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Wallet className="w-4 h-4" />
            All Payouts ({expertPayments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("career")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              activeTab === "career"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="w-4 h-4" />
            Career Consultancy ({careerPayments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("language")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              activeTab === "language"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            Language School ({languagePayments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("payable-balances")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              activeTab === "payable-balances"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ListChecks className="w-4 h-4" />
            Payable vs Remaining Balances
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px]">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search recipient, service, batch..."
              className="w-full rounded-xl border border-input bg-background pl-9 pr-3 py-2 text-sm"
            />
          </div>
          {activeTab !== "payable-balances" && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="approved">Approved</option>
              <option value="eligible">Eligible / Pending</option>
            </select>
          )}
          <Link
            href="/sccg/session-tracker"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Session &amp; Batch Tracker
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </Link>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="w-4 h-4" />
            Record Payout
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between ${
            banner.type === "success"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TABS: ALL / CAREER / LANGUAGE PAYOUT LEDGER */}
      {activeTab !== "payable-balances" && (
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/80 border-b border-border text-xs text-muted-foreground">
                <tr className="text-left">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Expert / Teacher Name</th>
                  <th className="py-2.5 px-3">Service Type</th>
                  <th className="py-2.5 px-3">Details / Reference</th>
                  <th className="py-2.5 px-3 text-right">Amount (BDT)</th>
                  <th className="py-2.5 px-3 text-right">Conv. Rate</th>
                  <th className="py-2.5 px-3 text-right">In Euro (€)</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.map((p) => {
                  const isLanguage =
                    (p.serviceType || "").toLowerCase() === "language class" ||
                    p.customerId === "LANGUAGE-SCHOOL";
                  const rate = Number(p.conversionRate || 140);
                  const eur =
                    p.amountEur !== undefined
                      ? Number(p.amountEur)
                      : Number(p.amount || 0) / rate;
                  return (
                    <tr
                      key={p.id}
                      className="border-b border-border/50 hover:bg-muted/30 transition"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap text-xs text-muted-foreground">
                        {fmtDate(p.paidAt || p.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-foreground">
                        {p.expertName}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                            isLanguage
                              ? "bg-violet-500/10 text-violet-600 dark:text-violet-400"
                              : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                          }`}
                        >
                          {isLanguage ? "Language Class" : "Career Consultancy"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-muted-foreground max-w-[280px] truncate">
                        {p.notes || p.customerName || "—"}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-foreground">
                        ৳{Number(p.amount || 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-muted-foreground">
                        {rate}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-indigo-600 dark:text-indigo-400">
                        €{eur.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            p.status === "paid"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : p.status === "approved"
                              ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                              : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {p.status === "eligible" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleStatusChange(p.id, "approve")}
                            className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-500 mr-1"
                          >
                            Approve
                          </button>
                        )}
                        {p.status !== "paid" ? (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleStatusChange(p.id, "paid")}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                          >
                            Mark Paid
                          </button>
                        ) : (
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                            Disbursed
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredPayments.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                      No payouts match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-muted/60 border-t-2 border-border font-bold text-sm">
                <tr>
                  <td colSpan={4} className="py-2.5 px-3">
                    Total ({filteredPayments.length} records)
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    ৳
                    {filteredPayments
                      .reduce((s, p) => s + Number(p.amount || 0), 0)
                      .toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3" />
                  <td className="py-2.5 px-3 text-right text-indigo-600 dark:text-indigo-400">
                    €
                    {filteredPayments
                      .reduce(
                        (s, p) =>
                          s +
                          (p.amountEur !== undefined
                            ? Number(p.amountEur)
                            : Number(p.amount || 0) / Number(p.conversionRate || 140)),
                        0
                      )
                      .toFixed(2)}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB: PAYABLE VS REMAINING BALANCES */}
      {activeTab === "payable-balances" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Career Consultancy Balances */}
          <div className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Career Consultancy Balances (৳2,000 BDT × Sessions)
              </h2>
              <p className="text-xs text-muted-foreground">
                Total earned from completed consultancy sessions vs already disbursed.
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="max-h-[520px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/80 border-b border-border text-xs text-muted-foreground">
                    <tr className="text-left">
                      <th className="py-2.5 px-3">Expert</th>
                      <th className="py-2.5 px-2.5 text-right">Sessions</th>
                      <th className="py-2.5 px-2.5 text-right">Payable</th>
                      <th className="py-2.5 px-2.5 text-right">Paid</th>
                      <th className="py-2.5 px-3 text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody>
                    {careerBalances.map((row) => (
                      <tr key={row.expert.id} className="border-b border-border/50">
                        <td className="py-2 px-3 font-medium">{row.expert.name}</td>
                        <td className="py-2 px-2.5 text-right font-semibold">
                          {row.totalSessions}
                        </td>
                        <td className="py-2 px-2.5 text-right text-blue-600 dark:text-blue-400 font-semibold">
                          ৳{row.totalPayableBdt.toLocaleString()}
                        </td>
                        <td className="py-2 px-2.5 text-right text-emerald-600 dark:text-emerald-400">
                          ৳{row.paidBdt.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-amber-600 dark:text-amber-400">
                          ৳{row.remainingBdt.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Language School Teacher Balances */}
          <div className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Language School Teacher Balances
              </h2>
              <p className="text-xs text-muted-foreground">
                Batch sessions completed, net payable after SCCG portion, paid, and remaining.
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="max-h-[520px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/80 border-b border-border text-xs text-muted-foreground">
                    <tr className="text-left">
                      <th className="py-2.5 px-3">Teacher</th>
                      <th className="py-2.5 px-2.5 text-right">Batches / Sessions</th>
                      <th className="py-2.5 px-2.5 text-right">Net Payable</th>
                      <th className="py-2.5 px-2.5 text-right">Paid</th>
                      <th className="py-2.5 px-3 text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teacherBalances.map((row) => (
                      <tr key={row.teacher.id} className="border-b border-border/50">
                        <td className="py-2 px-3 font-medium">{row.teacher.name}</td>
                        <td className="py-2 px-2.5 text-right text-xs">
                          <span className="font-semibold">{row.batchesCount}</span> batches ·{" "}
                          {row.completedSessions} sess.
                        </td>
                        <td className="py-2 px-2.5 text-right text-blue-600 dark:text-blue-400 font-semibold">
                          ৳{row.netPayableBdt.toLocaleString()}
                        </td>
                        <td className="py-2 px-2.5 text-right text-emerald-600 dark:text-emerald-400">
                          ৳{row.paidBdt.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-amber-600 dark:text-amber-400">
                          ৳{row.remainingBdt.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Record New Payout */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Wallet className="w-5 h-5 text-primary" />
                Record New Payout
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePayout} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Service Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="Career Consultancy">Career Consultancy</option>
                  <option value="Language Class">Language Class</option>
                  <option value="Partner Commission">Partner Commission</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Recipient (Expert / Teacher)
                </label>
                <select
                  value={recipientId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRecipientId(val);
                    const foundExp = uniqueExperts.find((x) => String(x.id) === val);
                    const foundT = initialSchoolTeachers.find((x) => x.id === val);
                    if (foundExp) setRecipientName(foundExp.name);
                    else if (foundT) setRecipientName(foundT.name);
                  }}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Select or type below...</option>
                  {category === "Language Class"
                    ? initialSchoolTeachers.map((t) => (
                        <option key={t.id} value={String(t.expertId || t.id)}>
                          {t.name} (Language Teacher)
                        </option>
                      ))
                    : uniqueExperts.map((ex) => (
                        <option key={ex.id} value={String(ex.id)}>
                          {ex.name}
                        </option>
                      ))}
                </select>
                <input
                  required
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Recipient Full Name"
                  className="mt-2 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Amount (BDT)
                  </label>
                  <input
                    type="number"
                    required
                    min={100}
                    value={amountBdt}
                    onChange={(e) => setAmountBdt(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    EUR Conversion Rate
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="0.01"
                    value={conversionRate}
                    onChange={(e) => setConversionRate(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 px-3 py-2 text-xs flex justify-between">
                <span className="text-muted-foreground">Euro Equivalent:</span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400">
                  €
                  {(
                    (Number(amountBdt) || 0) / Math.max(1, Number(conversionRate) || 140)
                  ).toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Status
                  </label>
                  <select
                    value={payStatus}
                    onChange={(e) => setPayStatus(e.target.value as any)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="paid">Paid</option>
                    <option value="approved">Approved</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
              </div>

              {category === "Language Class" && (
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Batch Code (Optional)
                  </label>
                  <input
                    value={batchCode}
                    onChange={(e) => setBatchCode(e.target.value)}
                    placeholder="e.g. A1-0425"
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Notes
                </label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional reference notes..."
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Saving..." : "Save Payout"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
