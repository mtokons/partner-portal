"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Package, ShoppingCart, Users, Activity,
  DollarSign, Shield, BarChart3, FileText, Receipt, Handshake,
  UserCheck, Calendar, CalendarCheck, CreditCard, ChevronRight, ChevronDown,
  ClipboardList, Store, Tag, Share2, Wallet, User, X, ClipboardCheck,
  Building2, UserPlus, GraduationCap, BookOpen, Layers, Award, ShoppingBag, Search, Megaphone, Database,
  LifeBuoy, Settings, Bell, Sparkles, TrendingUp, AlertCircle, RotateCcw, Gift, Mail, ScrollText,
  FolderKanban, Table2, Briefcase, FolderCog, SlidersHorizontal, UsersRound, FileSearch, FilePen, FileArchive, Wand2, ShieldAlert, Send, FileEdit,
  CalendarClock, ChartNoAxesCombined, FolderOpen, GanttChartSquare, HandCoins, Kanban, MessageSquare, PlusCircle, ReceiptText, Trophy, Undo2, ScanLine,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { MenuItem, ConsoleType } from "@/lib/menu-engine";
import { groupMenuItems, CONSOLE_META } from "@/lib/menu-engine";
import type { LucideIcon } from "lucide-react";

// Map icon name strings to actual Lucide components
const ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard, Package, ShoppingCart, Users, Activity,
  DollarSign, Shield, BarChart3, FileText, Receipt, Handshake,
  UserCheck, Calendar, CalendarCheck, CreditCard, ChevronRight, ChevronDown,
  ClipboardList, Store, Tag, Share2, Wallet, User, ClipboardCheck,
  Building2, UserPlus, GraduationCap, BookOpen, Layers, Award, ShoppingBag, Search, Megaphone, Database,
  LifeBuoy, Settings, Bell, Sparkles, TrendingUp, AlertCircle, RotateCcw, Gift, Mail, ScrollText,
  FolderKanban, Table2, Briefcase, FolderCog, SlidersHorizontal, UsersRound, FileSearch, FilePen, FileArchive, Wand2, ShieldAlert, Send, FileEdit,
  CalendarClock, ChartNoAxesCombined, FolderOpen, GanttChartSquare, HandCoins, Kanban, MessageSquare, PlusCircle, ReceiptText, Trophy, Undo2, ScanLine,
};

function getIcon(name: string): LucideIcon {
  return ICON_MAP[name] || LayoutDashboard;
}

interface DynamicSidebarProps {
  console: ConsoleType;
  menuItems: MenuItem[];
  open: boolean;
  onClose: () => void;
  tierStatus?: string;
  marginPercentage?: number;
  partnerLogoUrl?: string;
  /** Role switcher dropdown for super admins */
  roleSwitcher?: React.ReactNode;
}

const getTierBadge = (tier: string) => {
  switch (tier.toLowerCase()) {
    case "platinum": return { emoji: "👑", color: "bg-white/10 border-white/15 text-white" };
    case "diamond":  return { emoji: "💎", color: "bg-sky-500/10 border-sky-300/20 text-sky-200" };
    case "gold":     return { emoji: "✨", color: "bg-amber-500/10 border-amber-300/20 text-amber-200" };
    default:         return { emoji: "🛡️", color: "bg-white/10 border-white/15 text-slate-200" };
  }
};

