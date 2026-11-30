"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Archive, Building2, Pencil, Percent, Search, Share2, ShieldCheck, Trash2, User, UserPlus, Users, X } from "lucide-react";
import {
  updatePartnerSettingsAction,
  archiveOrDeletePartnerAction,
  createPartnerOnboardingAction,
} from "./actions";
import type { PartnerMargin, PartnerType, TierStatus } from "@/types";

export interface PartnerAdminRow {
  id: string;
  name: string;
  email: string;
  company: string;
  phone: string;
  partnerCode: string;
  partnerType: PartnerType;
  tierStatus: TierStatus;
  marginPercentage: number;
  marginIsDefault: boolean;
  referralAllocationPct: number;
  referralIsDefault: boolean;
  referralCode: string;
  customCodes: number;
  referralSalesEur: number;
  status: "active" | "suspended";
  createdAt: string;
}

const TIERS: TierStatus[] = ["Silver", "Gold", "Diamond", "Platinum"];
const MARGINS: PartnerMargin[] = [8, 15, 20, 25];
const TIER_STYLES: Record<TierStatus, string> = {
  Silver: "bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300",
  Gold: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  Diamond: "bg-cyan-100 text-cyan-800 dark:bg-cyan-500/15 dark:text-cyan-300",
  Platinum: "bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300",
};

type EditState = {
  row: PartnerAdminRow;
  partnerType: PartnerType;
  tierStatus: TierStatus;
  marginPercentage: PartnerMargin;
  status: "active" | "suspended";
  referral: string; // "" = default
};

