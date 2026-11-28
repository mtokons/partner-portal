"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  ALL_SLOTS,
  BOOKING_STATUSES,
  BOOKING_TZ,
  DHAKA_TZ,
  SLOT_GROUPS,
  addDays,
  detectBrowserTimeZone,
  formatDualBookingSlot,
  formatIsoInTimeZone,
  formatLongDate,
  formatSlotGroupRange,
  formatSlotInTimeZone,
  getTimeZoneInfo,
  isWorkingDay,
  weekdayOf,
  type BookingStaffMember,
  type BookingStatus,
  type SessionBooking,
} from "@/lib/session-booking-shared";
import {
  deleteBookingAction,
  exportBookingsCsvAction,
  getConvertToLeadUrlAction,
  updateBookingAction,
} from "./actions";

const STATUS_STYLE: Record<BookingStatus, string> = {
  pending: "bg-amber-100 text-amber-800 border-amber-200",
  confirmed: "bg-blue-100 text-blue-800 border-blue-200",
  completed: "bg-green-100 text-green-800 border-green-200",
  cancelled: "bg-red-100 text-red-800 border-red-200",
};

const STATUS_CARD_BORDER: Record<BookingStatus, string> = {
  pending: "border-l-amber-500 bg-amber-50/40",
  confirmed: "border-l-blue-600 bg-blue-50/40",
  completed: "border-l-emerald-600 bg-emerald-50/40",
  cancelled: "border-l-red-500 bg-red-50/30 opacity-75",
};

const waLink = (num: string) => `https://wa.me/${num.replace(/\D/g, "")}`;

type ViewMode = "day" | "week" | "month" | "list";

function getMondayOfWeek(dateStr: string): string {
  const wd = weekdayOf(dateStr); // 0=Sun..6=Sat
  const offset = wd === 0 ? -6 : 1 - wd;
  return addDays(dateStr, offset);
}

function getMonthGrid(dateStr: string): { year: number; month: number; label: string; cells: Array<{ date: string; inMonth: boolean }> } {
  const [y, m] = dateStr.split("-").map(Number);
  const firstDay = new Date(Date.UTC(y, m - 1, 1));
  const label = firstDay.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const startDow = (firstDay.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  const startDate = new Date(Date.UTC(y, m - 1, 1 - startDow)).toISOString().slice(0, 10);
  const cells: Array<{ date: string; inMonth: boolean }> = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(startDate, i);
    const dm = Number(d.slice(5, 7));
    cells.push({ date: d, inMonth: dm === m });
  }
  return { year: y, month: m, label, cells };
}

function addMonths(dateStr: string, delta: number): string {
  const [y, m] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return dt.toISOString().slice(0, 10);
}

function formatShortDay(dateStr: string): { weekday: string; dayNum: string; monthShort: string } {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: dt.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }),
    dayNum: String(d).padStart(2, "0"),
    monthShort: dt.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }),
  };
}

