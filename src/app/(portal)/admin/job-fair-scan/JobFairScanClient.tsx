"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, CheckCircle2, X, Plus, RotateCcw } from "lucide-react";
import { extractStakeholderAction, saveStakeholderAction } from "./actions";
import { SECTOR_VOCABULARY, STAKEHOLDER_SEGMENT_OPTIONS } from "@/lib/stakeholder-constants";
import type { StakeholderSegment } from "@/types";

const EVENT_STORAGE_KEY = "job-fair-scan.event";

const inputCls = "w-full h-10 px-3 text-sm rounded-lg bg-slate-50 border border-slate-200 text-slate-800 focus:outline-none focus:border-[#0F4C81]";
const labelCls = "block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1";

interface FormState {
  companyName: string;
  segment: StakeholderSegment;
  sectors: string[];
  contactPersonName: string;
  contactEmail: string;
  contactPhone: string;
  designation: string;
  address: string;
  city: string;
  website: string;
  eventName: string;
  eventDate: string;
  notes: string;
  rawOcrText: string;
}

const EMPTY_FORM: FormState = {
  companyName: "", segment: "job", sectors: [], contactPersonName: "", contactEmail: "",
  contactPhone: "", designation: "", address: "", city: "", website: "",
  eventName: "", eventDate: "", notes: "", rawOcrText: "",
};

