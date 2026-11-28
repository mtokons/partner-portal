"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Printer,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import {
  ALL_SLOTS,
  BOOKING_TZ,
  COUNTRY_CODES,
  COUNTRY_TIMEZONES,
  HEARD_FROM,
  MAX_ADVANCE_DAYS,
  POPULAR_CITIES,
  PROFESSIONS,
  QUALIFICATIONS,
  REASON_SUGGESTIONS,
  SLOT_GROUPS,
  addDays,
  berlinToday,
  detectBrowserTimeZone,
  formatLongDate,
  formatSlotGroupRange,
  formatSlotInTimeZone,
  formatWorkingHoursSummary,
  getTimeZoneInfo,
  googleCalendarUrl,
  inferCountryFromTimeZone,
  isSlotBookable,
  isWorkingDay,
  validateBookingInput,
  weekdayOf,
  whatsappUrl,
  type SessionBooking,
} from "@/lib/session-booking-shared";

const BLUE = "#0F4C81";
const STEPS = ["Date & Time", "Your Details", "Background", "Your Goal"];
const STEP_FIELDS: Record<number, string[]> = {
  1: ["slot"],
  2: ["fullName", "whatsapp", "email", "residence"],
  3: ["profession", "qualification", "source"],
  4: ["reason"],
};

interface FormState {
  date: string;
  time: string;
  fullName: string;
  dial: string;
  phone: string;
  email: string;
  residence: string;
  profession: string;
  qualification: string;
  reason: string;
  source: string;
  referencePerson: string;
}

const EMPTY: FormState = {
  date: "",
  time: "",
  fullName: "",
  dial: "+880",
  phone: "",
  email: "",
  residence: "",
  profession: "",
  qualification: "",
  reason: "",
  source: "",
  referencePerson: "",
};

const inputCls =
  "w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30 focus:border-[#0F4C81]";

function toPayload(f: FormState) {
  return {
    date: f.date,
    time: f.time,
    fullName: f.fullName,
    whatsapp: f.dial + f.phone.replace(/\D/g, "").replace(/^0+/, ""),
    email: f.email,
    residence: f.residence,
    profession: f.profession,
    qualification: f.qualification,
    reason: f.reason,
    source: f.source,
    referencePerson: f.referencePerson,
  };
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-slate-800 mb-1.5">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
      {error && <span className="block text-xs text-red-600 mt-1">{error}</span>}
    </label>
  );
}