export default function DynamicSidebar({
  console: consoleName,
  menuItems,
  open,
  onClose,
  tierStatus,
  marginPercentage,
  partnerLogoUrl,
  roleSwitcher,
}: DynamicSidebarProps) {
  const pathname = usePathname();
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [isMini, setIsMini] = useState(false);

  const meta = CONSOLE_META[consoleName];
  const tier = tierStatus ? getTierBadge(tierStatus) : null;

  // Filter items by search
  const filteredItems = searchQuery.trim()
    ? menuItems.filter((item) => item.label.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : menuItems;

  const groups = groupMenuItems(filteredItems);

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={onClose} />
      )}

      <aside
        className={cn(
          "fixed left-0 top-0 z-50 h-screen sidebar-mesh text-sidebar-foreground flex flex-col transition-all duration-300 ease-in-out",
          "lg:translate-x-0 lg:z-40",
          open ? "translate-x-0" : "-translate-x-full",
          isMini ? "w-20" : "w-64"
        )}
      >
        {/* Brand Header */}
        <div className={cn("p-6 pb-4 shrink-0 transition-all", isMini && "p-4")}>
          <div className="flex items-center justify-between">
            {isMini ? (
              <img src={partnerLogoUrl || "/assets/sccg-logo.png"} alt="Logo" className="h-8 w-auto mx-auto object-contain animate-in fade-in zoom-in-90 duration-300" />
            ) : (
              <div className="flex items-center gap-3 animate-in fade-in slide-in-from-left-2 duration-300">
                <img src={partnerLogoUrl || "/assets/sccg-logo.png"} alt="SCCG Logo" className="h-9 w-auto object-contain" />
                <div className="border-l border-white/10 pl-3">
                  <h1 className="text-[14px] font-semibold text-white leading-none">
                    {meta.label}
                  </h1>
                  <p className="text-[10px] text-slate-300 uppercase tracking-[0.12em] mt-1 font-medium">
                    {meta.subtitle}
                  </p>
                </div>
              </div>
            )}

            {/* Collapse Toggle (Desktop) */}
            <button
              onClick={() => setIsMini(!isMini)}
              className={cn(
                "hidden lg:flex h-8 w-8 rounded-xl bg-white/10 items-center justify-center text-white/70 hover:text-white hover:bg-white/20 transition-all shadow-sm",
                isMini && "mx-auto"
              )}
            >
              {isMini ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4 -rotate-90" />}
            </button>

            {/* Mobile close */}
            <button
              onClick={onClose}
              className="lg:hidden h-8 w-8 rounded-xl bg-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/20 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Tier Badge (Partner only) */}
          {consoleName === "partner" && tier && !isMini && (
            <div className={cn(
              "mt-3 px-3 py-2 rounded-lg border text-xs font-semibold tracking-wide text-center animate-in fade-in slide-in-from-top-2 duration-300",
              tier.color
            )}>
              {tier.emoji} Proud SCCG {tierStatus} Partner
            </div>
          )}

          {/* Role Switcher (Admin only) */}
          {roleSwitcher && !isMini && (
            <div className="mt-3 animate-in fade-in slide-in-from-top-2 duration-300">
              {roleSwitcher}
            </div>
          )}

          {/* Search Bar */}
          <div className={cn("mt-4 relative z-10 transition-all", isMini && "mt-6")}>
            {isMini ? (
              <div
                className="flex items-center justify-center h-10 w-10 mx-auto rounded-xl bg-white/10 text-white/70 cursor-pointer hover:bg-white/15 hover:text-white"
                onClick={() => setIsMini(false)}
              >
                <Search className="h-4 w-4" />
              </div>
            ) : (
              <div className="animate-in fade-in zoom-in-95 duration-300">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/60" />
                <input
                  type="text"
                  placeholder="Search menu..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-white/10 border border-white/15 rounded-xl pl-9 pr-3 py-2 text-sm text-white placeholder:text-white/50 outline-none focus:bg-white/15 focus:border-indigo-400/60 transition-all font-medium"
                />
              </div>
            )}
          </div>
          {!isMini && (
            <div className="mt-3 flex justify-between items-center px-1 animate-in fade-in duration-300">
              <button 
                onClick={() => {
                  const collapsed: Record<string, boolean> = {};
                  groups.forEach(g => { collapsed[g.group] = false; });
                  setCollapsedGroups(collapsed);
                }}
                className="text-[10px] text-white/75 hover:text-white transition-colors cursor-pointer font-semibold"
              >
                Expand All
              </button>
              <button 
                onClick={() => {
                  const collapsed: Record<string, boolean> = {};
                  groups.forEach(g => { collapsed[g.group] = true; });
                  setCollapsedGroups(collapsed);
                }}
                className="text-[10px] text-white/75 hover:text-white transition-colors cursor-pointer font-semibold"
              >
                Collapse All
              </button>
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav className={cn("flex-1 px-3 pb-4 overflow-y-auto space-y-4 pr-1 scrollbar-hide transition-all", isMini && "px-2")}>
          {groups.length === 0 && !isMini && (
            <div className="text-center py-6 text-white/60 text-sm">
              No results found for &quot;{searchQuery}&quot;
            </div>
          )}

          {groups.map(({ group, label, items }) => {
            const isCollapsed = !searchQuery.trim() && !isMini && collapsedGroups[group] === true;

            return (
              <div key={group} className="flex flex-col">
                {!isMini && (
                  <button
                    onClick={() => {
                      setCollapsedGroups(prev => ({
                        ...prev,
                        [group]: prev[group] === true ? false : true
                      }));
                    }}
                    className="flex items-center justify-between w-full px-3 mb-1.5 focus:outline-none group/btn transition-all cursor-pointer"
                  >
                    <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/80 group-hover/btn:text-white transition-colors">
                      {label}
                    </span>
                    <ChevronDown
                      className={cn(
                        "h-3 w-3 text-white/60 group-hover/btn:text-white transition-transform duration-200",
                        isCollapsed ? "-rotate-90" : "rotate-0"
                      )}
                    />
                  </button>
                )}

                <div
                  className={cn(
                    "space-y-0.5 overflow-hidden transition-all duration-300 ease-in-out",
                    isCollapsed ? "max-h-0 opacity-0" : "max-h-[1000px] opacity-100"
                  )}
                >
                  {items.map((item) => {
                    const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"));
                    const Icon = getIcon(item.icon);

                    return (
                      <Link
                        key={item.key}
                        href={item.href}
                        onClick={onClose}
                        title={isMini ? item.label : ""}
                        className={cn(
                          "group flex items-center gap-3 rounded-xl text-sm font-medium transition-all duration-200 relative overflow-hidden",
                          isMini ? "justify-center p-3 h-12 w-12 mx-auto" : "px-3 py-2.5",
                          isActive
                            ? "bg-primary/15 text-white border border-primary/30 font-semibold"
                            : "text-slate-200 hover:bg-white/10 hover:text-white"
                        )}
                      >
                        {isActive && !isMini && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5/6 rounded-r bg-indigo-400 nav-glow" />
                        )}
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0 transition-colors",
                            isActive ? "text-primary" : "text-slate-400 group-hover:text-white"
                          )}
                        />
                        {!isMini && <span className="flex-1 truncate">{item.label}</span>}
                        {isActive && !isMini && (
                          <ChevronRight className="h-3 w-3 text-indigo-300/80 shrink-0" />
                        )}
                      </Link>
                    );
                  })}
                </div>
                {isMini && <div className="h-px bg-white/10 mx-auto w-8 my-2" />}
              </div>
            );
          })}
        </nav>

        {/* Footer */}
        <div className={cn("p-4 border-t border-white/10 shrink-0 transition-all", isMini && "p-2")}>
          <div className={cn("flex items-center gap-2.5 px-1", isMini && "justify-center")}>
            <div className="h-2 w-2 rounded-full bg-emerald-400" />
            {!isMini && <p className="text-[10px] text-white/75 font-medium">System operational</p>}
          </div>
          {!isMini && (
            <div className="text-[9px] text-white/60 text-center mt-3 space-y-0.5">
              <p className="font-bold text-white/80 uppercase tracking-tight leading-none">SCCG Career Lab UG</p>
              <p>Julius-Ludowieg-Straße 46, 21073 Hamburg</p>
              <p>&copy; 2026 SCCG</p>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
