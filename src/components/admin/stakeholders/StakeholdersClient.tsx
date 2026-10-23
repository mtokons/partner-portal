"use client";

import { useMemo, useState } from "react";
import { Search, Building2, Mail, Phone, Tag, Calendar, MapPin, Globe, Loader2, Pencil, Trash2, X, Check } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { updateStakeholderAction, deleteStakeholderAction } from "@/app/(portal)/admin/stakeholders/actions";
import { STAKEHOLDER_STATUS_OPTIONS, STAKEHOLDER_SEGMENT_OPTIONS, SECTOR_VOCABULARY } from "@/lib/stakeholder-constants";
import type { JobFairStakeholder, StakeholderSegment, StakeholderStatus } from "@/types";

const inputCls = "h-9 px-3 text-xs rounded-lg bg-slate-50 border border-slate-200 text-slate-700 focus:outline-none focus:border-[#0F4C81]";

type EditForm = {
  companyName: string;
  contactPersonName: string;
  contactEmail: string;
  contactPhone: string;
  designation: string;
  address: string;
  city: string;
  website: string;
  eventName: string;
  eventDate: string;
  segment: StakeholderSegment;
  sectors: string[];
  notes: string;
};

function toEditForm(s: JobFairStakeholder): EditForm {
  return {
    companyName: s.companyName,
    contactPersonName: s.contactPersonName,
    contactEmail: s.contactEmail,
    contactPhone: s.contactPhone,
    designation: s.designation || "",
    address: s.address || "",
    city: s.city || "",
    website: s.website || "",
    eventName: s.eventName || "",
    eventDate: s.eventDate || "",
    segment: s.segment,
    sectors: s.sectors,
    notes: s.notes || "",
  };
}

const STATUS_BADGE: Record<StakeholderStatus, string> = {
  "new": "bg-blue-100 text-blue-700",
  "contacted": "bg-amber-100 text-amber-700",
  "requirement-received": "bg-purple-100 text-purple-700",
  "matched": "bg-emerald-100 text-emerald-700",
  "onboarded": "bg-teal-100 text-teal-700",
  "not-interested": "bg-slate-200 text-slate-600",
};

