import { redirect } from "next/navigation";
import { requirePartnerProfile } from "@/lib/partner-account";
import { getEffectiveUser } from "@/lib/effective-user";
import { getPartnerByEmail } from "@/lib/sharepoint";
import { getCandidates, getPayouts, getCandidateTasksByPartner, getSalesOffers, getInvoices, getB2BCompanies } from "@/lib/sharepoint";
import { getEurToRate } from "@/lib/currency";
import { dual } from "@/lib/formatCurrency";

import { RevenueCard } from "@/components/partner/RevenueCard";
import { CandidateStatsCard } from "@/components/partner/CandidateStatsCard";
import { TasksWidget } from "@/components/partner/TasksWidget";
import PartnerCharts from "@/components/partner/PartnerCharts";
import PartnerInsights, { type EarningsPoint, type ReferralWallet } from "@/components/partner/PartnerInsights";
import { getPromoterDashboardByEmail } from "@/lib/referral-system";
import { Award, FileText, ShoppingBag, AlertCircle, TrendingUp, Users, Euro, Building2 } from "lucide-react";
import Link from "next/link";

const TIER_COLORS = {
  Silver: "text-slate-500 dark:text-slate-400",
  Gold: "text-yellow-500 dark:text-yellow-400",
  Diamond: "text-cyan-500 dark:text-cyan-400",
  Platinum: "text-purple-500 dark:text-purple-400",
};

