"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ChevronLeft, ChevronRight, Check, Plus, Trash2,
  FileSignature, Users, Settings2, ToggleLeft, PenLine,
  UserCog, Eye, Loader2, ArrowLeft,
} from "lucide-react";
import {
  createDefaultFormData,
  MOU_TEMPLATES,
  PARTNERSHIP_TIERS,
  OPTIONAL_CLAUSES,
  formatLongDate,
} from "@/lib/mou/templates";
import type { MouFormData, MouOptions, MouCustomClause } from "@/lib/mou/types";
import { createMouAction } from "../actions";

const STEPS = [
  { label: "Template", icon: FileSignature },
  { label: "Partner Details", icon: Users },
  { label: "Terms & Commission", icon: Settings2 },
  { label: "Optional Clauses", icon: ToggleLeft },
  { label: "Custom Clauses", icon: PenLine },
  { label: "SCCG Signatory", icon: UserCog },
  { label: "Review & Create", icon: Eye },
];

function StepIndicator({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center justify-center gap-0 mb-8 overflow-x-auto pb-2">
      {STEPS.map((s, i) => {
        const done = i < current;
        const active = i === current;
        const Icon = s.icon;
        return (
          <div key={i} className="flex items-center">
            <div className="flex flex-col items-center min-w-[72px]">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                  done
                    ? "bg-emerald-500 text-white"
                    : active
                    ? "bg-[#0066cc] text-white ring-4 ring-[#0066cc]/20"
                    : "bg-[#f0f0f0] text-[#6e6e73]"
                }`}
              >
                {done ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
              </div>
              <span className={`text-[11px] mt-1.5 font-semibold whitespace-nowrap ${active ? "text-[#0066cc]" : done ? "text-emerald-600" : "text-[#6e6e73]"}`}>
                {s.label}
              </span>
            </div>
            {i < total - 1 && (
              <div className={`w-8 h-0.5 mt-[-16px] ${i < current ? "bg-emerald-400" : "bg-[#e0e0e0]"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function Label({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block text-[13px] font-bold text-[#1d1d1f] mb-1.5">
      {children}
      {required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  );
}

function Input({
  value, onChange, placeholder, type = "text", className = "", ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & { value: string; onChange: (v: string) => void }) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`w-full h-10 px-3.5 rounded-xl border border-[#e0e0e0] bg-white text-[14px] text-[#1d1d1f] placeholder:text-[#a1a1a6] focus:outline-none focus:ring-2 focus:ring-[#0066cc]/30 focus:border-[#0066cc] transition-colors ${className}`}
      {...props}
    />
  );
}

function NumberInput({ value, onChange, min, max, step = 1 }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number;
}) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-10 px-3.5 rounded-xl border border-[#e0e0e0] bg-white text-[14px] text-[#1d1d1f] focus:outline-none focus:ring-2 focus:ring-[#0066cc]/30 focus:border-[#0066cc]"
    />
  );
}

function TextArea({ value, onChange, rows = 3, placeholder }: {
  value: string; onChange: (v: string) => void; rows?: number; placeholder?: string;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={rows}
      placeholder={placeholder}
      className="w-full px-3.5 py-2.5 rounded-xl border border-[#e0e0e0] bg-white text-[14px] text-[#1d1d1f] placeholder:text-[#a1a1a6] focus:outline-none focus:ring-2 focus:ring-[#0066cc]/30 focus:border-[#0066cc] resize-none"
    />
  );
}

export default function MouCreateWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<MouFormData>(() => createDefaultFormData("strategic-partner"));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = useCallback(<K extends keyof MouFormData>(key: K, val: MouFormData[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  }, []);

  const updatePartner = useCallback((key: string, val: string) => {
    setForm((prev) => ({ ...prev, partner: { ...prev.partner, [key]: val } }));
  }, []);

  const updateTerms = useCallback((key: string, val: string | number) => {
    setForm((prev) => ({ ...prev, terms: { ...prev.terms, [key]: val } }));
  }, []);

  const updateOptions = useCallback((key: keyof MouOptions, val: boolean | number | string) => {
    setForm((prev) => ({ ...prev, options: { ...prev.options, [key]: val } }));
  }, []);

  const selectTemplate = useCallback((id: string) => {
    const partner = form.partner;
    const newData = createDefaultFormData(id);
    setForm({ ...newData, partner });
    setStep(1);
  }, [form.partner]);

  const handleCreate = async () => {
    setError(null);
    setLoading(true);
    try {
      const result = await createMouAction(form);
      if (result.error) {
        setError(result.error);
        setLoading(false);
        return;
      }
      router.push(`/admin/partner-mou/${result.id}`);
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  };

  const canNext = (): boolean => {
    switch (step) {
      case 0: return !!form.templateId;
      case 1: return !!form.partner.legalName && !!form.partner.contactEmail;
      case 2: return !!form.terms.effectiveDate && form.terms.commissionPercent > 0;
      default: return true;
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex items-center gap-3 mb-2">
        <Link href="/admin/partner-mou" className="text-[#6e6e73] hover:text-[#1d1d1f] transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-[#1d1d1f]">Create Memorandum of Understanding</h1>
          <p className="text-[14px] text-[#6e6e73]">Step {step + 1} of {STEPS.length}</p>
        </div>
      </div>

      <StepIndicator current={step} total={STEPS.length} />

      {/* Step Content */}
      <div className="rounded-2xl border border-[#e0e0e0] bg-white p-6 sm:p-8">
        {/* Step 0: Template Selection */}
        {step === 0 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[21px] font-semibold text-[#1d1d1f]">Choose a Template</h2>
              <p className="text-[14px] text-[#6e6e73] mt-1">Select the type of MoU to create. Each template has different default terms.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {MOU_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => selectTemplate(tpl.id)}
                  className={`text-left rounded-2xl border-2 p-5 transition-all hover:shadow-sm ${
                    form.templateId === tpl.id
                      ? "border-[#0066cc] bg-blue-50/40"
                      : "border-[#e0e0e0] hover:border-[#0066cc]/40"
                  }`}
                >
                  <div className="h-1.5 w-12 rounded-full mb-4" style={{ background: tpl.accent }} />
                  <div className="text-[17px] font-bold text-[#1d1d1f]">{tpl.name}</div>
                  <p className="text-[13px] text-[#6e6e73] mt-2 leading-relaxed">{tpl.description}</p>
                  <p className="text-[11px] text-[#a1a1a6] mt-3 italic">{tpl.reference}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 1: Partner Details */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[21px] font-semibold text-[#1d1d1f]">Partner Details</h2>
              <p className="text-[14px] text-[#6e6e73] mt-1">Enter the partner&apos;s legal and contact information.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label required>Legal Name</Label>
                <Input value={form.partner.legalName} onChange={(v) => updatePartner("legalName", v)} placeholder="e.g. Octavon Global Advisory" />
              </div>
              <div>
                <Label>Short Name</Label>
                <Input value={form.partner.shortName} onChange={(v) => updatePartner("shortName", v)} placeholder="e.g. Octavon" />
              </div>
              <div className="sm:col-span-2">
                <Label>Registered Address</Label>
                <TextArea value={form.partner.addressLines} onChange={(v) => updatePartner("addressLines", v)} placeholder={"Executive Office C1-1406\nAjman Free Zone C1 Building\nAjman, United Arab Emirates"} />
              </div>
              <div>
                <Label>Registration Label</Label>
                <Input value={form.partner.registrationLabel} onChange={(v) => updatePartner("registrationLabel", v)} placeholder="e.g. License No." />
              </div>
              <div>
                <Label>Registration Number</Label>
                <Input value={form.partner.registrationNumber} onChange={(v) => updatePartner("registrationNumber", v)} placeholder="e.g. 51374" />
              </div>
              <div>
                <Label>Country</Label>
                <Input value={form.partner.country} onChange={(v) => updatePartner("country", v)} placeholder="e.g. United Arab Emirates" />
              </div>
              <div>
                <Label required>Contact Email</Label>
                <Input value={form.partner.contactEmail} onChange={(v) => updatePartner("contactEmail", v)} placeholder="partner@example.com" type="email" />
              </div>
              <div>
                <Label>Contact Phone</Label>
                <Input value={form.partner.contactPhone || ""} onChange={(v) => updatePartner("contactPhone", v)} placeholder="+971 …" />
              </div>
              <div>
                <Label>Signatory Name</Label>
                <Input value={form.partner.signatoryName} onChange={(v) => updatePartner("signatoryName", v)} placeholder="Full name of authorized signatory" />
              </div>
              <div>
                <Label>Signatory Title</Label>
                <Input value={form.partner.signatoryTitle} onChange={(v) => updatePartner("signatoryTitle", v)} placeholder="e.g. Managing Director" />
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Terms & Commission */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[21px] font-semibold text-[#1d1d1f]">Terms & Commission</h2>
              <p className="text-[14px] text-[#6e6e73] mt-1">Define partnership tier, commission, and contractual terms.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label required>Partnership Tier</Label>
                <select
                  value={form.terms.partnershipTier}
                  onChange={(e) => updateTerms("partnershipTier", e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-[#e0e0e0] bg-white text-[14px] text-[#1d1d1f] focus:outline-none focus:ring-2 focus:ring-[#0066cc]/30 focus:border-[#0066cc]"
                >
                  {PARTNERSHIP_TIERS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Designation Title</Label>
                <Input value={form.terms.designation} onChange={(v) => updateTerms("designation", v)} placeholder="e.g. Official Strategic Gold Partner for …" />
              </div>
              <div>
                <Label required>Commission Percentage</Label>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0} max={50} step={1}
                    value={form.terms.commissionPercent}
                    onChange={(e) => updateTerms("commissionPercent", Number(e.target.value))}
                    className="flex-1 accent-[#0066cc]"
                  />
                  <span className="text-[20px] font-bold text-[#1d1d1f] min-w-[48px] text-right">
                    {form.terms.commissionPercent}%
                  </span>
                </div>
                <p className="text-[12px] text-[#6e6e73] mt-1">SCCG receives {100 - form.terms.commissionPercent}% · Partner receives {form.terms.commissionPercent}%</p>
              </div>
              <div>
                <Label>Territories</Label>
                <Input value={form.terms.territories} onChange={(v) => updateTerms("territories", v)} placeholder="e.g. UAE, GCC & International Markets" />
              </div>
              <div>
                <Label required>Effective Date</Label>
                <Input type="date" value={form.terms.effectiveDate} onChange={(v) => updateTerms("effectiveDate", v)} />
              </div>
              <div>
                <Label>Initial Term (years)</Label>
                <NumberInput value={form.terms.termYears} onChange={(v) => updateTerms("termYears", v)} min={1} max={10} />
              </div>
              <div>
                <Label>Renewal Term (years)</Label>
                <NumberInput value={form.terms.renewalYears} onChange={(v) => updateTerms("renewalYears", v)} min={1} max={10} />
              </div>
              <div>
                <Label>Termination Notice (days)</Label>
                <NumberInput value={form.terms.noticeDays} onChange={(v) => updateTerms("noticeDays", v)} min={7} max={180} />
              </div>
              <div>
                <Label>Payment Due Day (of month)</Label>
                <NumberInput value={form.terms.paymentDueDay} onChange={(v) => updateTerms("paymentDueDay", v)} min={1} max={31} />
              </div>
              <div>
                <Label>Deferral Percentage</Label>
                <NumberInput value={form.terms.deferralPercent} onChange={(v) => updateTerms("deferralPercent", v)} min={0} max={100} />
              </div>
              <div>
                <Label>Dispute Window (days)</Label>
                <NumberInput value={form.terms.disputeWindowDays} onChange={(v) => updateTerms("disputeWindowDays", v)} min={7} max={60} />
              </div>
              <div>
                <Label>Non-Circumvention (months)</Label>
                <NumberInput value={form.terms.nonCircumventionMonths} onChange={(v) => updateTerms("nonCircumventionMonths", v)} min={0} max={36} />
              </div>
              <div>
                <Label>Feedback Window (working days)</Label>
                <Input value={form.terms.feedbackWorkingDays} onChange={(v) => updateTerms("feedbackWorkingDays", v)} placeholder="7-10" />
              </div>
              <div>
                <Label>Governing Court</Label>
                <Input value={form.terms.governingCourt} onChange={(v) => updateTerms("governingCourt", v)} placeholder="Hamburg, Germany" />
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Optional Clauses */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[21px] font-semibold text-[#1d1d1f]">Optional Clauses</h2>
              <p className="text-[14px] text-[#6e6e73] mt-1">Toggle optional sections to include in the MoU.</p>
            </div>
            <div className="space-y-3">
              {OPTIONAL_CLAUSES.map((clause) => {
                const enabled = !!form.options[clause.key];
                return (
                  <div key={clause.key} className={`rounded-xl border p-4 transition-colors ${enabled ? "border-[#0066cc]/40 bg-blue-50/30" : "border-[#e0e0e0]"}`}>
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => updateOptions(clause.key, !enabled)}
                        className={`mt-0.5 w-10 h-6 rounded-full flex items-center transition-colors flex-shrink-0 ${
                          enabled ? "bg-[#0066cc] justify-end" : "bg-[#d2d2d7] justify-start"
                        }`}
                      >
                        <span className="w-5 h-5 rounded-full bg-white shadow-sm mx-0.5" />
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="text-[14px] font-bold text-[#1d1d1f]">{clause.label}</div>
                        <div className="text-[13px] text-[#6e6e73] mt-0.5">{clause.description}</div>

                        {/* Sub-fields for specific options */}
                        {enabled && clause.key === "latePaymentCharge" && (
                          <div className="mt-3 max-w-xs">
                            <Label>Late Payment Charge (% per month)</Label>
                            <NumberInput value={form.options.latePaymentPercent} onChange={(v) => updateOptions("latePaymentPercent", v)} min={1} max={10} />
                          </div>
                        )}
                        {enabled && clause.key === "commitmentDeposit" && (
                          <div className="mt-3 grid gap-3 sm:grid-cols-3">
                            <div>
                              <Label>Deposit Amount (EUR)</Label>
                              <NumberInput value={form.options.depositAmountEur} onChange={(v) => updateOptions("depositAmountEur", v)} min={100} />
                            </div>
                            <div>
                              <Label>Installments</Label>
                              <NumberInput value={form.options.depositInstallments} onChange={(v) => updateOptions("depositInstallments", v)} min={1} max={6} />
                            </div>
                            <div>
                              <Label>Interval (days)</Label>
                              <NumberInput value={form.options.depositIntervalDays} onChange={(v) => updateOptions("depositIntervalDays", v)} min={7} max={180} />
                            </div>
                          </div>
                        )}
                        {enabled && clause.key === "brandReview" && (
                          <div className="mt-3 max-w-xs">
                            <Label>Brand Review Period (months)</Label>
                            <NumberInput value={form.options.brandReviewMonths} onChange={(v) => updateOptions("brandReviewMonths", v)} min={1} max={36} />
                          </div>
                        )}
                        {enabled && clause.key === "strategicInitiatives" && (
                          <div className="mt-3">
                            <Label>Strategic Markets</Label>
                            <Input value={form.options.strategicMarkets} onChange={(v) => updateOptions("strategicMarkets", v)} placeholder="Bangladesh and other mutually agreed markets" />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 4: Custom Clauses */}
        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[21px] font-semibold text-[#1d1d1f]">Custom Additional Terms</h2>
              <p className="text-[14px] text-[#6e6e73] mt-1">Add any additional clauses specific to this partnership.</p>
            </div>
            {form.customClauses.map((c, i) => (
              <div key={i} className="rounded-xl border border-[#e0e0e0] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-[#6e6e73]">Clause {i + 1}</span>
                  <button
                    type="button"
                    onClick={() => update("customClauses", form.customClauses.filter((_, j) => j !== i))}
                    className="text-red-500 hover:text-red-700"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <Input
                  value={c.title}
                  onChange={(v) => {
                    const clauses = [...form.customClauses];
                    clauses[i] = { ...clauses[i], title: v };
                    update("customClauses", clauses);
                  }}
                  placeholder="Clause title"
                />
                <TextArea
                  value={c.body}
                  onChange={(v) => {
                    const clauses = [...form.customClauses];
                    clauses[i] = { ...clauses[i], body: v };
                    update("customClauses", clauses);
                  }}
                  rows={4}
                  placeholder="Clause content…"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() => update("customClauses", [...form.customClauses, { title: "", body: "" }])}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full border-2 border-dashed border-[#d2d2d7] text-[14px] font-semibold text-[#6e6e73] hover:border-[#0066cc] hover:text-[#0066cc] transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Custom Clause
            </button>
          </div>
        )}

        {/* Step 5: SCCG Signatory */}
        {step === 5 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-[21px] font-semibold text-[#1d1d1f]">SCCG Signatory</h2>
              <p className="text-[14px] text-[#6e6e73] mt-1">Who will sign this MoU on behalf of SCCG?</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 max-w-lg">
              <div>
                <Label>Signatory Name</Label>
                <Input value={form.sccgSignatoryName} onChange={(v) => update("sccgSignatoryName", v)} placeholder="Full name" />
              </div>
              <div>
                <Label>Signatory Title</Label>
                <Input value={form.sccgSignatoryTitle} onChange={(v) => update("sccgSignatoryTitle", v)} placeholder="e.g. Managing Director" />
              </div>
            </div>
          </div>
        )}

        {/* Step 6: Review */}
        {step === 6 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-[21px] font-semibold text-[#1d1d1f]">Review & Create Draft</h2>
              <p className="text-[14px] text-[#6e6e73] mt-1">Review all details before creating the MoU draft.</p>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-[14px] text-red-700 font-semibold">
                {error}
              </div>
            )}

            {/* Summary cards */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#e0e0e0] p-4">
                <div className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider mb-2">Template</div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">
                  {MOU_TEMPLATES.find((t) => t.id === form.templateId)?.name}
                </div>
              </div>

              <div className="rounded-xl border border-[#e0e0e0] p-4">
                <div className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider mb-2">Partner</div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">{form.partner.legalName || "—"}</div>
                <div className="text-[13px] text-[#6e6e73]">{form.partner.country} · {form.partner.contactEmail}</div>
              </div>

              <div className="rounded-xl border border-[#e0e0e0] p-4">
                <div className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider mb-2">Partnership</div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">{form.terms.partnershipTier}</div>
                <div className="text-[13px] text-[#6e6e73]">
                  {form.terms.commissionPercent}% commission · {form.terms.termYears} year term
                </div>
              </div>

              <div className="rounded-xl border border-[#e0e0e0] p-4">
                <div className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider mb-2">Effective Date</div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">{formatLongDate(form.terms.effectiveDate)}</div>
              </div>

              <div className="rounded-xl border border-[#e0e0e0] p-4">
                <div className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider mb-2">SCCG Signatory</div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">{form.sccgSignatoryName || "—"}</div>
                <div className="text-[13px] text-[#6e6e73]">{form.sccgSignatoryTitle || "—"}</div>
              </div>

              <div className="rounded-xl border border-[#e0e0e0] p-4">
                <div className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider mb-2">Optional Clauses</div>
                <div className="text-[13px] text-[#6e6e73]">
                  {OPTIONAL_CLAUSES.filter((c) => form.options[c.key]).map((c) => c.label).join(", ") || "None selected"}
                </div>
              </div>
            </div>

            {form.customClauses.length > 0 && (
              <div className="rounded-xl border border-[#e0e0e0] p-4">
                <div className="text-[11px] font-bold text-[#6e6e73] uppercase tracking-wider mb-2">Custom Clauses ({form.customClauses.length})</div>
                {form.customClauses.map((c, i) => (
                  <div key={i} className="text-[14px] text-[#1d1d1f] mt-1">• {c.title || `Clause ${i + 1}`}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => step > 0 ? setStep(step - 1) : router.push("/admin/partner-mou")}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-[#e0e0e0] text-[14px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] transition-colors"
        >
          <ChevronLeft className="w-4 h-4" /> {step === 0 ? "Cancel" : "Previous"}
        </button>

        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => setStep(step + 1)}
            disabled={!canNext()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0066cc] text-white text-[14px] font-semibold hover:bg-[#0071e3] transition-colors disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCreate}
            disabled={loading || !canNext()}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#0066cc] text-white text-[15px] font-semibold hover:bg-[#0071e3] transition-colors disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSignature className="w-4 h-4" />}
            {loading ? "Creating…" : "Create Draft MoU"}
          </button>
        )}
      </div>
    </div>
  );
}
