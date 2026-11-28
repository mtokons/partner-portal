"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  History,
  Paperclip,
  Search,
  Send,
  Video,
  X,
} from "lucide-react";
import type { Session } from "@/types";
import { SESSION_LOGIC } from "@/app/(portal)/sccg/assign-expert/AssignExpertClient";
import { saveExpertSessionNotesAction } from "./[id]/actions";
import { sendSessionFeedbackEmailAction } from "@/app/actions/session-feedback";
import UniversalSessionInputSheetForm from "@/components/sessions/UniversalSessionInputSheetForm";
import {
  createEmptyFeedbackSheet,
  parseFeedbackSheet,
  serializeFeedbackSheet,
  type UniversalSessionFeedbackSheet,
} from "@/lib/session-feedback-template";
import {
  BOOKING_TZ,
  detectBrowserTimeZone,
  formatIsoInTimeZone,
  getTimeZoneInfo,
} from "@/lib/session-booking-shared";

type TabKey = "upcoming" | "completed" | "history";

function formatCandidateType(session: Session): string {
  const raw = (session.candidateType || "").trim();
  if (!raw) return "Student";
  const lower = raw.toLowerCase();
  if (lower.includes("ausbildung")) return "Ausbildung";
  if (lower.includes("employment") || lower.includes("opportunity") || lower.includes("job")) return "Job searching";
  if (lower.includes("student") || lower.includes("academic") || lower.includes("visa")) return "Student";
  return raw;
}

function resolveSessionTitle(session: Session): string {
  if (session.sessionTitle && session.sessionTitle.trim()) {
    return session.sessionTitle.trim();
  }
  const cat = session.candidateType || "Student Visa";
  const fromLogic =
    SESSION_LOGIC[cat]?.[session.sessionNumber]?.title ||
    SESSION_LOGIC["Student Visa"]?.[session.sessionNumber]?.title;
  return fromLogic || `Session ${session.sessionNumber}`;
}

function resolveSessionAgenda(session: Session): string {
  if (session.sessionDetailsOverride && session.sessionDetailsOverride.trim()) {
    return session.sessionDetailsOverride.trim();
  }
  const cat = session.candidateType || "Student Visa";
  const details =
    SESSION_LOGIC[cat]?.[session.sessionNumber]?.details ||
    SESSION_LOGIC["Student Visa"]?.[session.sessionNumber]?.details;
  if (details?.length) {
    return details.map((d) => `• ${d}`).join("\n");
  }
  return "";
}

function formatDate(iso?: string, tz = BOOKING_TZ): string {
  const res = formatIsoInTimeZone(iso, tz);
  return res ? res.dateStr : "—";
}

function formatTime(iso?: string, tz = BOOKING_TZ): string {
  const res = formatIsoInTimeZone(iso, tz);
  return res ? `${res.timeStr} ${res.tzShort}` : "—";
}