function TiltCard({ userTz }: { userTz: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [clock, setClock] = useState("");
  const tzInfo = useMemo(() => getTimeZoneInfo(userTz), [userTz]);
  const workingHours = useMemo(() => formatWorkingHoursSummary(berlinToday(), userTz), [userTz]);

  useEffect(() => {
    const tick = () =>
      setClock(new Date().toLocaleTimeString("en-GB", { timeZone: tzInfo.tz, hour: "2-digit", minute: "2-digit" }));
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [tzInfo.tz]);

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg) scale(1.02)`;
  }
  function onLeave() {
    if (ref.current) ref.current.style.transform = "perspective(900px) rotateY(0) rotateX(0) scale(1)";
  }

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      className="sccg-tilt relative rounded-3xl bg-white border border-slate-200/90 shadow-xl shadow-slate-900/10 overflow-hidden"
    >
      <div className="sccg-tricolor h-1.5" />
      <div className="p-6" style={{ transform: "translateZ(30px)" }}>
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl flex items-center justify-center text-white" style={{ background: BLUE }}>
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Advisory Hub</p>
            <p className="text-lg font-bold text-slate-900">Hamburg, Germany</p>
          </div>
          <span className="ml-auto text-xl">{tzInfo.flag}</span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3">
            <p className="text-[11px] text-slate-500">Your time ({tzInfo.short})</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">{clock || "--:--"}</p>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3">
            <p className="text-[11px] text-slate-500">Session</p>
            <p className="text-2xl font-bold text-slate-900">30 min</p>
          </div>
        </div>
        <ul className="mt-5 space-y-2 text-sm text-slate-700">
          <li className="flex items-center gap-2"><Video className="w-4 h-4" style={{ color: BLUE }} /> 1-on-1 via Microsoft Teams</li>
          <li className="flex items-center gap-2"><Clock className="w-4 h-4" style={{ color: BLUE }} /> Mon–Fri, {workingHours}</li>
          <li className="flex items-center gap-2"><Users className="w-4 h-4" style={{ color: BLUE }} /> Study, Ausbildung &amp; career mentors</li>
        </ul>
      </div>
    </div>
  );
}

export function BookingWizard({ sccgWhatsapp }: { sccgWhatsapp: string }) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [booked, setBooked] = useState<Record<string, string[]>>({});
  const [slotsError, setSlotsError] = useState(false);
  const [today, setToday] = useState("");
  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SessionBooking | null>(null);
  const [country, setCountry] = useState("Bangladesh");
  const [userTz, setUserTz] = useState<string>(BOOKING_TZ);

  const tzInfo = useMemo(() => getTimeZoneInfo(userTz), [userTz]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    const alias = k === "phone" ? "whatsapp" : k === "date" || k === "time" ? "slot" : k;
    setErrors((e) => {
      if (!e[alias]) return e;
      const rest = { ...e };
      delete rest[alias];
      return rest;
    });
  };

  const loadSlots = useCallback(async () => {
    try {
      const res = await fetch("/api/book", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { booked: Record<string, string[]> };
      setBooked(data.booked || {});
      setSlotsError(false);
    } catch {
      setSlotsError(true);
    }
  }, []);

  useEffect(() => {
    const t = berlinToday();
    setToday(t);
    const [y, m] = t.split("-").map(Number);
    setMonth({ y, m });
    void loadSlots();

    const detectedTz = detectBrowserTimeZone();
    setUserTz(detectedTz);
    const inferredCountry = inferCountryFromTimeZone(detectedTz);
    if (inferredCountry) {
      setCountry(inferredCountry);
      const c = COUNTRY_CODES.find((x) => x.name === inferredCountry);
      if (c) {
        setForm((prev) => (prev.phone ? prev : { ...prev, dial: c.code }));
      }
    } else {
      // Fallback: check /api/geo if browser timezone didn't map to a listed country
      fetch("/api/geo", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((geo: { country?: string } | null) => {
          if (!geo?.country) return;
          const match = COUNTRY_CODES.find((c) => c.name.toLowerCase() === geo.country?.toLowerCase());
          if (match) {
            setCountry(match.name);
            if (COUNTRY_TIMEZONES[match.name]) setUserTz(COUNTRY_TIMEZONES[match.name]);
            setForm((prev) => (prev.phone ? prev : { ...prev, dial: match.code }));
          }
        })
        .catch(() => {});
    }
  }, [loadSlots]);

  useEffect(() => {
    if (step !== 1 || result) return;
    const id = setInterval(() => void loadSlots(), 30_000);
    return () => clearInterval(id);
  }, [step, result, loadSlots]);

  // Details from a just-placed marketplace order, so the first consultation needs no retyping.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("sccg_first_session_prefill");
      if (!raw) return;
      sessionStorage.removeItem("sccg_first_session_prefill");
      const p = JSON.parse(raw) as Record<string, string>;
      const compact = String(p.phone || "").replace(/[\s().-]/g, "");
      let dial = "";
      let phone = compact.replace(/\D/g, "");
      if (compact.startsWith("+")) {
        const match = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length).find((c) => compact.startsWith(c.code));
        if (match) {
          dial = match.code;
          phone = compact.slice(match.code.length).replace(/\D/g, "");
        }
      } else {
        dial = COUNTRY_CODES.find((c) => c.name.toLowerCase() === String(p.residence || "").toLowerCase())?.code || "";
      }
      setForm((f) => ({
        ...f,
        fullName: String(p.fullName || f.fullName).slice(0, 100),
        email: String(p.email || f.email).slice(0, 120),
        residence: String(p.residence || f.residence).slice(0, 100),
        reason: String(p.reason || f.reason).slice(0, 1000),
        ...(dial ? { dial } : {}),
        ...(phone ? { phone } : {}),
      }));
    } catch { /* ignore malformed prefill */ }
  }, []);

  const maxDate = today ? addDays(today, MAX_ADVANCE_DAYS) : "";

  const openSlots = useCallback(
    (date: string) => ALL_SLOTS.filter((t) => isSlotBookable(date, t) && !booked[date]?.includes(t)).length,
    [booked]
  );

  const calendarCells = useMemo(() => {
    if (!month) return [];
    const first = `${month.y}-${String(month.m).padStart(2, "0")}-01`;
    const lead = (weekdayOf(first) + 6) % 7;
    const days = new Date(Date.UTC(month.y, month.m, 0)).getUTCDate();
    const cells: (string | null)[] = Array(lead).fill(null);
    for (let d = 1; d <= days; d++) cells.push(`${month.y}-${String(month.m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    return cells;
  }, [month]);

  function shiftMonth(delta: number) {
    setMonth((cur) => {
      if (!cur) return cur;
      const d = new Date(Date.UTC(cur.y, cur.m - 1 + delta, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1 };
    });
  }

  const [curY, curM] = today ? today.split("-").map(Number) : [0, 0];
  const canPrev = !!month && (month.y > curY || (month.y === curY && month.m > curM));
  const canNext = !!month && !!maxDate && new Date(Date.UTC(month.y, month.m, 1)).toISOString().slice(0, 10) <= maxDate;

  function validateStep(s: number): boolean {
    const parsed = validateBookingInput(toPayload(form));
    const own = STEP_FIELDS[s];
    const stepErrors = parsed.ok ? {} : Object.fromEntries(Object.entries(parsed.errors).filter(([k]) => own.includes(k)));
    setErrors((prev) => ({ ...Object.fromEntries(Object.entries(prev).filter(([k]) => !own.includes(k))), ...stepErrors }));
    return Object.keys(stepErrors).length === 0;
  }

  function next() {
    setBanner(null);
    if (validateStep(step)) setStep((s) => s + 1);
  }

  async function submit() {
    setBanner(null);
    if (!validateStep(4)) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toPayload(form)),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201) {
        setResult(data.booking as SessionBooking);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (res.status === 409) {
        setBanner(data.error || "That slot was just taken. Please choose another one.");
        set("time", "");
        setStep(1);
        void loadSlots();
      } else if (res.status === 400 && data.errors) {
        setErrors(data.errors);
        const firstStep = [1, 2, 3, 4].find((s) => STEP_FIELDS[s].some((k) => data.errors[k])) ?? 1;
        setStep(firstStep);
        if (data.errors.slot) void loadSlots();
      } else {
        setBanner(data.error || "Something went wrong. Please try again.");
      }
    } catch {
      setBanner("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setForm({ ...EMPTY, dial: form.dial });
    setErrors({});
    setBanner(null);
    setResult(null);
    setStep(1);
    void loadSlots();
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Header */}
      <header className="sccg-glass sccg-no-print sticky top-0 z-40 border-b border-slate-200/90">
        <div className="sccg-tricolor h-1" />
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-3">
          <Image src="/assets/sccg-logo.png" alt="SCCG" width={36} height={36} className="rounded-lg" />
          <div className="leading-tight">
            <p className="font-bold text-slate-900">SCCG Session Booking</p>
            <p className="text-[11px] text-slate-500 hidden sm:block">Study &amp; Career Coach Germany</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <select
              aria-label="Your country and local timezone"
              value={country}
              onChange={(e) => {
                const nextCountry = e.target.value;
                setCountry(nextCountry);
                if (COUNTRY_TIMEZONES[nextCountry]) {
                  setUserTz(COUNTRY_TIMEZONES[nextCountry]);
                }
                const c = COUNTRY_CODES.find((x) => x.name === nextCountry);
                if (c && !form.phone) set("dial", c.code);
              }}
              className="h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]/30"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.name} value={c.name}>{c.flag} {c.name}</option>
              ))}
            </select>
            <span className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-slate-900 text-white text-xs font-semibold" title={tzInfo.full}>
              <Clock className="w-3.5 h-3.5" /> {tzInfo.short}
            </span>
          </div>
        </div>
      </header>

      {/* Hero */}
      {!result && (
        <section className="sccg-no-print max-w-6xl mx-auto px-4 pt-10 pb-6 grid lg:grid-cols-[1.2fr_1fr] gap-8 items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white border border-slate-200/90 px-3 py-1 text-xs font-semibold" style={{ color: BLUE }}>
              <CalendarCheck className="w-3.5 h-3.5" /> Free 1-on-1 session
            </span>
            <h1 className="mt-4 text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900">
              Direct Access to German Study &amp; Career Mentorship
            </h1>
            <p className="mt-4 text-slate-600 max-w-xl">
              Pick a time that suits you, tell us about your goals, and meet an SCCG advisor from Hamburg on Microsoft Teams. Booking takes under two minutes.
            </p>
            <a
              href="#book"
              className="mt-6 inline-flex items-center gap-2 h-11 px-5 rounded-xl text-white text-sm font-semibold shadow-lg shadow-[#0F4C81]/25 hover:bg-[#0C3E6B] transition-colors"
              style={{ background: BLUE }}
            >
              Book my session <ArrowRight className="w-4 h-4" />
            </a>
          </div>
          <TiltCard userTz={userTz} />
        </section>
      )}

      {/* Wizard */}
      <main id="book" className="max-w-3xl mx-auto px-4 py-8 scroll-mt-24">
        {result ? (
          <Confirmation booking={result} sccgWhatsapp={sccgWhatsapp} userTz={userTz} onNew={reset} />
        ) : (
          <div className="relative bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
            <div className="sccg-tricolor h-1.5" />
            <div className="p-5 sm:p-8">
              {/* Progress */}
              <ol className="flex items-center gap-2 mb-8" aria-label="Progress">
                {STEPS.map((label, i) => {
                  const n = i + 1;
                  const done = step > n;
                  const active = step === n;
                  return (
                    <li key={label} className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-7 h-7 shrink-0 rounded-full text-xs font-bold flex items-center justify-center border ${
                            done || active ? "text-white border-transparent" : "bg-white text-slate-400 border-slate-200"
                          }`}
                          style={done || active ? { background: BLUE } : undefined}
                        >
                          {done ? <CheckCircle2 className="w-4 h-4" /> : n}
                        </span>
                        <span className={`hidden sm:block text-xs font-semibold truncate ${active ? "text-slate-900" : "text-slate-400"}`}>{label}</span>
                      </div>
                      <div className="mt-2 h-1 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full rounded-full transition-all" style={{ width: done ? "100%" : active ? "50%" : "0%", background: BLUE }} />
                      </div>
                    </li>
                  );
                })}
              </ol>

              {banner && (
                <div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> <span>{banner}</span>
                </div>
              )}

              {/* Step 1 */}
              {step === 1 && (
                <div className="sccg-fade-up">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xl font-bold">Select date &amp; time</h2>
                      <p className="text-sm text-slate-500 mt-1">
                        Times shown in your local time: <strong className="text-slate-700">{tzInfo.full}</strong>. Sessions run Monday – Friday.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0F4C81]/10 px-3 py-1 text-xs font-semibold" style={{ color: BLUE }}>
                      <Clock className="w-3.5 h-3.5" /> {tzInfo.flag} {tzInfo.short}
                    </span>
                  </div>
                  {slotsError && (
                    <p className="mt-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Could not refresh live availability. Slots are re-checked when you confirm.
                    </p>
                  )}

                  <div className="mt-5 grid md:grid-cols-[1fr_1fr] gap-6">
                    {/* Calendar */}
                    <div className="rounded-2xl border border-slate-200/90 p-4">
                      <div className="flex items-center justify-between mb-3">
                        <button type="button" onClick={() => shiftMonth(-1)} disabled={!canPrev} aria-label="Previous month" className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center disabled:opacity-30 hover:bg-slate-50">
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <p className="font-semibold text-sm">
                          {month ? new Date(Date.UTC(month.y, month.m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : ""}
                        </p>
                        <button type="button" onClick={() => shiftMonth(1)} disabled={!canNext} aria-label="Next month" className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center disabled:opacity-30 hover:bg-slate-50">
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-slate-400 mb-1">
                        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {calendarCells.map((d, i) => {
                          if (!d) return <div key={`b${i}`} />;
                          const inRange = !!today && d >= today && d <= maxDate;
                          const selectable = inRange && isWorkingDay(d) && openSlots(d) > 0;
                          const selected = form.date === d;
                          const isToday = d === today;
                          return (
                            <button
                              key={d}
                              type="button"
                              disabled={!selectable}
                              onClick={() => {
                                set("date", d);
                                set("time", "");
                              }}
                              aria-pressed={selected}
                              title={!selectable && inRange && isWorkingDay(d) ? "Fully booked" : undefined}
                              className={`h-10 rounded-lg text-sm font-medium transition-colors ${
                                selected
                                  ? "text-white"
                                  : selectable
                                  ? "text-slate-800 hover:bg-[#0F4C81]/10"
                                  : "text-slate-300 cursor-not-allowed"
                              } ${isToday && !selected ? "ring-2 ring-[#F59E0B]" : ""}`}
                              style={selected ? { background: BLUE } : undefined}
                            >
                              {Number(d.slice(8))}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Slots */}
                    <div>
                      {form.date ? (
                        <div className="space-y-4">
                          <p className="text-sm font-semibold">{formatLongDate(form.date)}</p>
                          {SLOT_GROUPS.map((g) => (
                            <div key={g.id}>
                              <p className="text-xs font-semibold text-slate-500 mb-1.5">
                                {g.label} · {formatSlotGroupRange(form.date, g, userTz)}
                              </p>
                              <div className="grid grid-cols-2 gap-2">
                                {g.slots.map((t) => {
                                  const taken = booked[form.date]?.includes(t);
                                  const closed = !isSlotBookable(form.date, t);
                                  const selected = form.time === t;
                                  const slotDisplay = formatSlotInTimeZone(form.date, t, userTz);
                                  return (
                                    <button
                                      key={t}
                                      type="button"
                                      disabled={taken || closed}
                                      onClick={() => set("time", t)}
                                      aria-pressed={selected}
                                      title={slotDisplay.isBerlin ? `${slotDisplay.rangeWithTz}` : `${slotDisplay.rangeWithTz} (${slotDisplay.berlinRange})`}
                                      className={`min-h-11 py-1.5 px-2 rounded-lg text-sm font-semibold border flex flex-col items-center justify-center transition-colors ${
                                        selected
                                          ? "text-white border-transparent"
                                          : taken
                                          ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                                          : closed
                                          ? "bg-white text-slate-300 border-slate-100 cursor-not-allowed"
                                          : "bg-white text-slate-800 border-slate-200 hover:border-[#0F4C81]"
                                      }`}
                                      style={selected ? { background: BLUE } : undefined}
                                    >
                                      <span className="flex items-center gap-1.5 leading-tight">
                                        {taken && <Lock className="w-3.5 h-3.5" />}
                                        <span>{slotDisplay.startTime}</span>
                                        {slotDisplay.dayOffset > 0 && (
                                          <span className={`text-[10px] font-bold px-1 rounded ${selected ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800"}`}>
                                            +{slotDisplay.dayOffset}d
                                          </span>
                                        )}
                                        {taken && <span className="text-[10px] font-medium">Booked</span>}
                                      </span>
                                      {!slotDisplay.isBerlin && !taken && (
                                        <span className={`text-[10px] font-normal leading-tight mt-0.5 ${selected ? "text-white/80" : closed ? "text-slate-300" : "text-slate-400"}`}>
                                          {slotDisplay.tzShort} · {slotDisplay.berlinTime}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="h-full min-h-40 rounded-2xl border border-dashed border-slate-200 flex items-center justify-center text-sm text-slate-400 text-center p-6">
                          Choose a date to see available time slots
                        </div>
                      )}
                    </div>
                  </div>
                  {errors.slot && <p className="text-xs text-red-600 mt-3">{errors.slot}</p>}
                  {form.date && form.time && (() => {
                    const sel = formatSlotInTimeZone(form.date, form.time, userTz);
                    return (
                      <p className="mt-4 text-sm rounded-xl bg-[#0F4C81]/5 border border-[#0F4C81]/15 px-3 py-2" style={{ color: BLUE }}>
                        Selected: <strong>{sel.localLongDate}</strong> at <strong>{sel.rangeWithTz}</strong>
                        {!sel.isBerlin && <span className="text-xs opacity-80"> ({sel.berlinRange} Germany)</span>}
                      </p>
                    );
                  })()}
                </div>
              )}

              {/* Step 2 */}
              {step === 2 && (
                <div className="sccg-fade-up space-y-4">
                  <h2 className="text-xl font-bold">Your details</h2>
                  <Field label="Full name" error={errors.fullName} hint="Must match your passport / certificates.">
                    <input className={inputCls} value={form.fullName} onChange={(e) => set("fullName", e.target.value)} autoComplete="name" placeholder="e.g. Md. Rahim Uddin" />
                  </Field>
                  <Field label="WhatsApp number" error={errors.whatsapp}>
                    <div className="flex gap-2">
                      <select aria-label="Country code" className={`${inputCls} !w-32 shrink-0`} value={form.dial} onChange={(e) => set("dial", e.target.value)}>
                        {COUNTRY_CODES.map((c) => <option key={c.name} value={c.code}>{c.flag} {c.code}</option>)}
                      </select>
                      <input className={inputCls} inputMode="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel-national" placeholder="1712 345678" />
                    </div>
                  </Field>
                  <Field label="Email address" error={errors.email}>
                    <input className={inputCls} type="email" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" placeholder="you@example.com" />
                  </Field>
                  <Field label="Residence (city & country)" error={errors.residence}>
                    <input className={inputCls} value={form.residence} onChange={(e) => set("residence", e.target.value)} placeholder="e.g. Dhaka, Bangladesh" />
                  </Field>
                  <div className="flex flex-wrap gap-2 -mt-1">
                    {POPULAR_CITIES.map((c) => (
                      <button key={c} type="button" onClick={() => set("residence", c)} className="px-3 py-1 rounded-full border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-[#0F4C81] hover:text-[#0F4C81]">
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 3 */}
              {step === 3 && (
                <div className="sccg-fade-up space-y-4">
                  <h2 className="text-xl font-bold">Your background</h2>
                  <Field label="Profession" error={errors.profession}>
                    <select className={inputCls} value={form.profession} onChange={(e) => set("profession", e.target.value)}>
                      <option value="">Select profession…</option>
                      {PROFESSIONS.map((p) => <option key={p}>{p}</option>)}
                    </select>
                  </Field>
                  <Field label="Educational qualification" error={errors.qualification}>
                    <select className={inputCls} value={form.qualification} onChange={(e) => set("qualification", e.target.value)}>
                      <option value="">Select qualification…</option>
                      {QUALIFICATIONS.map((p) => <option key={p}>{p}</option>)}
                    </select>
                  </Field>
                  <Field label="How did you hear about us?" error={errors.source}>
                    <select className={inputCls} value={form.source} onChange={(e) => set("source", e.target.value)}>
                      <option value="">Select…</option>
                      {HEARD_FROM.map((p) => <option key={p}>{p}</option>)}
                    </select>
                  </Field>
                  <Field label="Reference person (optional)" hint="Mentor, alumni or friend who referred you.">
                    <input className={inputCls} value={form.referencePerson} onChange={(e) => set("referencePerson", e.target.value)} maxLength={100} />
                  </Field>
                </div>
              )}

              {/* Step 4 */}
              {step === 4 && (
                <div className="sccg-fade-up space-y-4">
                  <h2 className="text-xl font-bold">Why do you want to book this session?</h2>
                  <Field label="Your goal" error={errors.reason}>
                    <textarea
                      className={`${inputCls} !h-32 py-3 resize-none`}
                      value={form.reason}
                      onChange={(e) => set("reason", e.target.value)}
                      maxLength={1000}
                      placeholder="Tell us what you want to achieve and what you need help with…"
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    {REASON_SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => set("reason", form.reason ? (form.reason.includes(s) ? form.reason : `${form.reason.trim()}, ${s}`) : s)}
                        className="px-3 py-1 rounded-full border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-[#0F4C81] hover:text-[#0F4C81]"
                      >
                        + {s}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/90 p-3 text-sm text-slate-600">
                    {(() => {
                      const sel = formatSlotInTimeZone(form.date, form.time, userTz);
                      return (
                        <>
                          <strong className="text-slate-800">{sel.localLongDate}</strong> · {sel.rangeWithTz}
                          {!sel.isBerlin && <span className="text-xs text-slate-500"> ({sel.berlinRange} Germany)</span>} · Microsoft Teams
                        </>
                      );
                    })()}
                  </div>
                  <p className="text-xs text-slate-500 flex items-start gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: BLUE }} />
                    Your data is processed in line with GDPR and only used to prepare your session.
                  </p>
                </div>
              )}

              {/* Nav */}
              <div className="mt-8 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => { setBanner(null); setStep((s) => Math.max(1, s - 1)); }}
                  disabled={step === 1 || submitting}
                  className="inline-flex items-center gap-2 h-11 px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 disabled:opacity-0 hover:bg-slate-50"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                {step < 4 ? (
                  <button type="button" onClick={next} className="inline-flex items-center gap-2 h-11 px-5 rounded-xl text-white text-sm font-semibold hover:bg-[#0C3E6B]" style={{ background: BLUE }}>
                    Continue <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button type="button" onClick={submit} disabled={submitting} className="inline-flex items-center gap-2 h-11 px-5 rounded-xl text-white text-sm font-semibold hover:bg-[#0C3E6B] disabled:opacity-70" style={{ background: BLUE }}>
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    {submitting ? "Booking…" : "Confirm booking"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Value props */}
      <section className="sccg-no-print max-w-6xl mx-auto px-4 pb-14">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: MessageCircle, title: "Direct Consultation", text: "Speak one-on-one with experienced advisors." },
            { icon: ShieldCheck, title: "GDPR Privacy", text: "Your data stays protected under EU law." },
            { icon: CalendarPlus, title: "Instant Calendar Sync", text: "Add to Google, Outlook or Apple Calendar." },
            { icon: MapPin, title: "Dedicated Hamburg Support", text: "A real team on the ground in Germany." },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="bg-white rounded-2xl border border-slate-200/90 p-5">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white mb-3" style={{ background: BLUE }}>
                <Icon className="w-5 h-5" />
              </div>
              <p className="font-semibold text-slate-900">{title}</p>
              <p className="text-sm text-slate-500 mt-1">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="sccg-no-print border-t border-slate-200 bg-white px-4 py-5 text-center text-xs text-slate-500">
        <a href="/impressum" className="font-semibold text-[#0F4C81] hover:underline">Impressum</a>
      </footer>
    </div>
  );
}

function Confirmation({ booking, sccgWhatsapp, userTz, onNew }: { booking: SessionBooking; sccgWhatsapp: string; userTz: string; onNew: () => void }) {
  const icsHref = `/api/book/ics?ref=${encodeURIComponent(booking.refId)}&email=${encodeURIComponent(booking.email)}`;
  const slotInfo = formatSlotInTimeZone(booking.date, booking.time, userTz);
  const timeSummary = slotInfo.isBerlin
    ? slotInfo.rangeWithTz
    : `${slotInfo.rangeWithTz} (${slotInfo.berlinRange} Germany)`;
  const rows: [string, string][] = [
    ["Candidate", booking.fullName],
    ["Date", slotInfo.localLongDate],
    ["Time", timeSummary],
    ["Mode", booking.meetingUrl ? "Microsoft Teams (join link emailed to you)" : "Microsoft Teams (link shared after confirmation)"],
    ["WhatsApp", booking.whatsapp],
    ["Email", booking.email],
    ["Topic", booking.reason],
  ];
  return (
    <div className="sccg-fade-up">
      <div className="text-center mb-6 sccg-no-print">
        <div className="sccg-pop mx-auto w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h2 className="mt-3 text-2xl font-extrabold">Your session is booked!</h2>
        <p className="text-sm text-slate-500 mt-1">A confirmation has been emailed to you. Our team will confirm your slot shortly.</p>
      </div>

      <div className="sccg-print-area bg-white rounded-3xl border border-slate-200/90 shadow-lg overflow-hidden">
        <div className="sccg-tricolor h-2" />
        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">SCCG 1-on-1 Session Ticket</p>
              <p className="text-2xl font-extrabold mt-1 tracking-tight" style={{ color: BLUE }}>{booking.refId}</p>
            </div>
            <span className="text-2xl">🇩🇪</span>
          </div>
          <dl className="mt-6 divide-y divide-slate-100 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="py-2.5 grid grid-cols-[110px_1fr] gap-3">
                <dt className="text-slate-500">{k}</dt>
                <dd className="font-medium text-slate-900 break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-xs text-slate-500">Please keep this Booking ID for reference. SCCG — Hamburg, Germany.</p>
        </div>
      </div>

      <div className="sccg-no-print mt-6 grid sm:grid-cols-2 gap-3">
        <a href={whatsappUrl(booking, sccgWhatsapp)} target="_blank" rel="noopener noreferrer" className="h-11 rounded-xl bg-[#16A34A] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#15803D]">
          <MessageCircle className="w-4 h-4" /> Message us on WhatsApp
        </a>
        <a href={googleCalendarUrl(booking)} target="_blank" rel="noopener noreferrer" className="h-11 rounded-xl border border-slate-200 bg-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-slate-50">
          <CalendarPlus className="w-4 h-4" style={{ color: BLUE }} /> Add to Google Calendar
        </a>
        <a href={icsHref} className="h-11 rounded-xl border border-slate-200 bg-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-slate-50">
          <Download className="w-4 h-4" style={{ color: BLUE }} /> Download .ics (Outlook / Apple)
        </a>
        <button type="button" onClick={() => window.print()} className="h-11 rounded-xl border border-slate-200 bg-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-slate-50">
          <Printer className="w-4 h-4" style={{ color: BLUE }} /> Print ticket
        </button>
      </div>
      <div className="sccg-no-print text-center mt-6">
        <button type="button" onClick={onNew} className="text-sm font-semibold hover:underline" style={{ color: BLUE }}>
          Book another session
        </button>
      </div>
    </div>
  );
}