export function BookingsClient({
  initialBookings,
  staffRoster,
  today,
  initialDate,
  initialView = "day",
}: {
  initialBookings: SessionBooking[];
  staffRoster: BookingStaffMember[];
  today: string;
  initialDate?: string;
  initialView?: ViewMode;
}) {
  const router = useRouter();
  const [bookings, setBookings] = useState(initialBookings);
  const [viewMode, setViewMode] = useState<ViewMode>(initialView);
  const [selectedDate, setSelectedDate] = useState<string>(initialDate || today);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | BookingStatus>("all");
  const [staffFilter, setStaffFilter] = useState<string>("all"); // "all" | "unassigned" | email
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [browserTz, setBrowserTz] = useState<string>(BOOKING_TZ);
  const [displayTz, setDisplayTz] = useState<string>(BOOKING_TZ);

  useEffect(() => {
    const detected = detectBrowserTimeZone();
    setBrowserTz(detected);
    setDisplayTz(detected);
  }, []);

  const tzInfo = useMemo(() => getTimeZoneInfo(displayTz), [displayTz]);
  const browserTzInfo = useMemo(() => getTimeZoneInfo(browserTz), [browserTz]);

  const stats = useMemo(() => {
    const active = bookings.filter((b) => b.status !== "cancelled");
    const count = (s: BookingStatus) => bookings.filter((b) => b.status === s).length;
    return {
      total: bookings.length,
      today: active.filter((b) => b.date === today).length,
      selectedDayCount: active.filter((b) => b.date === selectedDate).length,
      unassigned: active.filter((b) => !b.assignedStaffEmail).length,
      confirmed: count("confirmed"),
      pending: count("pending"),
      completed: count("completed"),
      cancelled: count("cancelled"),
    };
  }, [bookings, today, selectedDate]);

  // Filter helper matching search + status + staff (used across views)
  const matchesFilter = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (b: SessionBooking) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (staffFilter === "unassigned" && b.assignedStaffEmail) return false;
      if (
        staffFilter !== "all" &&
        staffFilter !== "unassigned" &&
        (b.assignedStaffEmail || "").toLowerCase() !== staffFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return [
        b.fullName,
        b.whatsapp,
        b.email,
        b.refId,
        b.profession,
        b.assignedStaffName || "",
        b.assignedStaffEmail || "",
      ].some((v) => v.toLowerCase().includes(q));
    };
  }, [search, statusFilter, staffFilter]);

  const filteredList = useMemo(() => bookings.filter(matchesFilter), [bookings, matchesFilter]);

  // Bookings indexed by date -> time for calendar lookups
  const bookingsByDateAndTime = useMemo(() => {
    const map = new Map<string, SessionBooking[]>();
    for (const b of bookings) {
      if (!matchesFilter(b)) continue;
      const k = `${b.date}T${b.time}`;
      const arr = map.get(k) || [];
      arr.push(b);
      map.set(k, arr);
    }
    return map;
  }, [bookings, matchesFilter]);

  // Bookings per date (for badges on day strip & month calendar)
  const bookingsCountByDate = useMemo(() => {
    const map = new Map<string, { total: number; unassigned: number; items: SessionBooking[] }>();
    for (const b of bookings) {
      if (b.status === "cancelled") continue;
      if (!matchesFilter(b)) continue;
      const cur = map.get(b.date) || { total: 0, unassigned: 0, items: [] };
      cur.total += 1;
      if (!b.assignedStaffEmail) cur.unassigned += 1;
      cur.items.push(b);
      map.set(b.date, cur);
    }
    for (const v of map.values()) {
      v.items.sort((a, b) => a.time.localeCompare(b.time));
    }
    return map;
  }, [bookings, matchesFilter]);

  // Selected day bookings
  const dayBookings = useMemo(() => {
    return bookings
      .filter((b) => b.date === selectedDate && matchesFilter(b))
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [bookings, selectedDate, matchesFilter]);

  // 7-day strip around the week of selectedDate
  const weekDays = useMemo(() => {
    const mon = getMondayOfWeek(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  }, [selectedDate]);

  const workWeekDays = useMemo(() => weekDays.slice(0, 5), [weekDays]);

  const monthGrid = useMemo(() => getMonthGrid(selectedDate), [selectedDate]);

  const open = bookings.find((b) => b.id === openId) || null;
  const editBooking = bookings.find((b) => b.id === editId) || null;
  const deleteBooking = bookings.find((b) => b.id === deleteId) || null;

  function patchLocal(id: string, patch: Partial<SessionBooking>) {
    setBookings((list) => list.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }

  function removeLocal(id: string) {
    setBookings((list) => list.filter((b) => b.id !== id));
    if (openId === id) setOpenId(null);
    if (editId === id) setEditId(null);
    if (deleteId === id) setDeleteId(null);
  }

  async function exportCsv() {
    setExporting(true);
    const res = await exportBookingsCsvAction();
    setExporting(false);
    if ("error" in res) return toast.error(res.error);
    const url = URL.createObjectURL(new Blob([res.csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sccg-session-bookings-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyPublicLink() {
    void navigator.clipboard.writeText(`${window.location.origin}/book`).then(() => toast.success("Booking link copied"));
  }

  function navigateDate(delta: number) {
    if (viewMode === "day") {
      setSelectedDate((d) => addDays(d, delta));
    } else if (viewMode === "week") {
      setSelectedDate((d) => addDays(d, delta * 7));
    } else if (viewMode === "month") {
      setSelectedDate((d) => addMonths(d, delta));
    } else {
      setSelectedDate((d) => addDays(d, delta));
    }
  }

  const cards: [string, number, string, () => void][] = [
    ["Total Bookings", stats.total, "text-foreground", () => { setStatusFilter("all"); setStaffFilter("all"); }],
    ["Today's Sessions", stats.today, "text-primary", () => { setSelectedDate(today); setViewMode("day"); }],
    ["Unassigned Staff", stats.unassigned, "text-rose-600", () => { setStaffFilter(staffFilter === "unassigned" ? "all" : "unassigned"); }],
    ["Confirmed", stats.confirmed, "text-blue-600", () => setStatusFilter(statusFilter === "confirmed" ? "all" : "confirmed")],
    ["Pending Review", stats.pending, "text-amber-600", () => setStatusFilter(statusFilter === "pending" ? "all" : "pending")],
    ["Completed", stats.completed, "text-green-600", () => setStatusFilter(statusFilter === "completed" ? "all" : "completed")],
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {cards.map(([label, value, cls, onClick]) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className="bg-card rounded-2xl border p-4 text-center hover:border-primary/40 hover:shadow-sm transition-all"
          >
            <p className={`text-2xl font-bold ${cls}`}>{value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </button>
        ))}
      </div>

      {/* Public link banner */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-2xl border border-blue-100 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Public booking page</p>
          <p className="text-xs text-slate-600 mt-0.5">
            Share <code className="font-mono">/book</code> with candidates — bookings appear on your daily calendar and can be assigned to any SCCG staff member.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={copyPublicLink} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white text-sm font-medium hover:bg-slate-50">
            <Copy className="w-4 h-4" /> Copy link
          </button>
          <a href="/book" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90">
            <ExternalLink className="w-4 h-4" /> Open
          </a>
        </div>
      </div>

      {/* View Switcher & Calendar Navigation Bar */}
      <div className="bg-card rounded-2xl border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* View Tabs */}
          <div className="inline-flex rounded-xl border bg-muted/40 p-1 gap-1">
            {(
              [
                { id: "day", label: "Day Calendar", icon: Calendar },
                { id: "week", label: "Week Grid", icon: CalendarDays },
                { id: "month", label: "Month Overview", icon: LayoutGrid },
                { id: "list", label: "All Bookings List", icon: List },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/60"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* Date Stepper + Picker + Timezone Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border bg-muted/30">
              <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
              <select
                value={displayTz}
                onChange={(e) => setDisplayTz(e.target.value)}
                aria-label="Calendar timezone"
                className="text-xs font-semibold bg-transparent focus:outline-none cursor-pointer"
              >
                {browserTz !== DHAKA_TZ && browserTz !== BOOKING_TZ && (
                  <option value={browserTz}>
                    {browserTzInfo.flag} Local ({browserTzInfo.short})
                  </option>
                )}
                <option value={DHAKA_TZ}>
                  🇧🇩 Bangladesh Time (BD Time · UTC+6){browserTz === DHAKA_TZ ? " — Your Local" : ""}
                </option>
                <option value={BOOKING_TZ}>
                  🇩🇪 German Time (CET/CEST){browserTz === BOOKING_TZ ? " — Your Local" : ""}
                </option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => navigateDate(-1)}
              className="p-2 rounded-xl border hover:bg-muted transition-colors"
              title="Previous"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                selectedDate === today ? "bg-primary/10 text-primary border-primary/30" : "hover:bg-muted"
              }`}
            >
              Today ({today})
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              aria-label="Select calendar date"
              className="px-3 py-1.5 text-xs font-medium rounded-xl border bg-background"
            />
            <button
              type="button"
              onClick={() => navigateDate(1)}
              className="p-2 rounded-xl border hover:bg-muted transition-colors"
              title="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Week Quick-Select Strip (shown on Day and Week views) */}
        {(viewMode === "day" || viewMode === "week") && (
          <div className="grid grid-cols-7 gap-1.5 pt-1">
            {weekDays.map((d) => {
              const info = formatShortDay(d);
              const dayMeta = bookingsCountByDate.get(d);
              const count = dayMeta?.total || 0;
              const unassignedCount = dayMeta?.unassigned || 0;
              const isSelected = d === selectedDate;
              const isToday = d === today;
              const working = isWorkingDay(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setSelectedDate(d);
                    if (viewMode !== "day") setViewMode("day");
                  }}
                  className={`flex flex-col items-center justify-between p-2.5 rounded-xl border text-center transition-all ${
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : isToday
                      ? "border-primary/50 bg-primary/5 hover:bg-primary/10"
                      : working
                      ? "bg-background hover:bg-muted/60"
                      : "bg-muted/30 text-muted-foreground opacity-75 hover:opacity-100"
                  }`}
                >
                  <span className={`text-[10px] uppercase font-semibold tracking-wider ${isSelected ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                    {info.weekday}
                  </span>
                  <span className="text-base font-bold my-0.5">
                    {info.dayNum} <span className="text-xs font-normal">{info.monthShort}</span>
                  </span>
                  <div className="flex items-center gap-1 mt-0.5 min-h-[18px]">
                    {count > 0 ? (
                      <>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                            isSelected ? "bg-white/20 text-white" : "bg-blue-100 text-blue-800"
                          }`}
                        >
                          {count} {count === 1 ? "session" : "sessions"}
                        </span>
                        {unassignedCount > 0 && (
                          <span
                            title={`${unassignedCount} unassigned`}
                            className={`w-2 h-2 rounded-full ${isSelected ? "bg-amber-300" : "bg-rose-500"}`}
                          />
                        )}
                      </>
                    ) : (
                      <span className={`text-[10px] ${isSelected ? "text-primary-foreground/70" : "text-muted-foreground/60"}`}>
                        {working ? "No bookings" : "Weekend"}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Search, Staff Filter, Status Filter & Export */}
        <div className="flex flex-col lg:flex-row gap-3 pt-2 border-t">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search candidate, WhatsApp, email, ref ID, profession, or assigned staff…"
              className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {/* Staff / Employee Filter */}
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-muted-foreground shrink-0 hidden sm:block" />
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              aria-label="Filter by assigned staff"
              className="px-3 py-2 text-xs font-medium rounded-xl border bg-background min-w-[190px]"
            >
              <option value="all">All SCCG Staff ({bookings.filter((b) => b.status !== "cancelled").length})</option>
              <option value="unassigned">Unassigned Only ({stats.unassigned})</option>
              {staffRoster.map((s) => (
                <option key={s.email} value={s.email}>
                  {s.name} ({s.email})
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter Pills */}
          <div className="flex gap-1.5 flex-wrap items-center">
            {(["all", ...BOOKING_STATUSES] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium capitalize transition-colors ${
                  statusFilter === s ? "bg-primary text-primary-foreground" : "border hover:bg-muted text-muted-foreground"
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={exportCsv}
            disabled={exporting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-muted disabled:opacity-60"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Export CSV
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 1. DAY CALENDAR VIEW (Each Day Slot-by-Slot Schedule)                 */}
      {/* ===================================================================== */}
      {viewMode === "day" && (
        <div className="space-y-5">
          {/* Day Header Banner */}
          <div className="bg-card rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex flex-col items-center justify-center font-bold">
                <span className="text-[10px] uppercase leading-none">{formatShortDay(selectedDate).monthShort}</span>
                <span className="text-lg leading-tight">{formatShortDay(selectedDate).dayNum}</span>
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-foreground">{formatLongDate(selectedDate)}</h2>
                  {selectedDate === today && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary">
                      Today
                    </span>
                  )}
                  {!isWorkingDay(selectedDate) && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">
                      Weekend (No standard slots)
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {dayBookings.filter((b) => b.status !== "cancelled").length} active{" "}
                  {dayBookings.filter((b) => b.status !== "cancelled").length === 1 ? "session" : "sessions"} booked ·{" "}
                  {ALL_SLOTS.length - dayBookings.filter((b) => b.status !== "cancelled" && ALL_SLOTS.includes(b.time)).length}{" "}
                  open slots remaining · Times shown in <strong>{tzInfo.full}</strong>
                </p>
              </div>
            </div>

            {/* Day Staff Summary */}
            <div className="flex flex-wrap items-center gap-2">
              {dayBookings.some((b) => b.status !== "cancelled" && !b.assignedStaffEmail) && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {dayBookings.filter((b) => b.status !== "cancelled" && !b.assignedStaffEmail).length} unassigned on this day
                </span>
              )}
            </div>
          </div>

          {/* Slot Groups: Morning / Afternoon / Evening */}
          <div className="grid grid-cols-1 gap-5">
            {SLOT_GROUPS.map((group) => {
              const groupActiveCount = group.slots.reduce((acc, slot) => {
                const items = bookingsByDateAndTime.get(`${selectedDate}T${slot}`) || [];
                return acc + items.filter((b) => b.status !== "cancelled").length;
              }, 0);

              return (
                <div key={group.id} className="bg-card rounded-2xl border overflow-hidden">
                  <div className="px-4 py-3 bg-muted/40 border-b flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-primary" />
                      <h3 className="text-sm font-bold text-foreground">{group.label} Sessions</h3>
                      <span className="text-xs text-muted-foreground">({formatSlotGroupRange(selectedDate, group, displayTz)})</span>
                    </div>
                    <span className="text-xs font-semibold text-muted-foreground">
                      {groupActiveCount} / {group.slots.length} booked
                    </span>
                  </div>

                  <div className="divide-y">
                    {group.slots.map((slotTime) => {
                      const slotItems = bookingsByDateAndTime.get(`${selectedDate}T${slotTime}`) || [];
                      // Prefer active booking first, or show cancelled if no active
                      const activeItem = slotItems.find((b) => b.status !== "cancelled") || slotItems[0] || null;
                      const slotDisplay = formatSlotInTimeZone(selectedDate, slotTime, displayTz);

                      return (
                        <div
                          key={slotTime}
                          className={`p-4 transition-colors ${
                            activeItem
                              ? `border-l-4 ${STATUS_CARD_BORDER[activeItem.status]}`
                              : "hover:bg-muted/20"
                          }`}
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            {/* Left: Time Column + Candidate Info */}
                            <div className="flex items-start gap-4">
                              <div className="w-32 shrink-0">
                                <div className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-foreground">
                                  <Clock className="w-3.5 h-3.5 text-primary" />
                                  {slotDisplay.startTime}
                                  {slotDisplay.dayOffset > 0 && (
                                    <span className="text-[10px] font-sans font-bold px-1 rounded bg-amber-100 text-amber-800">
                                      +{slotDisplay.dayOffset}d
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                  to {slotDisplay.endTime} ({slotDisplay.tzShort})
                                </p>
                                {!slotDisplay.isBerlin && (
                                  <p className="text-[10px] text-muted-foreground/75 mt-0.5">
                                    DE: {slotDisplay.berlinRange}
                                  </p>
                                )}
                              </div>

                              {activeItem ? (
                                <div className="space-y-1 flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => setOpenId(activeItem.id)}
                                      className="text-sm font-bold text-foreground hover:text-primary hover:underline text-left"
                                    >
                                      {activeItem.fullName}
                                    </button>
                                    <span className="text-[11px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted">
                                      {activeItem.refId}
                                    </span>
                                    <span
                                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize border ${
                                        STATUS_STYLE[activeItem.status]
                                      }`}
                                    >
                                      {activeItem.status}
                                    </span>
                                  </div>

                                  <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <span>{activeItem.profession}</span>
                                    <span>·</span>
                                    <span>{activeItem.qualification}</span>
                                    <span>·</span>
                                    <span>{activeItem.residence}</span>
                                    <span>·</span>
                                    <a
                                      href={`mailto:${activeItem.email}`}
                                      className="text-primary hover:underline"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {activeItem.email}
                                    </a>
                                    <span>·</span>
                                    <a
                                      href={waLink(activeItem.whatsapp)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-emerald-600 font-medium hover:underline"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {activeItem.whatsapp}
                                    </a>
                                  </p>

                                  <p className="text-xs text-slate-700 line-clamp-2 bg-background/80 rounded-lg px-2.5 py-1.5 border">
                                    <span className="font-semibold text-muted-foreground">Topic: </span>
                                    {activeItem.reason}
                                  </p>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 py-1">
                                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                                  <span className="text-xs text-muted-foreground italic">
                                    Available slot — no session booked
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Right: Staff Assignment + Status + Quick Actions */}
                            {activeItem && (
                              <div className="flex flex-wrap items-center gap-2 lg:justify-end shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0">
                                <StaffAssignSelect
                                  booking={activeItem}
                                  staffRoster={staffRoster}
                                  onAssigned={(patch) => patchLocal(activeItem.id, patch)}
                                />
                                <StatusSwitcher
                                  booking={activeItem}
                                  onChange={(s) => patchLocal(activeItem.id, { status: s })}
                                />
                                {activeItem.meetingUrl && (
                                  <a
                                    href={activeItem.meetingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Join Microsoft Teams Meeting"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                                  >
                                    <Video className="w-3.5 h-3.5" /> Teams
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setEditId(activeItem.id)}
                                  title="Reschedule appointment date & time"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border bg-background text-xs font-semibold text-primary hover:bg-primary/10"
                                >
                                  <Pencil className="w-3.5 h-3.5" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteId(activeItem.id)}
                                  title="Delete booking"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50/70 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="w-3.5 h-3.5" /> Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setOpenId(activeItem.id)}
                                  className="px-3 py-1.5 rounded-xl border bg-background text-xs font-semibold hover:bg-muted"
                                >
                                  Details
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. WEEK GRID VIEW (Mon–Fri × 12 Time Slots)                           */}
      {/* ===================================================================== */}
      {viewMode === "week" && (
        <div className="bg-card rounded-2xl border overflow-x-auto">
          <div className="p-4 border-b flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Weekly Schedule ({formatLongDate(workWeekDays[0])} – {formatLongDate(workWeekDays[4])})
              </h3>
              <p className="text-xs text-muted-foreground">
                Click any booked card to view details or assign an SCCG staff member. Click a day header to open its full Day Calendar.
              </p>
            </div>
          </div>
          <table className="w-full text-xs border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-muted/40 border-b">
                <th className="p-3 text-left font-semibold text-muted-foreground w-32 border-r">Time ({tzInfo.short})</th>
                {workWeekDays.map((d) => {
                  const info = formatShortDay(d);
                  const isToday = d === today;
                  const dayCount = bookingsCountByDate.get(d)?.total || 0;
                  return (
                    <th key={d} className={`p-3 text-left border-r last:border-r-0 ${isToday ? "bg-primary/5" : ""}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(d);
                          setViewMode("day");
                        }}
                        className="flex items-center justify-between w-full text-left group"
                      >
                        <div>
                          <span className="text-[11px] uppercase text-muted-foreground font-semibold block">
                            {info.weekday}
                          </span>
                          <span className="text-sm font-bold text-foreground group-hover:text-primary">
                            {info.dayNum} {info.monthShort}
                          </span>
                        </div>
                        {dayCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
                            {dayCount}
                          </span>
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y">
              {ALL_SLOTS.map((slotTime) => {
                const slotDisplay = formatSlotInTimeZone(workWeekDays[0] || selectedDate, slotTime, displayTz);
                return (
                <tr key={slotTime} className="hover:bg-muted/10">
                  <td className="p-2.5 font-mono font-semibold text-muted-foreground border-r whitespace-nowrap align-top">
                    {slotDisplay.startTime}
                    <span className="block text-[10px] font-normal text-muted-foreground/70">
                      – {slotDisplay.endTime}
                    </span>
                    {!slotDisplay.isBerlin && (
                      <span className="block text-[9px] font-normal text-muted-foreground/60">
                        ({slotDisplay.berlinTime})
                      </span>
                    )}
                  </td>
                  {workWeekDays.map((d) => {
                    const items = bookingsByDateAndTime.get(`${d}T${slotTime}`) || [];
                    const item = items.find((b) => b.status !== "cancelled") || items[0] || null;
                    return (
                      <td key={d} className="p-1.5 border-r last:border-r-0 align-top min-w-[145px]">
                        {item ? (
                          <div
                            onClick={() => setOpenId(item.id)}
                            className={`p-2 rounded-xl border border-l-4 cursor-pointer transition-shadow hover:shadow-md ${
                              STATUS_CARD_BORDER[item.status]
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <p className="font-bold text-foreground truncate">{item.fullName}</p>
                              <span
                                className={`px-1.5 py-0.2 rounded text-[9px] font-semibold capitalize ${
                                  STATUS_STYLE[item.status]
                                }`}
                              >
                                {item.status}
                              </span>
                            </div>
                            <p className="text-[10px] text-muted-foreground truncate mt-0.5">{item.profession}</p>
                            <div className="mt-1.5 pt-1.5 border-t border-black/5 flex items-center justify-between gap-1">
                              {item.assignedStaffName ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 truncate">
                                  <UserCheck className="w-3 h-3 shrink-0" />
                                  {item.assignedStaffName}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600">
                                  <AlertCircle className="w-3 h-3 shrink-0" />
                                  Unassigned
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="h-full min-h-[54px] rounded-lg border border-dashed border-transparent hover:border-muted-foreground/20 flex items-center justify-center text-[10px] text-muted-foreground/40">
                            Free
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. MONTH CALENDAR OVERVIEW                                            */}
      {/* ===================================================================== */}
      {viewMode === "month" && (
        <div className="bg-card rounded-2xl border overflow-hidden">
          <div className="p-4 border-b flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-foreground">{monthGrid.label}</h3>
              <p className="text-xs text-muted-foreground">
                Click any day to open its daily slot calendar and manage staff assignments.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-7 bg-muted/40 border-b text-center text-xs font-semibold text-muted-foreground">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-2.5 border-r last:border-r-0">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y">
            {monthGrid.cells.map(({ date, inMonth }) => {
              const meta = bookingsCountByDate.get(date);
              const isToday = date === today;
              const isSelected = date === selectedDate;
              const dayNum = Number(date.slice(8, 10));

              return (
                <div
                  key={date}
                  onClick={() => {
                    setSelectedDate(date);
                    setViewMode("day");
                  }}
                  className={`min-h-[115px] p-2 cursor-pointer transition-colors flex flex-col justify-between ${
                    !inMonth ? "bg-muted/20 text-muted-foreground/50" : "bg-card hover:bg-muted/30"
                  } ${isSelected ? "ring-2 ring-inset ring-primary" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                        isToday
                          ? "bg-primary text-primary-foreground"
                          : inMonth
                          ? "text-foreground"
                          : "text-muted-foreground/50"
                      }`}
                    >
                      {dayNum}
                    </span>
                    {meta && meta.total > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                        {meta.total}
                      </span>
                    )}
                  </div>

                  {meta && meta.items.length > 0 ? (
                    <div className="space-y-1 mt-1.5">
                      {meta.items.slice(0, 3).map((b) => {
                        const slotDisp = formatSlotInTimeZone(b.date, b.time, displayTz);
                        return (
                        <div
                          key={b.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenId(b.id);
                          }}
                          className="px-1.5 py-1 rounded bg-primary/10 hover:bg-primary/20 text-[10px] truncate flex items-center justify-between gap-1"
                        >
                          <span className="font-semibold text-foreground truncate">
                            {slotDisp.startTime} {b.fullName}
                          </span>
                          {!b.assignedStaffEmail && (
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" title="Unassigned" />
                          )}
                        </div>
                      );
                      })}
                      {meta.items.length > 3 && (
                        <p className="text-[10px] text-primary font-semibold pl-1">
                          +{meta.items.length - 3} more…
                        </p>
                      )}
                    </div>
                  ) : (
                    <div />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. ALL BOOKINGS TABLE LIST VIEW                                       */}
      {/* ===================================================================== */}
      {viewMode === "list" && (
        <>
          {filteredList.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground bg-card rounded-2xl border">
              <CalendarCheck className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No bookings found matching your filters</p>
            </div>
          ) : (
            <div className="bg-card rounded-2xl border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground border-b bg-muted/30">
                  <tr className="text-left">
                    <th className="p-3 font-medium">Candidate</th>
                    <th className="p-3 font-medium">Date &amp; Time ({tzInfo.short})</th>
                    <th className="p-3 font-medium hidden md:table-cell">Profession</th>
                    <th className="p-3 font-medium">Assigned SCCG Staff</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredList.map((b) => {
                    const slotDisp = formatSlotInTimeZone(b.date, b.time, displayTz);
                    return (
                    <tr
                      key={b.id}
                      className="border-b last:border-0 hover:bg-muted/40 cursor-pointer"
                      onClick={() => setOpenId(b.id)}
                    >
                      <td className="p-3">
                        <p className="font-semibold text-foreground">{b.fullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {b.refId} · {b.email}
                        </p>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(b.date);
                            setViewMode("day");
                          }}
                          className="font-medium hover:text-primary hover:underline text-left"
                        >
                          {slotDisp.localDate}
                        </button>
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {slotDisp.rangeWithTz}
                          {!slotDisp.isBerlin && (
                            <span className="text-[10px] opacity-75">({slotDisp.berlinTime})</span>
                          )}
                        </p>
                      </td>
                      <td className="p-3 hidden md:table-cell text-muted-foreground">{b.profession}</td>
                      <td className="p-3" onClick={(e) => e.stopPropagation()}>
                        <StaffAssignSelect
                          booking={b}
                          staffRoster={staffRoster}
                          onAssigned={(patch) => patchLocal(b.id, patch)}
                        />
                      </td>
                      <td className="p-3" onClick={(e) => e.stopPropagation()}>
                        <StatusSwitcher booking={b} onChange={(s) => patchLocal(b.id, { status: s })} />
                      </td>
                      <td className="p-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditId(b.id)}
                            title="Change appointment date & time"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border bg-background text-xs font-semibold text-primary hover:bg-primary/10 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteId(b.id)}
                            title="Delete booking"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/70 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                          <button
                            type="button"
                            className="px-2.5 py-1 rounded-lg border bg-background text-xs font-medium text-foreground hover:bg-muted transition-colors"
                            onClick={() => setOpenId(b.id)}
                          >
                            View
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {open && (
        <DetailModal
          booking={open}
          staffRoster={staffRoster}
          displayTz={displayTz}
          onClose={() => setOpenId(null)}
          onEdit={() => {
            const id = open.id;
            setOpenId(null);
            setEditId(id);
          }}
          onDelete={() => {
            const id = open.id;
            setOpenId(null);
            setDeleteId(id);
          }}
          onPatch={(p) => patchLocal(open.id, p)}
          onRegister={async () => {
            const res = await getConvertToLeadUrlAction(open);
            if ("url" in res) router.push(res.url);
            else toast.error(res.error);
          }}
        />
      )}

      {editBooking && (
        <EditBookingModal
          booking={editBooking}
          allBookings={bookings}
          staffRoster={staffRoster}
          displayTz={displayTz}
          onClose={() => setEditId(null)}
          onSaved={(updated) => {
            patchLocal(editBooking.id, updated);
            setEditId(null);
          }}
        />
      )}

      {deleteBooking && (
        <DeleteBookingModal
          booking={deleteBooking}
          displayTz={displayTz}
          onClose={() => setDeleteId(null)}
          onDeleted={() => removeLocal(deleteBooking.id)}
        />
      )}
    </div>
  );
}

function StaffAssignSelect({
  booking,
  staffRoster,
  onAssigned,
}: {
  booking: SessionBooking;
  staffRoster: BookingStaffMember[];
  onAssigned: (patch: Partial<SessionBooking>) => void;
}) {
  const [pending, start] = useTransition();
  const currentEmail = (booking.assignedStaffEmail || "").toLowerCase();

  // Include currently assigned staff in dropdown options even if not in default roster
  const options = useMemo(() => {
    const list = [...staffRoster];
    if (
      currentEmail &&
      !list.some((s) => s.email.toLowerCase() === currentEmail)
    ) {
      list.unshift({
        id: booking.assignedStaffId || currentEmail,
        name: booking.assignedStaffName || currentEmail,
        email: currentEmail,
        roleLabel: "Assigned",
      });
    }
    return list;
  }, [staffRoster, currentEmail, booking.assignedStaffId, booking.assignedStaffName]);

  return (
    <div className="relative inline-flex items-center">
      <UserCheck
        className={`w-3.5 h-3.5 absolute left-2.5 pointer-events-none ${
          currentEmail ? "text-indigo-600" : "text-rose-500"
        }`}
      />
      <select
        value={currentEmail}
        disabled={pending}
        aria-label="Assign SCCG staff or employee"
        onChange={(e) => {
          const val = e.target.value;
          const chosen = options.find((s) => s.email.toLowerCase() === val.toLowerCase());
          start(async () => {
            const patch = chosen
              ? {
                  assignedStaffId: chosen.id,
                  assignedStaffName: chosen.name,
                  assignedStaffEmail: chosen.email,
                }
              : {
                  assignedStaffId: "",
                  assignedStaffName: "",
                  assignedStaffEmail: "",
                };
            const res = await updateBookingAction({ id: booking.id, ...patch });
            if (res.ok) {
              onAssigned({
                assignedStaffId: patch.assignedStaffId || undefined,
                assignedStaffName: patch.assignedStaffName || undefined,
                assignedStaffEmail: patch.assignedStaffEmail || undefined,
              });
              toast.success(
                chosen ? `Assigned to ${chosen.name} (calendar invite sent)` : "Staff unassigned"
              );
            } else {
              toast.error(res.error);
            }
          });
        }}
        className={`pl-7 pr-6 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/30 max-w-[210px] truncate ${
          currentEmail
            ? "bg-indigo-50 text-indigo-900 border-indigo-200"
            : "bg-rose-50 text-rose-700 border-rose-200"
        }`}
      >
        <option value="">Unassigned — Assign Staff…</option>
        {options.map((s) => (
          <option key={s.email} value={s.email.toLowerCase()}>
            {s.name} {s.department ? `(${s.department})` : ""}
          </option>
        ))}
      </select>
      {pending && <Loader2 className="w-3.5 h-3.5 animate-spin ml-1.5 text-muted-foreground" />}
    </div>
  );
}

function StatusSwitcher({ booking, onChange }: { booking: SessionBooking; onChange: (s: BookingStatus) => void }) {
  const [pending, start] = useTransition();
  return (
    <div className="relative inline-flex items-center">
      <select
        value={booking.status}
        disabled={pending}
        onChange={(e) => {
          const status = e.target.value as BookingStatus;
          start(async () => {
            const res = await updateBookingAction({ id: booking.id, status });
            if (res.ok) {
              onChange(status);
              toast.success(`Marked ${status}`);
            } else toast.error(res.error);
          });
        }}
        className={`appearance-none cursor-pointer rounded-full px-3 py-1 text-xs font-semibold capitalize border focus:outline-none focus:ring-2 focus:ring-primary/30 ${STATUS_STYLE[booking.status]}`}
      >
        {BOOKING_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      {pending && <Loader2 className="w-3 h-3 animate-spin ml-1.5" />}
    </div>
  );
}

function DetailModal({
  booking,
  staffRoster,
  displayTz,
  onClose,
  onEdit,
  onDelete,
  onPatch,
  onRegister,
}: {
  booking: SessionBooking;
  staffRoster: BookingStaffMember[];
  displayTz: string;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onPatch: (p: Partial<SessionBooking>) => void;
  onRegister: () => Promise<void>;
}) {
  const [notes, setNotes] = useState(booking.adminNotes || "");
  const [meetingUrl, setMeetingUrl] = useState(booking.meetingUrl || "");
  const [customStaffName, setCustomStaffName] = useState(booking.assignedStaffName || "");
  const [customStaffEmail, setCustomStaffEmail] = useState(booking.assignedStaffEmail || "");
  const [showCustomStaff, setShowCustomStaff] = useState(false);
  const [saving, start] = useTransition();
  const [registering, setRegistering] = useState(false);

  function setStatus(status: BookingStatus) {
    start(async () => {
      const res = await updateBookingAction({ id: booking.id, status });
      if (res.ok) {
        onPatch({ status });
        toast.success(`Marked ${status}`);
      } else toast.error(res.error);
    });
  }

  function saveDetails() {
    start(async () => {
      const res = await updateBookingAction({ id: booking.id, adminNotes: notes, meetingUrl });
      if (res.ok) {
        onPatch({ adminNotes: notes, meetingUrl });
        toast.success("Saved");
      } else toast.error(res.error);
    });
  }

  function saveCustomStaff() {
    const email = customStaffEmail.trim().toLowerCase();
    const name = customStaffName.trim() || email;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      toast.error("Enter a valid staff email address");
      return;
    }
    start(async () => {
      const matched = staffRoster.find((s) => s.email.toLowerCase() === email);
      const staffId = matched?.id || email;
      const res = await updateBookingAction({
        id: booking.id,
        assignedStaffId: email ? staffId : "",
        assignedStaffName: email ? name : "",
        assignedStaffEmail: email,
      });
      if (res.ok) {
        onPatch({
          assignedStaffId: email ? staffId : undefined,
          assignedStaffName: email ? name : undefined,
          assignedStaffEmail: email || undefined,
        });
        setShowCustomStaff(false);
        toast.success(email ? `Assigned to ${name} (calendar invite sent)` : "Staff unassigned");
      } else {
        toast.error(res.error);
      }
    });
  }

  const slotDisp = formatSlotInTimeZone(booking.date, booking.time, displayTz);
  const sessionLabel = slotDisp.isBerlin
    ? `${slotDisp.localLongDate} · ${slotDisp.rangeWithTz}`
    : `${slotDisp.localLongDate} · ${slotDisp.rangeWithTz} (${slotDisp.berlinRange} Germany)`;
  const submittedDisp = formatIsoInTimeZone(booking.createdAt, 0, displayTz);

  const rows: [string, string][] = [
    ["Reference ID", booking.refId],
    ["Session", sessionLabel],
    ["WhatsApp", booking.whatsapp],
    ["Email", booking.email],
    ["Residence", booking.residence],
    ["Profession", booking.profession],
    ["Qualification", booking.qualification],
    ["Heard about us", booking.source],
    ["Reference person", booking.referencePerson || "—"],
    ["Submitted", `${submittedDisp.dateLabel}, ${submittedDisp.timeLabel}`],
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose} role="dialog" aria-modal="true">
      <div className="bg-card rounded-2xl border shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="h-1.5" style={{ background: "linear-gradient(90deg,#111827 0%,#0F4C81 33%,#DC2626 66%,#F59E0B 100%)" }} />
        <div className="p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-foreground">{booking.fullName}</h3>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[booking.status]}`}>
                  {booking.status}
                </span>
                {booking.assignedStaffName ? (
                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-indigo-100 text-indigo-800">
                    <UserCheck className="w-3.5 h-3.5" /> Assigned: {booking.assignedStaffName}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-rose-100 text-rose-700">
                    <AlertCircle className="w-3.5 h-3.5" /> Unassigned
                  </span>
                )}
              </div>
            </div>
            <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-muted">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Assign SCCG Staff / Employee Section */}
          <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-primary" />
                  Assign SCCG Staff / Employee to Host Session
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Assigning a team member automatically emails them a calendar invite and Teams session details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCustomStaffName(booking.assignedStaffName || "");
                  setCustomStaffEmail(booking.assignedStaffEmail || "");
                  setShowCustomStaff((v) => !v);
                }}
                className="text-xs text-primary font-semibold hover:underline"
              >
                {showCustomStaff ? "Use staff dropdown" : "Enter custom staff email"}
              </button>
            </div>

            {!showCustomStaff ? (
              <div className="flex items-center gap-2 flex-wrap">
                <StaffAssignSelect
                  booking={booking}
                  staffRoster={staffRoster}
                  onAssigned={(patch) => {
                    onPatch(patch);
                    setCustomStaffName(patch.assignedStaffName || "");
                    setCustomStaffEmail(patch.assignedStaffEmail || "");
                  }}
                />
                {booking.assignedStaffEmail && (
                  <span className="text-xs text-muted-foreground">
                    ({booking.assignedStaffEmail})
                  </span>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                <input
                  value={customStaffName}
                  onChange={(e) => setCustomStaffName(e.target.value)}
                  placeholder="Staff full name"
                  className="px-3 py-1.5 text-xs rounded-xl border bg-background"
                />
                <input
                  value={customStaffEmail}
                  onChange={(e) => setCustomStaffEmail(e.target.value)}
                  placeholder="staff@mysccg.de"
                  type="email"
                  className="px-3 py-1.5 text-xs rounded-xl border bg-background"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={saveCustomStaff}
                  className="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 disabled:opacity-50"
                >
                  Assign
                </button>
              </div>
            )}
          </div>

          <dl className="divide-y text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="py-2 grid grid-cols-[130px_1fr] gap-3">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium break-words">{v}</dd>
              </div>
            ))}
            <div className="py-2 grid grid-cols-[130px_1fr] gap-3">
              <dt className="text-muted-foreground">Reason</dt>
              <dd className="whitespace-pre-wrap break-words">{booking.reason}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-primary/30 bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20"
            >
              <Pencil className="w-3.5 h-3.5" /> Edit Date &amp; Time
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Booking
            </button>
            <a href={waLink(booking.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium hover:bg-muted">
              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
            </a>
            <a href={`mailto:${booking.email}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium hover:bg-muted">
              <Mail className="w-3.5 h-3.5" /> Email
            </a>
            {booking.meetingUrl && (
              <a
                href={booking.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
              >
                <Video className="w-3.5 h-3.5" /> Join Teams Meeting
              </a>
            )}
            <button
              onClick={async () => {
                setRegistering(true);
                await onRegister();
                setRegistering(false);
              }}
              disabled={registering}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90"
            >
              {registering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />} Register candidate
            </button>
          </div>

          <div>
            <p className="text-xs font-semibold text-muted-foreground mb-2">Update status</p>
            <div className="flex flex-wrap gap-2">
              {BOOKING_STATUSES.filter((s) => s !== booking.status).map((s) => (
                <button
                  key={s}
                  disabled={saving}
                  onClick={() => setStatus(s)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold capitalize hover:opacity-80 disabled:opacity-50 ${STATUS_STYLE[s]}`}
                >
                  {s === "cancelled" ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />} {s}
                </button>
              ))}
            </div>
            {booking.status !== "cancelled" && (
              <p className="text-[11px] text-muted-foreground mt-1.5">Cancelling frees the slot for new bookings.</p>
            )}
          </div>

          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">Microsoft Teams link (shown in calendar invites)</span>
              <input
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://teams.microsoft.com/l/meetup-join/…"
                className="mt-1 w-full px-3 py-2 text-sm rounded-xl border bg-background"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">Internal advisory notes (private)</span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
                maxLength={4000}
                className="mt-1 w-full px-3 py-2 text-sm rounded-xl border bg-background resize-y"
              />
            </label>
            <button
              onClick={saveDetails}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save notes &amp; link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EditBookingModal({
  booking,
  allBookings,
  staffRoster,
  displayTz,
  onClose,
  onSaved,
}: {
  booking: SessionBooking;
  allBookings: SessionBooking[];
  staffRoster: BookingStaffMember[];
  displayTz: string;
  onClose: () => void;
  onSaved: (updated: Partial<SessionBooking>) => void;
}) {
  const [date, setDate] = useState(booking.date);
  const [time, setTime] = useState(booking.time);
  const [status, setStatus] = useState<BookingStatus>(booking.status);
  const [staffEmail, setStaffEmail] = useState((booking.assignedStaffEmail || "").toLowerCase());
  const [notes, setNotes] = useState(booking.adminNotes || "");
  const [saving, start] = useTransition();

  const tzInfo = useMemo(() => getTimeZoneInfo(displayTz), [displayTz]);

  // Slots occupied by OTHER active bookings on the selected date
  const occupiedSlotsOnDate = useMemo(() => {
    const map = new Map<string, SessionBooking>();
    for (const b of allBookings) {
      if (b.id === booking.id) continue;
      if (b.status === "cancelled") continue;
      if (b.date === date) {
        map.set(b.time, b);
      }
    }
    return map;
  }, [allBookings, booking.id, date]);

  const staffOptions = useMemo(() => {
    const list = [...staffRoster];
    const currentEmail = (booking.assignedStaffEmail || "").toLowerCase();
    if (currentEmail && !list.some((s) => s.email.toLowerCase() === currentEmail)) {
      list.unshift({
        id: booking.assignedStaffId || currentEmail,
        name: booking.assignedStaffName || currentEmail,
        email: currentEmail,
        roleLabel: "Assigned",
      });
    }
    return list;
  }, [staffRoster, booking.assignedStaffEmail, booking.assignedStaffId, booking.assignedStaffName]);

  const currentDual = formatDualBookingSlot(booking.date, booking.time, booking);
  const newDual = formatDualBookingSlot(date, time, booking);
  const isRescheduled = date !== booking.date || time !== booking.time;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      toast.error("Please select a valid appointment date");
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(time)) {
      toast.error("Please select a valid appointment time");
      return;
    }
    const holder = occupiedSlotsOnDate.get(time);
    if (holder && status !== "cancelled") {
      toast.error(`Slot ${time} on ${date} is already booked by ${holder.fullName}`);
      return;
    }

    const chosenStaff = staffOptions.find((s) => s.email.toLowerCase() === staffEmail.toLowerCase());
    const staffPatch =
      staffEmail === (booking.assignedStaffEmail || "").toLowerCase()
        ? {}
        : chosenStaff
        ? {
            assignedStaffId: chosenStaff.id,
            assignedStaffName: chosenStaff.name,
            assignedStaffEmail: chosenStaff.email,
          }
        : {
            assignedStaffId: "",
            assignedStaffName: "",
            assignedStaffEmail: "",
          };

    start(async () => {
      const res = await updateBookingAction({
        id: booking.id,
        date,
        time,
        status,
        adminNotes: notes,
        ...staffPatch,
      });
      if (res.ok) {
        onSaved({
          date,
          time,
          status,
          adminNotes: notes,
          ...(res.booking?.meetingUrl ? { meetingUrl: res.booking.meetingUrl } : {}),
          ...(staffEmail !== (booking.assignedStaffEmail || "").toLowerCase()
            ? {
                assignedStaffId: chosenStaff?.id || undefined,
                assignedStaffName: chosenStaff?.name || undefined,
                assignedStaffEmail: chosenStaff?.email || undefined,
              }
            : {}),
        });
        toast.success(
          isRescheduled
            ? "Appointment rescheduled — updated details sent to client & assigned staff"
            : "Booking updated"
        );
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-card rounded-2xl border shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="h-1.5"
          style={{ background: "linear-gradient(90deg,#111827 0%,#0F4C81 33%,#DC2626 66%,#F59E0B 100%)" }}
        />
        <form onSubmit={handleSave} className="p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Pencil className="w-4 h-4 text-primary" />
                Edit Appointment Date &amp; Time
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {booking.fullName} ({booking.refId}) · {booking.email}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-muted">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Current vs New Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border bg-muted/30 p-3">
              <p className="font-semibold text-muted-foreground uppercase text-[10px]">Current Appointment</p>
              <p className="font-bold text-foreground mt-1">{formatLongDate(booking.date)}</p>
              <p className="text-muted-foreground mt-0.5">{currentDual.localLine}</p>
              <p className="text-[11px] text-muted-foreground/80">{currentDual.berlinLine}</p>
            </div>
            <div
              className={`rounded-xl border p-3 ${
                isRescheduled ? "bg-emerald-50/70 border-emerald-200" : "bg-muted/20"
              }`}
            >
              <p
                className={`font-semibold uppercase text-[10px] ${
                  isRescheduled ? "text-emerald-800" : "text-muted-foreground"
                }`}
              >
                {isRescheduled ? "New Appointment (Will Notify Client & Staff)" : "Selected Appointment"}
              </p>
              <p className="font-bold text-foreground mt-1">{formatLongDate(date)}</p>
              <p className="text-foreground font-medium mt-0.5">{newDual.localLine}</p>
              <p className="text-[11px] text-muted-foreground">{newDual.berlinLine}</p>
            </div>
          </div>

          {/* Date Picker */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-foreground">Appointment Date</span>
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm rounded-xl border bg-background"
              />
              {!isWorkingDay(date) && (
                <span className="block text-[11px] text-amber-600 mt-1">
                  Note: Selected date falls on a weekend.
                </span>
              )}
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-foreground">Custom Time (German CET/CEST HH:mm)</span>
              <input
                type="time"
                value={time}
                onChange={(e) => e.target.value && setTime(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 text-sm rounded-xl border bg-background font-mono"
              />
              <span className="block text-[11px] text-muted-foreground mt-1">
                Or click one of the standard 30-min slots below ({tzInfo.short})
              </span>
            </label>
          </div>

          {/* Standard Slot Picker Grid */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-foreground">
              Select Time Slot (shown in {tzInfo.full})
            </p>
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {SLOT_GROUPS.map((group) => (
                <div key={group.id} className="rounded-xl border p-3 bg-muted/15">
                  <p className="text-[11px] font-bold text-muted-foreground mb-2">
                    {group.label} · {formatSlotGroupRange(date, group, displayTz)}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {group.slots.map((slotTime) => {
                      const slotDisp = formatSlotInTimeZone(date, slotTime, displayTz);
                      const holder = occupiedSlotsOnDate.get(slotTime);
                      const isSelected = time === slotTime;
                      return (
                        <button
                          key={slotTime}
                          type="button"
                          disabled={Boolean(holder)}
                          onClick={() => setTime(slotTime)}
                          title={holder ? `Booked by ${holder.fullName}` : `${slotDisp.rangeWithTz} (${slotDisp.berlinRange})`}
                          className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary shadow-sm"
                              : holder
                              ? "bg-muted/50 text-muted-foreground/50 border-dashed cursor-not-allowed"
                              : "bg-background hover:border-primary/50 hover:bg-primary/5"
                          }`}
                        >
                          <div className="text-xs font-bold font-mono flex items-center justify-between">
                            <span>{slotDisp.startTime}</span>
                            <span className="text-[10px] font-normal opacity-80">{slotDisp.tzShort}</span>
                          </div>
                          {!slotDisp.isBerlin && (
                            <p
                              className={`text-[10px] mt-0.5 ${
                                isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                              }`}
                            >
                              DE: {slotTime}
                            </p>
                          )}
                          {holder && (
                            <p className="text-[9px] text-rose-600 truncate mt-0.5 font-medium">
                              Booked ({holder.fullName})
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Assigned Staff & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-foreground">Assigned SCCG Staff / Advisor</span>
              <select
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs font-medium rounded-xl border bg-background"
              >
                <option value="">Unassigned</option>
                {staffOptions.map((s) => (
                  <option key={s.email} value={s.email.toLowerCase()}>
                    {s.name} ({s.email})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-foreground">Booking Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as BookingStatus)}
                className="mt-1 w-full px-3 py-2 text-xs font-semibold capitalize rounded-xl border bg-background"
              >
                {BOOKING_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-semibold text-foreground">Internal Advisory Notes (optional)</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={4000}
              className="mt-1 w-full px-3 py-2 text-xs rounded-xl border bg-background resize-y"
            />
          </label>

          <div className="rounded-xl bg-blue-50/80 border border-blue-200 px-3.5 py-2.5 text-xs text-blue-900">
            Saving a new date or time automatically emails an updated calendar invitation (in both Local/Bangladesh Time and German Time) to <strong>{booking.fullName}</strong> ({booking.email}), the assigned SCCG advisor, and the SCCG booking team.
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {isRescheduled ? "Save & Notify Client + Team" : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DeleteBookingModal({
  booking,
  displayTz,
  onClose,
  onDeleted,
}: {
  booking: SessionBooking;
  displayTz: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [notifyClient, setNotifyClient] = useState(booking.status !== "cancelled");
  const [deleting, start] = useTransition();
  const slotDisp = formatSlotInTimeZone(booking.date, booking.time, displayTz);

  function handleConfirmDelete() {
    start(async () => {
      const res = await deleteBookingAction(booking.id, notifyClient);
      if (res.ok) {
        onDeleted();
        toast.success(
          notifyClient
            ? `Booking ${booking.refId} deleted and cancellation notice sent`
            : `Booking ${booking.refId} deleted`
        );
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-card rounded-2xl border shadow-xl w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 bg-rose-600" />
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Delete Booking?</h3>
                <p className="text-xs text-muted-foreground">{booking.refId}</p>
              </div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-muted">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="rounded-xl border bg-muted/30 p-3 text-xs space-y-1">
            <p className="font-bold text-foreground">{booking.fullName}</p>
            <p className="text-muted-foreground">{booking.email} · {booking.whatsapp}</p>
            <p className="text-foreground font-medium pt-1">
              {slotDisp.localLongDate} · {slotDisp.rangeWithTz}
            </p>
            {!slotDisp.isBerlin && (
              <p className="text-[11px] text-muted-foreground">German Time: {slotDisp.berlinRange}</p>
            )}
          </div>

          {booking.status !== "cancelled" && (
            <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notifyClient}
                onChange={(e) => setNotifyClient(e.target.checked)}
                className="mt-0.5 rounded border-gray-300"
              />
              <span className="text-muted-foreground">
                Send cancellation email &amp; calendar removal to <strong>{booking.fullName}</strong> and assigned staff before deleting.
              </span>
            </label>
          )}

          <p className="text-xs text-rose-700">
            This will permanently remove the booking record and free the time slot.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t">
            <button
              type="button"
              onClick={onClose}
              disabled={deleting}
              className="px-4 py-2 rounded-xl border text-xs font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60"
            >
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Delete Permanently
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