export default function ExpertSessionsClient({
  sessions,
  initialTab = "upcoming",
}: {
  sessions: Session[];
  initialTab?: TabKey;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCandidateFilter, setSelectedCandidateFilter] = useState<string>("all");
  const [popupSession, setPopupSession] = useState<Session | null>(null);
  const [sheetDraft, setSheetDraft] = useState<UniversalSessionFeedbackSheet>(() =>
    createEmptyFeedbackSheet()
  );
  const [durationDraft, setDurationDraft] = useState<number>(60);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [userTz, setUserTz] = useState<string>(BOOKING_TZ);

  useEffect(() => {
    setUserTz(detectBrowserTimeZone());
  }, []);

  const tzInfo = useMemo(() => getTimeZoneInfo(userTz), [userTz]);

  const upcomingSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === "scheduled" || s.status === "pending" || s.status === "rescheduled")
        .sort((a, b) => new Date(a.scheduledAt || a.createdAt).getTime() - new Date(b.scheduledAt || b.createdAt).getTime()),
    [sessions]
  );

  const completedSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status === "completed")
        .sort((a, b) => new Date(b.completedAt || b.scheduledAt || b.createdAt).getTime() - new Date(a.completedAt || a.scheduledAt || a.createdAt).getTime()),
    [sessions]
  );

  const candidateOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sessions) {
      const key = s.customerId || s.customerName || s.id;
      const label = s.customerName || s.customerId || "Candidate";
      if (!map.has(key)) map.set(key, label);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [sessions]);

  const filterList = (list: Session[]) => {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((s) => {
      if (selectedCandidateFilter !== "all") {
        const key = s.customerId || s.customerName || s.id;
        if (key !== selectedCandidateFilter) return false;
      }
      if (!q) return true;
      const candName = (s.customerName || "").toLowerCase();
      const candType = formatCandidateType(s).toLowerCase();
      const title = resolveSessionTitle(s).toLowerCase();
      return candName.includes(q) || candType.includes(q) || title.includes(q);
    });
  };

  const filteredUpcoming = useMemo(() => filterList(upcomingSessions), [upcomingSessions, searchQuery, selectedCandidateFilter]);
  const filteredCompleted = useMemo(() => filterList(completedSessions), [completedSessions, searchQuery, selectedCandidateFilter]);
  const filteredHistory = useMemo(
    () =>
      filterList(
        [...sessions].sort((a, b) => {
          const nameCmp = (a.customerName || "").localeCompare(b.customerName || "");
          if (nameCmp !== 0) return nameCmp;
          return a.sessionNumber - b.sessionNumber;
        })
      ),
    [sessions, searchQuery, selectedCandidateFilter]
  );

  function openNotePopup(session: Session, startInPreview = false) {
    setPopupSession(session);
    const dur = session.durationMinutes || 60;
    setDurationDraft(dur);
    const parsed = parseFeedbackSheet(session.expertNotes, {
      candidateNameOrId: session.customerName || session.customerId || "Candidate",
      candidateTypeOrGoal: formatCandidateType(session),
      sessionTitleOrNumber: `${resolveSessionTitle(session)} (Session ${session.sessionNumber} of ${session.totalSessions})`,
      expertName: session.expertName || "",
      dateAndDuration: `${formatDate(session.completedAt || session.scheduledAt, userTz)} / ${dur} min`,
      status: "completed",
    });
    setSheetDraft(parsed);
    setFeedbackBanner(null);
    if (startInPreview || (session.status === "completed" && session.expertNotes?.trim())) {
      setPreviewUrl(`/api/session-feedback-pdf?id=${encodeURIComponent(session.id)}&v=${Date.now()}`);
    } else {
      setPreviewUrl(null);
    }
  }

  function closePopup() {
    setPopupSession(null);
    setPreviewUrl(null);
    setFeedbackBanner(null);
  }

  // Saves the structured feedback sheet, then opens the PDF preview so the expert can review before emailing.
  function handleSaveNotes(markCompleted: boolean, openPreview = true) {
    if (!popupSession) return;
    const serialized = serializeFeedbackSheet(sheetDraft);
    startTransition(async () => {
      const res = await saveExpertSessionNotesAction({
        sessionId: popupSession.id,
        expertNotes: serialized,
        markCompleted,
        durationMinutes: durationDraft,
      });
      if (res.success) {
        router.refresh();
        if (markCompleted || openPreview) {
          setFeedbackBanner({
            type: "success",
            message: markCompleted
              ? "Session completed & Universal Report generated. Review the PDF below, then click 'Send PDF to Client'."
              : "Report saved. Review the formatted PDF below, then click 'Send PDF to Client'.",
          });
          setPreviewUrl(`/api/session-feedback-pdf?id=${encodeURIComponent(popupSession.id)}&v=${Date.now()}`);
          return;
        }
        setFeedbackBanner({
          type: "success",
          message: "Session report saved.",
        });
      } else {
        setFeedbackBanner({
          type: "error",
          message: res.error || "Failed to save session report.",
        });
      }
    });
  }

  function handleSendFeedback() {
    if (!popupSession) return;
    startTransition(async () => {
      const res = await sendSessionFeedbackEmailAction(popupSession.id);
      if (res.success) {
        setFeedbackBanner({ type: "success", message: `Feedback PDF emailed to ${res.sentTo}.` });
        setTimeout(closePopup, 1500);
      } else {
        setFeedbackBanner({ type: "error", message: res.error || "Failed to send feedback email." });
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground">My Session</h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
              <Globe className="w-3 h-3" /> Times shown in {tzInfo.friendly} ({tzInfo.shortLabel})
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            View assigned upcoming sessions, completed sessions, and full candidate session history.
          </p>
        </div>

        {/* Search & Candidate Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search candidate or session..."
              className="w-full rounded-xl border border-input bg-background pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
          {activeTab === "history" && (
            <select
              value={selectedCandidateFilter}
              onChange={(e) => setSelectedCandidateFilter(e.target.value)}
              className="rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="all">All Candidates</option>
              {candidateOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* 3 Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("upcoming")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
            activeTab === "upcoming"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <Clock className="w-4 h-4" />
          Upcoming Session ({upcomingSessions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("completed")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
            activeTab === "completed"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          Completed Session ({completedSessions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
            activeTab === "history"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <History className="w-4 h-4" />
          Candidate session history ({sessions.length})
        </button>
      </div>

      {/* TAB 1: UPCOMING SESSION */}
      {activeTab === "upcoming" && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-muted-foreground border-b border-border bg-muted/40">
                <th className="py-3.5 px-4">Candidate name</th>
                <th className="py-3.5 px-4">Candidate type</th>
                <th className="py-3.5 px-4">Session Title</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Time</th>
                <th className="py-3.5 px-4">Session Note</th>
                <th className="py-3.5 px-4">Meeting link</th>
              </tr>
            </thead>
            <tbody>
              {filteredUpcoming.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                    No upcoming sessions assigned yet.
                  </td>
                </tr>
              ) : (
                filteredUpcoming.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 hover:bg-muted/20 transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-foreground">{s.customerName || "—"}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary">
                        {formatCandidateType(s)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-foreground">{resolveSessionTitle(s)}</div>
                      <div className="text-xs text-muted-foreground">
                        Session {s.sessionNumber} of {s.totalSessions}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{formatDate(s.scheduledAt, userTz)}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{formatTime(s.scheduledAt, userTz)}</td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => openNotePopup(s)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        View Details
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      {s.meetingUrl ? (
                        <a
                          href={s.meetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors"
                        >
                          <Video className="w-3.5 h-3.5" />
                          Join Meeting
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">Not set</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: COMPLETED SESSION */}
      {activeTab === "completed" && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-muted-foreground border-b border-border bg-muted/40">
                <th className="py-3.5 px-4">Candidate name</th>
                <th className="py-3.5 px-4">Candidate type</th>
                <th className="py-3.5 px-4">Session Title</th>
                <th className="py-3.5 px-4">Completed on</th>
                <th className="py-3.5 px-4">Session Note</th>
              </tr>
            </thead>
            <tbody>
              {filteredCompleted.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    No completed sessions found.
                  </td>
                </tr>
              ) : (
                filteredCompleted.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 hover:bg-muted/20 transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-foreground">{s.customerName || "—"}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                        {formatCandidateType(s)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-foreground">{resolveSessionTitle(s)}</div>
                      <div className="text-xs text-muted-foreground">
                        Session {s.sessionNumber} of {s.totalSessions}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {formatDate(s.completedAt || s.scheduledAt, userTz)}{" "}
                      <span className="text-xs text-muted-foreground">
                        {s.completedAt ? formatTime(s.completedAt, userTz) : ""}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => openNotePopup(s, true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        View PDF Report
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: CANDIDATE SESSION HISTORY */}
      {activeTab === "history" && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-muted-foreground border-b border-border bg-muted/40">
                <th className="py-3.5 px-4">Candidate name</th>
                <th className="py-3.5 px-4">Candidate type</th>
                <th className="py-3.5 px-4">Session Title</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Time</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Session Note</th>
                <th className="py-3.5 px-4">Meeting link</th>
              </tr>
            </thead>
            <tbody>
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                    No session history available.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((s) => (
                  <tr key={s.id} className="border-b border-border/60 hover:bg-muted/20 transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-foreground">{s.customerName || "—"}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary">
                        {formatCandidateType(s)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-foreground">{resolveSessionTitle(s)}</div>
                      <div className="text-xs text-muted-foreground">
                        Session {s.sessionNumber} of {s.totalSessions}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {formatDate(s.completedAt || s.scheduledAt, userTz)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {formatTime(s.completedAt || s.scheduledAt, userTz)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase ${
                          s.status === "completed"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400"
                            : s.status === "scheduled"
                            ? "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400"
                            : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300"
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => openNotePopup(s)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        View Details
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      {s.meetingUrl ? (
                        <a
                          href={s.meetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline text-xs font-semibold"
                        >
                          Join <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SESSION NOTE DETAILS POPUP MODAL */}
      {popupSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-5xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden animate-in fade-in-0 zoom-in-95">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-border bg-muted/40 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-primary/10 text-primary">
                    {formatCandidateType(popupSession)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Session #{popupSession.sessionNumber} of {popupSession.totalSessions}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-foreground mt-1">
                  {resolveSessionTitle(popupSession)}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Candidate: <span className="font-semibold text-foreground">{popupSession.customerName || "—"}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                {popupSession.expertNotes?.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewUrl(
                        previewUrl
                          ? null
                          : `/api/session-feedback-pdf?id=${encodeURIComponent(popupSession.id)}&v=${Date.now()}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {previewUrl ? "Edit Input Sheet Form" : "View PDF Report"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closePopup}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              {feedbackBanner && (
                <div
                  className={`rounded-xl px-4 py-3 text-sm font-medium border ${
                    feedbackBanner.type === "success"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-destructive/40 bg-destructive/10 text-destructive"
                  }`}
                >
                  {feedbackBanner.message}
                </div>
              )}

              {previewUrl ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-2.5 text-xs">
                    <span className="font-semibold text-foreground">
                      Formatted Report PDF Preview (SCCG Career Lab Germany — Session Overview)
                    </span>
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      Open PDF in New Tab <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <iframe
                    src={previewUrl}
                    title="Feedback PDF preview"
                    className="w-full h-[65vh] rounded-xl border border-border bg-white"
                  />
                </div>
              ) : (
              <>
              {/* Schedule & Meeting Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-border bg-muted/20 p-3.5 text-xs">
                <div>
                  <span className="text-muted-foreground block">Date</span>
                  <span className="font-semibold text-foreground mt-0.5 block">
                    {formatDate(popupSession.completedAt || popupSession.scheduledAt, userTz)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Time ({tzInfo.shortLabel})</span>
                  <span className="font-semibold text-foreground mt-0.5 block">
                    {formatTime(popupSession.completedAt || popupSession.scheduledAt, userTz)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Meeting Link</span>
                  {popupSession.meetingUrl ? (
                    <a
                      href={popupSession.meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline mt-0.5"
                    >
                      Open Meeting <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-muted-foreground mt-0.5 block">Not provided</span>
                  )}
                </div>
              </div>

              {/* Session Agenda & Curriculum Points */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                  Session Agenda & Curriculum Details
                </label>
                <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs whitespace-pre-line leading-relaxed text-foreground">
                  {resolveSessionAgenda(popupSession) || "No curriculum agenda specified."}
                </div>
              </div>

              {/* Admin / Assignment Notes */}
              {popupSession.notes && (
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                    Assigned Session Note & Instructions
                  </label>
                  <div className="rounded-xl border border-border bg-amber-500/5 p-3.5 text-xs whitespace-pre-line text-foreground">
                    {popupSession.notes}
                  </div>
                </div>
              )}

              {/* Attached CV / Dossier */}
              {popupSession.attachmentUrl && (
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                    Candidate CV / Dossier Attachment
                  </label>
                  <a
                    href={popupSession.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-border bg-background hover:bg-muted px-3.5 py-2 text-xs font-semibold text-primary transition-colors"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    View Attached Candidate Document
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {/* Guided Universal Expert Session Input Sheet */}
              <div className="pt-2 border-t border-border">
                <UniversalSessionInputSheetForm
                  sheet={sheetDraft}
                  onChange={setSheetDraft}
                  durationMinutes={durationDraft}
                  onDurationChange={(min) => {
                    setDurationDraft(min);
                    setSheetDraft((prev) => ({
                      ...prev,
                      dateAndDuration: `${formatDate(popupSession.completedAt || popupSession.scheduledAt, userTz)} / ${min} min`,
                    }));
                  }}
                  showDurationInput={popupSession.status !== "completed"}
                />
              </div>
              </>
              )}
            </div>

            {/* Modal Footer */}
            {previewUrl ? (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
              <button
                type="button"
                disabled={isPending}
                onClick={() => { setPreviewUrl(null); setFeedbackBanner(null); }}
                className="rounded-xl border border-border bg-background hover:bg-muted px-4 py-2 text-xs font-semibold text-foreground transition-colors disabled:opacity-50 cursor-pointer"
              >
                Edit Report Form
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={closePopup}
                className="rounded-xl border border-border bg-background hover:bg-muted px-4 py-2 text-xs font-semibold text-foreground transition-colors disabled:opacity-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSendFeedback}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {isPending ? "Sending..." : "Send PDF to Client"}
              </button>
            </div>
            ) : (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
              <button
                type="button"
                onClick={closePopup}
                className="rounded-xl border border-border bg-background hover:bg-muted px-4 py-2 text-xs font-semibold text-foreground transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleSaveNotes(false, true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {isPending ? "Generating PDF..." : "Save & Preview PDF Report"}
              </button>
              {popupSession.status !== "completed" && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleSaveNotes(true, true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isPending ? "Completing..." : "Complete Session & Generate PDF"}
                </button>
              )}
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
