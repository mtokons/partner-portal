"use client";

import React, { useEffect, useState, useTransition } from "react";
import {
  Award,
  BadgePercent,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  Share2,
  Sparkles,
  Tag,
  Wallet,
} from "lucide-react";
import {
  fetchMyPromoterDashboardAction,
  submitMyPromoterWithdrawalAction,
  updateMyPromoterPayoutDetailsAction,
} from "./actions";
import type {
  PromoterCodeRecord,
  PromoterPayoutMethod,
  PromoterProfile,
  ReferralConversionRecord,
  ReferralPayoutRequest,
} from "@/lib/referral-system";

export default function ReferralsClient() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PromoterProfile | null>(null);
  const [codes, setCodes] = useState<PromoterCodeRecord[]>([]);
  const [conversions, setConversions] = useState<ReferralConversionRecord[]>([]);
  const [payoutRequests, setPayoutRequests] = useState<ReferralPayoutRequest[]>([]);
  const [catalog, setCatalog] = useState<
    Array<{ id: string; title: string; category: string; priceEur: number }>
  >([]);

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

  const primaryCode = codes[0]?.code || profile.referralCode;
  const referralUrl = `https://portal.mysccg.de/marketplace?ref=${encodeURIComponent(primaryCode)}`;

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
              Share your personal promo code with friends, students, or clients buying SCCG German Language Courses, Career Coaching, or Relocation Packages. They get{" "}
              <strong className="text-amber-300">{profile.buyerDiscountPct}% instant discount</strong> and you earn{" "}
              <strong className="text-emerald-400">
                {profile.defaultCommissionType === "percentage"
                  ? `${profile.defaultCommissionRate}% commission`
                  : `€${profile.defaultCommissionRate} commission`}
              </strong>{" "}
              directly into your wallet!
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
            <p className="text-xs text-slate-300">
              Pending: €{profile.pendingCommissionEur.toFixed(2)}
            </p>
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
                profile.defaultCommissionType === "percentage"
                  ? (item.priceEur * profile.defaultCommissionRate) / 100
                  : profile.defaultCommissionRate;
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
                    <td className="px-4 py-3 uppercase font-bold text-emerald-600">{c.status}</td>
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

