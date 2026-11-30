"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  FileSignature, Plus, Search, Eye, Send, Ban,
  CheckCircle2, Clock, AlertTriangle, FileX, Filter,
  MoreVertical, ArrowUpRight, Percent,
} from "lucide-react";
import { formatLongDate } from "@/lib/mou/templates";
import type { PartnerMouView } from "@/lib/mou/types";

interface Props {
  mous: PartnerMouView[];
}

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  draft:               { label: "Draft",              color: "text-gray-700",   bg: "bg-gray-100",         icon: <Clock className="w-3 h-3" /> },
  sent:                { label: "Sent for Review",    color: "text-blue-700",   bg: "bg-blue-50",          icon: <Send className="w-3 h-3" /> },
  "changes-requested": { label: "Changes Requested",  color: "text-amber-700",  bg: "bg-amber-50",         icon: <AlertTriangle className="w-3 h-3" /> },
  executed:            { label: "Executed",            color: "text-emerald-700",bg: "bg-emerald-50",       icon: <CheckCircle2 className="w-3 h-3" /> },
  void:                { label: "Void",                color: "text-red-700",    bg: "bg-red-50",           icon: <Ban className="w-3 h-3" /> },
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.draft;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${cfg.bg} ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

type TabFilter = "all" | "draft" | "sent" | "changes-requested" | "executed" | "void";

const TABS: { key: TabFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "sent", label: "Sent" },
  { key: "changes-requested", label: "Changes Requested" },
  { key: "executed", label: "Executed" },
  { key: "void", label: "Void" },
];

export default function MouDashboardClient({ mous }: Props) {
  const [tab, setTab] = useState<TabFilter>("all");
  const [search, setSearch] = useState("");

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: mous.length, draft: 0, sent: 0, "changes-requested": 0, executed: 0, void: 0 };
    mous.forEach((m) => { c[m.status] = (c[m.status] || 0) + 1; });
    return c;
  }, [mous]);

  const filtered = useMemo(() => {
    let list = tab === "all" ? mous : mous.filter((m) => m.status === tab);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (m) =>
          m.mouNumber.toLowerCase().includes(q) ||
          m.partner.legalName.toLowerCase().includes(q) ||
          m.partner.shortName.toLowerCase().includes(q) ||
          m.terms.partnershipTier.toLowerCase().includes(q)
      );
    }
    return list;
  }, [mous, tab, search]);

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-[#1d1d1f]">Partner MOU Management</h1>
          <p className="text-[15px] text-[#6e6e73] mt-1">Create, manage, and track Memoranda of Understanding with partners</p>
        </div>
        <Link
          href="/admin/partner-mou/create"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0066cc] text-white text-[15px] font-semibold hover:bg-[#0071e3] transition-colors active:scale-95"
        >
          <Plus className="w-4 h-4" /> Create New MoU
        </Link>
      </div>

      {/* ── Stats ── */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Total", value: counts.all, color: "text-[#1d1d1f]" },
          { label: "Draft", value: counts.draft, color: "text-gray-600" },
          { label: "Pending", value: counts.sent + (counts["changes-requested"] || 0), color: "text-blue-600" },
          { label: "Executed", value: counts.executed, color: "text-emerald-600" },
          { label: "Void", value: counts.void, color: "text-red-600" },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-[#e0e0e0] bg-white px-4 py-3">
            <div className="text-[12px] font-semibold text-[#6e6e73] uppercase tracking-wider">{s.label}</div>
            <div className={`text-[24px] font-bold mt-0.5 ${s.color}`}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* ── Filters ── */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
        <div className="inline-flex rounded-xl border border-[#e0e0e0] bg-[#f5f5f7] p-0.5 overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-all whitespace-nowrap ${
                tab === t.key ? "bg-white text-[#1d1d1f] shadow-sm" : "text-[#6e6e73] hover:text-[#1d1d1f]"
              }`}
            >
              {t.label}
              {counts[t.key] > 0 && (
                <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                  tab === t.key ? "bg-[#0066cc] text-white" : "bg-[#e0e0e0] text-[#6e6e73]"
                }`}>
                  {counts[t.key]}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6e6e73]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search partner or MoU number…"
            className="w-full h-9 pl-9 pr-3 rounded-full border border-[#e0e0e0] bg-white text-[14px] placeholder:text-[#a1a1a6] focus:outline-none focus:ring-2 focus:ring-[#0066cc]/30 focus:border-[#0066cc]"
          />
        </div>
      </div>

      {/* ── Table ── */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#e0e0e0] bg-white py-20 text-center">
          <FileSignature className="w-12 h-12 text-[#d2d2d7] mx-auto mb-4" />
          <div className="text-[17px] font-semibold text-[#1d1d1f]">
            {search ? "No matching MoUs found" : "No MoUs yet"}
          </div>
          <p className="text-[14px] text-[#6e6e73] mt-1">
            {search ? "Try a different search term." : "Create your first Memorandum of Understanding to get started."}
          </p>
          {!search && (
            <Link
              href="/admin/partner-mou/create"
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-full bg-[#0066cc] text-white text-[14px] font-semibold hover:bg-[#0071e3] transition-colors"
            >
              <Plus className="w-4 h-4" /> Create MoU
            </Link>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#e0e0e0] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[#f0f0f0] bg-[#fafafc]">
                  {["MoU Reference", "Partner", "Tier", "Commission", "Status", "Effective Date", "Updated", ""].map((h) => (
                    <th key={h} className="px-4 py-3 text-[12px] font-bold text-[#6e6e73] uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((m) => (
                  <tr key={m.id} className="border-b border-[#f0f0f0] last:border-0 hover:bg-[#fafafc] transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/admin/partner-mou/${m.id}`} className="text-[14px] font-bold text-[#0066cc] hover:underline">
                        {m.mouNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-[14px] font-semibold text-[#1d1d1f]">{m.partner.legalName}</div>
                      {m.partner.country && (
                        <div className="text-[12px] text-[#6e6e73]">{m.partner.country}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[13px] font-semibold text-[#1d1d1f]">{m.terms.partnershipTier}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-0.5 text-[14px] font-bold text-[#1d1d1f]">
                        {m.terms.commissionPercent}<Percent className="w-3 h-3 text-[#6e6e73]" />
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={m.status} />
                    </td>
                    <td className="px-4 py-3 text-[13px] text-[#6e6e73] whitespace-nowrap">
                      {formatLongDate(m.terms.effectiveDate)}
                    </td>
                    <td className="px-4 py-3 text-[13px] text-[#6e6e73] whitespace-nowrap">
                      {new Date(m.updatedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/partner-mou/${m.id}`}
                        className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0066cc] hover:underline"
                      >
                        View <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
