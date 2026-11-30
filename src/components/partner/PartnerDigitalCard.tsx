"use client";

import { useRef, useState } from "react";
import type { TierStatus } from "@/types";
import { partnerPassNumber } from "@/lib/partner-card";

const TIER_TINT: Record<TierStatus, { ring: string; label: string; text: string }> = {
  Silver: { ring: "rgba(203,213,225,0.9)", label: "SILVER PARTNER", text: "#e2e8f0" },
  Gold: { ring: "rgba(251,191,36,0.95)", label: "GOLD PARTNER", text: "#fde68a" },
  Diamond: { ring: "rgba(34,211,238,0.95)", label: "DIAMOND PARTNER", text: "#a5f3fc" },
  Platinum: { ring: "rgba(196,181,253,0.95)", label: "PLATINUM PARTNER", text: "#ddd6fe" },
};

export default function PartnerDigitalCard({
  partnerId,
  name,
  company,
  partnerCode,
  tier = "Silver",
  memberSince,
}: {
  partnerId: string;
  name: string;
  company?: string;
  partnerCode?: string;
  tier?: TierStatus;
  memberSince?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pointer, setPointer] = useState({ x: 50, y: 50, active: false });
  const tint = TIER_TINT[tier] || TIER_TINT.Silver;
  const passNumber = partnerPassNumber(partnerId || name);
  const since = memberSince && !Number.isNaN(Date.parse(memberSince))
    ? new Date(memberSince).toLocaleDateString("en-GB", { month: "2-digit", year: "2-digit" })
    : "—";

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPointer({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  };

  const tiltX = pointer.active ? (50 - pointer.y) / 6 : 0;
  const tiltY = pointer.active ? (pointer.x - 50) / 5 : 0;

  return (
    <div className="[perspective:1200px]">
      <div
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={() => setPointer({ x: 50, y: 50, active: false })}
        role="img"
        aria-label={`SCCG ${tint.label.toLowerCase()} digital card for ${name}, partner code ${partnerCode || "not set"}`}
        className="relative aspect-[1.586/1] w-full max-w-[420px] select-none overflow-hidden rounded-[22px] text-white shadow-[0_25px_60px_-15px_rgba(15,23,42,0.55)] transition-transform duration-200 ease-out"
        style={{
          transform: `rotateX(${tiltX}deg) rotateY(${tiltY}deg)`,
          transformStyle: "preserve-3d",
          background: "linear-gradient(135deg, #0b1023 0%, #141b3b 45%, #0a0f24 100%)",
          boxShadow: `0 0 0 1px ${tint.ring} inset, 0 25px 60px -15px rgba(15,23,42,0.55)`,
        }}
      >
        {/* Iridescent foil — follows the pointer */}
        <div
          className="sccg-holo-hue pointer-events-none absolute inset-0 mix-blend-color-dodge opacity-60"
          style={{
            background: `radial-gradient(circle at ${pointer.x}% ${pointer.y}%, rgba(255,255,255,0.55), transparent 42%),
              conic-gradient(from ${pointer.x * 3.6}deg at 50% 50%, #ff6ec4, #7873f5, #4ade80, #facc15, #38bdf8, #f472b6, #ff6ec4)`,
          }}
        />
        {/* Diffraction lines */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25 mix-blend-overlay"
          style={{ background: "repeating-linear-gradient(115deg, rgba(255,255,255,0.35) 0 1px, transparent 1px 7px)" }}
        />
        {/* Light sweep */}
        <div className="sccg-holo-sweep pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        {/* Depth vignette */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />

        <div className="relative flex h-full flex-col justify-between p-5 sm:p-6">
          <div className="flex items-start justify-between">
            <img src="/assets/sccg-logo-holo.png" alt="SCCG" className="h-9 w-auto drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)] sm:h-10" />
            <div className="text-right">
              <p className="text-[9px] font-semibold uppercase tracking-[0.25em] text-white/60">Digital Card</p>
              <p className="text-[11px] font-black tracking-[0.18em]" style={{ color: tint.text }}>
                {tint.label}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* EMV-style chip */}
            <div className="relative h-8 w-11 overflow-hidden rounded-md bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-600 shadow-inner">
              <div className="absolute inset-x-0 top-1/2 h-px bg-amber-800/40" />
              <div className="absolute inset-y-0 left-1/3 w-px bg-amber-800/40" />
              <div className="absolute inset-y-0 right-1/3 w-px bg-amber-800/40" />
            </div>
            <svg viewBox="0 0 24 24" className="h-6 w-6 text-white/70" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M8.5 7.5a6 6 0 0 1 0 9M12 5a9.5 9.5 0 0 1 0 14M15.5 2.5a13 13 0 0 1 0 19" strokeLinecap="round" />
            </svg>
          </div>

          <p className="font-mono text-lg tracking-[0.2em] text-white/95 drop-shadow sm:text-xl">{passNumber}</p>

          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[9px] uppercase tracking-[0.2em] text-white/55">Partner</p>
              <p className="truncate text-sm font-bold uppercase tracking-wider">{name}</p>
              {company && <p className="truncate text-[11px] text-white/65">{company}</p>}
            </div>
            <div className="flex shrink-0 gap-4 text-right">
              <div>
                <p className="text-[9px] uppercase tracking-[0.2em] text-white/55">Code</p>
                <p className="font-mono text-xs font-bold">{partnerCode || "—"}</p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-[0.2em] text-white/55">Since</p>
                <p className="font-mono text-xs font-bold">{since}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
