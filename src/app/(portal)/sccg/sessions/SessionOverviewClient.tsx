"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Search, ExternalLink, Users, CheckCircle2, Clock, XCircle, RefreshCw, FileText, Globe, Send, X } from "lucide-react";
import type { Candidate, Expert, Session, SessionStatus } from "@/types";
import { sendSessionFeedbackEmailAction } from "@/app/actions/session-feedback";
import { stripFeedbackJsonMarker } from "@/lib/session-feedback-template";
import {
  BOOKING_TZ,
  detectBrowserTimeZone,
  formatIsoInTimeZone,
  getTimeZoneInfo,
} from "@/lib/session-booking-shared";

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300",
  scheduled: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  completed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400",
  cancelled: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  rescheduled: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
};

const STATUS_FILTERS: (SessionStatus | "all")[] = ["all", "pending", "scheduled", "completed", "cancelled", "rescheduled"];

function findCandidate(session: Session, candidates: Candidate[]): Candidate | undefined {
  const ids = [session.customerId, session.customerPackageId].filter(Boolean).map(String);
  const name = (session.customerName || "").trim().toLowerCase();
  return (
    candidates.find((c) => ids.includes(String(c.id)) || ids.includes(String(c.sccgId))) ||
    (name ? candidates.find((c) => (c.fullName || "").trim().toLowerCase() === name) : undefined)
  );
}

function fmt(iso?: string, tz = BOOKING_TZ): string {
  const res = formatIsoInTimeZone(iso, tz);
  return res ? `${res.dateStr} ${res.timeStr} ${res.tzShort}` : "—";
}

