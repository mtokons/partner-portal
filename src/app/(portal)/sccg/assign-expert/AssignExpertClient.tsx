"use client";

import { Fragment, useEffect, useMemo, useState, useTransition } from "react";
import { ChevronDown, ChevronUp, Send, Save, Search, UserCheck, CalendarCheck, Paperclip, Sparkles } from "lucide-react";
import type { Session } from "@/types";
import type { AssignExpertPackageRow } from "./actions";
import { SearchableCombobox } from "@/components/ui/SearchableCombobox";
import {
  CT_AUSBILDUNG_OC,
  CT_STUDENT_VISA,
  DEFAULT_SESSION_TEMPLATES,
  detailsToText,
  findSessionTemplate,
  normalizeCandidateType,
  type SessionTemplate,
} from "@/lib/session-templates-shared";
import {
  assignExpertAction,
  fetchPackageSessionsAction,
  sendMeetingLinkAction,
  updateSessionScheduleAction,
  assignSessionAction
} from "./actions";
import {
  BOOKING_TZ,
  detectBrowserTimeZone,
  formatDualIsoDateTime,
  getTimeZoneInfo,
} from "@/lib/session-booking-shared";

interface ExpertOption {
  id: string;
  name: string;
  specialization: string;
}

const STATUS_COLORS: Record<string, string> = {
  pending: "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300",
  scheduled: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  completed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400",
  cancelled: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  rescheduled: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
};

const STATUS_OPTIONS: Session["status"][] = ["pending", "scheduled", "completed", "cancelled", "rescheduled"];

