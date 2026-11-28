"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  History,
  Paperclip,
  Search,
  Video,
  X,
} from "lucide-react";
import type { Session } from "@/types";
import { SESSION_LOGIC } from "@/app/(portal)/sccg/assign-expert/AssignExpertClient";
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

function formatTimeRange(iso?: string, durationMinutes = 60, tz = BOOKING_TZ): string {
  const res = formatIsoInTimeZone(iso, tz, durationMinutes);
  return res ? `${res.rangeStr} ${res.tzShort}` : "—";
}

export default function CustomerSessionsClient({
  sessions,
  initialTab = "upcoming",
}: {
  sessions: Session[];
  initialTab?: TabKey;
}) {
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [popupSession, setPopupSession] = useState<Session | null>(null);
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

  const filterList = (list: Session[]) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => {
      const candName = (s.customerName || "").toLowerCase();
      const candType = formatCandidateType(s).toLowerCase();
      const title = resolveSessionTitle(s).toLowerCase();
      const expert = (s.expertName || "").toLowerCase();
      return candName.includes(q) || candType.includes(q) || title.includes(q) || expert.includes(q);
    });
  };

  const filteredUpcoming = useMemo(() => filterList(upcomingSessions), [upcomingSessions, searchQuery]);
  const filteredCompleted = useMemo(() => filterList(completedSessions), [completedSessions, searchQuery]);
  const filteredHistory = useMemo(
    () =>
      filterList(
        [...sessions].sort((a, b) => a.sessionNumber - b.sessionNumber)
      ),
    [sessions, searchQuery]
  );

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
            View your scheduled sessions, completed sessions, and full session history.
          </p>
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search session or expert..."
            className="w-full rounded-xl border border-input bg-background pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
      </div>

      {/* 3 Reference Tabs */}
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
                <th className="py-3.5 px-4">Expert</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Time (1h)</th>
                <th className="py-3.5 px-4">Session Note</th>
                <th className="py-3.5 px-4">Meeting link</th>
              </tr>
            </thead>
            <tbody>
              {filteredUpcoming.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                    No upcoming sessions scheduled yet.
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
                    <td className="py-3.5 px-4 text-foreground">{s.expertName || "Assigned Expert"}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{formatDate(s.scheduledAt, userTz)}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{formatTimeRange(s.scheduledAt, s.durationMinutes || 60, userTz)}</td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => setPopupSession(s)}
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
                <th className="py-3.5 px-4">Expert</th>
                <th className="py-3.5 px-4">Completed on</th>
                <th className="py-3.5 px-4">Session Note</th>
              </tr>
            </thead>
            <tbody>
              {filteredCompleted.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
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
                    <td className="py-3.5 px-4 text-foreground">{s.expertName || "—"}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{formatDate(s.completedAt || s.scheduledAt, userTz)}</td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => setPopupSession(s)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        View Details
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
                <th className="py-3.5 px-4">Expert</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4">Time (1h)</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Session Note</th>
                <th className="py-3.5 px-4">Meeting link</th>
              </tr>
            </thead>
            <tbody>
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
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
                    <td className="py-3.5 px-4 text-foreground">{s.expertName || "—"}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{formatDate(s.completedAt || s.scheduledAt, userTz)}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{formatTimeRange(s.scheduledAt, s.durationMinutes || 60, userTz)}</td>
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
                        onClick={() => setPopupSession(s)}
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
          <div className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden animate-in fade-in-0 zoom-in-95">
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
                  Assigned Expert: <span className="font-semibold text-foreground">{popupSession.expertName || "SCCG Expert Advisor"}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPopupSession(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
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
                    {formatTimeRange(popupSession.scheduledAt, popupSession.durationMinutes || 60, userTz)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">MS Teams Meeting</span>
                  {popupSession.meetingUrl ? (
                    <a
                      href={popupSession.meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline mt-0.5"
                    >
                      Join Teams Meeting <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-muted-foreground mt-0.5 block">Not provided</span>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                  Session Agenda & Curriculum Details
                </label>
                <div className="rounded-xl border border-border bg-muted/30 p-3.5 text-xs whitespace-pre-line leading-relaxed text-foreground">
                  {resolveSessionAgenda(popupSession) || "No curriculum agenda specified."}
                </div>
              </div>

              {popupSession.notes && (
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                    Session Instructions & Preparation Notes
                  </label>
                  <div className="rounded-xl border border-border bg-amber-500/5 p-3.5 text-xs whitespace-pre-line text-foreground">
                    {popupSession.notes}
                  </div>
                </div>
              )}

              {popupSession.expertNotes && (
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                    Expert Feedback & Summary
                  </label>
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs whitespace-pre-line text-foreground">
                    {popupSession.expertNotes}
                  </div>
                </div>
              )}

              {popupSession.attachmentUrl && (
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                    Attached Document
                  </label>
                  <a
                    href={popupSession.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl border border-border bg-background hover:bg-muted px-3.5 py-2 text-xs font-semibold text-primary transition-colors"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    View Attached Document
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
              <button
                type="button"
                onClick={() => setPopupSession(null)}
                className="rounded-xl border border-border bg-background hover:bg-muted px-4 py-2 text-xs font-semibold text-foreground transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