export default function JobFairScanClient() {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [customSector, setCustomSector] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCompany, setSavedCompany] = useState<string | null>(null);

  // Restore the last-used event name/date so staff only type it once per fair.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(EVENT_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { eventName?: string; eventDate?: string };
        setForm((f) => ({ ...f, eventName: saved.eventName || "", eventDate: saved.eventDate || "" }));
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(EVENT_STORAGE_KEY, JSON.stringify({ eventName: form.eventName, eventDate: form.eventDate }));
    } catch { /* ignore */ }
  }, [form.eventName, form.eventDate]);

  function onFileSelected(file: File | null) {
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setError(null);
    setSavedCompany(null);
  }

  async function handleExtract() {
    if (!imageFile) return;
    setExtracting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("image", imageFile);
      const res = await extractStakeholderAction(fd);
      if (!res.success || !res.data) {
        setError(res.error || "Could not extract details from this photo.");
        return;
      }
      const d = res.data;
      setForm((f) => ({
        ...f,
        companyName: d.companyName || f.companyName,
        segment: d.segmentGuess || f.segment,
        sectors: d.sectorGuesses?.length ? d.sectorGuesses : f.sectors,
        contactPersonName: d.contactPersonName || f.contactPersonName,
        contactEmail: d.contactEmail || f.contactEmail,
        contactPhone: d.contactPhone || f.contactPhone,
        designation: d.designation || f.designation,
        address: d.address || f.address,
        website: d.website || f.website,
        rawOcrText: d.rawText || f.rawOcrText,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extraction failed");
    } finally {
      setExtracting(false);
    }
  }

  function toggleSector(sector: string) {
    setForm((f) => ({
      ...f,
      sectors: f.sectors.includes(sector) ? f.sectors.filter((s) => s !== sector) : [...f.sectors, sector],
    }));
  }

  function addCustomSector() {
    const tag = customSector.trim();
    if (!tag || form.sectors.includes(tag)) { setCustomSector(""); return; }
    setForm((f) => ({ ...f, sectors: [...f.sectors, tag] }));
    setCustomSector("");
  }

  async function handleSave() {
    if (!form.companyName.trim() || !form.contactPersonName.trim() || !form.contactEmail.trim()) {
      setError("Company name, contact person, and email are required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("companyName", form.companyName);
      fd.set("segment", form.segment);
      fd.set("sectorsJson", JSON.stringify(form.sectors));
      fd.set("contactPersonName", form.contactPersonName);
      fd.set("contactEmail", form.contactEmail);
      fd.set("contactPhone", form.contactPhone);
      fd.set("designation", form.designation);
      fd.set("address", form.address);
      fd.set("city", form.city);
      fd.set("website", form.website);
      fd.set("eventName", form.eventName);
      fd.set("eventDate", form.eventDate);
      fd.set("notes", form.notes);
      fd.set("rawOcrText", form.rawOcrText);
      if (imageFile) fd.set("image", imageFile);
      const res = await saveStakeholderAction(fd);
      if (!res.success) {
        setError(res.error || "Save failed");
        return;
      }
      setSavedCompany(form.companyName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  function scanAnother() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(null);
    setPreviewUrl(null);
    setSavedCompany(null);
    setError(null);
    setForm((f) => ({ ...EMPTY_FORM, eventName: f.eventName, eventDate: f.eventDate }));
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6 pb-24">
      <header className="mb-5">
        <p className="text-xs font-semibold text-[#0F4C81] uppercase tracking-wide">Job & Ausbildung</p>
        <h1 className="text-xl font-bold text-slate-900">Job Fair Scanner</h1>
        <p className="text-sm text-slate-500 mt-1">
          Snap a photo of a business card, flyer, or booth poster to register a potential stakeholder company.
        </p>
      </header>

      {savedCompany ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
          <p className="font-semibold text-emerald-800">Saved “{savedCompany}” to SharePoint</p>
          <p className="text-sm text-emerald-700 mt-1">Find it under Job Partners / Ausbildung Partners.</p>
          <button
            onClick={scanAnother}
            className="mt-4 inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#0F4C81] text-white text-sm font-medium hover:bg-[#0F4C81]/90"
          >
            <RotateCcw className="w-4 h-4" /> Scan Another
          </button>
        </div>
      ) : (
        <>
          {/* Event context — persisted across scans for the current fair */}
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div>
              <label className={labelCls}>Event Name</label>
              <input className={inputCls} placeholder="e.g. Jobmesse Frankfurt 2026" value={form.eventName}
                onChange={(e) => setForm((f) => ({ ...f, eventName: e.target.value }))} />
            </div>
            <div>
              <label className={labelCls}>Event Date</label>
              <input type="date" className={inputCls} value={form.eventDate}
                onChange={(e) => setForm((f) => ({ ...f, eventDate: e.target.value }))} />
            </div>
          </div>

          {/* Capture */}
          <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden"
            onChange={(e) => onFileSelected(e.target.files?.[0] || null)} />
          <input ref={galleryInputRef} type="file" accept="image/*" className="hidden"
            onChange={(e) => onFileSelected(e.target.files?.[0] || null)} />

          {previewUrl ? (
            <div className="relative mb-4 rounded-xl overflow-hidden border border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Captured document preview" className="w-full max-h-72 object-contain bg-slate-100" />
              <button
                onClick={scanAnother}
                className="absolute top-2 right-2 size-8 flex items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                aria-label="Remove photo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 mb-4">
              <button
                onClick={() => cameraInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 h-28 rounded-xl border-2 border-dashed border-slate-300 text-slate-600 hover:border-[#0F4C81] hover:text-[#0F4C81]"
              >
                <Camera className="w-6 h-6" />
                <span className="text-sm font-medium">Take Photo</span>
              </button>
              <button
                onClick={() => galleryInputRef.current?.click()}
                className="flex flex-col items-center justify-center gap-2 h-28 rounded-xl border-2 border-dashed border-slate-300 text-slate-600 hover:border-[#0F4C81] hover:text-[#0F4C81]"
              >
                <ImagePlus className="w-6 h-6" />
                <span className="text-sm font-medium">Upload from Gallery</span>
              </button>
            </div>
          )}

          {previewUrl && !form.companyName && (
            <button
              onClick={handleExtract}
              disabled={extracting}
              className="w-full mb-5 inline-flex items-center justify-center gap-2 h-11 rounded-lg bg-[#0F4C81] text-white text-sm font-semibold hover:bg-[#0F4C81]/90 disabled:opacity-60"
            >
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {extracting ? "Extracting details…" : "Extract Details"}
            </button>
          )}

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
          )}

          {/* Editable details form */}
          <div className="space-y-3">
            <div>
              <label className={labelCls}>Company Name *</label>
              <input className={inputCls} value={form.companyName}
                onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))} />
            </div>

            <div>
              <label className={labelCls}>Segment</label>
              <select className={inputCls} value={form.segment}
                onChange={(e) => setForm((f) => ({ ...f, segment: e.target.value as StakeholderSegment }))}>
                {STAKEHOLDER_SEGMENT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>

            <div>
              <label className={labelCls}>Sectors / Departments</label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {SECTOR_VOCABULARY.map((s) => (
                  <button key={s} type="button" onClick={() => toggleSector(s)}
                    className={`px-2.5 h-7 rounded-full text-xs font-medium border ${form.sectors.includes(s)
                      ? "bg-[#0F4C81] border-[#0F4C81] text-white"
                      : "bg-white border-slate-200 text-slate-600 hover:border-[#0F4C81]"}`}>
                    {s}
                  </button>
                ))}
                {form.sectors.filter((s) => !(SECTOR_VOCABULARY as readonly string[]).includes(s)).map((s) => (
                  <button key={s} type="button" onClick={() => toggleSector(s)}
                    className="px-2.5 h-7 rounded-full text-xs font-medium border bg-[#0F4C81] border-[#0F4C81] text-white">
                    {s} <X className="inline w-3 h-3 ml-1" />
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input className={inputCls} placeholder="Add custom sector…" value={customSector}
                  onChange={(e) => setCustomSector(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomSector(); } }} />
                <button onClick={addCustomSector} type="button"
                  className="h-10 px-3 rounded-lg border border-slate-200 text-slate-600 hover:border-[#0F4C81] hover:text-[#0F4C81]">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Contact Person *</label>
                <input className={inputCls} value={form.contactPersonName}
                  onChange={(e) => setForm((f) => ({ ...f, contactPersonName: e.target.value }))} />
              </div>
              <div>
                <label className={labelCls}>Designation</label>
                <input className={inputCls} value={form.designation}
                  onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Email *</label>
                <input type="email" className={inputCls} value={form.contactEmail}
                  onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))} />
              </div>
              <div>
                <label className={labelCls}>Phone</label>
                <input className={inputCls} value={form.contactPhone}
                  onChange={(e) => setForm((f) => ({ ...f, contactPhone: e.target.value }))} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Address</label>
                <input className={inputCls} value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />
              </div>
              <div>
                <label className={labelCls}>City</label>
                <input className={inputCls} value={form.city}
                  onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
              </div>
            </div>

            <div>
              <label className={labelCls}>Website</label>
              <input className={inputCls} value={form.website}
                onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} />
            </div>

            <div>
              <label className={labelCls}>Notes</label>
              <textarea className={`${inputCls} h-20 py-2`} placeholder="Booth number, conversation notes…"
                value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>

          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full mt-5 inline-flex items-center justify-center gap-2 h-12 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {saving ? "Saving…" : "Save to SharePoint"}
          </button>
        </>
      )}
    </div>
  );
}
