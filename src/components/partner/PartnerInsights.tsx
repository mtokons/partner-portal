"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
  BarChart, Bar, Cell, PieChart, Pie,
} from "recharts";
import { Share2, TrendingUp, Users, Wallet } from "lucide-react";

export type EarningsPoint = { month: string; candidates: number; referrals: number };
export type PipelinePoint = { name: string; value: number };
export type ReferralWallet = {
  code: string;
  pendingEur: number;
  payableEur: number;
  paidEur: number;
  conversions: number;
  customCodes: number;
};

const PIPELINE_PALETTE = ["#8b5cf6", "#6366f1", "#0ea5e9", "#06b6d4", "#10b981", "#f59e0b", "#f43f5e", "#ec4899"];
const WALLET_COLORS = { Pending: "#f59e0b", Payable: "#10b981", "Paid out": "#0ea5e9" } as const;

const eur = (n: number) => `€${Math.round(n).toLocaleString("en-US")}`;

export default function PartnerInsights({
  earnings,
  pipeline,
  referral,
}: {
  earnings: EarningsPoint[];
  pipeline: PipelinePoint[];
  referral: ReferralWallet | null;
}) {
  const walletData = referral
    ? [
        { name: "Pending", value: referral.pendingEur },
        { name: "Payable", value: referral.payableEur },
        { name: "Paid out", value: referral.paidEur },
      ].filter((d) => d.value > 0)
    : [];
  const walletTotal = walletData.reduce((s, d) => s + d.value, 0);
  const totalEarnings = earnings.reduce((s, p) => s + p.candidates + p.referrals, 0);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* Earnings trend */}
      <Card className="lg:col-span-2 overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-violet-500 via-sky-500 to-emerald-500" />
        <CardHeader className="flex flex-row items-start justify-between space-y-0">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-violet-500" /> Earnings Trend
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">Candidate earnings &amp; referral commission — last 6 months</p>
          </div>
          <div className="text-right">
            <p className="text-xl font-black text-foreground">{eur(totalEarnings)}</p>
            <p className="text-[11px] text-muted-foreground">6-month total</p>
          </div>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={earnings} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="gCand" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="gRef" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => `€${v}`} />
              <Tooltip formatter={(v, n) => [eur(Number(v)), n === "candidates" ? "Candidate earnings" : "Referral commission"]} />
              <Legend formatter={(v: string) => (v === "candidates" ? "Candidate earnings" : "Referral commission")} wrapperStyle={{ fontSize: 11 }} />
              <Area type="monotone" dataKey="candidates" stroke="#8b5cf6" strokeWidth={2.5} fill="url(#gCand)" />
              <Area type="monotone" dataKey="referrals" stroke="#10b981" strokeWidth={2.5} fill="url(#gRef)" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Referral wallet */}
      <Card className="overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-amber-400 via-emerald-500 to-sky-500" />
        <CardHeader className="space-y-0">
          <CardTitle className="text-base flex items-center gap-2">
            <Wallet className="h-4 w-4 text-emerald-500" /> Referral Wallet
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">Commission becomes payable once client payment is verified</p>
        </CardHeader>
        <CardContent>
          {walletData.length ? (
            <div className="relative">
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie data={walletData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={3} stroke="none">
                    {walletData.map((d) => (
                      <Cell key={d.name} fill={WALLET_COLORS[d.name as keyof typeof WALLET_COLORS]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => eur(Number(v))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[180px] flex-col items-center justify-center">
                <span className="text-xl font-black">{eur(walletTotal)}</span>
                <span className="text-[11px] text-muted-foreground">earned</span>
              </div>
            </div>
          ) : (
            <div className="flex h-[180px] flex-col items-center justify-center gap-1 text-center">
              <Share2 className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">No referral sales yet</p>
            </div>
          )}
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            {(["Pending", "Payable", "Paid out"] as const).map((k) => {
              const value = k === "Pending" ? referral?.pendingEur : k === "Payable" ? referral?.payableEur : referral?.paidEur;
              return (
                <div key={k} className="rounded-lg border p-2">
                  <span className="mx-auto mb-1 block h-1.5 w-6 rounded-full" style={{ background: WALLET_COLORS[k] }} />
                  <p className="text-sm font-bold">{eur(value || 0)}</p>
                  <p className="text-[10px] text-muted-foreground">{k}</p>
                </div>
              );
            })}
          </div>
          {referral && (
            <Link
              href="/referrals"
              className="mt-3 flex items-center justify-between rounded-xl bg-gradient-to-r from-fuchsia-600 to-indigo-600 px-3 py-2 text-xs font-bold text-white hover:opacity-95"
            >
              <span>
                Code <span className="font-mono">{referral.code}</span> · {referral.conversions} sales · {referral.customCodes} custom
              </span>
              <span>Manage →</span>
            </Link>
          )}
        </CardContent>
      </Card>

      {/* Candidate pipeline */}
      <Card className="lg:col-span-3 overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-violet-500 via-cyan-500 to-pink-500" />
        <CardHeader className="space-y-0">
          <CardTitle className="text-base flex items-center gap-2">
            <Users className="h-4 w-4 text-sky-500" /> Candidate Pipeline
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">Where your candidates are in their journey right now</p>
        </CardHeader>
        <CardContent>
          {pipeline.length ? (
            <ResponsiveContainer width="100%" height={Math.max(160, pipeline.length * 38)}>
              <BarChart data={pipeline} layout="vertical" margin={{ top: 0, right: 30, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 11 }} />
                <Tooltip cursor={{ fill: "rgba(0,0,0,0.04)" }} />
                <Bar dataKey="value" radius={[0, 8, 8, 0]} barSize={22} label={{ position: "right", fontSize: 11 }}>
                  {pipeline.map((d, i) => (
                    <Cell key={d.name} fill={PIPELINE_PALETTE[i % PIPELINE_PALETTE.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-[160px] items-center justify-center text-sm text-muted-foreground">
              No candidates yet — <Link href="/partner/candidates/new" className="ml-1 font-semibold text-primary underline">register your first candidate</Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