export default async function PartnerDashboardPage() {
  const user = await getEffectiveUser();
  if (!user) redirect("/login");

  const partner = await requirePartnerProfile(user);

  const partnerId = partner.id;
  const secCur = partner.preferredCurrency || "BDT";

  const [candidates, payouts, tasks, offers, invoices, b2bCompanies, rate, referralDash] = await Promise.all([
    getCandidates(partnerId),
    getPayouts(partnerId),
    getCandidateTasksByPartner(partnerId),
    getSalesOffers(partnerId),
    getInvoices(partnerId),
    getB2BCompanies(partnerId),
    secCur !== "EUR" ? getEurToRate(secCur) : Promise.resolve(1),
    getPromoterDashboardByEmail(user.email!, partner.name, "partner").catch(() => null),
  ]);

  const tierStatus = partner.tierStatus || "Silver";
  const margin = partner.marginPercentage || 15;

  // Quick stats for overview bar
  const pendingOffers = offers.filter((o) => o.status === "sent" || o.status === "draft").length;
  const unpaidInvoices = invoices.filter((i) => i.status === "overdue" || i.status === "sent").length;
  const activeTasks = tasks.filter((t) => t.status === "todo" || t.status === "in-progress").length;
  // Derive revenue from candidates' partnerShare (populated via registration workflow)
  const totalRevenue = candidates.reduce((s, c) => s + (c.partnerShare || 0), 0)
    || payouts.reduce((s, p) => s + p.net, 0);

  // Chart data ---------------------------------------------------------------
  const prettifyWorkflow = (w: string) =>
    String(w || "Other").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  const paymentStatusMap = new Map<string, number>();
  candidates.forEach((c) => {
    const k = c.paymentStatus || "pending";
    paymentStatusMap.set(k, (paymentStatusMap.get(k) || 0) + 1);
  });
  const paymentStatus = Array.from(paymentStatusMap.entries()).map(([name, value]) => ({ name, value }));

  const offerStatusMap = new Map<string, number>();
  offers.forEach((o) => offerStatusMap.set(o.status, (offerStatusMap.get(o.status) || 0) + 1));
  const offerStatus = Array.from(offerStatusMap.entries()).map(([name, value]) => ({ name, value }));

  const workflowMap = new Map<string, number>();
  candidates.forEach((c) => {
    const k = prettifyWorkflow(c.workflowCategory);
    workflowMap.set(k, (workflowMap.get(k) || 0) + 1);
  });
  const workflowMix = Array.from(workflowMap.entries()).map(([name, value]) => ({ name, value }));

  // Last 6 months: candidate earnings (partner share) + referral commission
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: d.toLocaleString("en-GB", { month: "short" }) };
  });
  const earnings: EarningsPoint[] = months.map((m) => ({
    month: m.label,
    candidates: Math.round(
      candidates.filter((c) => (c.createdAt || "").startsWith(m.key)).reduce((s, c) => s + (c.partnerShare || 0), 0)
    ),
    referrals: Math.round(
      (referralDash?.conversions || [])
        .filter((cv) => cv.status !== "cancelled" && cv.status !== "rejected" && cv.createdAt.startsWith(m.key))
        .reduce((s, cv) => s + cv.commissionEarnedEur, 0)
    ),
  }));

  const statusMap = new Map<string, number>();
  candidates.forEach((c) => {
    const k = prettifyWorkflow(String(c.currentStatus || "registered"));
    statusMap.set(k, (statusMap.get(k) || 0) + 1);
  });
  const pipeline = Array.from(statusMap.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  const referral: ReferralWallet | null = referralDash
    ? {
        code: referralDash.profile.referralCode,
        pendingEur: referralDash.profile.pendingCommissionEur,
        payableEur: referralDash.profile.walletBalanceEur,
        paidEur: referralDash.profile.paidOutCommissionEur,
        conversions: referralDash.conversions.filter((c) => c.status !== "cancelled" && c.status !== "rejected").length,
        customCodes: referralDash.codes.filter((c) => c.codeOrigin === "custom").length,
      }
    : null;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Partner Tier Banner */}
      <div className="flex items-center justify-between rounded-lg border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          {/* Partner logo (if set) or tier icon */}
          {partner.logoUrl ? (
            <div className="h-12 w-12 rounded-xl bg-white/80 dark:bg-white/10 flex items-center justify-center overflow-hidden shrink-0 border border-white/20">
              <img
                src={partner.logoUrl}
                alt={`${partner.name} logo`}
                className="h-10 w-10 object-contain"
              />
            </div>
          ) : (
            <div className={`p-2.5 rounded-xl bg-white/80 dark:bg-white/10`}>
              <Award className={`w-6 h-6 ${TIER_COLORS[tierStatus]}`} />
            </div>
          )}
          <div>
            <p className={`text-lg font-bold ${TIER_COLORS[tierStatus]}`}>
              Proud SCCG {tierStatus} Partner
            </p>
            <p className="text-sm text-muted-foreground">
              Welcome back, {partner.name ?? user.email} &middot; {margin}% commission rate
            </p>
          </div>
        </div>
        <Link
          href="/partner/settings"
          className="text-xs text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-lg border border-border/50 hover:bg-accent transition-colors"
        >
          Account Settings
        </Link>
      </div>

      {/* Quick Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <Link href="/partner/candidates" className="group">
          <div className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/50">
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-4 h-4 text-primary" />
              <span className="text-xs text-muted-foreground">Candidates</span>
            </div>
            <p className="text-2xl font-bold text-foreground">{candidates.length}</p>
          </div>
        </Link>
        <Link href="/partner/finance/revenue" className="group">
          <div className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/50">
            <div className="flex items-center gap-2 mb-1">
              <Euro className="w-4 h-4 text-emerald-500" />
              <span className="text-xs text-muted-foreground">Total Revenue</span>
            </div>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {dual(totalRevenue, secCur, rate)}
            </p>
          </div>
        </Link>
        <Link href="/partner/offers" className="group">
          <div className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/50">
            <div className="flex items-center gap-2 mb-1">
              <FileText className="w-4 h-4 text-primary" />
              <span className="text-xs text-muted-foreground">Open Offers</span>
            </div>
            <p className="text-2xl font-bold text-foreground">{pendingOffers}</p>
          </div>
        </Link>
        <Link href="/partner/tasks" className="group">
          <div className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/50">
            <div className="flex items-center gap-2 mb-1">
              <AlertCircle className="w-4 h-4 text-primary" />
              <span className="text-xs text-muted-foreground">Active Tasks</span>
            </div>
            <p className="text-2xl font-bold text-foreground">{activeTasks}</p>
          </div>
        </Link>
        <Link href="/partner/b2b" className="group">
          <div className="rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary/50">
            <div className="flex items-center gap-2 mb-1">
              <Building2 className="w-4 h-4 text-primary" />
              <span className="text-xs text-muted-foreground">B2B Network</span>
            </div>
            <p className="text-2xl font-bold text-foreground">{b2bCompanies.length}</p>
          </div>
        </Link>
      </div>

      {/* Main KPI Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <RevenueCard payouts={payouts} candidates={candidates} partnerMargin={margin} secondaryCurrency={secCur} exchangeRate={rate} />
        <CandidateStatsCard candidates={candidates} />
        <TasksWidget tasks={tasks} />
      </div>

      {/* Visual analytics */}
      <PartnerInsights earnings={earnings} pipeline={pipeline} referral={referral} />
      <PartnerCharts paymentStatus={paymentStatus} offerStatus={offerStatus} workflowMix={workflowMix} />
    </div>
  );
}