export default function StakeholdersClient({
  initial,
  title,
}: {
  initial: JobFairStakeholder[];
  title: string;
}) {
  const [items, setItems] = useState<JobFairStakeholder[]>(initial);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | StakeholderStatus>("all");
  const [selected, setSelected] = useState<JobFairStakeholder | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [editError, setEditError] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return [s.companyName, s.contactPersonName, s.contactEmail, s.city].some((v) => (v || "").toLowerCase().includes(q));
    });
  }, [items, search, statusFilter]);

  function openSheet(s: JobFairStakeholder) {
    setSelected(s);
    setEditMode(false);
    setEditForm(null);
    setEditError("");
  }

  function openSheetForEdit(s: JobFairStakeholder) {
    setSelected(s);
    setEditForm(toEditForm(s));
    setEditMode(true);
    setEditError("");
  }

  function closeSheet() {
    setSelected(null);
    setEditMode(false);
    setEditForm(null);
  }

  async function handleStatusChange(id: string, status: StakeholderStatus) {
    setSaving(true);
    const res = await updateStakeholderAction(id, { status });
    if (res.success) {
      setItems((prev) => prev.map((s) => (s.id === id ? { ...s, status } : s)));
      setSelected((prev) => (prev && prev.id === id ? { ...prev, status } : prev));
    }
    setSaving(false);
  }

  function startEdit() {
    if (!selected) return;
    setEditForm(toEditForm(selected));
    setEditError("");
    setEditMode(true);
  }

  function cancelEdit() {
    setEditMode(false);
    setEditForm(null);
    setEditError("");
  }

  async function saveEdit() {
    if (!selected || !editForm) return;
    if (!editForm.companyName.trim()) { setEditError("Company name is required."); return; }
    setSaving(true);
    setEditError("");
    const res = await updateStakeholderAction(selected.id, editForm);
    if (res.success) {
      const updated = { ...selected, ...editForm };
      setItems((prev) => prev.map((s) => (s.id === selected.id ? updated : s)));
      setSelected(updated);
      setEditMode(false);
      setEditForm(null);
    } else {
      setEditError(res.error || "Failed to save changes.");
    }
    setSaving(false);
  }

  async function handleDelete() {
    if (!selected) return;
    if (!window.confirm(`Delete "${selected.companyName}"? This cannot be undone.`)) return;
    setDeleting(true);
    const res = await deleteStakeholderAction(selected.id);
    if (res.success) {
      setItems((prev) => prev.filter((s) => s.id !== selected.id));
      closeSheet();
    } else {
      setEditError(res.error || "Failed to delete.");
    }
    setDeleting(false);
  }

  function toggleSector(sector: string) {
    setEditForm((prev) => {
      if (!prev) return prev;
      const has = prev.sectors.includes(sector);
      return { ...prev, sectors: has ? prev.sectors.filter((s) => s !== sector) : [...prev.sectors, sector] };
    });
  }

  return (
    <div className="px-4 py-6 max-w-6xl mx-auto">
      <header className="mb-5">
        <p className="text-xs font-semibold text-[#0F4C81] uppercase tracking-wide">Job & Ausbildung</p>
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500 mt-1">Stakeholder companies enlisted from job fairs and direct outreach.</p>
      </header>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            className={`${inputCls} pl-8 w-64`}
            placeholder="Search company, contact, email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className={inputCls}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "all" | StakeholderStatus)}
          aria-label="Filter by status"
        >
          <option value="all">All Statuses</option>
          {STAKEHOLDER_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <span className="text-xs text-slate-400">{filtered.length} of {items.length}</span>
      </div>

      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left px-4 py-2.5">Company</th>
              <th className="text-left px-4 py-2.5">Contact</th>
              <th className="text-left px-4 py-2.5">Sectors</th>
              <th className="text-left px-4 py-2.5">Event</th>
              <th className="text-left px-4 py-2.5">Status</th>
              <th className="text-right px-4 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No stakeholders yet — use the Job Fair Scanner to add one.</td></tr>
            )}
            {filtered.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => openSheet(s)}>
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  <div className="flex items-center gap-2"><Building2 className="w-3.5 h-3.5 text-slate-400" />{s.companyName}</div>
                </td>
                <td className="px-4 py-2.5 text-slate-600">
                  <div>{s.contactPersonName}</div>
                  <div className="text-xs text-slate-400">{s.contactEmail} · {s.contactPhone}</div>
                </td>
                <td className="px-4 py-2.5 text-slate-600">{s.sectors.join(", ") || "—"}</td>
                <td className="px-4 py-2.5 text-slate-600">{s.eventName || "—"}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_BADGE[s.status]}`}>
                    {STAKEHOLDER_STATUS_OPTIONS.find((o) => o.value === s.status)?.label || s.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0F4C81]"
                      aria-label={`Edit ${s.companyName}`}
                      onClick={(e) => { e.stopPropagation(); openSheetForEdit(s); }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Delete ${s.companyName}`}
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (!window.confirm(`Delete "${s.companyName}"? This cannot be undone.`)) return;
                        setDeleting(true);
                        const res = await deleteStakeholderAction(s.id);
                        if (res.success) setItems((prev) => prev.filter((x) => x.id !== s.id));
                        setDeleting(false);
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Sheet open={!!selected} onOpenChange={(open) => { if (!open) closeSheet(); }}>
        <SheetContent>
          {selected && (
            <>
              <SheetHeader>
                <div className="flex items-center justify-between gap-2 pr-8">
                  <SheetTitle>{editMode ? "Edit Stakeholder" : selected.companyName}</SheetTitle>
                  {!editMode && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={startEdit}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#0F4C81] bg-blue-50 hover:bg-blue-100"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={deleting}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 disabled:opacity-50"
                      >
                        {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Delete
                      </button>
                    </div>
                  )}
                </div>
                <SheetDescription>Captured {selected.eventName ? `at ${selected.eventName}` : ""} {selected.eventDate ? `on ${selected.eventDate}` : ""}</SheetDescription>
              </SheetHeader>
              <div className="px-4 space-y-4 overflow-y-auto">
                {selected.sourcePhotoPath && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/job-fair-stakeholder/${selected.id}/photo`}
                    alt="Captured business card or poster"
                    className="w-full rounded-lg border border-slate-200 object-contain max-h-56"
                  />
                )}

                {editError && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{editError}</p>
                )}

                {editMode && editForm ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Company Name</label>
                      <input className={`${inputCls} w-full`} value={editForm.companyName} onChange={(e) => setEditForm({ ...editForm, companyName: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Contact Person</label>
                        <input className={`${inputCls} w-full`} value={editForm.contactPersonName} onChange={(e) => setEditForm({ ...editForm, contactPersonName: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Designation</label>
                        <input className={`${inputCls} w-full`} value={editForm.designation} onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Email</label>
                        <input className={`${inputCls} w-full`} value={editForm.contactEmail} onChange={(e) => setEditForm({ ...editForm, contactEmail: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Phone</label>
                        <input className={`${inputCls} w-full`} value={editForm.contactPhone} onChange={(e) => setEditForm({ ...editForm, contactPhone: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Address</label>
                        <input className={`${inputCls} w-full`} value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">City</label>
                        <input className={`${inputCls} w-full`} value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Website</label>
                        <input className={`${inputCls} w-full`} value={editForm.website} onChange={(e) => setEditForm({ ...editForm, website: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Segment</label>
                        <select className={`${inputCls} w-full`} value={editForm.segment} onChange={(e) => setEditForm({ ...editForm, segment: e.target.value as StakeholderSegment })}>
                          {STAKEHOLDER_SEGMENT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Event Name</label>
                        <input className={`${inputCls} w-full`} value={editForm.eventName} onChange={(e) => setEditForm({ ...editForm, eventName: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Event Date</label>
                        <input className={`${inputCls} w-full`} value={editForm.eventDate} onChange={(e) => setEditForm({ ...editForm, eventDate: e.target.value })} />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Sectors</label>
                      <div className="flex flex-wrap gap-1.5">
                        {SECTOR_VOCABULARY.map((sec) => {
                          const active = editForm.sectors.includes(sec);
                          return (
                            <button
                              type="button"
                              key={sec}
                              onClick={() => toggleSector(sec)}
                              className={`px-2 py-1 rounded-full text-xs font-medium border ${active ? "bg-[#0F4C81] text-white border-[#0F4C81]" : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"}`}
                            >
                              {sec}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Notes</label>
                      <textarea className="w-full min-h-[70px] px-3 py-2 text-xs rounded-lg bg-slate-50 border border-slate-200 text-slate-700 focus:outline-none focus:border-[#0F4C81]" value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={saveEdit}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-[#0F4C81] hover:bg-[#0d3e68] disabled:opacity-50"
                      >
                        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Save Changes
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5 text-sm">
                      <div className="flex items-center gap-2 text-slate-700"><Mail className="w-3.5 h-3.5 text-slate-400" />{selected.contactEmail}</div>
                      <div className="flex items-center gap-2 text-slate-700"><Phone className="w-3.5 h-3.5 text-slate-400" />{selected.contactPhone}</div>
                      {selected.designation && <div className="text-slate-500 text-xs pl-5">{selected.contactPersonName} — {selected.designation}</div>}
                      {(selected.address || selected.city) && (
                        <div className="flex items-center gap-2 text-slate-700"><MapPin className="w-3.5 h-3.5 text-slate-400" />{[selected.address, selected.city].filter(Boolean).join(", ")}</div>
                      )}
                      {selected.website && <div className="flex items-center gap-2 text-slate-700"><Globe className="w-3.5 h-3.5 text-slate-400" />{selected.website}</div>}
                      {selected.eventDate && <div className="flex items-center gap-2 text-slate-700"><Calendar className="w-3.5 h-3.5 text-slate-400" />{selected.eventDate}</div>}
                    </div>

                    {selected.sectors.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {selected.sectors.map((sec) => (
                          <span key={sec} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-xs text-slate-600">
                            <Tag className="w-3 h-3" />{sec}
                          </span>
                        ))}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Status</label>
                      <select
                        className={inputCls}
                        value={selected.status}
                        disabled={saving}
                        onChange={(e) => handleStatusChange(selected.id, e.target.value as StakeholderStatus)}
                      >
                        {STAKEHOLDER_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                      {saving && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400 mt-1" />}
                    </div>

                    {selected.notes && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Notes</label>
                        <p className="text-sm text-slate-600 whitespace-pre-wrap">{selected.notes}</p>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
