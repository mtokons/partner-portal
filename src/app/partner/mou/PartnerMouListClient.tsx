"use client";

import React from "react";
import Link from "next/link";
import {
  FileSignature,
  CheckCircle2,
  Clock,
  AlertCircle,
  ExternalLink,
  Award,
  Calendar,
  Percent,
  ShieldCheck,
} from "lucide-react";
import type { PartnerMouView, MouStatus } from "@/lib/mou/types";
import { formatLongDate } from "@/lib/mou/templates";

interface Props {
  mous: PartnerMouView[];
  partnerEmail: string;
}

const STATUS_CONFIG: Record<
  MouStatus,
  { label: string; bg: string; text: string; dot: string; icon: React.ReactNode }
> = {
  draft: {
    label: "Draft",
    bg: "bg-[#f5f5f7]",
    text: "text-[#6e6e73]",
    dot: "bg-[#86868b]",
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  sent: {
    label: "Pending Review",
    bg: "bg-[#0066cc]/10",
    text: "text-[#0066cc]",
    dot: "bg-[#0066cc]",
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  "changes-requested": {
    label: "Changes Requested",
    bg: "bg-amber-50",
    text: "text-amber-700",
    dot: "bg-amber-500",
    icon: <AlertCircle className="w-3.5 h-3.5" />,
  },
  executed: {
    label: "Fully Executed",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    dot: "bg-emerald-500",
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  void: {
    label: "Void",
    bg: "bg-red-50",
    text: "text-red-700",
    dot: "bg-red-500",
    icon: <AlertCircle className="w-3.5 h-3.5" />,
  },
};

export default function PartnerMouListClient({ mous, partnerEmail }: Props) {
  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f]">
      <div className="max-w-6xl mx-auto px-6 py-10">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-[32px] font-semibold tracking-tight text-[#1d1d1f]">
            MoU &amp; Agreements
          </h1>
          <p className="mt-1.5 text-[17px] text-[#6e6e73]">
            Review, digitally sign, and access your executed partnership agreements with SCCG.
          </p>
        </div>

        {/* Empty State */}
        {mous.length === 0 ? (
          <div className="bg-white rounded-[18px] border border-[#d2d2d7]/60 p-12 text-center">
            <div className="w-14 h-14 rounded-full bg-[#f5f5f7] flex items-center justify-center mx-auto mb-4">
              <FileSignature className="w-7 h-7 text-[#86868b]" />
            </div>
            <h2 className="text-[20px] font-semibold text-[#1d1d1f]">
              No Agreements Found
            </h2>
            <p className="mt-2 text-[15px] text-[#6e6e73] max-w-md mx-auto">
              There are currently no Memoranda of Understanding associated with{" "}
              <span className="font-medium text-[#1d1d1f]">{partnerEmail}</span>. When SCCG
              sends you an agreement for review, it will appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {mous.map((mou) => {
              const status = STATUS_CONFIG[mou.status] || STATUS_CONFIG.sent;
              const sccgSigned = Boolean(mou.sccgSignature);
              const partnerSigned = Boolean(mou.partnerSignature);

              return (
                <div
                  key={mou.id}
                  className="bg-white rounded-[18px] border border-[#d2d2d7]/60 p-6 flex flex-col justify-between transition-colors hover:border-[#0066cc]/40"
                >
                  <div>
                    {/* Top Row: MoU Number & Status */}
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <span className="text-[12px] font-mono font-medium text-[#6e6e73] bg-[#f5f5f7] px-2.5 py-1 rounded-md">
                        {mou.mouNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium ${status.bg} ${status.text}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                        {status.label}
                      </span>
                    </div>

                    {/* Title & Tier */}
                    <h2 className="text-[18px] font-semibold text-[#1d1d1f] leading-snug mb-2">
                      {mou.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 mb-5">
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] px-2.5 py-1 rounded-full">
                        <Award className="w-3.5 h-3.5 text-[#0066cc]" />
                        {mou.terms.partnershipTier}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] px-2.5 py-1 rounded-full">
                        <Percent className="w-3.5 h-3.5 text-[#0066cc]" />
                        {mou.terms.commissionPercent}% Commission
                      </span>
                    </div>

                    {/* Metadata */}
                    <div className="space-y-2.5 text-[14px] text-[#6e6e73] border-t border-[#d2d2d7]/40 pt-4 mb-5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-[#86868b]" />
                          Effective Date
                        </span>
                        <span className="font-medium text-[#1d1d1f]">
                          {formatLongDate(mou.terms.effectiveDate)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-[#86868b]" />
                          SCCG Signature
                        </span>
                        <span
                          className={`font-medium ${
                            sccgSigned ? "text-emerald-700" : "text-[#86868b]"
                          }`}
                        >
                          {sccgSigned ? "Signed" : "Pending"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5">
                          <FileSignature className="w-4 h-4 text-[#86868b]" />
                          Partner Signature
                        </span>
                        <span
                          className={`font-medium ${
                            partnerSigned ? "text-emerald-700" : "text-[#0066cc]"
                          }`}
                        >
                          {partnerSigned ? "Signed" : "Action Needed"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Action CTA */}
                  <div className="pt-2">
                    <Link
                      href={`/partner/mou/${mou.id}`}
                      className={`w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-[14px] font-medium transition-colors ${
                        mou.status === "sent" && !partnerSigned
                          ? "bg-[#0066cc] text-white hover:bg-[#0055b3]"
                          : "bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]"
                      }`}
                    >
                      {mou.status === "executed"
                        ? "View Certificate & MoU"
                        : mou.status === "sent" && !partnerSigned
                          ? "Review & Sign"
                          : "View Agreement"}
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