export default function SessionOverviewClient({
  sessions,
  experts,
  candidates,
}: {
  sessions: Session[];
  experts: Expert[];
  candidates: Candidate[];
}) {
  const [query, setQuery] = useState("");
  const [expertFilter, setExpertFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<SessionStatus | "all">("all");
  const [detailSession, setDetailSession] = useState<Session | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [userTz, setUserTz] = useState<string>(BOOKING_TZ);

  useEffect(() => {
    setUserTz(detectBrowserTimeZone());
  }, []);

  const tzInfo = useMemo(() => getTimeZoneInfo(userTz), [userTz]);

  const detailCandidate = detailSession ? findCandidate(detailSession, candidates) : undefined;
  const candidateSessions = useMemo(() => {
    if (!detailSession) return [];
    const key = detailCandidate?.id;
    return sessions
      .filter((s) =>
        key
          ? findCandidate(s, candidates)?.id === key
          : (s.customerName || "") === (detailSession.customerName || "")
      )
      .sort((a, b) => a.sessionNumber - b.sessionNumber);
  }, [detailSession, detailCandidate, sessions, candidates]);

  function closeDetails() {
    setDetailSession(null);
    setPreviewId(null);
    setBanner(null);
  }

  function sendFeedback(sessionId: string) {
    setBanner(null);
    startTransition(async () => {
      const res = await sendSessionFeedbackEmailAction(sessionId);
      setBanner(
        res.success
          ? { type: "success", message: `Feedback PDF emailed to ${res.sentTo}.` }
          : { type: "error", message: res.error || "Failed to send feedback email." }
      );
    });
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions
      .filter((s) => (expertFilter ? s.expertId === expertFilter : true))
      .filter((s) => (statusFilter === "all" ? true : s.status === statusFilter))
      .filter((s) => (q ? s.customerName?.toLowerCase().includes(q) || s.expertName?.toLowerCase().includes(q) : true))
      .sort((a, b) => new Date(b.scheduledAt || b.createdAt).getTime() - new Date(a.scheduledAt || a.createdAt).getTime());
  }, [sessions, query, expertFilter, statusFilter]);

  const stats = useMemo(() => {
    return {
      total: filtered.length,
      completed: filtered.filter((s) => s.status === "completed").length,
      scheduled: filtered.filter((s) => s.status === "scheduled").length,
      pending: filtered.filter((s) => s.status === "pending").length,
      cancelled: filtered.filter((s) => s.status === "cancelled").length,
    };
  }, [filtered]);

  const cards = [
    { label: "Total Sessions", value: stats.total, icon: Users, color: "text-foreground" },
    { label: "Completed", value: stats.completed, icon: CheckCircle2, color: "text-emerald-600 dark:text-emerald-400" },
    { label: "Scheduled", value: stats.scheduled, icon: RefreshCw, color: "text-blue-600 dark:text-blue-400" },
    { label: "Pending", value: stats.pending, icon: Clock, color: "text-gray-600 dark:text-gray-400" },
    { label: "Cancelled", value: stats.cancelled, icon: XCircle, color: "text-red-600 dark:text-red-400" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <c.icon className={`w-3.5 h-3.5 ${c.color}`} />
              {c.label}
            </div>
            <p className={`mt-1 text-xl font-bold ${c.color}`}>{c.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by client or expert..."
            className="w-full rounded-xl border border-input bg-background pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          value={expertFilter}
          onChange={(e) => setExpertFilter(e.target.value)}
          className="rounded-xl border border-input bg-background px-3 py-2 text-sm"
        >
          <option value="">All Experts</option>
          {experts.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as SessionStatus | "all")}
          className="rounded-xl border border-input bg-background px-3 py-2 text-sm capitalize"
        >
          {STATUS_FILTERS.map((s) => (
            <option key={s} value={s} className="capitalize">
              {s === "all" ? "All Statuses" : s}
            </option>
          ))}
        </select>
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
          <Globe className="w-3.5 h-3.5" /> {tzInfo.friendly} ({tzInfo.shortLabel})
        </span>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground border-b border-border bg-muted/40">
              <th className="py-2 px-3">Client</th>
              <th className="py-2 px-3">Expert</th>
              <th className="py-2 px-3">Session</th>
              <th className="py-2 px-3">Scheduled ({tzInfo.shortLabel})</th>
              <th className="py-2 px-3">Status</th>
              <th className="py-2 px-3">Expert Feedback</th>
              <th className="py-2 px-3">Meeting</th>
              <th className="py-2 px-3">Details</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <tr key={s.id} className="border-b border-border/50 hover:bg-muted/30">
                <td className="py-2 px-3 font-medium">{s.customerName || "—"}</td>
                <td className="py-2 px-3">{s.expertName || "Unassigned"}</td>
                <td className="py-2 px-3">
                  #{s.sessionNumber} / {s.totalSessions}
                </td>
                <td className="py-2 px-3 whitespace-nowrap">{s.scheduledAt ? fmt(s.scheduledAt, userTz) : "TBD"}</td>
                <td className="py-2 px-3">
                  <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold uppercase ${STATUS_COLORS[s.status] || STATUS_COLORS.pending}`}>
                    {s.status}
                  </span>
                </td>
                <td className="py-2 px-3 max-w-[260px]">
                  {s.expertNotes?.trim() ? (
                    <span className="line-clamp-2 text-xs text-foreground" title={stripFeedbackJsonMarker(s.expertNotes)}>
                      {stripFeedbackJsonMarker(s.expertNotes)}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
                <td className="py-2 px-3">
                  {s.meetingUrl ? (
                    <a
                      href={s.meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      Join <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="py-2 px-3">
                  <button
                    type="button"
                    onClick={() => setDetailSession(s)}
                    className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> View
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                  No sessions match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {detailSession && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={closeDetails}>
          <div
            className="h-full w-full max-w-3xl overflow-y-auto bg-card border-l border-border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border bg-muted/60 backdrop-blur px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  {detailCandidate?.fullName || detailSession.customerName || "Candidate"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {detailCandidate?.sccgId || "No candidate record linked"}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDetails}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {banner && (
                <div
                  className={`rounded-xl px-4 py-3 text-sm font-medium border ${
                    banner.type === "success"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-destructive/40 bg-destructive/10 text-destructive"
                  }`}
                >
                  {banner.message}
                </div>
              )}

              <section>
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Candidate Details</h3>
                {detailCandidate ? (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 rounded-xl border border-border bg-muted/20 p-4 text-sm">
                    {(
                      [
                        ["Email", detailCandidate.email],
                        ["Phone", detailCandidate.phone],
                        ["Date of Birth", detailCandidate.dateOfBirth],
                        ["Nationality", detailCandidate.nationality],
                        ["Country", detailCandidate.country],
                        ["Address", detailCandidate.address],
                        ["Passport No.", detailCandidate.passportNumber],
                        ["National ID", detailCandidate.nationalId],
                        ["Workflow", detailCandidate.workflowCategory],
                        ["Candidate Type", detailCandidate.candidateType],
                        ["Status", detailCandidate.currentStatus],
                        ["Partner", detailCandidate.partnerName || detailCandidate.partnerId],
                        ["Service Fee", detailCandidate.totalServiceFee != null ? `€${detailCandidate.totalServiceFee}` : ""],
                        ["Payment Status", detailCandidate.paymentStatus],
                        ["Registered", fmt(detailCandidate.createdAt, userTz)],
                        ["Notes", detailCandidate.notes],
                      ] as [string, string | undefined][]
                    ).map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="font-medium text-foreground break-words">{value || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">No matching candidate record found for this session.</p>
                )}
              </section>

              <section>
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Sessions & Expert Feedback ({candidateSessions.length})
                </h3>
                <div className="space-y-3">
                  {candidateSessions.map((s) => (
                    <div key={s.id} className="rounded-xl border border-border p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-foreground">
                            #{s.sessionNumber} · {s.sessionTitle || `Session ${s.sessionNumber}`}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {s.expertName || "Unassigned"} · {fmt(s.completedAt || s.scheduledAt, userTz)}
                            {s.durationMinutes ? ` · ${s.durationMinutes} min` : ""}
                          </p>
                        </div>
                        <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold uppercase ${STATUS_COLORS[s.status] || STATUS_COLORS.pending}`}>
                          {s.status}
                        </span>
                      </div>
                      {s.expertNotes?.trim() ? (
                        <div className="mt-3 space-y-3">
                          <div className="rounded-lg bg-muted/30 p-3 text-xs whitespace-pre-line text-foreground">
                            {stripFeedbackJsonMarker(s.expertNotes)}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setPreviewId(previewId === `hide-${s.id}` ? null : `hide-${s.id}`)}
                                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background hover:bg-muted px-3 py-1.5 text-xs font-semibold cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                {previewId === `hide-${s.id}` ? "Show PDF Report" : "Hide PDF Report"}
                              </button>
                              <a
                                href={`/api/session-feedback-pdf?id=${encodeURIComponent(s.id)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary px-3 py-1.5 text-xs font-semibold"
                              >
                                Open PDF <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => sendFeedback(s.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground px-3 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              {isPending ? "Sending..." : "Send PDF to Client"}
                            </button>
                          </div>
                          {previewId !== `hide-${s.id}` && (
                            <iframe
                              src={`/api/session-feedback-pdf?id=${encodeURIComponent(s.id)}`}
                              title="Feedback PDF preview"
                              className="w-full h-[65vh] rounded-lg border border-border bg-white"
                            />
                          )}
                        </div>
                      ) : (
                        <div className="mt-3 rounded-lg bg-muted/30 p-3 text-sm text-muted-foreground">
                          No expert feedback report submitted yet.
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
