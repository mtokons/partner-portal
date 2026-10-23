"use client";

import Link from "next/link";
import { ScanLine } from "lucide-react";

/** Admin-only floating shortcut to the Job Fair Scanner — always visible after login, on every page. */
export default function JobFairScanFab() {
  return (
    <Link
      href="/admin/job-fair-scan"
      aria-label="Open Job Fair Scanner"
      title="Job Fair Scanner"
      className="fixed right-4 z-[90] flex items-center justify-center w-14 h-14 rounded-full bg-[#0F4C81] text-white shadow-lg shadow-[#0F4C81]/30 hover:bg-[#0d3e68] active:scale-95 transition-transform"
      style={{ bottom: "calc(5rem + env(safe-area-inset-bottom, 0px))" }}
    >
      <ScanLine className="w-6 h-6" />
    </Link>
  );
}