export default function PartnersAdminClient({
  initialRows,
  defaultReferralPct,
}: {
  initialRows: PartnerAdminRow[];
  defaultReferralPct: number;
}) {
  const [rows, setRows] = useState(initialRows);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | PartnerType>("all");
  const [tierFilter, setTierFilter] = useState<"all" | TierStatus>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [edit, setEdit] = useState<EditState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [confirmAction, setConfirmAction] = useState<{ row: PartnerAdminRow; mode: "old" | "delete" } | null>(null);
  const [showOnboard, setShowOnboard] = useState(false);
  const [onboardStep, setOnboardStep] = useState<1 | 2 | 3>(1);
  const [onboardErr, setOnboardErr] = useState<string | null>(null);
  const [onboardDoneId, setOnboardDoneId] = useState<string | null>(null);
  const [onboardForm, setOnboardForm] = useState({
    name: "",
    email: "",
    company: "",
    phone: "",
    country: "",
    partnerType: "institutional" as PartnerType,
    tierStatus: "Silver" as TierStatus,
    marginPercentage: 15 as PartnerMargin,
  });

  const handleArchiveOrDelete = () => {
    if (!confirmAction) return;
    const { row, mode } = confirmAction;
    startTransition(async () => {
      const res = await archiveOrDeletePartnerAction({ partnerId: row.id, mode });
      if (!res.success) {
        setError(res.error);
        return;
      }
      if (mode === "old") {
        setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "suspended" } : r)));
        setToast(`Moved ${row.name} to Old/Archived status.`);
      } else {
        setRows((prev) => prev.filter((r) => r.id !== row.id));
        setToast(`Deleted ${row.name}.`);
      }
      setConfirmAction(null);
      setTimeout(() => setToast(null), 3500);
    });
  };

  const handleOnboardSubmit = () => {
    setOnboardErr(null);
    startTransition(async () => {
      const res = await createPartnerOnboardingAction(onboardForm);
      if (!res.success) {
        setOnboardErr(res.error);
        return;
      }
      setOnboardDoneId(res.partnerId);
      setRows((prev) => [
        {
          id: res.partnerId,
          name: onboardForm.name,
          email: onboardForm.email.toLowerCase(),
          company: onboardForm.company,
          phone: onboardForm.phone,
          partnerCode: "",
          partnerType: onboardForm.partnerType,
          tierStatus: onboardForm.tierStatus,
          marginPercentage: onboardForm.marginPercentage,
          status: "active",
          referralAllocationPct: 20,
          customReferralAllocation: false,
          promoCodesCount: 0,
          conversionsCount: 0,
        },
        ...prev,
      ]);
      setToast(`Onboarded ${onboardForm.name}`);
      setTimeout(() => setToast(null), 3500);
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!q ||
          r.name.toLowerCase().includes(q) ||
          r.email.includes(q) ||
          r.company.toLowerCase().includes(q) ||
          r.partnerCode.toLowerCase().includes(q)) &&
        (typeFilter === "all" || r.partnerType === typeFilter) &&
        (tierFilter === "all" || r.tierStatus === tierFilter) &&
        (statusFilter === "all" || r.status === statusFilter)
    );
  }, [rows, search, typeFilter, tierFilter, statusFilter]);

  const active = rows.filter((r) => r.status === "active").length;
  const institutional = rows.filter((r) => r.partnerType === "institutional").length;
  const avgMargin = rows.length ? rows.reduce((s, r) => s + r.marginPercentage, 0) / rows.length : 0;
  const customReferral = rows.filter((r) => !r.referralIsDefault).length;

  const openEdit = (row: PartnerAdminRow) => {
    setError(null);
    setEdit({
      row,
      partnerType: row.partnerType,
      tierStatus: row.tierStatus,
      marginPercentage: (MARGINS.includes(row.marginPercentage as PartnerMargin) ? row.marginPercentage : 15) as PartnerMargin,
      status: row.status,
      referral: row.referralIsDefault ? "" : String(row.referralAllocationPct),
    });
  };

  const save = () => {
    if (!edit) return;
    setError(null);
    const referralPct = edit.referral.trim() === "" ? null : Number(edit.referral);
    startTransition(async () => {
      const res = await updatePartnerSettingsAction({
        partnerId: edit.row.id,
        partnerType: edit.partnerType,
        tierStatus: edit.tierStatus,
        marginPercentage: edit.marginPercentage,
        status: edit.status,
        referralAllocationPct: referralPct,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      setRows((prev) =>
        prev.map((r) =>
          r.id === edit.row.id
            ? {
                ...r,
                partnerType: edit.partnerType,
                tierStatus: edit.tierStatus,
                marginPercentage: edit.marginPercentage,
                marginIsDefault: false,
                status: edit.status,
                referralAllocationPct: res.referralAllocationPct,
                referralIsDefault: referralPct === null || referralPct === 0,
              }
            : r
        )
      );
      setEdit(null);
      setToast(`Saved ${edit.row.name}`);
      setTimeout(() => setToast(null), 3500);
    });
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Manage Partners</h1>
          <p className="text-sm text-muted-foreground">
            All partner accounts with their category, tier, candidate commission and referral allocation. Click Edit to change them.
          </p>
        </div>
        <button
          onClick={() => {
            setShowOnboard(true);
            setOnboardStep(1);
            setOnboardErr(null);
          }}
          className="inline-flex items-center gap-2 rounded-full bg-[#0066cc] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0055b3] transition-colors"
        >
          <UserPlus className="h-4 w-4" />
          Add Partner
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Partners", value: String(rows.length), sub: `${active} active`, icon: Users, tone: "from-indigo-500 to-sky-500" },
          { label: "Institutional", value: String(institutional), sub: `${rows.length - institutional} individual`, icon: Building2, tone: "from-violet-500 to-fuchsia-500" },
          { label: "Avg. commission", value: `${avgMargin.toFixed(1)}%`, sub: "on candidate registrations", icon: Percent, tone: "from-emerald-500 to-teal-500" },
          { label: "Referral allocation", value: `${defaultReferralPct}%`, sub: `default · ${customReferral} custom`, icon: Share2, tone: "from-amber-500 to-orange-500" },
        ].map((k) => (
          <div key={k.label} className="relative overflow-hidden rounded-2xl border bg-card p-4 shadow-sm">
            <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${k.tone}`} />
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{k.label}</p>
              <k.icon className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-1 text-2xl font-black">{k.value}</p>
            <p className="text-[11px] text-muted-foreground">{k.sub}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 shadow-sm">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, company or partner code…"
            className="h-9 w-full rounded-xl border bg-background pl-9 pr-3 text-sm"
          />
        </div>
        <select aria-label="Category" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} className="h-9 rounded-xl border bg-background px-3 text-sm">
          <option value="all">All categories</option>
          <option value="individual">Individual</option>
          <option value="institutional">Institutional</option>
        </select>
        <select aria-label="Tier" value={tierFilter} onChange={(e) => setTierFilter(e.target.value as typeof tierFilter)} className="h-9 rounded-xl border bg-background px-3 text-sm">
          <option value="all">All tiers</option>
          {TIERS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="h-9 rounded-xl border bg-background px-3 text-sm">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Partner</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Tier</th>
                <th className="px-4 py-3 text-right">Commission</th>
                <th className="px-4 py-3 text-right">Referral allocation</th>
                <th className="px-4 py-3 text-right">Referral sales</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.email}</div>
                    {(r.company || r.partnerCode) && (
                      <div className="text-[11px] text-muted-foreground">
                        {[r.company, r.partnerCode].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold capitalize">
                      {r.partnerType === "institutional" ? <Building2 className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                      {r.partnerType}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TIER_STYLES[r.tierStatus] || TIER_STYLES.Silver}`}>
                      {r.tierStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="font-bold">{r.marginPercentage}%</span>
                    {r.marginIsDefault && <div className="text-[10px] text-muted-foreground">default</div>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">{r.referralAllocationPct}%</span>
                    <div className="text-[10px] text-muted-foreground">
                      {r.referralIsDefault ? "default" : "custom"}
                      {r.customCodes ? ` · ${r.customCodes} client code${r.customCodes === 1 ? "" : "s"}` : ""}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">€{r.referralSalesEur.toFixed(2)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        r.status === "active"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                      }`}
                    >
                      {r.status === "active" ? "Active" : "Suspended"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => openEdit(r)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold hover:bg-muted"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                      {r.status === "active" && (
                        <button
                          onClick={() => setConfirmAction({ row: r, mode: "old" })}
                          title="Move to Old/Archived status and disable portal access"
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-2.5 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-50"
                        >
                          <Archive className="h-3.5 w-3.5" /> Old
                        </button>
                      )}
                      <button
                        onClick={() => setConfirmAction({ row: r, mode: "delete" })}
                        title="Delete partner and remove user access"
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    No partners match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {edit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-label="Edit partner">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border bg-card p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold">Edit partner</h2>
                <p className="text-xs text-muted-foreground">{edit.row.name} · {edit.row.email}</p>
              </div>
              <button onClick={() => setEdit(null)} aria-label="Close" className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">Category</span>
                <select value={edit.partnerType} onChange={(e) => setEdit({ ...edit, partnerType: e.target.value as PartnerType })} className="h-9 w-full rounded-xl border bg-background px-3">
                  <option value="individual">Individual</option>
                  <option value="institutional">Institutional</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">Tier</span>
                <select value={edit.tierStatus} onChange={(e) => setEdit({ ...edit, tierStatus: e.target.value as TierStatus })} className="h-9 w-full rounded-xl border bg-background px-3">
                  {TIERS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">Candidate commission</span>
                <select value={edit.marginPercentage} onChange={(e) => setEdit({ ...edit, marginPercentage: Number(e.target.value) as PartnerMargin })} className="h-9 w-full rounded-xl border bg-background px-3">
                  {MARGINS.map((m) => (
                    <option key={m} value={m}>{m}%</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">Status</span>
                <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as "active" | "suspended" })} className="h-9 w-full rounded-xl border bg-background px-3">
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>
              <label className="col-span-2 space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">Referral allocation (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={edit.referral}
                  placeholder={`Default ${defaultReferralPct}%`}
                  onChange={(e) => setEdit({ ...edit, referral: e.target.value })}
                  className="h-9 w-full rounded-xl border bg-background px-3"
                />
                <span className="block text-[11px] text-muted-foreground">
                  The % of each referred sale the partner earns. They can give part of it to a client as an upfront
                  discount with custom codes. Leave empty for the default {defaultReferralPct}%. Already-issued client
                  codes keep their terms.
                </span>
              </label>
            </div>

            {edit.status === "suspended" && edit.row.status === "active" && (
              <p className="flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                <ShieldCheck className="h-3.5 w-3.5" /> Suspending blocks this partner from signing in.
              </p>
            )}
            {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

            <div className="flex justify-end gap-2">
              <button onClick={() => setEdit(null)} className="rounded-xl border px-4 py-2 text-sm font-semibold">Cancel</button>
              <button onClick={save} disabled={isPending} className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                {isPending ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Old/Archive or Delete Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <h2 className="text-lg font-bold">
                {confirmAction.mode === "old" ? "Move Partner to Old Status?" : "Delete Partner Permanently?"}
              </h2>
              <button onClick={() => setConfirmAction(null)} aria-label="Close" className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              {confirmAction.mode === "old"
                ? `Moving "${confirmAction.row.name}" to Old/Archived status will suspend their partner record and disable their portal login access.`
                : `Deleting "${confirmAction.row.name}" will permanently remove their partner record and disable/remove their portal login access.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setConfirmAction(null)} className="rounded-xl border px-4 py-2 text-sm font-semibold">
                Cancel
              </button>
              <button
                onClick={handleArchiveOrDelete}
                disabled={isPending}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                  confirmAction.mode === "old" ? "bg-amber-600 hover:bg-amber-700" : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {isPending
                  ? "Processing…"
                  : confirmAction.mode === "old"
                    ? "Confirm Old Status"
                    : "Delete Partner"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3-Step Add Partner Onboarding Modal */}
      {showOnboard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg space-y-5 rounded-2xl border bg-card p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#0066cc]">
                  Step {onboardStep} of 3
                </p>
                <h2 className="text-lg font-bold">
                  {onboardDoneId
                    ? "Partner Onboarded"
                    : onboardStep === 1
                      ? "Partner Contact & Company"
                      : onboardStep === 2
                        ? "Tier & Commission Setup"
                        : "Review & Confirm"}
                </h2>
              </div>
              <button
                onClick={() => {
                  setShowOnboard(false);
                  setOnboardDoneId(null);
                }}
                aria-label="Close"
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {onboardDoneId ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  <strong>{onboardForm.name}</strong> has been created and set to <strong>Active</strong>. You can now proceed to create their MoU agreement.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => {
                      setShowOnboard(false);
                      setOnboardDoneId(null);
                    }}
                    className="rounded-xl border px-4 py-2 text-sm font-semibold"
                  >
                    Done
                  </button>
                  <Link
                    href="/admin/partner-mou/create"
                    className="rounded-xl bg-[#0066cc] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0055b3]"
                  >
                    Create Partner MoU
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {onboardStep === 1 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div className="sm:col-span-2">
                      <label className="text-xs font-semibold text-muted-foreground">Full Name *</label>
                      <input
                        value={onboardForm.name}
                        onChange={(e) => setOnboardForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder="e.g. Jane Doe"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-semibold text-muted-foreground">Email *</label>
                      <input
                        type="email"
                        value={onboardForm.email}
                        onChange={(e) => setOnboardForm((f) => ({ ...f, email: e.target.value }))}
                        placeholder="partner@company.com"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">Company</label>
                      <input
                        value={onboardForm.company}
                        onChange={(e) => setOnboardForm((f) => ({ ...f, company: e.target.value }))}
                        placeholder="Company Name"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">Phone</label>
                      <input
                        value={onboardForm.phone}
                        onChange={(e) => setOnboardForm((f) => ({ ...f, phone: e.target.value }))}
                        placeholder="+49 …"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-semibold text-muted-foreground">Country</label>
                      <input
                        value={onboardForm.country}
                        onChange={(e) => setOnboardForm((f) => ({ ...f, country: e.target.value }))}
                        placeholder="e.g. United Arab Emirates"
                        className="mt-1 w-full rounded-xl border bg-background px-3 py-2"
                      />
                    </div>
                  </div>
                )}

                {onboardStep === 2 && (
                  <div className="space-y-4 text-sm">
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">Category</label>
                      <div className="mt-1 grid grid-cols-2 gap-2">
                        {(["institutional", "individual"] as PartnerType[]).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setOnboardForm((f) => ({ ...f, partnerType: t }))}
                            className={`rounded-xl border px-3 py-2 font-semibold capitalize ${
                              onboardForm.partnerType === t ? "border-[#0066cc] bg-[#0066cc]/10 text-[#0066cc]" : ""
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">Tier</label>
                      <div className="mt-1 grid grid-cols-4 gap-2">
                        {(["Silver", "Gold", "Diamond", "Platinum"] as TierStatus[]).map((tier) => (
                          <button
                            key={tier}
                            type="button"
                            onClick={() => setOnboardForm((f) => ({ ...f, tierStatus: tier }))}
                            className={`rounded-xl border px-2 py-2 text-xs font-semibold ${
                              onboardForm.tierStatus === tier ? "border-[#0066cc] bg-[#0066cc]/10 text-[#0066cc]" : ""
                            }`}
                          >
                            {tier}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground">Commission %</label>
                      <div className="mt-1 grid grid-cols-4 gap-2">
                        {([8, 15, 20, 25] as PartnerMargin[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setOnboardForm((f) => ({ ...f, marginPercentage: m }))}
                            className={`rounded-xl border px-2 py-2 text-xs font-semibold ${
                              onboardForm.marginPercentage === m ? "border-[#0066cc] bg-[#0066cc]/10 text-[#0066cc]" : ""
                            }`}
                          >
                            {m}%
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {onboardStep === 3 && (
                  <div className="rounded-xl border bg-muted/30 p-4 text-sm space-y-1.5">
                    <p><span className="text-muted-foreground">Name:</span> <strong>{onboardForm.name}</strong></p>
                    <p><span className="text-muted-foreground">Email:</span> <strong>{onboardForm.email}</strong></p>
                    <p><span className="text-muted-foreground">Company:</span> <strong>{onboardForm.company || "—"}</strong></p>
                    <p><span className="text-muted-foreground">Category:</span> <strong className="capitalize">{onboardForm.partnerType}</strong></p>
                    <p><span className="text-muted-foreground">Tier &amp; Commission:</span> <strong>{onboardForm.tierStatus} · {onboardForm.marginPercentage}%</strong></p>
                  </div>
                )}

                {onboardErr && <p className="text-xs font-semibold text-rose-600">{onboardErr}</p>}

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => (onboardStep > 1 ? setOnboardStep((s) => (s - 1) as 1 | 2 | 3) : setShowOnboard(false))}
                    className="rounded-xl border px-4 py-2 text-sm font-semibold"
                  >
                    {onboardStep > 1 ? "Back" : "Cancel"}
                  </button>
                  {onboardStep < 3 ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (onboardStep === 1 && (!onboardForm.name.trim() || !onboardForm.email.trim())) {
                          setOnboardErr("Name and email are required.");
                          return;
                        }
                        setOnboardErr(null);
                        setOnboardStep((s) => (s + 1) as 1 | 2 | 3);
                      }}
                      className="rounded-xl bg-[#0066cc] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0055b3]"
                    >
                      Next
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOnboardSubmit}
                      disabled={isPending}
                      className="rounded-xl bg-[#0066cc] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0055b3] disabled:opacity-50"
                    >
                      {isPending ? "Creating…" : "Complete Onboarding"}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