function toLocalInputValue(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

// Session titles/agendas come from the SharePoint "SessionTemplates" list (see lib/session-templates*).
// Compatibility map built from the built-in defaults for views that render without the list.
export const SESSION_LOGIC: Record<string, Record<number, { title: string; details: string[] }>> = (() => {
  const map: Record<string, Record<number, { title: string; details: string[] }>> = {};
  for (const t of DEFAULT_SESSION_TEMPLATES) (map[t.candidateType] ||= {})[t.sessionNumber] = { title: t.title, details: t.details };
  const aliases: Record<string, string> = {
    Academic: CT_STUDENT_VISA,
    Ausbildung: CT_AUSBILDUNG_OC,
    "Opportunity Card": CT_AUSBILDUNG_OC,
    Employment: CT_AUSBILDUNG_OC,
    "Job Seeker": CT_AUSBILDUNG_OC,
  };
  for (const [alias, target] of Object.entries(aliases)) map[alias] = map[target];
  return map;
})();

export default function AssignExpertClient({
  packages,
  experts,
  templates = DEFAULT_SESSION_TEMPLATES,
  initialCandidateId,
}: {
  packages: AssignExpertPackageRow[];
  experts: ExpertOption[];
  templates?: SessionTemplate[];
  initialCandidateId?: string;
}) {
  const candidateTypes = useMemo(() => Array.from(new Set(templates.map((t) => t.candidateType))), [templates]);
  const sessionNumbersFor = (type: string) =>
    Array.from(new Set(templates.filter((t) => t.candidateType === type).map((t) => t.sessionNumber))).sort((a, b) => a - b);
  const [activeTab, setActiveTab] = useState<"assign-expert" | "assign-session">("assign-session");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string>("");
  const [sessionsByPackage, setSessionsByPackage] = useState<Record<string, Session[]>>({});
  const [loadingSessions, setLoadingSessions] = useState<string>("");
  const [pendingExpert, setPendingExpert] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    message: string;
    waLinks?: { label: string; url: string }[];
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [savingSessionId, setSavingSessionId] = useState<string>("");

  // Assign Session Form State
  const [formCandidatePkgId, setFormCandidatePkgId] = useState("");
  const [formCategory, setFormCategory] = useState<string>(CT_STUDENT_VISA);
  const [formSessionNo, setFormSessionNo] = useState<number>(0);
  const [formSessionTitle, setFormSessionTitle] = useState("");
  const [formSessionDetailsOverride, setFormSessionDetailsOverride] = useState("");
  const [formExpertId, setFormExpertId] = useState("");
  const [formDate, setFormDate] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formFile, setFormFile] = useState<File | null>(null);
  const [userTz, setUserTz] = useState<string>(BOOKING_TZ);

  useEffect(() => {
    setUserTz(detectBrowserTimeZone());
  }, []);

  const tzInfo = useMemo(() => getTimeZoneInfo(userTz), [userTz]);

  // We need the sessions for the selected candidate package to get the exact sessionId
  const selectedCandidateSessions = sessionsByPackage[formCandidatePkgId] || [];
  const selectedSessionObj = selectedCandidateSessions.find(s => s.sessionNumber === formSessionNo);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return packages;
    return packages.filter(
      (p) =>
        p.customerName?.toLowerCase().includes(q) ||
        p.packageName.toLowerCase().includes(q) ||
        p.expertName?.toLowerCase().includes(q)
    );
  }, [packages, query]);

  function toggleExpand(pkg: AssignExpertPackageRow) {
    const next = expandedId === pkg.id ? "" : pkg.id;
    setExpandedId(next);
    if (next && !sessionsByPackage[pkg.id]) {
      setLoadingSessions(pkg.id);
      startTransition(async () => {
        const res = await fetchPackageSessionsAction(pkg.id);
        setSessionsByPackage((prev) => ({ ...prev, [pkg.id]: res.success && res.data ? res.data : [] }));
        setLoadingSessions("");
      });
    }
  }

  function detectCategoryForPackage(pkg?: AssignExpertPackageRow): string {
    const raw = `${pkg?.workflowCategory || ""} ${pkg?.packageName || ""}`;
    const norm = normalizeCandidateType(raw.trim());
    return candidateTypes.includes(norm) ? norm : candidateTypes[0] || CT_STUDENT_VISA;
  }

  function handleLoadSessionsForForm(pkgId: string) {
    setFormCandidatePkgId(pkgId);
    setFormSessionNo(0);
    setFormSessionTitle("");
    setFormSessionDetailsOverride("");

    const pkg = packages.find(p => p.id === pkgId);
    const autoCat = detectCategoryForPackage(pkg);
    setFormCategory(autoCat);

    if (pkgId && !sessionsByPackage[pkgId]) {
      startTransition(async () => {
        const res = await fetchPackageSessionsAction(pkgId);
        setSessionsByPackage((prev) => ({ ...prev, [pkgId]: res.success && res.data ? res.data : [] }));
      });
    }
  }

  useEffect(() => {
    if (initialCandidateId && packages.some((p) => p.id === initialCandidateId)) {
      handleLoadSessionsForForm(initialCandidateId);
    }
  }, [initialCandidateId]);

  // Header and agenda always come from the SessionTemplates list for the chosen type + session number.
  function applySessionLogic(category: string, sessionNo: number) {
    if (sessionNo === 0) {
      setFormSessionTitle("");
      setFormSessionDetailsOverride("");
      return;
    }
    const tpl = findSessionTemplate(templates, category, sessionNo);
    setFormSessionTitle(tpl?.title || `Session ${sessionNo}`);
    setFormSessionDetailsOverride(tpl ? detailsToText(tpl.details) : "");
  }

  function handleCategoryChange(newCategory: string) {
    setFormCategory(newCategory);
    if (formSessionNo > 0) {
      applySessionLogic(newCategory, formSessionNo);
    }
  }

  function handleSessionNoChange(no: number) {
    setFormSessionNo(no);
    applySessionLogic(formCategory, no);
  }

  function handleAssign(pkg: AssignExpertPackageRow) {
    const expertId = pendingExpert[pkg.id];
    if (!expertId) return;
    startTransition(async () => {
      const res = await assignExpertAction(pkg.id, expertId);
      setBanner(
        res.success
          ? { type: "success", message: "Expert assigned successfully." }
          : { type: "error", message: res.error || "Failed to assign expert." }
      );
      if (res.success) window.location.reload();
    });
  }

  function updateLocalSession(packageId: string, sessionId: string, patch: Partial<Session>) {
    setSessionsByPackage((prev) => ({
      ...prev,
      [packageId]: (prev[packageId] || []).map((s) => (s.id === sessionId ? { ...s, ...patch } : s)),
    }));
  }

  function handleSaveSession(packageId: string, session: Session) {
    setSavingSessionId(session.id);
    startTransition(async () => {
      const res = await updateSessionScheduleAction({
        sessionId: session.id,
        scheduledAt: session.scheduledAt,
        meetingUrl: session.meetingUrl,
        status: session.status,
      });
      setBanner(
        res.success
          ? { type: "success", message: `Session #${session.sessionNumber} updated.` }
          : { type: "error", message: res.error || "Failed to update session." }
      );
      setSavingSessionId("");
    });
  }

  function handleSendLink(session: Session) {
    startTransition(async () => {
      const res = await sendMeetingLinkAction(session.id);
      setBanner(
        res.success
          ? {
              type: "success",
              message: `Meeting link sent via Email & WhatsApp for session #${session.sessionNumber}.`,
              waLinks: res.waLink ? [{ label: "Open WhatsApp for Candidate", url: res.waLink }] : undefined,
            }
          : { type: "error", message: res.error || "Failed to send meeting link." }
      );
    });
  }

  function handleAssignSessionSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formCandidatePkgId || !formSessionNo) {
      setBanner({ type: "error", message: "Please select a valid Candidate and Session No." });
      return;
    }
    
    startTransition(async () => {
      const formData = new FormData();
      formData.append("sessionId", selectedSessionObj?.id || "0");
      formData.append("candidatePkgId", formCandidatePkgId);
      formData.append("sessionNumber", formSessionNo.toString());
      formData.append("expertId", formExpertId);
      formData.append("category", formCategory);
      if (formSessionTitle) formData.append("sessionTitle", formSessionTitle);
      if (formSessionDetailsOverride) formData.append("sessionDetailsOverride", formSessionDetailsOverride);
      if (formDate) formData.append("scheduledAt", new Date(formDate).toISOString());
      if (formNotes) formData.append("notes", formNotes);
      if (formFile) formData.append("cvFile", formFile);

      const res = await assignSessionAction(formData);
      if (res.success) {
        const waLinks: { label: string; url: string }[] = [];
        if (res.candidateWaLink) waLinks.push({ label: "WhatsApp Candidate", url: res.candidateWaLink });
        if (res.expertWaLink) waLinks.push({ label: "WhatsApp Expert", url: res.expertWaLink });
        setBanner({
          type: "success",
          message: res.message || "Session assigned — Email & WhatsApp notifications sent!",
          waLinks: waLinks.length > 0 ? waLinks : undefined,
        });
        const assignedPkgId = formCandidatePkgId;
        setFormCandidatePkgId("");
        setFormSessionNo(0);
        setFormExpertId("");
        setFormNotes("");
        setFormFile(null);
        setFormDate("");
        setFormSessionTitle("");
        setFormSessionDetailsOverride("");
        // Refresh local cache
        if (assignedPkgId) {
          const updated = await fetchPackageSessionsAction(assignedPkgId);
          if (updated.success && updated.data) {
            setSessionsByPackage(prev => ({ ...prev, [assignedPkgId]: updated.data! }));
          }
        }
      } else {
        setBanner({ type: "error", message: res.error || "Failed to assign session." });
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 border-b border-border">
        <button
          onClick={() => setActiveTab("assign-session")}
          className={`pb-3 px-1 border-b-2 text-sm font-medium transition-colors ${
            activeTab === "assign-session"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <div className="flex items-center gap-2"><CalendarCheck className="w-4 h-4" /> Assign Session Details & Email</div>
        </button>
        <button
          onClick={() => setActiveTab("assign-expert")}
          className={`pb-3 px-1 border-b-2 text-sm font-medium transition-colors ${
            activeTab === "assign-expert"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <div className="flex items-center gap-2"><UserCheck className="w-4 h-4" /> Package Overview & Experts</div>
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-xl border p-3.5 text-sm font-medium flex flex-wrap items-center justify-between gap-3 ${
            banner.type === "success"
              ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "border-destructive/40 bg-destructive/5 text-destructive"
          }`}
        >
          <span>{banner.message}</span>
          {banner.waLinks && banner.waLinks.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {banner.waLinks.map((w, i) => (
                <a
                  key={i}
                  href={w.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] text-white px-3 py-1.5 text-xs font-bold shadow-xs hover:bg-[#1ebe5d] transition-colors"
                >
                  {w.label}
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "assign-session" && (
        <div className="max-w-4xl rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
          <div className="p-5 border-b border-border bg-muted/20">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-bold text-foreground">Assign Session Details & Schedule Meeting</h2>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Select candidate, service category (Academic, Ausbildung, Employment, or Training), session number, and expert. Predefined curriculum details will load automatically.
            </p>
          </div>
          
          <form onSubmit={handleAssignSessionSubmit} className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Candidate Selector */}
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground">Candidate Name / Registered Service</label>
                <SearchableCombobox
                  required
                  value={formCandidatePkgId}
                  onChange={(candidateId) => handleLoadSessionsForForm(candidateId)}
                  options={packages.map((candidate) => ({
                    id: candidate.id,
                    label: candidate.customerName || "Unknown",
                    subLabel: candidate.packageName,
                  }))}
                  placeholder="Select Candidate..."
                  searchPlaceholder="Search candidate name..."
                  emptyMessage="No candidates found."
                  clearable={false}
                />
              </div>

              {/* Service Track / Category */}
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground">Candidate Type</label>
                <select
                  required
                  value={formCategory}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 outline-none font-medium"
                >
                  {candidateTypes.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">Session header and agenda load from the SharePoint “SessionTemplates” list.</p>
              </div>

              {/* Session Number */}
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground">Session No.</label>
                <select 
                  required
                  disabled={!formCandidatePkgId}
                  value={formSessionNo}
                  onChange={(e) => handleSessionNoChange(Number(e.target.value))}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 outline-none disabled:opacity-50 font-medium"
                >
                  <option value={0}>Select Session...</option>
                  {sessionNumbersFor(formCategory).map(num => {
                    const existing = selectedCandidateSessions.find(s => s.sessionNumber === num);
                    const tpl = findSessionTemplate(templates, formCategory, num);
                    return (
                      <option key={num} value={num}>
                        Session {num}{tpl ? ` — ${tpl.title}` : ""} {existing && existing.status === "scheduled" ? "✓ (Scheduled)" : ""}
                      </option>
                    );
                  })}
                </select>
                {!formCandidatePkgId && <p className="text-xs text-muted-foreground">Select candidate first to view session schedule.</p>}
              </div>

              {/* Session Title */}
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground">Session Title</label>
                <input 
                  required
                  value={formSessionTitle}
                  onChange={(e) => setFormSessionTitle(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                  placeholder="e.g. Profile Assessment & Vocational Track Consultation"
                />
              </div>

              {/* Session Details / Agenda */}
              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-semibold text-foreground">Session Agenda & Curriculum Points</label>
                <textarea 
                  required
                  rows={5}
                  value={formSessionDetailsOverride}
                  onChange={(e) => setFormSessionDetailsOverride(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 outline-none font-mono text-xs leading-relaxed"
                  placeholder="Auto-populated session agenda bullet points..."
                />
                <p className="text-xs text-muted-foreground">This agenda will be formatted and emailed automatically to both the Candidate and the Expert.</p>
              </div>

              {/* Expert Selector */}
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground">Assign Expert</label>
                <SearchableCombobox
                  required
                  value={formExpertId}
                  onChange={(expertId) => setFormExpertId(expertId)}
                  options={experts.map((e) => ({
                    id: e.id,
                    label: e.name,
                    subLabel: e.specialization || "Expert",
                  }))}
                  placeholder="Select Expert..."
                  searchPlaceholder="Search expert name or specialization..."
                  emptyMessage="No experts found."
                  clearable={false}
                />
              </div>

              {/* Scheduled Date and Time */}
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground">
                  Start Date and Time <span className="text-xs font-normal text-muted-foreground">({tzInfo.friendly} · {tzInfo.shortLabel})</span>
                </label>
                <input 
                  type="datetime-local"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                />
                {formDate && !Number.isNaN(new Date(formDate).getTime()) ? (
                  <p className="text-xs text-primary font-medium">
                    {formatDualIsoDateTime(new Date(formDate).toISOString(), 60).combined} (1 hour fixed) • MS Teams meeting link will be generated automatically.
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Picked in your local timezone ({tzInfo.friendly}). Both Bangladesh Time and German Time will be included in the email.
                  </p>
                )}
              </div>

              {/* Additional Notes */}
              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-semibold text-foreground">Additional Notes & Instructions (Optional)</label>
                <textarea 
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Special instructions for expert or meeting preparation instructions for candidate..."
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                />
              </div>

              {/* CV Attachment */}
              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-semibold text-foreground">Attach Candidate CV / Dossier (Optional)</label>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 px-4 py-2.5 bg-muted hover:bg-muted/80 rounded-xl cursor-pointer border border-border transition-colors text-sm font-medium">
                    <Paperclip className="w-4 h-4 text-primary" />
                    <span>{formFile ? formFile.name : "Choose CV / Document File (PDF, DOCX)..."}</span>
                    <input 
                      type="file" 
                      className="hidden" 
                      accept=".pdf,.doc,.docx"
                      onChange={(e) => setFormFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {formFile && (
                    <button type="button" onClick={() => setFormFile(null)} className="text-xs text-destructive hover:underline font-semibold">
                      Remove File
                    </button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">If attached, the file will be sent as an email attachment directly to the assigned expert.</p>
              </div>
            </div>

            <div className="pt-4 border-t border-border flex justify-end">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-primary text-primary-foreground px-7 py-3 text-sm font-bold shadow-md hover:bg-primary/90 transition-all disabled:opacity-50 cursor-pointer"
              >
                {isPending ? "Assigning & Sending Email + WhatsApp..." : "Assign Session & Send Email + WhatsApp"} <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "assign-expert" && (
        <>
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by client, package, or expert..."
              className="w-full rounded-xl border border-input bg-background pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b border-border bg-muted/40">
                  <th className="py-3 px-4">Client</th>
                  <th className="py-3 px-4">Package</th>
                  <th className="py-3 px-4">Sessions</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Expert</th>
                  <th className="py-3 px-4"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((pkg) => (
                  <Fragment key={pkg.id}>
                    <tr className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                      <td className="py-3 px-4 font-semibold">{pkg.customerName || "—"}</td>
                      <td className="py-3 px-4 text-muted-foreground">{pkg.packageName}</td>
                      <td className="py-3 px-4 font-medium">
                        {pkg.completedSessions} / {pkg.totalSessions}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold uppercase ${STATUS_COLORS[pkg.status] || STATUS_COLORS.pending}`}>
                          {pkg.status}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <select
                            value={pendingExpert[pkg.id] ?? pkg.expertId ?? ""}
                            onChange={(e) => setPendingExpert((prev) => ({ ...prev, [pkg.id]: e.target.value }))}
                            className="rounded-lg border border-input bg-background px-2 py-1 text-xs"
                          >
                            <option value="">Unassigned</option>
                            {experts.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.name}
                              </option>
                            ))}
                          </select>
                          <button
                            onClick={() => handleAssign(pkg)}
                            disabled={!pendingExpert[pkg.id] || pendingExpert[pkg.id] === pkg.expertId}
                            className="rounded-lg bg-primary text-primary-foreground px-2 py-1 text-xs font-medium disabled:opacity-40"
                          >
                            Assign
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button onClick={() => toggleExpand(pkg)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                          {expandedId === pkg.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </td>
                    </tr>
                    {expandedId === pkg.id && (
                      <tr>
                        <td colSpan={6} className="bg-muted/20 p-4">
                          {loadingSessions === pkg.id ? (
                            <p className="text-xs text-muted-foreground">Loading sessions…</p>
                          ) : (
                            <div className="space-y-2">
                              {(sessionsByPackage[pkg.id] || []).length === 0 ? (
                                <p className="text-xs text-muted-foreground">No sessions found for this package.</p>
                              ) : (
                                (sessionsByPackage[pkg.id] || []).map((session) => (
                                  <div
                                    key={session.id}
                                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5 text-xs shadow-sm"
                                  >
                                    <span className="font-bold w-16 text-primary">#{session.sessionNumber}</span>
                                    <input
                                      type="datetime-local"
                                      value={toLocalInputValue(session.scheduledAt)}
                                      onChange={(e) =>
                                        updateLocalSession(pkg.id, session.id, {
                                          scheduledAt: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                                        })
                                      }
                                      className="rounded-md border border-input bg-background px-2 py-1"
                                    />
                                    <input
                                      type="url"
                                      placeholder="Meeting link (https://...)"
                                      value={session.meetingUrl || ""}
                                      onChange={(e) => updateLocalSession(pkg.id, session.id, { meetingUrl: e.target.value })}
                                      className="rounded-md border border-input bg-background px-2 py-1 flex-1 min-w-[180px]"
                                    />
                                    <select
                                      value={session.status}
                                      onChange={(e) => updateLocalSession(pkg.id, session.id, { status: e.target.value as Session["status"] })}
                                      className={`rounded-md border border-input px-2 py-1 font-semibold uppercase ${STATUS_COLORS[session.status] || STATUS_COLORS.pending}`}
                                    >
                                      {STATUS_OPTIONS.map((s) => (
                                        <option key={s} value={s}>
                                          {s}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      onClick={() => handleSaveSession(pkg.id, session)}
                                      disabled={savingSessionId === session.id}
                                      className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-2 py-1 font-medium disabled:opacity-50"
                                    >
                                      <Save className="w-3 h-3" /> Save
                                    </button>
                                    <button
                                      onClick={() => handleSendLink(session)}
                                      disabled={!session.meetingUrl}
                                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 font-medium disabled:opacity-40"
                                    >
                                      <Send className="w-3 h-3" /> Send Link
                                    </button>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      No packages found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
