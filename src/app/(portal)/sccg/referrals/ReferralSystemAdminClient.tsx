"use client";

import React, { useState, useTransition } from "react";
import {
  Award,
  BadgePercent,
  CheckCircle2,
  Copy,
  Euro,
  Gift,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import type {
  PromoterCodeRecord,
  PromoterProfile,
  ReferralConversionRecord,
  ReferralPayoutRequest,
  ReferralSystemState,
} from "@/lib/referral-system";
import {
  createPromoterWithCodeAction,
  deleteConversionAction,
  deletePayoutRequestAction,
  deletePromoterAction,
  deletePromoterCodeAction,
  fetchReferralAdminDataAction,
  manualRecordConversionAction,
  processPromoterPayoutAction,
  toggleConversionHoldAction,
  togglePayoutHoldAction,
  togglePromoterCodeStatusAction,
  togglePromoterHoldAction,
  updateConversionAction,
  updatePayoutRequestAction,
  updatePromoterAction,
  updatePromoterCodeAction,
} from "./actions";

interface Props {
  initialData: ReferralSystemState;
  catalogItems?: Array<{ id: string; title: string; price: number }>;
  defaultTab?: "overview" | "promoters" | "codes" | "custom" | "conversions" | "payouts";
}

export default function ReferralSystemAdminClient({
  initialData,
  catalogItems = [],
  defaultTab = "overview",
}: Props) {
  const [data, setData] = useState<ReferralSystemState>(initialData);
  const [activeTab, setActiveTab] = useState<"overview" | "promoters" | "codes" | "custom" | "conversions" | "payouts">(defaultTab);
  const [search, setSearch] = useState("");
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showConversionModal, setShowConversionModal] = useState(false);
  const [editingPromoter, setEditingPromoter] = useState<PromoterProfile | null>(null);
  const [editingCode, setEditingCode] = useState<PromoterCodeRecord | null>(null);
  const [editingConversion, setEditingConversion] = useState<ReferralConversionRecord | null>(null);
  const [editingPayout, setEditingPayout] = useState<ReferralPayoutRequest | null>(null);

  const [newPromoterForm, setNewPromoterForm] = useState({
    codeKind: "referral" as "referral" | "promo",
    promoterName: "",
    promoterEmail: "",
    promoterPhone: "",
    promoterRole: "influencer" as "candidate" | "customer" | "partner" | "influencer" | "staff",
    code: "",
    campaignName: "SCCG Career & Language Promoter",
    productScope: "ALL",
    commissionType: "percentage" as "percentage" | "fixed_eur" | "fixed_bdt",
    commissionRate: "15",
    buyerDiscountType: "percentage" as "percentage" | "fixed_eur" | "none",
    buyerDiscountValue: "10",
    payoutMethod: "bkash" as "bkash" | "bd_bank" | "paypal" | "sepa_iban" | "wallet_credit",
    payoutAccountDetails: "",
    maxUses: "",
  });

  const [conversionForm, setConversionForm] = useState({
    code: initialData.codes[0]?.code || "",
    buyerName: "",
    buyerEmail: "",
    productId: catalogItems[0]?.id || "career-package",
    productTitle: catalogItems[0]?.title || "German Career & Relocation Package",
    productCategory: "service" as "service" | "product" | "package" | "language_course",
    orderAmountEur: "299",
    orderAmountBdt: "38870",
    paymentGateway: "Bkash",
    receivedByAccount: "rabiul@mysccg.de",
  });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const refreshAll = () => {
    startTransition(async () => {
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify("Referral & Promoter ledger synced.");
    });
  };

  const handleCreatePromoterCode = () => {
    startTransition(async () => {
      const res = await createPromoterWithCodeAction({
        codeKind: newPromoterForm.codeKind,
        promoterName: newPromoterForm.promoterName,
        promoterEmail: newPromoterForm.promoterEmail,
        promoterPhone: newPromoterForm.promoterPhone,
        promoterRole: newPromoterForm.promoterRole,
        code: newPromoterForm.code,
        campaignName: newPromoterForm.campaignName,
        productScope: newPromoterForm.productScope,
        commissionType: newPromoterForm.commissionType,
        commissionRate: parseFloat(newPromoterForm.commissionRate) || 10,
        buyerDiscountType: newPromoterForm.buyerDiscountType,
        buyerDiscountValue: parseFloat(newPromoterForm.buyerDiscountValue) || 0,
        payoutMethod: newPromoterForm.payoutMethod,
        payoutAccountDetails: newPromoterForm.payoutAccountDetails,
        maxUses: newPromoterForm.maxUses ? parseInt(newPromoterForm.maxUses, 10) : null,
      });
      if (res.success) {
        const fresh = await fetchReferralAdminDataAction();
        setData(fresh);
        setShowCreateModal(false);
        notify(
          newPromoterForm.codeKind === "promo"
            ? `Promotion code ${res.codeRecord?.code} is live.`
            : `Promoter code ${res.codeRecord?.code} created for ${res.profile?.name}!`
        );
      } else {
        notify(res.error || "Failed to create promoter code.");
      }
    });
  };

  const handleRecordConversion = () => {
    startTransition(async () => {
      const res = await manualRecordConversionAction({
        code: conversionForm.code,
        buyerName: conversionForm.buyerName,
        buyerEmail: conversionForm.buyerEmail,
        productId: conversionForm.productId,
        productTitle: conversionForm.productTitle,
        productCategory: conversionForm.productCategory,
        orderAmountEur: parseFloat(conversionForm.orderAmountEur) || 0,
        orderAmountBdt: parseFloat(conversionForm.orderAmountBdt) || 0,
        paymentGateway: conversionForm.paymentGateway,
        receivedByAccount: conversionForm.receivedByAccount,
        autoApproveCommission: true,
      });
      if (res.success) {
        const fresh = await fetchReferralAdminDataAction();
        setData(fresh);
        setShowConversionModal(false);
        notify(
          `Recorded sale & credited €${res.conversion?.commissionEarnedEur.toFixed(2)} (৳${res.conversion?.commissionEarnedBdt.toLocaleString()}) commission to ${res.conversion?.promoterName}!`
        );
      } else {
        notify(res.error || "Failed to record conversion.");
      }
    });
  };

  const handleToggleCode = (code: PromoterCodeRecord) => {
    startTransition(async () => {
      await togglePromoterCodeStatusAction(code.id, !code.active);
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify(`Code ${code.code} ${!code.active ? "activated (resumed)" : "placed on hold (paused)"}.`);
    });
  };

  const handleTogglePromoterHold = (p: PromoterProfile) => {
    startTransition(async () => {
      await togglePromoterHoldAction(p.id, !p.active);
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify(`Promoter ${p.name} ${!p.active ? "activated" : "placed on hold"}.`);
    });
  };

  const handleDeletePromoter = (p: PromoterProfile) => {
    if (!window.confirm(`Delete promoter "${p.name}" (${p.email})?`)) return;
    startTransition(async () => {
      await deletePromoterAction(p.id);
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify(`Promoter ${p.name} deleted.`);
    });
  };

  const handleSavePromoterEdit = () => {
    if (!editingPromoter) return;
    startTransition(async () => {
      await updatePromoterAction(editingPromoter.id, {
        name: editingPromoter.name,
        email: editingPromoter.email,
        phone: editingPromoter.phone,
        role: editingPromoter.role,
        tier: editingPromoter.tier,
        referralCode: editingPromoter.referralCode,
        defaultCommissionType: editingPromoter.defaultCommissionType,
        defaultCommissionRate: Number(editingPromoter.defaultCommissionRate) || 0,
        buyerDiscountPct: Number(editingPromoter.buyerDiscountPct) || 0,
        // 0 = automatic (partner tier margin / default commission + discount)
        commissionAllocationPct:
          editingPromoter.commissionAllocationPct !== undefined && String(editingPromoter.commissionAllocationPct) !== ""
            ? Number(editingPromoter.commissionAllocationPct)
            : 0,
        payoutMethod: editingPromoter.payoutMethod,
        payoutAccountDetails: editingPromoter.payoutAccountDetails,
        active: editingPromoter.active,
      });
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      setEditingPromoter(null);
      notify(`Updated promoter ${editingPromoter.name}.`);
    });
  };

  const handleDeleteCode = (c: PromoterCodeRecord) => {
    if (!window.confirm(`Delete promo code "${c.code}"?`)) return;
    startTransition(async () => {
      await deletePromoterCodeAction(c.id);
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify(`Promo code ${c.code} deleted.`);
    });
  };

  const handleSaveCodeEdit = () => {
    if (!editingCode) return;
    startTransition(async () => {
      await updatePromoterCodeAction(editingCode.id, {
        code: editingCode.code,
        promoterName: editingCode.promoterName,
        promoterEmail: editingCode.promoterEmail,
        campaignName: editingCode.campaignName,
        productScope: editingCode.productScope,
        commissionType: editingCode.commissionType,
        commissionRate: Number(editingCode.commissionRate) || 0,
        buyerDiscountType: editingCode.buyerDiscountType,
        buyerDiscountValue: Number(editingCode.buyerDiscountValue) || 0,
        maxUses: editingCode.maxUses ? Number(editingCode.maxUses) : null,
        active: editingCode.active,
      });
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      setEditingCode(null);
      notify(`Updated promo code ${editingCode.code}.`);
    });
  };

  const handleToggleConversionHold = (conv: ReferralConversionRecord) => {
    const isHeld = conv.status === "on_hold";
    startTransition(async () => {
      await toggleConversionHoldAction(conv.id, !isHeld);
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify(`Sale conversion for ${conv.buyerName} ${!isHeld ? "placed on hold" : "resumed"}.`);
    });
  };

  const handleDeleteConversion = (conv: ReferralConversionRecord) => {
    if (!window.confirm(`Delete referral sale for "${conv.buyerName}" (€${conv.finalPaidEur.toFixed(2)})?`)) return;
    startTransition(async () => {
      await deleteConversionAction(conv.id);
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify(`Deleted referral conversion for ${conv.buyerName}.`);
    });
  };

  const handleSaveConversionEdit = () => {
    if (!editingConversion) return;
    startTransition(async () => {
      await updateConversionAction(editingConversion.id, {
        code: editingConversion.code,
        buyerName: editingConversion.buyerName,
        buyerEmail: editingConversion.buyerEmail,
        productTitle: editingConversion.productTitle,
        finalPaidEur: Number(editingConversion.finalPaidEur) || 0,
        finalPaidBdt: Number(editingConversion.finalPaidBdt) || 0,
        commissionEarnedEur: Number(editingConversion.commissionEarnedEur) || 0,
        commissionEarnedBdt: Number(editingConversion.commissionEarnedBdt) || 0,
        paymentGateway: editingConversion.paymentGateway,
        receivedByAccount: editingConversion.receivedByAccount,
        status: editingConversion.status,
      });
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      setEditingConversion(null);
      notify(`Updated referral sale for ${editingConversion.buyerName}.`);
    });
  };

  const handleTogglePayoutHold = (req: ReferralPayoutRequest) => {
    const isHeld = req.status === "on_hold";
    startTransition(async () => {
      await togglePayoutHoldAction(req.id, !isHeld);
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify(`Payout request for ${req.promoterName} ${!isHeld ? "placed on hold" : "resumed"}.`);
    });
  };

  const handleDeletePayout = (req: ReferralPayoutRequest) => {
    if (!window.confirm(`Delete payout request for "${req.promoterName}" (€${req.amountEur.toFixed(2)})?`)) return;
    startTransition(async () => {
      await deletePayoutRequestAction(req.id);
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      notify(`Deleted payout request for ${req.promoterName}.`);
    });
  };

  const handleSavePayoutEdit = () => {
    if (!editingPayout) return;
    startTransition(async () => {
      await updatePayoutRequestAction(editingPayout.id, {
        promoterName: editingPayout.promoterName,
        promoterEmail: editingPayout.promoterEmail,
        amountEur: Number(editingPayout.amountEur) || 0,
        amountBdt: Number(editingPayout.amountBdt) || 0,
        payoutMethod: editingPayout.payoutMethod,
        payoutAccountDetails: editingPayout.payoutAccountDetails,
        status: editingPayout.status,
        notes: editingPayout.notes,
      });
      const fresh = await fetchReferralAdminDataAction();
      setData(fresh);
      setEditingPayout(null);
      notify(`Updated payout request for ${editingPayout.promoterName}.`);
    });
  };

  const handlePayoutDecision = (
    payout: ReferralPayoutRequest,
    status: "approved" | "paid" | "rejected",
    paidByAccount?: "rabiul@mysccg.de" | "hasnain@mysccg.de"
  ) => {
    startTransition(async () => {
      const res = await processPromoterPayoutAction({
        payoutId: payout.id,
        status,
        paidByAccount,
        transactionReference: `REF-PAY-${Date.now().toString().slice(-6)}`,
      });
      if (res.success) {
        const fresh = await fetchReferralAdminDataAction();
        setData(fresh);
        notify(
          status === "paid"
            ? `Payout marked PAID via ${paidByAccount} and deducted from Custodian Cash-in-Hand!`
            : `Payout status updated to ${status}.`
        );
      }
    });
  };

  // Totals
  const totalSalesEur = data.conversions.reduce((s, c) => s + c.finalPaidEur, 0);
  const totalSalesBdt = data.conversions.reduce((s, c) => s + c.finalPaidBdt, 0);
  const totalCommissionEur = data.conversions
    .filter((c) => c.status !== "cancelled")
    .reduce((s, c) => s + c.commissionEarnedEur, 0);
  const totalCommissionBdt = data.conversions
    .filter((c) => c.status !== "cancelled")
    .reduce((s, c) => s + c.commissionEarnedBdt, 0);
  const totalWalletAvailableEur = data.promoters.reduce((s, p) => s + p.walletBalanceEur, 0);
  const totalWalletAvailableBdt = data.promoters.reduce((s, p) => s + p.walletBalanceBdt, 0);

  const q = search.trim().toLowerCase();
  const filteredPromoters = data.promoters.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      p.referralCode.toLowerCase().includes(q)
  );
  const filteredCodes = data.codes.filter(
    (c) =>
      !q ||
      c.code.toLowerCase().includes(q) ||
      c.promoterName.toLowerCase().includes(q) ||
      c.promoterEmail.toLowerCase().includes(q) ||
      c.campaignName.toLowerCase().includes(q)
  );

  // Custom client codes issued by partners/referrers from their own console
  const customCodes = filteredCodes.filter((c) => c.codeOrigin === "custom");
  const customCodeStats = customCodes.map((c) => {
    const convs = data.conversions.filter(
      (cv) => cv.code === c.code && cv.status !== "cancelled" && cv.status !== "rejected"
    );
    const allocation = c.allocationPct ?? c.commissionRate + (c.buyerDiscountType === "percentage" ? c.buyerDiscountValue : 0);
    return {
      code: c,
      allocation,
      reductionPct: Math.max(0, Math.round((allocation - c.commissionRate) * 100) / 100),
      revenueEur: convs.reduce((s, cv) => s + cv.finalPaidEur, 0),
      discountGivenEur: convs.reduce((s, cv) => s + (cv.referralDiscountEur ?? cv.buyerDiscountEur), 0),
      commissionEur: convs.reduce((s, cv) => s + cv.commissionEarnedEur, 0),
      orders: convs.length,
    };
  });
  const customIssuers = new Set(customCodes.map((c) => c.promoterEmail)).size;
  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-2xl border border-emerald-500/40 bg-emerald-950/95 px-4 py-3 text-xs font-bold text-emerald-200 shadow-2xl">
          {toast}
        </div>
      )}

      {/* Hero Header */}
      <div className="rounded-3xl border bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Referral &amp; Promoter Commission Engine · Products &amp; Services
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Promoter Codes, Product Referral Sales &amp; Commission Wallets
            </h1>
            <p className="max-w-3xl text-xs sm:text-sm text-slate-300">
              Assign custom promo codes to ambassadors, partners, candidates, or influencers promoting SCCG products &amp; services. When buyers use a code at checkout, they get an instant discount and the promoter automatically receives commission in their account wallet (withdrawable via bKash <span className="font-mono text-pink-300">rabiul@mysccg.de</span> or PayPal/BD Bank <span className="font-mono text-sky-300">hasnain@mysccg.de</span>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              New Promoter &amp; Promo Code
            </button>
            <button
              onClick={() => setShowConversionModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-500"
            >
              <Gift className="h-4 w-4" />
              Record Referral Sale
            </button>
            <button
              onClick={refreshAll}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`} />
              Sync
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Active Promoters &amp; Codes</p>
            <p className="mt-1 text-2xl font-black text-white">
              {data.promoters.length} Promoters · {data.codes.filter((c) => c.active).length} Codes
            </p>
            <p className="mt-0.5 text-xs text-amber-300">Custom product &amp; service referral codes</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Promoted Sales Volume</p>
            <p className="mt-1 text-2xl font-black text-emerald-400">
              €{totalSalesEur.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="mt-0.5 text-xs text-slate-300">
              ৳{Math.round(totalSalesBdt).toLocaleString("en-US")} BDT ({data.conversions.length} orders)
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Total Promoter Commission</p>
            <p className="mt-1 text-2xl font-black text-amber-300">
              €{totalCommissionEur.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="mt-0.5 text-xs text-slate-300">
              ৳{Math.round(totalCommissionBdt).toLocaleString("en-US")} BDT credited
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Promoter Wallet Balance</p>
            <p className="mt-1 text-2xl font-black text-sky-300">
              €{totalWalletAvailableEur.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="mt-0.5 text-xs text-slate-300">
              ৳{Math.round(totalWalletAvailableBdt).toLocaleString("en-US")} BDT ready for payout
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          {[
            { id: "overview", label: "Overview & Leaderboard", icon: TrendingUp },
            { id: "promoters", label: `Promoter Accounts & Wallets (${data.promoters.length})`, icon: Users },
            { id: "codes", label: `Promo & Referral Codes (${data.codes.length})`, icon: Tag },
            { id: "custom", label: `Custom Code Activity (${data.codes.filter((c) => c.codeOrigin === "custom").length})`, icon: Sparkles },
            { id: "conversions", label: `Product & Service Sales (${data.conversions.length})`, icon: BadgePercent },
            { id: "payouts", label: `Commission Payout Queue (${data.payoutRequests.length})`, icon: Wallet },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as any)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                  active
                    ? "bg-amber-500 text-slate-950 shadow"
                    : "bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search promoter name, email, promo code (e.g. RABIUL10, HASNAINVIP)..."
            className="h-9 w-full rounded-xl border bg-background pl-9 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="text-xs text-muted-foreground">
          Shareable Marketplace Link Format:{" "}
          <code className="rounded bg-muted px-2 py-1 font-mono text-foreground">
            https://portal.mysccg.de/marketplace?ref=CODE
          </code>
        </div>
      </div>

      {/* TAB: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Top Promoters Leaderboard */}
          <div className="lg:col-span-7 rounded-2xl border bg-card shadow-sm overflow-hidden">
            <div className="border-b px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <Award className="h-4 w-4 text-amber-500" />
                  Promoter Accounts &amp; Commission Wallets
                </h3>
                <p className="text-xs text-muted-foreground">
                  Every promoter promoting SCCG products &amp; services with live account commission balance
                </p>
              </div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"
              >
                + Add Promoter
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-left font-bold">
                  <tr>
                    <th className="px-4 py-3">Promoter</th>
                    <th className="px-4 py-3">Primary Code</th>
                    <th className="px-4 py-3">Commission Rule</th>
                    <th className="px-4 py-3 text-right">Sales</th>
                    <th className="px-4 py-3 text-right">Account Wallet Balance</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredPromoters.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-bold text-foreground">
                          <span>{p.name}</span>
                          {!p.active && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-600">
                              On Hold
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {p.email} · <span className="uppercase">{p.tier}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-xs font-black text-amber-600 dark:text-amber-400">
                          {p.referralCode}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">
                          {p.defaultCommissionType === "percentage"
                            ? `${p.defaultCommissionRate}% Commission`
                            : p.defaultCommissionType === "fixed_eur"
                            ? `€${p.defaultCommissionRate} / sale`
                            : `৳${p.defaultCommissionRate} / sale`}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          Buyer gets {p.buyerDiscountPct}% off
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">
                        <div>{p.totalConversions} orders</div>
                        <div className="text-[10px] text-muted-foreground">€{p.totalSalesVolumeEur.toFixed(0)}</div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                          €{p.walletBalanceEur.toFixed(2)}
                        </div>
                        <div className="text-[11px] font-semibold text-muted-foreground">
                          ৳{Math.round(p.walletBalanceBdt).toLocaleString("en-US")} BDT
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setEditingPromoter({ ...p })}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[11px] font-bold text-sky-600 hover:bg-sky-500/20"
                            title="Edit Promoter"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          <button
                            onClick={() => handleTogglePromoterHold(p)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                              p.active
                                ? "border-amber-500/30 bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                            }`}
                            title={p.active ? "Put Promoter On Hold" : "Resume Promoter"}
                          >
                            {p.active ? (
                              <>
                                <PauseCircle className="h-3 w-3" /> Hold
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3 w-3" /> Resume
                              </>
                            )}
                          </button>
                          <button
                            onClick={() => handleDeletePromoter(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20"
                            title="Delete Promoter"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Active Promo Codes & Quick Share */}
          <div className="lg:col-span-5 rounded-2xl border bg-card shadow-sm overflow-hidden">
            <div className="border-b px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <Tag className="h-4 w-4 text-sky-500" />
                  Active Promo &amp; Referral Codes
                </h3>
                <p className="text-xs text-muted-foreground">
                  Codes buyers can enter in Marketplace Checkout
                </p>
              </div>
            </div>
            <div className="divide-y max-h-[420px] overflow-y-auto">
              {filteredCodes.map((c) => (
                <div key={c.id} className="p-4 hover:bg-muted/20 flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-black text-amber-400">
                        {c.code}
                      </span>
                      <span className="text-xs font-bold text-foreground">{c.promoterName}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          c.active ? "bg-emerald-500/15 text-emerald-600" : "bg-rose-500/15 text-rose-600"
                        }`}
                      >
                        {c.active ? "Active" : "Paused"}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {c.campaignName} · Scope: <strong>{c.productScope}</strong>
                    </p>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      Promoter earns{" "}
                      {c.commissionType === "percentage"
                        ? `${c.commissionRate}%`
                        : c.commissionType === "fixed_eur"
                        ? `€${c.commissionRate}`
                        : `৳${c.commissionRate}`}{" "}
                      · Buyer discount:{" "}
                      {c.buyerDiscountType === "percentage"
                        ? `${c.buyerDiscountValue}%`
                        : c.buyerDiscountType === "fixed_eur"
                        ? `€${c.buyerDiscountValue}`
                        : "None"}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(
                            `https://portal.mysccg.de/marketplace?ref=${encodeURIComponent(c.code)}`
                          );
                          notify(`Copied referral link for ${c.code}!`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold hover:bg-muted"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                      <button
                        onClick={() => setEditingCode({ ...c })}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[11px] font-bold text-sky-600 hover:bg-sky-500/20"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        onClick={() => handleToggleCode(c)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                          c.active
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                        }`}
                      >
                        {c.active ? (
                          <>
                            <PauseCircle className="h-3 w-3" /> Hold
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3 w-3" /> Resume
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => handleDeleteCode(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                    <span className="text-[10px] text-muted-foreground">{c.usesCount} redemptions</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: PROMOTERS */}
      {activeTab === "promoters" && (
        <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
          <div className="border-b px-5 py-4 flex items-center justify-between">
            <h3 className="text-base font-bold">All Promoter Accounts &amp; Commission Wallets</h3>
            <button
              onClick={() => setShowCreateModal(true)}
              className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-slate-950"
            >
              + Register Promoter
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/60 text-left font-bold">
                <tr>
                  <th className="px-4 py-3">Promoter Name &amp; Email</th>
                  <th className="px-4 py-3">Role / Tier</th>
                  <th className="px-4 py-3">Referral Code</th>
                  <th className="px-4 py-3">Payout Method</th>
                  <th className="px-4 py-3 text-right">Total Earned</th>
                  <th className="px-4 py-3 text-right">Paid Out</th>
                  <th className="px-4 py-3 text-right">Available Wallet Balance</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredPromoters.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-bold text-foreground">
                        <span>{p.name}</span>
                        {!p.active && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-600">
                            On Hold
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{p.email}</div>
                    </td>
                    <td className="px-4 py-3 uppercase font-semibold">
                      {p.role} · <span className="text-amber-600">{p.tier}</span>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-amber-600">{p.referralCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold uppercase">{p.payoutMethod}</div>
                      <div className="text-[10px] text-muted-foreground">{p.payoutAccountDetails || "Not set"}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      €{p.totalEarnedEur.toFixed(2)} (৳{Math.round(p.totalEarnedBdt).toLocaleString()})
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      €{p.paidOutCommissionEur.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-black text-emerald-600 dark:text-emerald-400">
                      €{p.walletBalanceEur.toFixed(2)} / ৳{Math.round(p.walletBalanceBdt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setEditingPromoter({ ...p })}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[11px] font-bold text-sky-600 hover:bg-sky-500/20"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          onClick={() => handleTogglePromoterHold(p)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                            p.active
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                          }`}
                        >
                          {p.active ? (
                            <>
                              <PauseCircle className="h-3 w-3" /> Hold
                            </>
                          ) : (
                            <>
                              <PlayCircle className="h-3 w-3" /> Resume
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => handleDeletePromoter(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: CODES */}
      {activeTab === "codes" && (
        <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
          <div className="border-b px-5 py-4 flex items-center justify-between">
            <h3 className="text-base font-bold">Promoter Referral &amp; Discount Codes</h3>
            <button
              onClick={() => setShowCreateModal(true)}
              className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-slate-950"
            >
              + Create Promo Code
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/60 text-left font-bold">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Promoter</th>
                  <th className="px-4 py-3">Campaign / Product Scope</th>
                  <th className="px-4 py-3">Promoter Commission</th>
                  <th className="px-4 py-3">Buyer Discount</th>
                  <th className="px-4 py-3 text-right">Uses</th>
                  <th className="px-4 py-3 text-right">Status / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredCodes.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-black text-amber-400">
                        {c.code}
                      </span>
                      <div className="mt-1">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            c.codeKind === "promo"
                              ? "bg-amber-500/15 text-amber-700"
                              : c.codeOrigin === "custom"
                              ? "bg-fuchsia-500/15 text-fuchsia-700"
                              : c.codeOrigin === "default"
                              ? "bg-indigo-500/15 text-indigo-700"
                              : "bg-slate-500/15 text-slate-600"
                          }`}
                        >
                          {c.codeKind === "promo"
                            ? "Promo"
                            : c.codeOrigin === "custom"
                            ? "Custom referral"
                            : c.codeOrigin === "default"
                            ? "Default referral"
                            : "Referral"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold">{c.promoterName}</div>
                      <div className="text-[10px] text-muted-foreground">{c.promoterEmail}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{c.campaignName}</div>
                      <div className="text-[10px] text-muted-foreground">Scope: {c.productScope}</div>
                    </td>
                    <td className="px-4 py-3 font-bold text-emerald-600">
                      {c.commissionType === "percentage"
                        ? `${c.commissionRate}%`
                        : c.commissionType === "fixed_eur"
                        ? `€${c.commissionRate}`
                        : `৳${c.commissionRate}`}
                    </td>
                    <td className="px-4 py-3 font-semibold text-sky-600">
                      {c.buyerDiscountType === "percentage"
                        ? `${c.buyerDiscountValue}% OFF`
                        : c.buyerDiscountType === "fixed_eur"
                        ? `€${c.buyerDiscountValue} OFF`
                        : "No Discount"}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {c.usesCount} {c.maxUses ? `/ ${c.maxUses}` : ""}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            c.active ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"
                          }`}
                        >
                          {c.active ? "Active" : "On Hold"}
                        </span>
                        <button
                          onClick={() => setEditingCode({ ...c })}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs font-bold text-sky-600 hover:bg-sky-500/20"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          onClick={() => handleToggleCode(c)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                            c.active
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                          }`}
                        >
                          {c.active ? (
                            <>
                              <PauseCircle className="h-3 w-3" /> Hold
                            </>
                          ) : (
                            <>
                              <PlayCircle className="h-3 w-3" /> Resume
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => handleDeleteCode(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: CUSTOM CODE ACTIVITY */}
      {activeTab === "custom" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "Custom codes issued", value: String(customCodes.length), tone: "from-fuchsia-500 to-pink-500" },
              { label: "Partners issuing codes", value: String(customIssuers), tone: "from-indigo-500 to-sky-500" },
              {
                label: "Client discount given",
                value: `€${customCodeStats.reduce((s, r) => s + r.discountGivenEur, 0).toFixed(2)}`,
                tone: "from-amber-500 to-orange-500",
              },
              {
                label: "Sales via custom codes",
                value: `€${customCodeStats.reduce((s, r) => s + r.revenueEur, 0).toFixed(2)}`,
                tone: "from-emerald-500 to-teal-500",
              },
            ].map((k) => (
              <div key={k.label} className="relative overflow-hidden rounded-2xl border bg-card p-4 shadow-sm">
                <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${k.tone}`} />
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{k.label}</p>
                <p className="mt-1 text-2xl font-black text-foreground">{k.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
            <div className="border-b px-5 py-4">
              <h3 className="text-base font-bold">Custom Client Codes Created by Partners &amp; Referrers</h3>
              <p className="text-xs text-muted-foreground">
                Each custom code takes the client discount out of the issuer&apos;s own allocation, so their commission on
                those purchases is reduced by the same %. Every creation/pause is also written to the Activity Log.
              </p>
            </div>
            {customCodeStats.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">No custom codes have been created yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/60 text-left font-bold">
                    <tr>
                      <th className="px-4 py-3">Created</th>
                      <th className="px-4 py-3">Issued by</th>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">For client</th>
                      <th className="px-4 py-3 text-right">Client discount</th>
                      <th className="px-4 py-3 text-right">Allocation</th>
                      <th className="px-4 py-3 text-right">Issuer commission</th>
                      <th className="px-4 py-3 text-right">Uses</th>
                      <th className="px-4 py-3 text-right">Sales / Commission</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {customCodeStats.map(({ code: c, allocation, reductionPct, revenueEur, commissionEur, orders }) => (
                      <tr key={c.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3 whitespace-nowrap">{c.createdAt.slice(0, 10)}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold">{c.promoterName}</div>
                          <div className="text-[10px] text-muted-foreground">{c.promoterEmail}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-black text-fuchsia-300">
                            {c.code}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{c.clientName || "—"}</div>
                          {c.clientEmail && <div className="text-[10px] text-muted-foreground">{c.clientEmail}</div>}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-fuchsia-600">{c.buyerDiscountValue}%</td>
                        <td className="px-4 py-3 text-right">{allocation}%</td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-bold text-emerald-600">{c.commissionRate}%</span>
                          <span className="ml-1 text-[10px] font-semibold text-rose-600">(−{reductionPct}%)</span>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold">
                          {c.usesCount}
                          {c.maxUses ? ` / ${c.maxUses}` : ""}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="font-bold">€{revenueEur.toFixed(2)}</div>
                          <div className="text-[10px] text-emerald-600">
                            €{commissionEur.toFixed(2)} · {orders} order{orders === 1 ? "" : "s"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              c.active ? "bg-emerald-500/15 text-emerald-600" : "bg-amber-500/15 text-amber-600"
                            }`}
                          >
                            {c.active ? "Active" : "Paused"}
                          </span>
                          {c.expiresAt && (
                            <div className="mt-1 text-[10px] text-muted-foreground">Exp. {c.expiresAt.slice(0, 10)}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: CONVERSIONS */}
      {activeTab === "conversions" && (
        <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
          <div className="border-b px-5 py-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold">Product &amp; Service Referral Conversions</h3>
              <p className="text-xs text-muted-foreground">
                Every product or service bought using a promoter code and the commission credited
              </p>
            </div>
            <button
              onClick={() => setShowConversionModal(true)}
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white"
            >
              + Record Referral Sale
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/60 text-left font-bold">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Code &amp; Promoter</th>
                  <th className="px-4 py-3">Buyer</th>
                  <th className="px-4 py-3">Product / Service Purchased</th>
                  <th className="px-4 py-3">Gateway / Custodian</th>
                  <th className="px-4 py-3 text-right">Paid Amount</th>
                  <th className="px-4 py-3 text-right">Promoter Commission Credited</th>
                  <th className="px-4 py-3 text-right">Status / Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.conversions.map((conv) => (
                  <tr key={conv.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {conv.createdAt.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono font-bold text-amber-600">
                        {conv.code}
                      </span>
                      <div className="mt-0.5 font-semibold">{conv.promoterName}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{conv.buyerName}</div>
                      <div className="text-[10px] text-muted-foreground">{conv.buyerEmail}</div>
                    </td>
                    <td className="px-4 py-3 font-medium">{conv.productTitle}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold">
                        {conv.paymentGateway || "Portal"} · {conv.receivedByAccount || "hasnain@mysccg.de"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      €{conv.finalPaidEur.toFixed(2)} (৳{Math.round(conv.finalPaidBdt).toLocaleString()})
                    </td>
                    <td className="px-4 py-3 text-right font-black text-emerald-600 dark:text-emerald-400">
                      +€{conv.commissionEarnedEur.toFixed(2)} (৳{Math.round(conv.commissionEarnedBdt).toLocaleString()})
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            conv.status === "on_hold"
                              ? "bg-amber-500/15 text-amber-600"
                              : "bg-emerald-500/15 text-emerald-600"
                          }`}
                        >
                          {conv.status === "on_hold" ? "On Hold" : conv.status}
                        </span>
                        <button
                          onClick={() => setEditingConversion({ ...conv })}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[11px] font-bold text-sky-600 hover:bg-sky-500/20"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          onClick={() => handleToggleConversionHold(conv)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                            conv.status !== "on_hold"
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                          }`}
                        >
                          {conv.status !== "on_hold" ? (
                            <>
                              <PauseCircle className="h-3 w-3" /> Hold
                            </>
                          ) : (
                            <>
                              <PlayCircle className="h-3 w-3" /> Resume
                            </>
                          )}
                        </button>
                        <button
                          onClick={() => handleDeleteConversion(conv)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: PAYOUTS */}
      {activeTab === "payouts" && (
        <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
          <div className="border-b px-5 py-4">
            <h3 className="text-base font-bold">Promoter Commission Payout Requests</h3>
            <p className="text-xs text-muted-foreground">
              Pay promoter commissions from <strong>rabiul@mysccg.de (bKash)</strong> or <strong>hasnain@mysccg.de (PayPal / BD Bank)</strong>. Marking as Paid automatically logs the expense into SharePoint SCCG Expenses and updates Custodian Cash-in-Hand.
            </p>
          </div>
          {data.payoutRequests.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No promoter withdrawal requests pending right now.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/60 text-left font-bold">
                  <tr>
                    <th className="px-4 py-3">Requested</th>
                    <th className="px-4 py-3">Promoter</th>
                    <th className="px-4 py-3">Payout Destination</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Pay From Custodian Account &amp; Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.payoutRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">{req.requestedAt.slice(0, 10)}</td>
                      <td className="px-4 py-3">
                        <div className="font-bold">{req.promoterName}</div>
                        <div className="text-[10px] text-muted-foreground">{req.promoterEmail}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-bold uppercase">{req.payoutMethod}:</span> {req.payoutAccountDetails}
                      </td>
                      <td className="px-4 py-3 text-right font-black text-emerald-600">
                        €{req.amountEur.toFixed(2)} (৳{Math.round(req.amountBdt).toLocaleString()})
                      </td>
                      <td className="px-4 py-3 uppercase font-bold">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            req.status === "on_hold"
                              ? "bg-amber-500/15 text-amber-600"
                              : req.status === "paid"
                              ? "bg-emerald-500/15 text-emerald-600"
                              : "bg-muted text-foreground"
                          }`}
                        >
                          {req.status === "on_hold" ? "On Hold" : req.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {req.status !== "paid" && req.status !== "rejected" && req.status !== "on_hold" && (
                            <>
                              <button
                                onClick={() => handlePayoutDecision(req, "paid", "rabiul@mysccg.de")}
                                className="rounded-lg bg-pink-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-pink-500"
                              >
                                Pay via bKash (rabiul@mysccg.de)
                              </button>
                              <button
                                onClick={() => handlePayoutDecision(req, "paid", "hasnain@mysccg.de")}
                                className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500"
                              >
                                Pay via BD Bank/PayPal (hasnain@mysccg.de)
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => setEditingPayout({ ...req })}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[11px] font-bold text-sky-600 hover:bg-sky-500/20"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          <button
                            onClick={() => handleTogglePayoutHold(req)}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                              req.status !== "on_hold"
                                ? "border-amber-500/30 bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                            }`}
                          >
                            {req.status !== "on_hold" ? (
                              <>
                                <PauseCircle className="h-3 w-3" /> Hold
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3 w-3" /> Resume
                              </>
                            )}
                          </button>
                          <button
                            onClick={() => handleDeletePayout(req)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: CREATE PROMOTER & CODE */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-3xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold">
                {newPromoterForm.codeKind === "promo" ? "Create SCCG Promotion Code" : "Register Promoter & Assign Referral Code"}
              </h3>
              <button onClick={() => setShowCreateModal(false)} className="text-xs font-bold text-muted-foreground">
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-muted/50 p-1 text-xs font-bold">
              {([
                { id: "referral", label: "Referral code", hint: "Promoter earns commission" },
                { id: "promo", label: "Promotion code", hint: "SCCG discount, no commission" },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNewPromoterForm((f) => ({ ...f, codeKind: opt.id }))}
                  className={`rounded-xl px-3 py-2 text-left transition ${
                    newPromoterForm.codeKind === opt.id ? "bg-card shadow text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {opt.label}
                  <span className="block text-[10px] font-medium text-muted-foreground">{opt.hint}</span>
                </button>
              ))}
            </div>
            {newPromoterForm.codeKind === "promo" && (
              <p className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                Promotion codes are entered in the checkout&apos;s <strong>Promo code</strong> field and apply to the original
                price. Customers can still add a referral code on top — it applies to the promo-discounted price.
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className={newPromoterForm.codeKind === "promo" ? "hidden" : ""}>
                <label className="font-semibold text-muted-foreground">Promoter Full Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Tanvir Ahmed"
                  value={newPromoterForm.promoterName}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, promoterName: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div className={newPromoterForm.codeKind === "promo" ? "hidden" : ""}>
                <label className="font-semibold text-muted-foreground">Promoter Account Email *</label>
                <input
                  type="email"
                  placeholder="e.g. tanvir@example.com"
                  value={newPromoterForm.promoterEmail}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, promoterEmail: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Custom Promo Code *</label>
                <input
                  type="text"
                  placeholder="e.g. TANVIR15"
                  value={newPromoterForm.code}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-mono font-bold uppercase"
                />
              </div>
              <div className={newPromoterForm.codeKind === "promo" ? "hidden" : ""}>
                <label className="font-semibold text-muted-foreground">Promoter Type</label>
                <select
                  value={newPromoterForm.promoterRole}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, promoterRole: e.target.value as any }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="influencer">Promoter / Brand Ambassador</option>
                  <option value="candidate">Student / Candidate Referrer</option>
                  <option value="partner">B2B / Agency Partner</option>
                  <option value="customer">Alumni / Client</option>
                  <option value="staff">Internal Team / Coach</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Product / Service Scope</label>
                <select
                  value={newPromoterForm.productScope}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, productScope: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="ALL">All SCCG Products &amp; Services</option>
                  {catalogItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title} (€{item.price})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Campaign Name</label>
                <input
                  type="text"
                  value={newPromoterForm.campaignName}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, campaignName: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div className={newPromoterForm.codeKind === "promo" ? "hidden" : ""}>
                <label className="font-semibold text-muted-foreground">Promoter Commission Type</label>
                <select
                  value={newPromoterForm.commissionType}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, commissionType: e.target.value as any }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="percentage">Percentage of Sale (%)</option>
                  <option value="fixed_eur">Fixed EUR (€) per Sale</option>
                  <option value="fixed_bdt">Fixed BDT (৳) per Sale</option>
                </select>
              </div>
              <div className={newPromoterForm.codeKind === "promo" ? "hidden" : ""}>
                <label className="font-semibold text-muted-foreground">Promoter Commission Value</label>
                <input
                  type="number"
                  value={newPromoterForm.commissionRate}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, commissionRate: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Buyer Discount Type</label>
                <select
                  value={newPromoterForm.buyerDiscountType}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, buyerDiscountType: e.target.value as any }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="percentage">Percentage Discount (%)</option>
                  <option value="fixed_eur">Fixed EUR (€) Discount</option>
                  <option value="none">No Buyer Discount (Tracking Only)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Buyer Discount Value</label>
                <input
                  type="number"
                  value={newPromoterForm.buyerDiscountValue}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, buyerDiscountValue: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
              </div>
              <div className={newPromoterForm.codeKind === "promo" ? "hidden" : ""}>
                <label className="font-semibold text-muted-foreground">Promoter Payout Method</label>
                <select
                  value={newPromoterForm.payoutMethod}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, payoutMethod: e.target.value as any }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="bkash">bKash (Bangladesh)</option>
                  <option value="bd_bank">Bangladesh Bank Account</option>
                  <option value="paypal">PayPal</option>
                  <option value="sepa_iban">SEPA IBAN (Europe)</option>
                  <option value="wallet_credit">Portal Wallet Credit</option>
                </select>
              </div>
              <div className={newPromoterForm.codeKind === "promo" ? "hidden" : ""}>
                <label className="font-semibold text-muted-foreground">Payout Account Number / Details</label>
                <input
                  type="text"
                  placeholder="e.g. bKash +88017... or IBAN"
                  value={newPromoterForm.payoutAccountDetails}
                  onChange={(e) => setNewPromoterForm((f) => ({ ...f, payoutAccountDetails: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <button onClick={() => setShowCreateModal(false)} className="rounded-xl border px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={handleCreatePromoterCode}
                disabled={isPending}
                className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
              >
                {isPending
                  ? "Creating..."
                  : newPromoterForm.codeKind === "promo"
                  ? "Create Promotion Code"
                  : "Create Promoter & Activate Code"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RECORD REFERRAL SALE */}
      {showConversionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold">Record Product/Service Sale with Promoter Code</h3>
              <button onClick={() => setShowConversionModal(false)} className="text-xs font-bold text-muted-foreground">
                Close ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-muted-foreground">Promo / Referral Code Used *</label>
                <select
                  value={conversionForm.code}
                  onChange={(e) => setConversionForm((f) => ({ ...f, code: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-mono font-bold"
                >
                  {data.codes.map((c) => (
                    <option key={c.id} value={c.code}>
                      {c.code} — {c.promoterName} ({c.commissionRate}
                      {c.commissionType === "percentage" ? "%" : " EUR"} commission)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-muted-foreground">Buyer Name *</label>
                  <input
                    type="text"
                    placeholder="Client / Student Name"
                    value={conversionForm.buyerName}
                    onChange={(e) => setConversionForm((f) => ({ ...f, buyerName: e.target.value }))}
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground">Buyer Email *</label>
                  <input
                    type="email"
                    placeholder="client@example.com"
                    value={conversionForm.buyerEmail}
                    onChange={(e) => setConversionForm((f) => ({ ...f, buyerEmail: e.target.value }))}
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-muted-foreground">Product or Service Purchased</label>
                <input
                  type="text"
                  value={conversionForm.productTitle}
                  onChange={(e) => setConversionForm((f) => ({ ...f, productTitle: e.target.value }))}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-muted-foreground">Order Amount (EUR €)</label>
                  <input
                    type="number"
                    value={conversionForm.orderAmountEur}
                    onChange={(e) => {
                      const eur = e.target.value;
                      setConversionForm((f) => ({
                        ...f,
                        orderAmountEur: eur,
                        orderAmountBdt: eur ? String(Math.round(parseFloat(eur) * 130)) : "",
                      }));
                    }}
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground">Order Amount (BDT ৳)</label>
                  <input
                    type="number"
                    value={conversionForm.orderAmountBdt}
                    onChange={(e) => setConversionForm((f) => ({ ...f, orderAmountBdt: e.target.value }))}
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-muted-foreground">Payment Gateway</label>
                  <select
                    value={conversionForm.paymentGateway}
                    onChange={(e) =>
                      setConversionForm((f) => ({
                        ...f,
                        paymentGateway: e.target.value,
                        receivedByAccount: e.target.value === "Bkash" ? "rabiul@mysccg.de" : "hasnain@mysccg.de",
                      }))
                    }
                    className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                  >
                    <option value="Bkash">bKash (rabiul@mysccg.de)</option>
                    <option value="BD Bank Account">BD Bank Account (hasnain@mysccg.de)</option>
                    <option value="Paypal">PayPal (hasnain@mysccg.de)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-muted-foreground">Custodian Account</label>
                  <input
                    type="text"
                    readOnly
                    value={conversionForm.receivedByAccount}
                    className="mt-1 h-9 w-full rounded-xl border bg-muted px-3 font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  onClick={() => setShowConversionModal(false)}
                  className="rounded-xl border px-4 py-2 font-bold"
                >
                  Cancel
                </button>
                <button
                  onClick={handleRecordConversion}
                  disabled={isPending}
                  className="rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white hover:bg-emerald-500"
                >
                  {isPending ? "Recording..." : "Record Sale & Credit Promoter Wallet"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT PROMOTER */}
      {editingPromoter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-3xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold">Edit Promoter Account</h3>
              <button onClick={() => setEditingPromoter(null)} className="text-xs font-bold text-muted-foreground">
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Full Name</label>
                <input
                  type="text"
                  value={editingPromoter.name}
                  onChange={(e) => setEditingPromoter({ ...editingPromoter, name: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Email</label>
                <input
                  type="email"
                  value={editingPromoter.email}
                  onChange={(e) => setEditingPromoter({ ...editingPromoter, email: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Primary Referral Code</label>
                <input
                  type="text"
                  value={editingPromoter.referralCode}
                  onChange={(e) => setEditingPromoter({ ...editingPromoter, referralCode: e.target.value.toUpperCase() })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-mono font-bold uppercase"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Role</label>
                <select
                  value={editingPromoter.role}
                  onChange={(e) => setEditingPromoter({ ...editingPromoter, role: e.target.value as any })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="influencer">Promoter / Brand Ambassador</option>
                  <option value="candidate">Student / Candidate Referrer</option>
                  <option value="partner">B2B / Agency Partner</option>
                  <option value="customer">Alumni / Client</option>
                  <option value="staff">Internal Team / Coach</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Default Commission Type</label>
                <select
                  value={editingPromoter.defaultCommissionType}
                  onChange={(e) =>
                    setEditingPromoter({ ...editingPromoter, defaultCommissionType: e.target.value as any })
                  }
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed_eur">Fixed EUR (€)</option>
                  <option value="fixed_bdt">Fixed BDT (৳)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Default Commission Rate</label>
                <input
                  type="number"
                  value={editingPromoter.defaultCommissionRate}
                  onChange={(e) =>
                    setEditingPromoter({ ...editingPromoter, defaultCommissionRate: Number(e.target.value) })
                  }
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Buyer Discount (%)</label>
                <input
                  type="number"
                  value={editingPromoter.buyerDiscountPct}
                  onChange={(e) =>
                    setEditingPromoter({ ...editingPromoter, buyerDiscountPct: Number(e.target.value) })
                  }
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Custom Code Allocation (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="Auto (partner tier margin)"
                  value={editingPromoter.commissionAllocationPct || ""}
                  onChange={(e) =>
                    setEditingPromoter({
                      ...editingPromoter,
                      commissionAllocationPct: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
                <p className="mt-1 text-[10px] text-muted-foreground">
                  Max client discount this promoter can give on custom codes. Their commission = allocation − discount.
                </p>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Payout Method</label>
                <select
                  value={editingPromoter.payoutMethod}
                  onChange={(e) => setEditingPromoter({ ...editingPromoter, payoutMethod: e.target.value as any })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="bkash">bKash (Bangladesh)</option>
                  <option value="bd_bank">Bangladesh Bank Account</option>
                  <option value="paypal">PayPal</option>
                  <option value="sepa_iban">SEPA IBAN (Europe)</option>
                  <option value="wallet_credit">Portal Wallet Credit</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-muted-foreground">Payout Account Details</label>
                <input
                  type="text"
                  value={editingPromoter.payoutAccountDetails}
                  onChange={(e) => setEditingPromoter({ ...editingPromoter, payoutAccountDetails: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <button onClick={() => setEditingPromoter(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={handleSavePromoterEdit}
                disabled={isPending}
                className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-sky-500"
              >
                {isPending ? "Saving..." : "Save Promoter Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT PROMO CODE */}
      {editingCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-3xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold">Edit Promo &amp; Referral Code ({editingCode.code})</h3>
              <button onClick={() => setEditingCode(null)} className="text-xs font-bold text-muted-foreground">
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-semibold text-muted-foreground">Promo Code</label>
                <input
                  type="text"
                  value={editingCode.code}
                  onChange={(e) => setEditingCode({ ...editingCode, code: e.target.value.toUpperCase() })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-mono font-bold uppercase"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Name</label>
                <input
                  type="text"
                  value={editingCode.promoterName}
                  onChange={(e) => setEditingCode({ ...editingCode, promoterName: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Email</label>
                <input
                  type="email"
                  value={editingCode.promoterEmail}
                  onChange={(e) => setEditingCode({ ...editingCode, promoterEmail: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Campaign Name</label>
                <input
                  type="text"
                  value={editingCode.campaignName}
                  onChange={(e) => setEditingCode({ ...editingCode, campaignName: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Product Scope</label>
                <input
                  type="text"
                  value={editingCode.productScope}
                  onChange={(e) => setEditingCode({ ...editingCode, productScope: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Max Uses (Blank = Unlimited)</label>
                <input
                  type="number"
                  value={editingCode.maxUses ?? ""}
                  onChange={(e) =>
                    setEditingCode({
                      ...editingCode,
                      maxUses: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Commission Type</label>
                <select
                  value={editingCode.commissionType}
                  onChange={(e) => setEditingCode({ ...editingCode, commissionType: e.target.value as any })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed_eur">Fixed EUR (€)</option>
                  <option value="fixed_bdt">Fixed BDT (৳)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Commission Value</label>
                <input
                  type="number"
                  value={editingCode.commissionRate}
                  onChange={(e) => setEditingCode({ ...editingCode, commissionRate: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Buyer Discount Type</label>
                <select
                  value={editingCode.buyerDiscountType}
                  onChange={(e) => setEditingCode({ ...editingCode, buyerDiscountType: e.target.value as any })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed_eur">Fixed EUR (€)</option>
                  <option value="none">No Buyer Discount</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Buyer Discount Value</label>
                <input
                  type="number"
                  value={editingCode.buyerDiscountValue}
                  onChange={(e) => setEditingCode({ ...editingCode, buyerDiscountValue: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <button onClick={() => setEditingCode(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={handleSaveCodeEdit}
                disabled={isPending}
                className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-sky-500"
              >
                {isPending ? "Saving..." : "Save Code Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT CONVERSION */}
      {editingConversion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold">Edit Referral Conversion</h3>
              <button onClick={() => setEditingConversion(null)} className="text-xs font-bold text-muted-foreground">
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-semibold text-muted-foreground">Buyer Name</label>
                <input
                  type="text"
                  value={editingConversion.buyerName}
                  onChange={(e) => setEditingConversion({ ...editingConversion, buyerName: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Buyer Email</label>
                <input
                  type="email"
                  value={editingConversion.buyerEmail}
                  onChange={(e) => setEditingConversion({ ...editingConversion, buyerEmail: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-muted-foreground">Product / Service Purchased</label>
                <input
                  type="text"
                  value={editingConversion.productTitle}
                  onChange={(e) => setEditingConversion({ ...editingConversion, productTitle: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Paid Amount (EUR €)</label>
                <input
                  type="number"
                  value={editingConversion.finalPaidEur}
                  onChange={(e) => {
                    const eur = Number(e.target.value) || 0;
                    setEditingConversion({
                      ...editingConversion,
                      finalPaidEur: eur,
                      finalPaidBdt: Math.round(eur * 130),
                    });
                  }}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Paid Amount (BDT ৳)</label>
                <input
                  type="number"
                  value={editingConversion.finalPaidBdt}
                  onChange={(e) => setEditingConversion({ ...editingConversion, finalPaidBdt: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Commission Earned (EUR €)</label>
                <input
                  type="number"
                  value={editingConversion.commissionEarnedEur}
                  onChange={(e) => {
                    const eur = Number(e.target.value) || 0;
                    setEditingConversion({
                      ...editingConversion,
                      commissionEarnedEur: eur,
                      commissionEarnedBdt: Math.round(eur * 130),
                    });
                  }}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold text-emerald-600"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Commission Earned (BDT ৳)</label>
                <input
                  type="number"
                  value={editingConversion.commissionEarnedBdt}
                  onChange={(e) =>
                    setEditingConversion({ ...editingConversion, commissionEarnedBdt: Number(e.target.value) })
                  }
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Status</label>
                <select
                  value={editingConversion.status}
                  onChange={(e) => setEditingConversion({ ...editingConversion, status: e.target.value as any })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="credited">Credited</option>
                  <option value="pending">Pending</option>
                  <option value="on_hold">On Hold</option>
                  <option value="paid">Paid Out</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Gateway</label>
                <input
                  type="text"
                  value={editingConversion.paymentGateway || ""}
                  onChange={(e) => setEditingConversion({ ...editingConversion, paymentGateway: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <button onClick={() => setEditingConversion(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={handleSaveConversionEdit}
                disabled={isPending}
                className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-sky-500"
              >
                {isPending ? "Saving..." : "Save Conversion Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT PAYOUT REQUEST */}
      {editingPayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-bold">Edit Commission Payout Request</h3>
              <button onClick={() => setEditingPayout(null)} className="text-xs font-bold text-muted-foreground">
                Close ✕
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Name</label>
                <input
                  type="text"
                  value={editingPayout.promoterName}
                  onChange={(e) => setEditingPayout({ ...editingPayout, promoterName: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Promoter Email</label>
                <input
                  type="email"
                  value={editingPayout.promoterEmail}
                  onChange={(e) => setEditingPayout({ ...editingPayout, promoterEmail: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Amount (EUR €)</label>
                <input
                  type="number"
                  value={editingPayout.amountEur}
                  onChange={(e) => {
                    const eur = Number(e.target.value) || 0;
                    setEditingPayout({
                      ...editingPayout,
                      amountEur: eur,
                      amountBdt: Math.round(eur * 130),
                    });
                  }}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3 font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Amount (BDT ৳)</label>
                <input
                  type="number"
                  value={editingPayout.amountBdt}
                  onChange={(e) => setEditingPayout({ ...editingPayout, amountBdt: Number(e.target.value) })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Payout Method</label>
                <select
                  value={editingPayout.payoutMethod}
                  onChange={(e) => setEditingPayout({ ...editingPayout, payoutMethod: e.target.value as any })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="bkash">bKash</option>
                  <option value="bd_bank">BD Bank</option>
                  <option value="paypal">PayPal</option>
                  <option value="sepa_iban">SEPA IBAN</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-muted-foreground">Status</label>
                <select
                  value={editingPayout.status}
                  onChange={(e) => setEditingPayout({ ...editingPayout, status: e.target.value as any })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                >
                  <option value="pending">Pending</option>
                  <option value="on_hold">On Hold</option>
                  <option value="approved">Approved</option>
                  <option value="paid">Paid</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="font-semibold text-muted-foreground">Payout Destination / Account Details</label>
                <input
                  type="text"
                  value={editingPayout.payoutAccountDetails}
                  onChange={(e) => setEditingPayout({ ...editingPayout, payoutAccountDetails: e.target.value })}
                  className="mt-1 h-9 w-full rounded-xl border bg-background px-3"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <button onClick={() => setEditingPayout(null)} className="rounded-xl border px-4 py-2 text-xs font-bold">
                Cancel
              </button>
              <button
                onClick={handleSavePayoutEdit}
                disabled={isPending}
                className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-extrabold text-white hover:bg-sky-500"
              >
                {isPending ? "Saving..." : "Save Payout Changes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
