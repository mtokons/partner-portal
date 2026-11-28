"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Edit3,
  ExternalLink,
  GraduationCap,
  ListChecks,
  Plus,
  Search,
  Sliders,
  Trophy,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type {
  Candidate,
  Expert,
  ExpertPayment,
  SchoolBatch,
  SchoolTeacher,
  Session,
} from "@/types";
import {
  createLanguageBatchFromTrackerAction,
  logCompletedSessionAction,
  recordExpertOrTeacherPayoutAction,
  updateExpertManualSessionsAction,
  updateLanguageBatchFinanceAction,
  updateLanguageTeacherAdjustmentAction,
} from "./actions";

const DEFAULT_RATE_BDT = 2000;

const norm = (s?: string) =>
  String(s || "")
    .replace(/\u00a0/g, " ")
    .replace(/^dr\.?\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

function inferSessionType(s: Session): "Academic" | "Professional" {
  const hay = `${s.candidateType || ""} ${s.sessionTitle || ""} ${s.notes || ""}`.toLowerCase();
  return hay.includes("academic") || hay.includes("student visa") ? "Academic" : "Professional";
}

function ordLabel(n: number): string {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return `${n || 1}th`;
}

function fmtDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

interface ExpertRowStat {
  expert: Expert;
  loggedCompleted: number;
  scheduledCount: number;
  academicCount: number;
  professionalCount: number;
  updatedByRabiul: number;
  totalSessions: number;
  rateBdt: number;
  totalPayableBdt: number;
  paidBdt: number;
  paidEur: number;
  remainingBdt: number;
}

interface TeacherRowStat {
  teacher: SchoolTeacher;
  batches: SchoolBatch[];
  batchCount: number;
  completedSessions: number;
  totalSessions: number;
  grossBdt: number;
  baseShareBdt: number;
  sccgPortionBdt: number;
  sccgAdjustmentBdt: number;
  netPayableBdt: number;
  paidBdt: number;
  paidEur: number;
  remainingBdt: number;
  payments: ExpertPayment[];
}

export default function SessionTrackerClient({
  initialSessions,
  initialExperts,
  candidates,
  initialExpertPayments = [],
  initialSchoolTeachers = [],
  initialSchoolBatches = [],
}: {
  initialSessions: Session[];
  initialExperts: Expert[];
  candidates: Candidate[];
  initialExpertPayments?: ExpertPayment[];
  initialSchoolTeachers?: SchoolTeacher[];
  initialSchoolBatches?: SchoolBatch[];
}) {
  const [sessions, setSessions] = useState<Session[]>(initialSessions);
  const [experts, setExperts] = useState<Expert[]>(initialExperts);
  const [expertPayments, setExpertPayments] = useState<ExpertPayment[]>(initialExpertPayments);
  const [schoolTeachers, setSchoolTeachers] = useState<SchoolTeacher[]>(initialSchoolTeachers);
  const [schoolBatches, setSchoolBatches] = useState<SchoolBatch[]>(initialSchoolBatches);

  const [activeTab, setActiveTab] = useState<"tracker" | "language-school" | "top-chart">("tracker");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "Professional" | "Academic">("all");
  const [expertFilter, setExpertFilter] = useState<string>("");

  // Edit Expert Manual Count & Rate
  const [editingExpertId, setEditingExpertId] = useState<string | null>(null);
  const [editRabiulValue, setEditRabiulValue] = useState<string>("0");
  const [editRateValue, setEditRateValue] = useState<string>("2000");

  // Log Session Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newSessionNo, setNewSessionNo] = useState<number>(1);
  const [newSessionType, setNewSessionType] = useState<"Professional" | "Academic">("Professional");
  const [newCandidateName, setNewCandidateName] = useState("");
  const [newExpertId, setNewExpertId] = useState("");
  const [newNotes, setNewNotes] = useState("");

  // Record Payout Modal (Career Consultancy or Language School)
  const [payoutModal, setPayoutModal] = useState<{
    expertId: string;
    expertName: string;
    serviceType: "Career Consultancy" | "Language Class";
    defaultAmountBdt: number;
    batchCode?: string;
  } | null>(null);
  const [payAmountBdt, setPayAmountBdt] = useState<string>("");
  const [payRate, setPayRate] = useState<string>("142");
  const [payBatchCode, setPayBatchCode] = useState<string>("");
  const [payDate, setPayDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [payNotes, setPayNotes] = useState<string>("");

  // Adjust Teacher SCCG Portion Modal
  const [adjustTeacherModal, setAdjustTeacherModal] = useState<SchoolTeacher | null>(null);
  const [adjTeacherSharePct, setAdjTeacherSharePct] = useState<string>("70");
  const [adjTeacherBdt, setAdjTeacherBdt] = useState<string>("0");
  const [adjTeacherNote, setAdjTeacherNote] = useState<string>("");

  // Edit Batch Finance & SCCG Portion Modal
  const [editingBatch, setEditingBatch] = useState<SchoolBatch | null>(null);
  const [bCompletedSessions, setBCompletedSessions] = useState<string>("24");
  const [bTotalSessions, setBTotalSessions] = useState<string>("24");
  const [bGrossBdt, setBGrossBdt] = useState<string>("0");
  const [bTeacherPct, setBTeacherPct] = useState<string>("70");
  const [bSccgAdjBdt, setBSccgAdjBdt] = useState<string>("0");
  const [bSccgAdjNote, setBSccgAdjNote] = useState<string>("");
  const [bPayableBdt, setBPayableBdt] = useState<string>("0");
  const [bStatus, setBStatus] = useState<SchoolBatch["status"]>("running");

  // Create New Language Batch Modal
  const [showNewBatchModal, setShowNewBatchModal] = useState(false);
  const [nbCode, setNbCode] = useState("");
  const [nbLevel, setNbLevel] = useState("A1");
  const [nbTeacherId, setNbTeacherId] = useState("");
  const [nbStartDate, setNbStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [nbEndDate, setNbEndDate] = useState(() =>
    new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10)
  );
  const [nbTotalSessions, setNbTotalSessions] = useState("24");
  const [nbCompletedSessions, setNbCompletedSessions] = useState("0");
  const [nbStudents, setNbStudents] = useState("6");
  const [nbGrossBdt, setNbGrossBdt] = useState("60000");
  const [nbTeacherPct, setNbTeacherPct] = useState("70");
  const [nbSccgAdjBdt, setNbSccgAdjBdt] = useState("0");

  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Deduplicate display experts by normalized name
  const uniqueExperts = useMemo(() => {
    const byNorm = new Map<string, Expert>();
    const sorted = [...experts].sort((a, b) => Number(a.id) - Number(b.id));
    for (const e of sorted) {
      const n = norm(e.name);
      if (!n || n === "qa expert" || n === "muhammad hasnain") continue;
      const existing = byNorm.get(n);
      if (!existing) {
        byNorm.set(n, e);
      } else {
        const existingScore =
          (existing.updatedByRabiulCount || 0) +
          (existing.historicalLoggedCount || 0) +
          (existing.totalSessionsCompleted || 0);
        const currentScore =
          (e.updatedByRabiulCount || 0) +
          (e.historicalLoggedCount || 0) +
          (e.totalSessionsCompleted || 0);
        if (currentScore > existingScore) {
          byNorm.set(n, e);
        }
      }
    }
    return Array.from(byNorm.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [experts]);

  // Separate Career Consultancy vs Language Class payments
  const careerConsultancyPayments = useMemo(
    () =>
      expertPayments.filter(
        (p) =>
          (p.serviceType || "").toLowerCase() !== "language class" &&
          p.customerId !== "LANGUAGE-SCHOOL"
      ),
    [expertPayments]
  );

  const languageClassPayments = useMemo(
    () =>
      expertPayments.filter(
        (p) =>
          (p.serviceType || "").toLowerCase() === "language class" ||
          p.customerId === "LANGUAGE-SCHOOL"
      ),
    [expertPayments]
  );

  const expertStats: ExpertRowStat[] = useMemo(() => {
    return uniqueExperts.map((exp) => {
      const eNorm = norm(exp.name);
      const expSessions = sessions.filter((s) => {
        if (s.expertId && String(s.expertId) === String(exp.id)) return true;
        if (s.expertName && norm(s.expertName) === eNorm) return true;
        return false;
      });
      const completed = expSessions.filter((s) => s.status === "completed");
      const scheduled = expSessions.filter((s) => s.status === "scheduled" || s.status === "pending");
      const academicCount = completed.filter((s) => inferSessionType(s) === "Academic").length;
      const professionalCount = completed.length - academicCount;
      const loggedCompleted = completed.length;
      const updatedByRabiul = Number(exp.updatedByRabiulCount || 0);
      const totalSessions = Math.max(0, loggedCompleted + updatedByRabiul);
      const rateBdt = Number(exp.sessionRateBdt || DEFAULT_RATE_BDT);
      const totalPayableBdt = totalSessions * rateBdt;

      const myCareerPaid = careerConsultancyPayments.filter(
        (p) =>
          p.status === "paid" &&
          (String(p.expertId) === String(exp.id) || norm(p.expertName) === eNorm)
      );
      const paidBdt = myCareerPaid.reduce((s, p) => s + Number(p.amount || 0), 0);
      const paidEur = myCareerPaid.reduce(
        (s, p) =>
          s +
          (p.amountEur !== undefined
            ? Number(p.amountEur)
            : Number(p.amount || 0) / Number(p.conversionRate || 140)),
        0
      );
      const remainingBdt = Math.max(0, totalPayableBdt - paidBdt);

      return {
        expert: exp,
        loggedCompleted,
        scheduledCount: scheduled.length,
        academicCount,
        professionalCount,
        updatedByRabiul,
        totalSessions,
        rateBdt,
        totalPayableBdt,
        paidBdt,
        paidEur,
        remainingBdt,
      };
    });
  }, [uniqueExperts, sessions, careerConsultancyPayments]);

  const totals = useMemo(() => {
    const logged = expertStats.reduce((sum, r) => sum + r.loggedCompleted, 0);
    const rabiul = expertStats.reduce((sum, r) => sum + r.updatedByRabiul, 0);
    const total = expertStats.reduce((sum, r) => sum + r.totalSessions, 0);
    const activeExperts = expertStats.filter((r) => r.totalSessions > 0).length;
    const totalPayableBdt = expertStats.reduce((sum, r) => sum + r.totalPayableBdt, 0);
    const totalPaidBdt = expertStats.reduce((sum, r) => sum + r.paidBdt, 0);
    const totalRemainingBdt = expertStats.reduce((sum, r) => sum + r.remainingBdt, 0);
    return {
      logged,
      rabiul,
      total,
      activeExperts,
      totalPayableBdt,
      totalPaidBdt,
      totalRemainingBdt,
    };
  }, [expertStats]);

  // Language School Teacher & Batch Stats
  const teacherStats: TeacherRowStat[] = useMemo(() => {
    return schoolTeachers.map((teacher) => {
      const tNorm = norm(teacher.name);
      const tBatches = schoolBatches.filter(
        (b) =>
          b.teacherId === teacher.id ||
          (teacher.expertId && b.expertId && String(b.expertId) === String(teacher.expertId)) ||
          norm(b.teacherName) === tNorm
      );

      const completedSessions = tBatches.reduce(
        (s, b) => s + Number(b.completedSessions ?? (b.status === "completed" ? 24 : 12)),
        0
      );
      const totalSessions = tBatches.reduce((s, b) => s + Number(b.totalSessions ?? 24), 0);
      const grossBdt = tBatches.reduce((s, b) => s + Number(b.grossRevenueBdt || 0), 0);
      const baseShareBdt = tBatches.reduce((s, b) => {
        if (b.teacherPayableBdt !== undefined) return s + Number(b.teacherPayableBdt);
        const pct = Number(b.teacherSharePercent ?? teacher.revenueSharePercent ?? 70);
        return s + Math.round((Number(b.grossRevenueBdt || 0) * pct) / 100);
      }, 0);
      const batchAdjBdt = tBatches.reduce((s, b) => s + Number(b.sccgAdjustmentBdt || 0), 0);
      const teacherAdjBdt = Number(teacher.sccgAdjustmentBdt || 0);
      const sccgAdjustmentBdt = batchAdjBdt + teacherAdjBdt;
      const netPayableBdt = Math.max(0, baseShareBdt - teacherAdjBdt);
      const sccgPortionBdt = Math.max(0, grossBdt - netPayableBdt);

      const tPayments = languageClassPayments.filter(
        (p) =>
          (teacher.expertId && String(p.expertId) === String(teacher.expertId)) ||
          norm(p.expertName) === tNorm
      );
      const paidPayments = tPayments.filter((p) => p.status === "paid");
      const paidBdt = paidPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
      const paidEur = paidPayments.reduce(
        (s, p) =>
          s +
          (p.amountEur !== undefined
            ? Number(p.amountEur)
            : Number(p.amount || 0) / Number(p.conversionRate || 140)),
        0
      );
      const remainingBdt = Math.max(0, netPayableBdt - paidBdt);

      return {
        teacher,
        batches: tBatches,
        batchCount: tBatches.length,
        completedSessions,
        totalSessions,
        grossBdt,
        baseShareBdt,
        sccgPortionBdt,
        sccgAdjustmentBdt,
        netPayableBdt,
        paidBdt,
        paidEur,
        remainingBdt,
        payments: tPayments,
      };
    });
  }, [schoolTeachers, schoolBatches, languageClassPayments]);

  const languageTotals = useMemo(() => {
    const batches = schoolBatches.length;
    const completedSessions = teacherStats.reduce((s, t) => s + t.completedSessions, 0);
    const totalSessions = teacherStats.reduce((s, t) => s + t.totalSessions, 0);
    const grossBdt = teacherStats.reduce((s, t) => s + t.grossBdt, 0);
    const sccgPortionBdt = teacherStats.reduce((s, t) => s + t.sccgPortionBdt, 0);
    const payableBdt = teacherStats.reduce((s, t) => s + t.netPayableBdt, 0);
    const paidBdt = languageClassPayments
      .filter((p) => p.status === "paid")
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const paidEur = languageClassPayments
      .filter((p) => p.status === "paid")
      .reduce(
        (s, p) =>
          s +
          (p.amountEur !== undefined
            ? Number(p.amountEur)
            : Number(p.amount || 0) / Number(p.conversionRate || 140)),
        0
      );
    const remainingBdt = teacherStats.reduce((s, t) => s + t.remainingBdt, 0);
    return {
      batches,
      completedSessions,
      totalSessions,
      grossBdt,
      sccgPortionBdt,
      payableBdt,
      paidBdt,
      paidEur,
      remainingBdt,
    };
  }, [schoolBatches, teacherStats, languageClassPayments]);

  const filteredExpertStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expertStats.filter((r) => {
      if (expertFilter && String(r.expert.id) !== expertFilter) return false;
      if (!q) return true;
      return (
        r.expert.name.toLowerCase().includes(q) ||
        (r.expert.specialization || "").toLowerCase().includes(q)
      );
    });
  }, [expertStats, search, expertFilter]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const selectedExpert = uniqueExperts.find((e) => String(e.id) === expertFilter);
    const selectedNorm = selectedExpert ? norm(selectedExpert.name) : "";
    return sessions
      .filter((s) => {
        if (expertFilter) {
          const matchId = String(s.expertId || "") === expertFilter;
          const matchName = selectedNorm && norm(s.expertName) === selectedNorm;
          if (!matchId && !matchName) return false;
        }
        const stType = inferSessionType(s);
        if (typeFilter !== "all" && stType !== typeFilter) return false;
        if (!q) return true;
        return (
          (s.customerName || "").toLowerCase().includes(q) ||
          (s.expertName || "").toLowerCase().includes(q) ||
          (s.sessionTitle || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ta = new Date(a.scheduledAt || a.completedAt || a.createdAt || 0).getTime();
        const tb = new Date(b.scheduledAt || b.completedAt || b.createdAt || 0).getTime();
        return tb - ta;
      });
  }, [sessions, search, typeFilter, expertFilter, uniqueExperts]);

  const rankedExperts = useMemo(() => {
    return [...expertStats].sort(
      (a, b) =>
        b.totalSessions - a.totalSessions ||
        b.loggedCompleted - a.loggedCompleted ||
        a.expert.name.localeCompare(b.expert.name)
    );
  }, [expertStats]);

  const maxTotalSessions = useMemo(
    () => Math.max(1, ...rankedExperts.map((r) => r.totalSessions)),
    [rankedExperts]
  );

  function saveManualCount(expertId: string, loggedCompleted: number) {
    const desiredTotal = Math.max(0, Math.round(Number(editRabiulValue) || 0));
    const offsetCount = desiredTotal - loggedCompleted;
    const rateNum = Math.max(500, Math.round(Number(editRateValue) || DEFAULT_RATE_BDT));
    setBanner(null);
    startTransition(async () => {
      const res = await updateExpertManualSessionsAction(expertId, offsetCount, rateNum);
      if (res.success) {
        setExperts((prev) =>
          prev.map((e) =>
            String(e.id) === String(expertId)
              ? { ...e, updatedByRabiulCount: offsetCount, sessionRateBdt: rateNum }
              : e
          )
        );
        setEditingExpertId(null);
        setBanner({ type: "success", text: "Total sessions & rate updated." });
      } else {
        setBanner({ type: "error", text: res.error || "Failed to update count." });
      }
    });
  }

  function handleLogSession(e: React.FormEvent) {
    e.preventDefault();
    const chosen = uniqueExperts.find((ex) => String(ex.id) === newExpertId);
    if (!chosen || !newCandidateName.trim()) {
      setBanner({ type: "error", text: "Please select an expert and enter a candidate name." });
      return;
    }
    setBanner(null);
    startTransition(async () => {
      const res = await logCompletedSessionAction({
        dateIso: newDate,
        sessionNumber: newSessionNo,
        sessionType: newSessionType,
        candidateName: newCandidateName,
        expertId: String(chosen.id),
        expertName: chosen.name,
        notes: newNotes,
      });
      if (res.success && res.session) {
        setSessions((prev) => [res.session!, ...prev]);
        setShowAddModal(false);
        setNewCandidateName("");
        setNewNotes("");
        setBanner({ type: "success", text: `Session logged for ${chosen.name}.` });
      } else {
        setBanner({ type: "error", text: res.error || "Failed to log session." });
      }
    });
  }

  function openRecordPayout(opts: {
    expertId: string;
    expertName: string;
    serviceType: "Career Consultancy" | "Language Class";
    defaultAmountBdt: number;
    batchCode?: string;
  }) {
    setPayoutModal(opts);
    setPayAmountBdt(String(Math.max(2000, opts.defaultAmountBdt || 2000)));
    setPayRate("142");
    setPayBatchCode(opts.batchCode || "");
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayNotes("");
  }

  function handleRecordPayoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!payoutModal) return;
    const amt = Math.round(Number(payAmountBdt) || 0);
    const rate = Number(payRate) || 140;
    if (amt <= 0) {
      setBanner({ type: "error", text: "Please enter a valid BDT payout amount." });
      return;
    }
    setBanner(null);
    startTransition(async () => {
      const res = await recordExpertOrTeacherPayoutAction({
        expertId: payoutModal.expertId,
        expertName: payoutModal.expertName,
        serviceType: payoutModal.serviceType,
        amountBdt: amt,
        conversionRate: rate,
        batchCode: payBatchCode.trim() || undefined,
        status: "paid",
        dateIso: payDate,
        notes: payNotes,
      });
      if (res.success && res.payment) {
        setExpertPayments((prev) => [res.payment!, ...prev]);
        setPayoutModal(null);
        setBanner({
          type: "success",
          text: `Recorded ৳${amt.toLocaleString()} BDT (€${(amt / rate).toFixed(2)}) payment for ${payoutModal.expertName}.`,
        });
      } else {
        setBanner({ type: "error", text: res.error || "Failed to record payment." });
      }
    });
  }

  function openAdjustTeacher(t: SchoolTeacher) {
    setAdjustTeacherModal(t);
    setAdjTeacherSharePct(String(t.revenueSharePercent ?? 70));
    setAdjTeacherBdt(String(t.sccgAdjustmentBdt ?? 0));
    setAdjTeacherNote(t.sccgAdjustmentNote || "");
  }

  function handleSaveTeacherAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTeacherModal) return;
    const pct = Math.max(0, Math.min(100, Math.round(Number(adjTeacherSharePct) || 70)));
    const adjBdt = Math.round(Number(adjTeacherBdt) || 0);
    startTransition(async () => {
      const res = await updateLanguageTeacherAdjustmentAction({
        teacherId: adjustTeacherModal.id,
        revenueSharePercent: pct,
        sccgAdjustmentBdt: adjBdt,
        sccgAdjustmentNote: adjTeacherNote,
      });
      if (res.success) {
        setSchoolTeachers((prev) =>
          prev.map((item) =>
            item.id === adjustTeacherModal.id
              ? {
                  ...item,
                  revenueSharePercent: pct,
                  sccgAdjustmentBdt: adjBdt,
                  sccgAdjustmentNote: adjTeacherNote.trim(),
                }
              : item
          )
        );
        setAdjustTeacherModal(null);
        setBanner({
          type: "success",
          text: `Updated SCCG portion & share adjustment for ${adjustTeacherModal.name}.`,
        });
      } else {
        setBanner({ type: "error", text: res.error || "Failed to update teacher adjustment." });
      }
    });
  }

  function openEditBatchModal(b: SchoolBatch) {
    setEditingBatch(b);
    setBCompletedSessions(String(b.completedSessions ?? (b.status === "completed" ? 24 : 12)));
    setBTotalSessions(String(b.totalSessions ?? 24));
    const gross = Number(b.grossRevenueBdt || (b.totalRevenueEur || 360) * 140);
    const tPct = Number(b.teacherSharePercent ?? 70);
    const adj = Number(b.sccgAdjustmentBdt || 0);
    const payable =
      b.teacherPayableBdt !== undefined
        ? Number(b.teacherPayableBdt)
        : Math.max(0, Math.round((gross * tPct) / 100) - adj);
    setBGrossBdt(String(gross));
    setBTeacherPct(String(tPct));
    setBSccgAdjBdt(String(adj));
    setBSccgAdjNote(b.sccgAdjustmentNote || "");
    setBPayableBdt(String(payable));
    setBStatus(b.status);
  }

  function recalcBatchPayable(grossStr: string, pctStr: string, adjStr: string) {
    const g = Math.max(0, Number(grossStr) || 0);
    const p = Math.max(0, Math.min(100, Number(pctStr) || 70));
    const a = Number(adjStr) || 0;
    const net = Math.max(0, Math.round((g * p) / 100) - a);
    setBPayableBdt(String(net));
  }

  function handleSaveBatchFinance(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBatch) return;
    const completedSessions = Math.max(0, Math.round(Number(bCompletedSessions) || 0));
    const totalSessions = Math.max(1, Math.round(Number(bTotalSessions) || 24));
    const grossRevenueBdt = Math.max(0, Math.round(Number(bGrossBdt) || 0));
    const teacherSharePercent = Math.max(0, Math.min(100, Math.round(Number(bTeacherPct) || 70)));
    const sccgSharePercent = Math.max(0, 100 - teacherSharePercent);
    const sccgAdjustmentBdt = Math.round(Number(bSccgAdjBdt) || 0);
    const teacherPayableBdt = Math.max(0, Math.round(Number(bPayableBdt) || 0));

    startTransition(async () => {
      const res = await updateLanguageBatchFinanceAction({
        batchId: editingBatch.id,
        completedSessions,
        totalSessions,
        grossRevenueBdt,
        teacherSharePercent,
        sccgSharePercent,
        sccgAdjustmentBdt,
        sccgAdjustmentNote: bSccgAdjNote,
        teacherPayableBdt,
        status: bStatus,
      });
      if (res.success) {
        setSchoolBatches((prev) =>
          prev.map((item) =>
            item.id === editingBatch.id
              ? {
                  ...item,
                  completedSessions,
                  totalSessions,
                  grossRevenueBdt,
                  teacherSharePercent,
                  sccgSharePercent,
                  sccgAdjustmentBdt,
                  sccgAdjustmentNote: bSccgAdjNote.trim(),
                  teacherPayableBdt,
                  status: bStatus,
                }
              : item
          )
        );
        setEditingBatch(null);
        setBanner({
          type: "success",
          text: `Batch ${editingBatch.batchCode} session & SCCG adjustment updated.`,
        });
      } else {
        setBanner({ type: "error", text: res.error || "Failed to update batch." });
      }
    });
  }

  function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    const chosenTeacher = schoolTeachers.find((t) => t.id === nbTeacherId);
    if (!chosenTeacher || !nbCode.trim()) {
      setBanner({ type: "error", text: "Batch code and teacher are required." });
      return;
    }
    startTransition(async () => {
      const res = await createLanguageBatchFromTrackerAction({
        batchCode: nbCode,
        level: nbLevel,
        teacherId: chosenTeacher.id,
        teacherName: chosenTeacher.name,
        expertId: chosenTeacher.expertId,
        startDate: nbStartDate,
        endDate: nbEndDate,
        totalSessions: Number(nbTotalSessions) || 24,
        completedSessions: Number(nbCompletedSessions) || 0,
        enrolledStudents: Number(nbStudents) || 0,
        grossRevenueBdt: Number(nbGrossBdt) || 0,
        teacherSharePercent: Number(nbTeacherPct) || 70,
        sccgAdjustmentBdt: Number(nbSccgAdjBdt) || 0,
      });
      if (res.success && res.batch) {
        setSchoolBatches((prev) => [res.batch!, ...prev]);
        setShowNewBatchModal(false);
        setNbCode("");
        setBanner({
          type: "success",
          text: `Created Language Batch ${res.batch.batchCode} in portal Language School.`,
        });
      } else {
        setBanner({ type: "error", text: res.error || "Failed to create batch." });
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards — Career Consultancy + Finance */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Career Sessions</span>
            <Trophy className="w-4 h-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-foreground">{totals.total}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Cumulative completed sessions
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Per-Session Rate</span>
            <CreditCard className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            ৳2,000 <span className="text-xs font-normal text-muted-foreground">BDT</span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Standard consultancy honorarium
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Consultancy Payable</span>
            <Wallet className="w-4 h-4 text-blue-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-blue-600 dark:text-blue-400">
            ৳{totals.totalPayableBdt.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {totals.total} sessions × ৳2,000 BDT
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Consultancy Paid</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            ৳{totals.totalPaidBdt.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Remaining: ৳{totals.totalRemainingBdt.toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Language School Paid</span>
            <GraduationCap className="w-4 h-4 text-violet-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-violet-600 dark:text-violet-400">
            ৳{languageTotals.paidBdt.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            €{languageTotals.paidEur.toFixed(2)} across {languageTotals.batches} batches
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Active Experts</span>
            <Users className="w-4 h-4 text-teal-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-teal-600 dark:text-teal-400">
            {totals.activeExperts}{" "}
            <span className="text-sm font-normal text-muted-foreground">
              / {uniqueExperts.length}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            + {schoolTeachers.length} Language Teachers
          </p>
        </div>
      </div>

      {/* Tabs + Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="inline-flex flex-wrap rounded-xl bg-muted p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("tracker")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "tracker"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ListChecks className="w-4 h-4" />
            Career Consultancy &amp; Finance
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("language-school")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "language-school"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            Language School &amp; Batches ({schoolBatches.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("top-chart")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "top-chart"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Top Chart
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expert, teacher, batch, candidate..."
              className="w-full rounded-xl border border-input bg-background pl-9 pr-3 py-2 text-sm"
            />
          </div>
          {activeTab !== "language-school" && (
            <select
              value={expertFilter}
              onChange={(e) => setExpertFilter(e.target.value)}
              className="rounded-xl border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">All Experts</option>
              {uniqueExperts.map((e) => (
                <option key={e.id} value={String(e.id)}>
                  {e.name}
                </option>
              ))}
            </select>
          )}
          {activeTab === "language-school" ? (
            <>
              <Link
                href="/sccg/school/batches"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground hover:bg-muted"
              >
                <BookOpen className="w-4 h-4" />
                Portal Language School
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </Link>
              <button
                type="button"
                onClick={() => setShowNewBatchModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="w-4 h-4" />
                New Batch
              </button>
            </>
          ) : (
            <>
              <Link
                href="/sccg/finance/payouts"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground hover:bg-muted"
              >
                <Wallet className="w-4 h-4" />
                Finance Payouts
              </Link>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                <Plus className="w-4 h-4" />
                Log Session
              </button>
            </>
          )}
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

      {/* TAB 1: CAREER CONSULTANCY & FINANCE */}
      {activeTab === "tracker" && (
        <div className="space-y-6">
          {/* Expert Session & Finance Honorarium Table (Full Width) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Expert Consultancy Sessions &amp; Honorarium Calculation ({filteredExpertStats.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Each session pays <strong>৳2,000 BDT</strong> (Total Payable = Total Sessions × Rate). Includes historical payouts migrated from <em>SCCG Expert Payment</em>.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="max-h-[540px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/90 backdrop-blur border-b border-border text-xs text-muted-foreground">
                    <tr className="text-left">
                      <th className="py-2.5 px-3">Expert Name</th>
                      <th className="py-2.5 px-2.5 text-right">Total Sessions</th>
                      <th className="py-2.5 px-2.5 text-right">Rate / Session</th>
                      <th className="py-2.5 px-2.5 text-right">Total Payable (BDT)</th>
                      <th className="py-2.5 px-2.5 text-right">Paid (BDT)</th>
                      <th className="py-2.5 px-2.5 text-right">Remaining (BDT)</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpertStats.map((row) => {
                      const isEditing = editingExpertId === String(row.expert.id);
                      return (
                        <tr
                          key={row.expert.id}
                          className="border-b border-border/50 hover:bg-muted/30 transition"
                        >
                          <td className="py-2 px-3">
                            <div className="font-medium text-foreground">{row.expert.name}</div>
                            {row.scheduledCount > 0 && (
                              <div className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {row.scheduledCount} upcoming
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            {isEditing ? (
                              <input
                                type="number"
                                min={0}
                                value={editRabiulValue}
                                onChange={(e) => setEditRabiulValue(e.target.value)}
                                className="w-20 rounded-lg border border-input bg-background px-2 py-1 text-right text-xs font-bold"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingExpertId(String(row.expert.id));
                                  setEditRabiulValue(String(row.totalSessions));
                                  setEditRateValue(String(row.rateBdt));
                                }}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold text-foreground hover:bg-primary/10 hover:text-primary cursor-pointer"
                                title="Click to edit cumulative Total Sessions or Rate"
                              >
                                <span>{row.totalSessions}</span>
                                <Edit3 className="w-3 h-3 opacity-60 text-indigo-600 dark:text-indigo-400" />
                              </button>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-right text-xs text-muted-foreground">
                            {isEditing ? (
                              <div className="inline-flex items-center justify-end gap-1">
                                <input
                                  type="number"
                                  min={500}
                                  step={100}
                                  value={editRateValue}
                                  onChange={(e) => setEditRateValue(e.target.value)}
                                  className="w-20 rounded-lg border border-input bg-background px-2 py-1 text-right text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => saveManualCount(String(row.expert.id), row.loggedCompleted)}
                                  className="rounded-md bg-emerald-600 p-1 text-white hover:bg-emerald-500 cursor-pointer"
                                  title="Save"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingExpertId(null)}
                                  className="rounded-md bg-muted p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span>৳{row.rateBdt.toLocaleString()}</span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-right font-semibold text-blue-600 dark:text-blue-400">
                            ৳{row.totalPayableBdt.toLocaleString()}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            {row.paidBdt > 0 ? (
                              <div>
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  ৳{row.paidBdt.toLocaleString()}
                                </span>
                                <span className="block text-[10px] text-muted-foreground">
                                  €{row.paidEur.toFixed(2)}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">৳0</span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-right font-bold">
                            <span
                              className={
                                row.remainingBdt > 0
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-muted-foreground"
                              }
                            >
                              ৳{row.remainingBdt.toLocaleString()}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                openRecordPayout({
                                  expertId: String(row.expert.id),
                                  expertName: row.expert.name,
                                  serviceType: "Career Consultancy",
                                  defaultAmountBdt:
                                    row.remainingBdt > 0 ? row.remainingBdt : row.rateBdt,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-muted"
                            >
                              <Wallet className="w-3 h-3 text-primary" />
                              Pay
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-muted/60 border-t-2 border-border font-bold text-sm">
                    <tr>
                      <td className="py-2.5 px-3">Grand Total</td>
                      <td className="py-2.5 px-2.5 text-right">
                        {filteredExpertStats.reduce((s, r) => s + r.totalSessions, 0)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-xs text-muted-foreground">
                        ৳2,000
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-blue-600 dark:text-blue-400">
                        ৳
                        {filteredExpertStats
                          .reduce((s, r) => s + r.totalPayableBdt, 0)
                          .toLocaleString()}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-emerald-600 dark:text-emerald-400">
                        ৳
                        {filteredExpertStats
                          .reduce((s, r) => s + r.paidBdt, 0)
                          .toLocaleString()}
                      </td>
                      <td className="py-2.5 px-2.5 text-right text-amber-600 dark:text-amber-400">
                        ৳
                        {filteredExpertStats
                          .reduce((s, r) => s + r.remainingBdt, 0)
                          .toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          {/* Individual Session Delivery Log Table */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Session Delivery Log ({filteredSessions.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Every historical and portal-scheduled session — completed sessions automatically increment the expert&apos;s count and ৳2,000 BDT honorarium.
                </p>
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="rounded-xl border border-input bg-background px-3 py-1.5 text-xs font-medium"
              >
                <option value="all">All Session Types</option>
                <option value="Professional">Professional</option>
                <option value="Academic">Academic</option>
              </select>
            </div>

            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="max-h-[480px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/80 backdrop-blur border-b border-border text-xs text-muted-foreground">
                    <tr className="text-left">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Session No</th>
                      <th className="py-2.5 px-3">Session Type</th>
                      <th className="py-2.5 px-3">Candidate Name</th>
                      <th className="py-2.5 px-3">Expert Name</th>
                      <th className="py-2.5 px-3 text-right">Honorarium</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSessions.map((s) => {
                      const sType = inferSessionType(s);
                      return (
                        <tr
                          key={s.id}
                          className="border-b border-border/50 hover:bg-muted/30 transition"
                        >
                          <td className="py-2 px-3 whitespace-nowrap text-xs text-muted-foreground">
                            {fmtDate(s.scheduledAt || s.completedAt || s.createdAt)}
                          </td>
                          <td className="py-2 px-3 font-semibold text-xs">
                            {ordLabel(s.sessionNumber)}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                sType === "Academic"
                                  ? "bg-violet-500/10 text-violet-600 dark:text-violet-400"
                                  : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                              }`}
                            >
                              {sType}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-medium">{s.customerName || "—"}</td>
                          <td className="py-2 px-3">{s.expertName || "Unassigned"}</td>
                          <td className="py-2 px-3 text-right font-mono text-xs">
                            {s.status === "completed" ? "৳2,000" : "—"}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                s.status === "completed"
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                  : s.status === "scheduled"
                                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {s.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredSessions.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-8 text-center text-sm text-muted-foreground"
                        >
                          No sessions match the current filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LANGUAGE SCHOOL & BATCHES STATUS */}
      {activeTab === "language-school" && (
        <div className="space-y-6">
          {/* Language School Summary Banner */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-2xl border border-border bg-card p-4">
              <span className="text-xs text-muted-foreground">Total Batches &amp; Sessions</span>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {languageTotals.batches} Batches
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {languageTotals.completedSessions} / {languageTotals.totalSessions} class sessions delivered
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <span className="text-xs text-muted-foreground">Gross Batch Tuition</span>
              <p className="mt-1 text-2xl font-bold text-foreground">
                ৳{languageTotals.grossBdt.toLocaleString()}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Total student fees across batches
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <span className="text-xs text-muted-foreground">SCCG Portion (Retained)</span>
              <p className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                ৳{languageTotals.sccgPortionBdt.toLocaleString()}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                15%–30% SCCG share + adjustments
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <span className="text-xs text-muted-foreground">Total Teacher Payable</span>
              <p className="mt-1 text-2xl font-bold text-blue-600 dark:text-blue-400">
                ৳{languageTotals.payableBdt.toLocaleString()}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Net after SCCG portion adjustments
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <span className="text-xs text-muted-foreground">Paid vs Remaining</span>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                ৳{languageTotals.paidBdt.toLocaleString()}
              </p>
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5 font-semibold">
                Remaining: ৳{languageTotals.remainingBdt.toLocaleString()}
              </p>
            </div>
          </div>

          {/* Per-Teacher Batch, Session, Payable, Paid, Remaining & SCCG Portion Adjustment */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Language School Teachers — Batch Sessions, Payable, Paid &amp; SCCG Portion Adjustment
                </h2>
                <p className="text-xs text-muted-foreground">
                  Connected live to Portal Language School (<Link href="/sccg/school/team" className="underline text-primary">School Team</Link> &amp; <Link href="/sccg/school/batches" className="underline text-primary">Batches</Link>) and migrated from <em>SCCG Expert Payment</em> &amp; <em>SCCG Language Batch Details</em>.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/80 border-b border-border text-xs text-muted-foreground">
                    <tr className="text-left">
                      <th className="py-2.5 px-3">Teacher</th>
                      <th className="py-2.5 px-2.5">Batches</th>
                      <th className="py-2.5 px-2.5 text-right">Sessions Done</th>
                      <th className="py-2.5 px-2.5 text-right">Share Split</th>
                      <th className="py-2.5 px-2.5 text-right">Gross Tuition</th>
                      <th className="py-2.5 px-2.5 text-right">SCCG Portion</th>
                      <th className="py-2.5 px-2.5 text-right">SCCG Adj.</th>
                      <th className="py-2.5 px-2.5 text-right">Net Payable</th>
                      <th className="py-2.5 px-2.5 text-right">Paid (BDT / EUR)</th>
                      <th className="py-2.5 px-2.5 text-right">Remaining</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teacherStats
                      .filter(
                        (row) =>
                          !search.trim() ||
                          row.teacher.name.toLowerCase().includes(search.toLowerCase()) ||
                          row.batches.some((b) =>
                            b.batchCode.toLowerCase().includes(search.toLowerCase())
                          )
                      )
                      .map((row) => {
                        const tPct = Number(row.teacher.revenueSharePercent ?? 70);
                        const sPct = Math.max(0, 100 - tPct);
                        return (
                          <tr
                            key={row.teacher.id}
                            className="border-b border-border/50 hover:bg-muted/30 transition"
                          >
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-foreground">{row.teacher.name}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {row.teacher.email}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5">
                              <div className="flex flex-wrap gap-1">
                                {row.batches.map((b) => (
                                  <span
                                    key={b.id}
                                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      b.status === "completed"
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                    }`}
                                  >
                                    {b.batchCode}
                                  </span>
                                ))}
                                {row.batches.length === 0 && (
                                  <span className="text-xs text-muted-foreground">No batches</span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-semibold">
                              {row.completedSessions}{" "}
                              <span className="text-xs font-normal text-muted-foreground">
                                / {row.totalSessions}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-right text-xs">
                              <span className="font-semibold">{tPct}%</span> /{" "}
                              <span className="text-indigo-600 dark:text-indigo-400">{sPct}%</span>
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono text-xs">
                              ৳{row.grossBdt.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono text-xs text-indigo-600 dark:text-indigo-400">
                              ৳{row.sccgPortionBdt.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-2.5 text-right text-xs">
                              {row.sccgAdjustmentBdt !== 0 ? (
                                <span
                                  className={
                                    row.sccgAdjustmentBdt > 0
                                      ? "font-semibold text-amber-600"
                                      : "font-semibold text-emerald-600"
                                  }
                                  title={row.teacher.sccgAdjustmentNote || "SCCG Portion Adjustment"}
                                >
                                  {row.sccgAdjustmentBdt > 0 ? "-" : "+"}৳
                                  {Math.abs(row.sccgAdjustmentBdt).toLocaleString()}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">৳0</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-bold text-blue-600 dark:text-blue-400">
                              ৳{row.netPayableBdt.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-2.5 text-right">
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                ৳{row.paidBdt.toLocaleString()}
                              </span>
                              <span className="block text-[10px] text-muted-foreground">
                                €{row.paidEur.toFixed(2)} ({row.payments.length} payouts)
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-bold">
                              <span
                                className={
                                  row.remainingBdt > 0
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-emerald-600 dark:text-emerald-400"
                                }
                              >
                                ৳{row.remainingBdt.toLocaleString()}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openAdjustTeacher(row.teacher)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                                  title="Adjust SCCG Portion / Share %"
                                >
                                  <Sliders className="w-3 h-3 text-indigo-500" />
                                  SCCG Adj.
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openRecordPayout({
                                      expertId: String(row.teacher.expertId || row.teacher.id),
                                      expertName: row.teacher.name,
                                      serviceType: "Language Class",
                                      defaultAmountBdt:
                                        row.remainingBdt > 0 ? row.remainingBdt : 25000,
                                      batchCode: row.batches[0]?.batchCode,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:opacity-90"
                                >
                                  <Wallet className="w-3 h-3" />
                                  Pay
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* All Language Batches Breakdown & Session Status */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Language School Batches Status &amp; Per-Batch SCCG Portion ({schoolBatches.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Track batch sessions completed, student count, teacher share %, SCCG portion adjustment, and payable amount per batch.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/80 border-b border-border text-xs text-muted-foreground">
                    <tr className="text-left">
                      <th className="py-2.5 px-3">Batch Code</th>
                      <th className="py-2.5 px-2.5">Level</th>
                      <th className="py-2.5 px-2.5">Teacher</th>
                      <th className="py-2.5 px-2.5">Start Date</th>
                      <th className="py-2.5 px-2.5 text-center">Students</th>
                      <th className="py-2.5 px-2.5 text-right">Sessions Progress</th>
                      <th className="py-2.5 px-2.5 text-right">Teacher / SCCG %</th>
                      <th className="py-2.5 px-2.5 text-right">Gross (BDT)</th>
                      <th className="py-2.5 px-2.5 text-right">SCCG Adj.</th>
                      <th className="py-2.5 px-2.5 text-right">Teacher Payable</th>
                      <th className="py-2.5 px-2.5">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schoolBatches
                      .filter(
                        (b) =>
                          !search.trim() ||
                          b.batchCode.toLowerCase().includes(search.toLowerCase()) ||
                          (b.teacherName || "").toLowerCase().includes(search.toLowerCase())
                      )
                      .map((b) => {
                        const done = Number(
                          b.completedSessions ?? (b.status === "completed" ? 24 : 12)
                        );
                        const tot = Number(b.totalSessions ?? 24);
                        const tPct = Number(b.teacherSharePercent ?? 70);
                        const sPct = Number(b.sccgSharePercent ?? 100 - tPct);
                        const gross = Number(b.grossRevenueBdt || 0);
                        const adj = Number(b.sccgAdjustmentBdt || 0);
                        const payable =
                          b.teacherPayableBdt !== undefined
                            ? Number(b.teacherPayableBdt)
                            : Math.max(0, Math.round((gross * tPct) / 100) - adj);
                        return (
                          <tr
                            key={b.id}
                            className="border-b border-border/50 hover:bg-muted/30 transition"
                          >
                            <td className="py-2 px-3 font-mono font-bold text-foreground">
                              {b.batchCode}
                            </td>
                            <td className="py-2 px-2.5">
                              <span className="rounded bg-violet-500/10 px-2 py-0.5 text-xs font-semibold text-violet-600 dark:text-violet-400">
                                {b.level || b.courseName}
                              </span>
                            </td>
                            <td className="py-2 px-2.5 font-medium">{b.teacherName}</td>
                            <td className="py-2 px-2.5 text-xs text-muted-foreground">
                              {fmtDate(b.startDate)}
                            </td>
                            <td className="py-2 px-2.5 text-center text-xs">
                              {b.enrolledStudents || 0} / {b.maxStudents || 15}
                            </td>
                            <td className="py-2 px-2.5 text-right font-semibold">
                              {done} / {tot}
                            </td>
                            <td className="py-2 px-2.5 text-right text-xs">
                              <span className="font-semibold">{tPct}%</span> /{" "}
                              <span className="text-indigo-600 dark:text-indigo-400">{sPct}%</span>
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono text-xs">
                              ৳{gross.toLocaleString()}
                            </td>
                            <td className="py-2 px-2.5 text-right text-xs">
                              {adj !== 0 ? (
                                <span
                                  className={
                                    adj > 0 ? "text-amber-600 font-semibold" : "text-emerald-600 font-semibold"
                                  }
                                >
                                  {adj > 0 ? "-" : "+"}৳{Math.abs(adj).toLocaleString()}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">৳0</span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-right font-bold text-blue-600 dark:text-blue-400">
                              ৳{payable.toLocaleString()}
                            </td>
                            <td className="py-2 px-2.5">
                              <span
                                className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                  b.status === "completed"
                                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                    : b.status === "running" || b.status === "active"
                                    ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                                    : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                }`}
                              >
                                {b.status}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => openEditBatchModal(b)}
                                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                              >
                                <Edit3 className="w-3 h-3" />
                                Edit / Adjust
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Historical & Portal Language Class Payment Ledger */}
          <div className="space-y-3">
            <h2 className="text-base font-bold text-foreground">
              Language School Payment History ({languageClassPayments.length} Disbursements)
            </h2>
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="max-h-[380px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/80 border-b border-border text-xs text-muted-foreground">
                    <tr className="text-left">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Teacher</th>
                      <th className="py-2.5 px-3">Service / Batch Reference</th>
                      <th className="py-2.5 px-3 text-right">Amount (BDT)</th>
                      <th className="py-2.5 px-3 text-right">Conv. Rate</th>
                      <th className="py-2.5 px-3 text-right">In Euro (€)</th>
                      <th className="py-2.5 px-3">Notes</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {languageClassPayments.map((p) => {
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
                          <td className="py-2 px-3 text-xs text-muted-foreground whitespace-nowrap">
                            {fmtDate(p.paidAt || p.createdAt)}
                          </td>
                          <td className="py-2 px-3 font-semibold">{p.expertName}</td>
                          <td className="py-2 px-3 text-xs">{p.customerName || "Language School"}</td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                            ৳{Number(p.amount || 0).toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-xs text-muted-foreground">
                            {rate}
                          </td>
                          <td className="py-2 px-3 text-right font-semibold">
                            €{eur.toFixed(2)}
                          </td>
                          <td className="py-2 px-3 text-xs text-muted-foreground max-w-[260px] truncate">
                            {p.notes || "—"}
                          </td>
                          <td className="py-2 px-3">
                            <span className="inline-flex rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                              {p.status}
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
        </div>
      )}

      {/* TAB 3: TOP CHART */}
      {activeTab === "top-chart" && (
        <div className="space-y-6">
          {/* Podium Top 3 */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {rankedExperts.slice(0, 3).map((item, idx) => {
              const medals = [
                {
                  rank: "#1 Top Expert",
                  border: "border-amber-500/40 bg-gradient-to-br from-amber-500/15 via-card to-card",
                  badge: "bg-amber-500 text-white",
                },
                {
                  rank: "#2 Runner-Up",
                  border: "border-slate-400/40 bg-gradient-to-br from-slate-400/15 via-card to-card",
                  badge: "bg-slate-500 text-white",
                },
                {
                  rank: "#3 Top Performer",
                  border: "border-orange-500/40 bg-gradient-to-br from-orange-500/15 via-card to-card",
                  badge: "bg-orange-600 text-white",
                },
              ][idx];

              return (
                <div
                  key={item.expert.id}
                  className={`rounded-2xl border p-5 shadow-sm ${medals.border}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${medals.badge}`}
                    >
                      <Award className="w-3.5 h-3.5" />
                      {medals.rank}
                    </span>
                    <span className="text-3xl font-black text-foreground">
                      {item.totalSessions}
                    </span>
                  </div>
                  <h3 className="mt-3 text-lg font-bold text-foreground">
                    {item.expert.name}
                  </h3>
                  <p className="text-xs text-muted-foreground line-clamp-1">
                    {item.expert.specialization || "Career Consultant"}
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2 pt-3 border-t border-border/60 text-xs">
                    <div>
                      <span className="text-muted-foreground block">Total Sessions</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {item.totalSessions}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Total Honorarium</span>
                      <span className="font-bold text-blue-600 dark:text-blue-400">
                        ৳{item.totalPayableBdt.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Horizontal Bar Chart + Full Ranking */}
          <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  Expert Sessions &amp; Honorarium Leaderboard (Top Chart)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Ranked by total cumulative completed sessions.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" />
                  Total Sessions ({totals.total})
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {rankedExperts.map((row, index) => {
                const totalPct = (row.totalSessions / maxTotalSessions) * 100;
                return (
                  <div
                    key={row.expert.id}
                    className="rounded-xl border border-border/60 bg-background/60 p-3 hover:border-border transition"
                  >
                    <div className="flex items-center justify-between gap-3 text-sm mb-1.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                            index === 0
                              ? "bg-amber-500 text-white"
                              : index === 1
                              ? "bg-slate-500 text-white"
                              : index === 2
                              ? "bg-orange-600 text-white"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {index + 1}
                        </span>
                        <span className="font-semibold text-foreground truncate">
                          {row.expert.name}
                        </span>
                        {row.academicCount > 0 && (
                          <span className="text-[10px] rounded px-1.5 py-0.5 bg-violet-500/10 text-violet-600 dark:text-violet-400">
                            {row.academicCount} Academic
                          </span>
                        )}
                        {row.professionalCount > 0 && (
                          <span className="text-[10px] rounded px-1.5 py-0.5 bg-blue-500/10 text-blue-600 dark:text-blue-400">
                            {row.professionalCount} Professional
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                          ৳{row.totalPayableBdt.toLocaleString()}
                        </span>
                        <span className="text-base font-extrabold text-foreground w-8 text-right">
                          {row.totalSessions}
                        </span>
                      </div>
                    </div>

                    <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden flex">
                      {totalPct > 0 && (
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${totalPct}%` }}
                          title={`Total Sessions: ${row.totalSessions}`}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Log Completed Session */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Calendar className="w-5 h-5 text-primary" />
                Log Completed Expert Session
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleLogSession} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Session Date
                  </label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Session No
                  </label>
                  <select
                    value={newSessionNo}
                    onChange={(e) => setNewSessionNo(Number(e.target.value))}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value={1}>1st Session</option>
                    <option value={2}>2nd Session</option>
                    <option value={3}>3rd Session</option>
                    <option value={4}>4th Session</option>
                    <option value={5}>5th Session</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Session Type
                </label>
                <select
                  value={newSessionType}
                  onChange={(e) =>
                    setNewSessionType(e.target.value as "Professional" | "Academic")
                  }
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="Professional">Professional</option>
                  <option value="Academic">Academic</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Candidate Name
                </label>
                <input
                  list="tracker-candidates-list"
                  required
                  value={newCandidateName}
                  onChange={(e) => setNewCandidateName(e.target.value)}
                  placeholder="Enter or select candidate name..."
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
                <datalist id="tracker-candidates-list">
                  {candidates.map((c) => (
                    <option key={c.id} value={c.fullName} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Expert Name
                </label>
                <select
                  required
                  value={newExpertId}
                  onChange={(e) => setNewExpertId(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Select Expert...</option>
                  {uniqueExperts.map((ex) => (
                    <option key={ex.id} value={String(ex.id)}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Notes (Optional)
                </label>
                <input
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Optional session summary..."
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Saving..." : "Save Session"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Record Expert / Language Teacher Payout */}
      {payoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Wallet className="w-5 h-5 text-primary" />
                Record {payoutModal.serviceType} Payout
              </h3>
              <button
                type="button"
                onClick={() => setPayoutModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordPayoutSubmit} className="space-y-3">
              <div className="rounded-xl bg-muted/50 p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Recipient:</span>
                  <span className="font-bold text-foreground">{payoutModal.expertName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Service Category:</span>
                  <span className="font-semibold text-primary">{payoutModal.serviceType}</span>
                </div>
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
                    value={payAmountBdt}
                    onChange={(e) => setPayAmountBdt(e.target.value)}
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
                    value={payRate}
                    onChange={(e) => setPayRate(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs flex justify-between items-center">
                <span className="text-muted-foreground">Calculated Euro Equivalent:</span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  €
                  {(
                    (Number(payAmountBdt) || 0) / Math.max(1, Number(payRate) || 140)
                  ).toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                {payoutModal.serviceType === "Language Class" && (
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1">
                      Batch Code (Optional)
                    </label>
                    <input
                      value={payBatchCode}
                      onChange={(e) => setPayBatchCode(e.target.value)}
                      placeholder="e.g. A1-0425"
                      className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Payment Reference / Notes
                </label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g. Paid in EUR / Batch 5 settlement..."
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayoutModal(null)}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Recording..." : "Record Paid Payout"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Adjust Teacher SCCG Portion */}
      {adjustTeacherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Sliders className="w-5 h-5 text-indigo-500" />
                SCCG Portion Adjustment — {adjustTeacherModal.name}
              </h3>
              <button
                type="button"
                onClick={() => setAdjustTeacherModal(null)}
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTeacherAdjustment} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Teacher Revenue Share (%) — SCCG Portion is
                  {Math.max(0, 100 - (Number(adjTeacherSharePct) || 70))}%
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={adjTeacherSharePct}
                  onChange={(e) => setAdjTeacherSharePct(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Additional SCCG Portion Adjustment (BDT)
                </label>
                <input
                  type="number"
                  value={adjTeacherBdt}
                  onChange={(e) => setAdjTeacherBdt(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Positive value increases SCCG deduction (reduces teacher payable). Negative value adds a bonus to teacher payable.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Adjustment Note
                </label>
                <input
                  value={adjTeacherNote}
                  onChange={(e) => setAdjTeacherNote(e.target.value)}
                  placeholder="Reason for SCCG portion adjustment..."
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTeacherModal(null)}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Saving..." : "Save Adjustment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Batch Sessions & SCCG Adjustment */}
      {editingBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground">
                Batch {editingBatch.batchCode} — Sessions &amp; SCCG Portion
              </h3>
              <button
                type="button"
                onClick={() => setEditingBatch(null)}
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBatchFinance} className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Sessions Completed
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bCompletedSessions}
                    onChange={(e) => setBCompletedSessions(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Total Sessions
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={bTotalSessions}
                    onChange={(e) => setBTotalSessions(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Batch Status
                  </label>
                  <select
                    value={bStatus}
                    onChange={(e) => setBStatus(e.target.value as SchoolBatch["status"])}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="running">Running</option>
                    <option value="completed">Completed</option>
                    <option value="on-hold">On Hold</option>
                    <option value="planned">Planned</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Gross Batch Revenue (BDT)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bGrossBdt}
                    onChange={(e) => {
                      setBGrossBdt(e.target.value);
                      recalcBatchPayable(e.target.value, bTeacherPct, bSccgAdjBdt);
                    }}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Teacher Share % (SCCG: {Math.max(0, 100 - (Number(bTeacherPct) || 70))}%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={bTeacherPct}
                    onChange={(e) => {
                      setBTeacherPct(e.target.value);
                      recalcBatchPayable(bGrossBdt, e.target.value, bSccgAdjBdt);
                    }}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    SCCG Portion Adjustment (BDT)
                  </label>
                  <input
                    type="number"
                    value={bSccgAdjBdt}
                    onChange={(e) => {
                      setBSccgAdjBdt(e.target.value);
                      recalcBatchPayable(bGrossBdt, bTeacherPct, e.target.value);
                    }}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Net Teacher Payable (BDT)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bPayableBdt}
                    onChange={(e) => setBPayableBdt(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm font-bold text-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  SCCG Adjustment Note
                </label>
                <input
                  value={bSccgAdjNote}
                  onChange={(e) => setBSccgAdjNote(e.target.value)}
                  placeholder="Optional note on SCCG portion or fee adjustment..."
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBatch(null)}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Saving..." : "Save Batch Finance"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create New Language Batch */}
      {showNewBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-primary" />
                Add Language School Batch
              </h3>
              <button
                type="button"
                onClick={() => setShowNewBatchModal(false)}
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBatch} className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Batch Code
                  </label>
                  <input
                    required
                    value={nbCode}
                    onChange={(e) => setNbCode(e.target.value)}
                    placeholder="e.g. A1-0926"
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Level
                  </label>
                  <select
                    value={nbLevel}
                    onChange={(e) => setNbLevel(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="A1">German A1</option>
                    <option value="A2">German A2</option>
                    <option value="B1">German B1</option>
                    <option value="B2">German B2</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Students
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={nbStudents}
                    onChange={(e) => setNbStudents(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Teacher
                </label>
                <select
                  required
                  value={nbTeacherId}
                  onChange={(e) => setNbTeacherId(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Select Language Teacher...</option>
                  {schoolTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.revenueSharePercent ?? 70}% share)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={nbStartDate}
                    onChange={(e) => setNbStartDate(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={nbEndDate}
                    onChange={(e) => setNbEndDate(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Completed Sessions
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={nbCompletedSessions}
                    onChange={(e) => setNbCompletedSessions(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Total Batch Sessions
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={nbTotalSessions}
                    onChange={(e) => setNbTotalSessions(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Gross Tuition (BDT)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={nbGrossBdt}
                    onChange={(e) => setNbGrossBdt(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Teacher Share %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={nbTeacherPct}
                    onChange={(e) => setNbTeacherPct(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    SCCG Adj. (BDT)
                  </label>
                  <input
                    type="number"
                    value={nbSccgAdjBdt}
                    onChange={(e) => setNbSccgAdjBdt(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewBatchModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Creating..." : "Create Batch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
