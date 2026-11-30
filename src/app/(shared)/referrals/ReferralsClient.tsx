"use client";

import React, { useEffect, useState, useTransition } from "react";
import {
  Award,
  BadgePercent,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Gift,
  Info,
  PauseCircle,
  PlayCircle,
  Share2,
  Sparkles,
  Tag,
  Wallet,
  Wand2,
} from "lucide-react";
import {
  createMyCustomCodeAction,
  fetchMyPromoterDashboardAction,
  submitMyPromoterWithdrawalAction,
  toggleMyCustomCodeAction,
  updateMyPromoterPayoutDetailsAction,
} from "./actions";
import type {
  PromoterCodeRecord,
  PromoterPayoutMethod,
  PromoterProfile,
  ReferralConversionRecord,
  ReferralPayoutRequest,
} from "@/lib/referral-system";

const EXAMPLE_PRICE_EUR = 140;

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  pending: { label: "Awaiting payment", className: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  on_hold: { label: "On hold", className: "bg-slate-200 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300" },
  approved: { label: "Payable", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300" },
  credited: { label: "Payable", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300" },
  paid: { label: "Paid out", className: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300" },
  cancelled: { label: "Cancelled", className: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
  rejected: { label: "Rejected", className: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300" },
};

export default function ReferralsClient() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PromoterProfile | null>(null);
  const [codes, setCodes] = useState<PromoterCodeRecord[]>([]);
  const [conversions, setConversions] = useState<ReferralConversionRecord[]>([]);
  const [payoutRequests, setPayoutRequests] = useState<ReferralPayoutRequest[]>([]);
  const [catalog, setCatalog] = useState<
    Array<{ id: string; title: string; category: string; priceEur: number }>
  >([]);
  const [allocationPct, setAllocationPct] = useState(0);

  // Custom client code builder
  const [customDiscount, setCustomDiscount] = useState(5);
  const [customCode, setCustomCode] = useState("");
  const [customClientName, setCustomClientName] = useState("");
  const [customClientEmail, setCustomClientEmail] = useState("");
  const [customMaxUses, setCustomMaxUses] = useState("1");
  const [customExpiresAt, setCustomExpiresAt] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<PromoterCodeRecord | null>(null);

  const [payoutMethod, setPayoutMethod] = useState<PromoterPayoutMethod>("bkash");
  const [payoutAccountDetails, setPayoutAccountDetails] = useState("");
  const [withdrawAmountEur, setWithdrawAmountEur] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = async () => {
    const res = await fetchMyPromoterDashboardAction();
    setProfile(res.profile);
    setCodes(res.codes);
    setConversions(res.conversions);
    setPayoutRequests(res.payoutRequests);
    setCatalog(res.catalog);
    setAllocationPct(res.allocationPct);
    setCustomDiscount((d) => Math.min(Math.max(1, d), Math.max(1, Math.floor(res.allocationPct))));
    setPayoutMethod(res.profile.payoutMethod || "bkash");
    setPayoutAccountDetails(res.profile.payoutAccountDetails || "");
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading || !profile) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        Loading your Promoter &amp; Referral Commission Account...
      </div>
    );
  }

  const defaultCode =
    codes.find((c) => c.codeOrigin === "default") ||
    codes.find((c) => c.code === profile.referralCode) ||
    codes.find((c) => c.codeOrigin !== "custom");
  const primaryCode = defaultCode?.code || profile.referralCode;
  const referralUrl = `https://portal.mysccg.de/marketplace?ref=${encodeURIComponent(primaryCode)}`;
  const defaultDiscountPct =
    defaultCode && defaultCode.buyerDiscountType !== "none" ? defaultCode.buyerDiscountValue : profile.buyerDiscountPct;
  const defaultCommissionPct = defaultCode ? defaultCode.commissionRate : profile.defaultCommissionRate;
  const customCodes = codes.filter((c) => c.codeOrigin === "custom");
  const maxDiscount = Math.max(0, Math.floor(allocationPct));
  const discount = Math.min(Math.max(1, customDiscount || 1), Math.max(1, maxDiscount));
  const keepPct = Math.max(0, Math.round((allocationPct - discount) * 100) / 100);
  const pendingCount = conversions.filter((c) => c.status === "pending").length;

  const handleCreateCustomCode = () => {
    setCustomError(null);
    startTransition(async () => {
      const res = await createMyCustomCodeAction({
        buyerDiscountPct: discount,
        code: customCode.trim() || undefined,
        clientName: customClientName.trim() || undefined,
        clientEmail: customClientEmail.trim() || undefined,
        maxUses: customMaxUses ? Number(customMaxUses) : null,
        expiresAt: customExpiresAt ? new Date(`${customExpiresAt}T23:59:59`).toISOString() : null,
      });
      if (res.success) {
        setLastCreated(res.code);
        setCustomCode("");
        setCustomClientName("");
        setCustomClientEmail("");
        await loadData();
        notify(`Custom code ${res.code.code} created!`);
      } else {
        setCustomError(res.error);
      }
    });
  };

  const handleToggleCustomCode = (code: PromoterCodeRecord) => {
    startTransition(async () => {
      const res = await toggleMyCustomCodeAction(code.id, !code.active);
      if (res.success) {
        await loadData();
        notify(`${code.code} ${code.active ? "paused" : "resumed"}.`);
      } else {
        notify(res.error);
      }
    });
  };

  const handleSavePayoutDetails = () => {
    startTransition(async () => {
      const res = await updateMyPromoterPayoutDetailsAction({
        payoutMethod,
        payoutAccountDetails,
      });
      if (res.success && res.profile) {
        setProfile(res.profile);
        notify("Payout account details saved!");
      }
    });
  };

  const handleRequestWithdrawal = () => {
    const amt = parseFloat(withdrawAmountEur);
    if (!amt || amt <= 0) {
      notify("Enter a valid withdrawal amount.");
      return;
    }
    startTransition(async () => {
      const res = await submitMyPromoterWithdrawalAction({
        amountEur: amt,
        payoutMethod,
        payoutAccountDetails,
      });
      if (res.success) {
        await loadData();
        setWithdrawAmountEur("");
        notify("Commission withdrawal request submitted to SCCG Finance!");
      } else {
        notify(res.error || "Unable to submit request.");
      }
    });
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-2xl border border-emerald-500/40 bg-emerald-950/95 px-4 py-3 text-xs font-bold text-emerald-200 shadow-2xl">
          {toast}
        </div>
      )}

      {/* Promoter Hero Banner */}
      <div className="rounded-3xl border bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-xl">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              SCCG Product &amp; Service Promoter Account · Tier: {profile.tier.toUpperCase()}
            </div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">
              Promote SCCG Services &amp; Earn Commission in Your Account
            </h1>
            <p className="max-w-2xl text-xs sm:text-sm text-slate-300">
              {defaultDiscountPct > 0 ? (
                <>
                  Share your personal referral code with friends, students, or clients buying SCCG German Language Courses, Career Coaching, or Relocation Packages. They get{" "}
                  <strong className="text-amber-300">{defaultDiscountPct}% instant discount</strong> and you earn{" "}
                  <strong className="text-emerald-400">
                    {profile.defaultCommissionType === "percentage" || profile.defaultCommissionType === "percent"
                      ? `${defaultCommissionPct}% commission`
                      : `€${defaultCommissionPct} commission`}
                  </strong>{" "}
                  — credited to your wallet as payable as soon as their payment is verified.
                </>
              ) : (
                <>
                  You earn <strong className="text-emerald-400">{allocationPct}% commission</strong>{" "}on every SCCG product or
                  service bought with your referral code — credited to your wallet as payable once the client&apos;s payment
                  is verified. Your default code gives the client no upfront discount. Want to offer a client a discount?{" "}
                  <strong className="text-amber-300">Create a custom code</strong> below and share part of your{" "}
                  {allocationPct}% with them — e.g. a 15% client code leaves you 5% on that purchase.
                </>
              )}{" "}
              Your referral code also works on top of any running SCCG promotion.
            </p>
          </div>

          {/* Code & Share Card */}
          <div className="rounded-2xl border border-amber-400/40 bg-white/5 p-4 min-w-[290px] space-y-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Your Personal Promo &amp; Referral Code
            </p>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/90 px-4 py-2.5 border border-white/10">
              <span className="font-mono text-xl font-black tracking-wider text-amber-400">
                {primaryCode}
              </span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(primaryCode);
                  notify(`Copied promo code ${primaryCode}!`);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
              >
                <Copy className="h-3.5 w-3.5" /> Copy Code
              </button>
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(referralUrl);
                notify("Copied your referral store link!");
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15"
            >
              <Share2 className="h-3.5 w-3.5" /> Copy Shareable Store Link
            </button>
          </div>
        </div>

        {/* Wallet & Earnings KPI Cards */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4">
            <p className="text-[11px] uppercase tracking-wider text-emerald-300 font-bold">
              Available Wallet Balance
            </p>
            <p className="mt-1 text-2xl font-black text-white">
              €{profile.walletBalanceEur.toFixed(2)}
            </p>
            <p className="text-xs font-semibold text-emerald-300">
              ৳{Math.round(profile.walletBalanceBdt).toLocaleString("en-US")} BDT
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Total Commission Earned
            </p>
            <p className="mt-1 text-2xl font-black text-amber-300">
              €{profile.totalEarnedEur.toFixed(2)}
            </p>
            <p className="text-xs text-slate-300">
              ৳{Math.round(profile.totalEarnedBdt).toLocaleString("en-US")} BDT
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Total Promoted Orders
            </p>
            <p className="mt-1 text-2xl font-black text-white">{profile.totalConversions}</p>
            <p className="text-xs text-slate-300">
              Sales Volume: €{profile.totalSalesVolumeEur.toFixed(2)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Withdrawn / Paid Out
            </p>
            <p className="mt-1 text-2xl font-black text-sky-300">
              €{profile.paidOutCommissionEur.toFixed(2)}
            </p>
            <p className="text-xs font-semibold text-slate-300">
              Pending: €{profile.pendingCommissionEur.toFixed(2)}
              {pendingCount > 0 ? ` (${pendingCount} awaiting payment)` : ""}
            </p>
          </div>
        </div>

        {/* How it works */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-4">
          {[
            { n: 1, t: "Share your code", d: "Send your default code, or create a custom code for a specific client." },
            { n: 2, t: "Client buys", d: "Promo code applies to the original price, your referral code to the discounted price." },
            { n: 3, t: "Payment verified", d: "SCCG confirms the payment — your commission moves from Pending to Payable automatically." },
            { n: 4, t: "Withdraw", d: "Request a payout of your Payable balance to bKash, bank or PayPal." },
          ].map((s) => (
            <div key={s.n} className="flex gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-pink-500 text-xs font-black text-slate-950">
                {s.n}
              </span>
              <div>
                <p className="text-xs font-bold text-white">{s.t}</p>
                <p className="text-[11px] text-slate-300">{s.d}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Custom client code builder + my codes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-2xl border bg-card p-5 shadow-sm space-y-4">
          <div className="border-b pb-3">
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-fuchsia-500" />
              Create a Custom Code for Your Client
            </h2>
            <p className="text-xs text-muted-foreground">
              Give a known client a bigger discount from your own commission. You have a{" "}
              <strong className="text-foreground">{allocationPct}% commission allocation</strong> to share.
            </p>
          </div>

          {maxDiscount < 1 ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              You currently have no commission allocation available for custom codes. Please contact SCCG.
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div>
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-muted-foreground">Client discount</label>
                  <span className="rounded-lg bg-fuchsia-100 px-2 py-0.5 font-black text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-300">
                    {discount}%
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={maxDiscount}
                  step={1}
                  value={discount}
                  onChange={(e) => setCustomDiscount(Number(e.target.value))}
                  className="mt-2 w-full accent-fuchsia-600"
                  aria-label="Client discount percent"
                />
                <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
                  <span>1%</span>
                  <span>{maxDiscount}% (your full allocation)</span>
                </div>
              </div>

              {/* Live split bar */}
              <div className="rounded-xl border bg-muted/30 p-3 space-y-2">
                <div className="flex h-3 overflow-hidden rounded-full bg-muted">
                  <div className="bg-gradient-to-r from-fuchsia-500 to-pink-500" style={{ width: `${(discount / Math.max(allocationPct, 1)) * 100}%` }} />
                  <div className="bg-gradient-to-r from-emerald-400 to-teal-500" style={{ width: `${(keepPct / Math.max(allocationPct, 1)) * 100}%` }} />
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="font-semibold text-fuchsia-600 dark:text-fuchsia-300">Client saves {discount}%</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-300">You earn {keepPct}%</span>
                </div>
                <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                  <Info className="mt-0.5 h-3 w-3 shrink-0" />
                  On a €{EXAMPLE_PRICE_EUR} product the client pays €{(EXAMPLE_PRICE_EUR * (1 - discount / 100)).toFixed(2)} and you earn €
                  {((EXAMPLE_PRICE_EUR * keepPct) / 100).toFixed(2)} (instead of €{((EXAMPLE_PRICE_EUR * allocationPct) / 100).toFixed(2)} with 0% discount).
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-muted-foreground">Client name (optional)</label>
                  <input value={customClientName} onChange={(e) => setCustomClientName(e.target.value)} placeholder="e.g. Rahim" className="mt-1 h-9 w-full rounded-xl border bg-background px-3" />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground">Client email (optional)</label>
                  <input type="email" value={customClientEmail} onChange={(e) => setCustomClientEmail(e.target.value)} placeholder="client@email.com" className="mt-1 h-9 w-full rounded-xl border bg-background px-3" />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground">Code (optional)</label>
                  <input value={customCode} onChange={(e) => setCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))} placeholder="Auto-generate" maxLength={20} className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-mono uppercase" />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground">Max uses</label>
                  <select value={customMaxUses} onChange={(e) => setCustomMaxUses(e.target.value)} className="mt-1 h-9 w-full rounded-xl border bg-background px-3">
                    <option value="1">1 purchase</option>
                    <option value="3">3 purchases</option>
                    <option value="5">5 purchases</option>
                    <option value="10">10 purchases</option>
                    <option value="">Unlimited</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="font-semibold text-muted-foreground">Expires on (optional)</label>
                  <input type="date" value={customExpiresAt} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setCustomExpiresAt(e.target.value)} className="mt-1 h-9 w-full rounded-xl border bg-background px-3" />
                </div>
              </div>

              {customError && <p className="text-[11px] font-semibold text-rose-600">{customError}</p>}

              <button
                onClick={handleCreateCustomCode}
                disabled={isPending}
                className="w-full rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 py-2.5 text-sm font-bold text-white shadow hover:opacity-95 disabled:opacity-50"
              >
                {isPending ? "Creating…" : `Create ${discount}% Client Code`}
              </button>

              {lastCreated && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 dark:bg-emerald-500/10">
                  <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">New code ready to share</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-300">{lastCreated.code}</span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(`https://portal.mysccg.de/marketplace?ref=${encodeURIComponent(lastCreated.code)}`);
                        notify("Copied client link!");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy link
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border bg-card shadow-sm overflow-hidden">
          <div className="border-b px-5 py-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <Tag className="h-4 w-4 text-indigo-500" /> My Codes
              </h2>
              <p className="text-xs text-muted-foreground">Your default code plus any custom client codes you issued.</p>
            </div>
            <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              {customCodes.length} custom
            </span>
          </div>
          <div className="max-h-[460px] overflow-y-auto divide-y">
            {codes.map((c) => {
              const isCustom = c.codeOrigin === "custom";
              const isDefault = c.code === primaryCode;
              return (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-black text-foreground">{c.code}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isCustom
                            ? "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-300"
                            : "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                        }`}
                      >
                        {isCustom ? "Custom" : isDefault ? "Default" : "Referral"}
                      </span>
                      {!c.active && (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">Paused</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Client saves <strong className="text-fuchsia-600 dark:text-fuchsia-300">{c.buyerDiscountType === "fixed_eur" ? `€${c.buyerDiscountValue}` : `${c.buyerDiscountValue}%`}</strong>
                      {" · "}You earn <strong className="text-emerald-600 dark:text-emerald-300">{c.commissionType === "fixed_eur" ? `€${c.commissionRate}` : `${c.commissionRate}%`}</strong>
                      {" · "}Used {c.usesCount}{c.maxUses ? `/${c.maxUses}` : ""}
                      {c.clientName ? ` · For ${c.clientName}` : ""}
                      {c.expiresAt ? ` · Expires ${c.expiresAt.slice(0, 10)}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(`https://portal.mysccg.de/marketplace?ref=${encodeURIComponent(c.code)}`);
                        notify(`Copied link for ${c.code}!`);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border bg-muted/50 px-2.5 py-1.5 text-[11px] font-bold hover:bg-muted"
                    >
                      <Copy className="h-3.5 w-3.5" /> Link
                    </button>
                    {isCustom && (
                      <button
                        onClick={() => handleToggleCustomCode(c)}
                        disabled={isPending}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold hover:bg-muted disabled:opacity-50"
                        title={c.active ? "Pause code" : "Resume code"}
                      >
                        {c.active ? <PauseCircle className="h-3.5 w-3.5 text-amber-600" /> : <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />}
                        {c.active ? "Pause" : "Resume"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {codes.length === 0 && (
              <div className="p-8 text-center text-xs text-muted-foreground">No codes yet.</div>
            )}
          </div>
        </div>
      </div>

      {/* Product & Service Referral Link Generator + Wallet Withdrawal */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Product & Service Link Generator */}
        <div className="lg:col-span-7 rounded-2xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b pb-3">
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <Gift className="h-4 w-4 text-amber-500" />
                Promote Specific Products &amp; Services
              </h2>
              <p className="text-xs text-muted-foreground">
                Share a direct checkout link for any SCCG product or service — your code{" "}
                <strong className="font-mono text-amber-600">{primaryCode}</strong> is applied automatically!
              </p>
            </div>
          </div>

          <div className="divide-y max-h-96 overflow-y-auto">
            {catalog.map((item) => {
              const estCommissionEur =
                profile.defaultCommissionType === "percentage" || profile.defaultCommissionType === "percent"
                  ? (item.priceEur * defaultCommissionPct) / 100
                  : defaultCommissionPct;
              const estCommissionBdt = Math.round(estCommissionEur * 130);
              const directCheckoutUrl = `https://portal.mysccg.de/marketplace/checkout?service=${encodeURIComponent(
                item.id
              )}&ref=${encodeURIComponent(primaryCode)}`;

              return (
                <div
                  key={item.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-foreground">{item.title}</div>
                    <div className="text-[11px] text-muted-foreground">
                      Price: <strong>€{item.priceEur}</strong> · Your Commission:{" "}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        +€{estCommissionEur.toFixed(2)} (৳{estCommissionBdt.toLocaleString()})
                      </strong>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(directCheckoutUrl);
                      notify(`Copied promo checkout link for "${item.title}"!`);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border bg-muted/50 px-3 py-1.5 text-xs font-bold hover:bg-muted"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Product Referral Link
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Commission Wallet & Payout Setup */}
        <div className="lg:col-span-5 rounded-2xl border bg-card p-5 shadow-sm space-y-4">
          <div className="border-b pb-3">
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <Wallet className="h-4 w-4 text-emerald-500" />
              Commission Payout &amp; Account Settings
            </h2>
            <p className="text-xs text-muted-foreground">
              Withdraw your promoter commission via bKash (<span className="font-mono">rabiul@mysccg.de</span>) or Bangladesh Bank / PayPal (<span className="font-mono">hasnain@mysccg.de</span>).
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="font-semibold text-muted-foreground">Preferred Payout Method</label>
              <select
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value as PromoterPayoutMethod)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
              >
                <option value="bkash">bKash Personal/Agent (Bangladesh)</option>
                <option value="bd_bank">Bangladesh Bank Account</option>
                <option value="paypal">PayPal</option>
                <option value="sepa_iban">SEPA Bank IBAN (Europe)</option>
                <option value="wallet_credit">Apply as Credit Toward My SCCG Package</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-muted-foreground">
                Your Account Number / bKash / IBAN / PayPal Email
              </label>
              <input
                type="text"
                placeholder="e.g. bKash +880 17XX-XXXXXX or Bank Account"
                value={payoutAccountDetails}
                onChange={(e) => setPayoutAccountDetails(e.target.value)}
                className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
              />
            </div>

            <button
              onClick={handleSavePayoutDetails}
              disabled={isPending}
              className="w-full rounded-xl border bg-muted/60 py-2 font-bold hover:bg-muted"
            >
              Save Payout Account Details
            </button>

            <div className="border-t pt-3 space-y-2">
              <label className="font-bold text-foreground">
                Request Commission Withdrawal (Available: €{profile.walletBalanceEur.toFixed(2)})
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  max={profile.walletBalanceEur}
                  placeholder="Amount in EUR"
                  value={withdrawAmountEur}
                  onChange={(e) => setWithdrawAmountEur(e.target.value)}
                  className="h-9 flex-1 rounded-xl border bg-background px-3 font-bold"
                />
                <button
                  onClick={handleRequestWithdrawal}
                  disabled={isPending || profile.walletBalanceEur <= 0}
                  className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  Withdraw
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* My Commission History Table */}
      <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
        <div className="border-b px-5 py-4">
          <h3 className="text-base font-bold">My Referral Sales &amp; Commission Ledger</h3>
          <p className="text-xs text-muted-foreground">
            Every purchase made using your referral code and the commission credited to your account
          </p>
        </div>
        {conversions.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No purchases recorded with your code <strong className="font-mono">{primaryCode}</strong> yet. Share your code above to start earning commissions!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/60 text-left font-bold">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Buyer</th>
                  <th className="px-4 py-3">Product / Service</th>
                  <th className="px-4 py-3 text-right">Order Paid</th>
                  <th className="px-4 py-3 text-right">Your Commission</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {conversions.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">{c.createdAt.slice(0, 10)}</td>
                    <td className="px-4 py-3 font-mono font-bold text-amber-600">{c.code}</td>
                    <td className="px-4 py-3">{c.buyerName}</td>
                    <td className="px-4 py-3 font-medium">{c.productTitle}</td>
                    <td className="px-4 py-3 text-right">€{c.finalPaidEur.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-black text-emerald-600">
                      +€{c.commissionEarnedEur.toFixed(2)} (৳{Math.round(c.commissionEarnedBdt).toLocaleString()})
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${(STATUS_STYLES[c.status] || STATUS_STYLES.pending).className}`}>
                        {c.status === "pending" ? <Clock className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                        {(STATUS_STYLES[c.status] || { label: c.status }).label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

