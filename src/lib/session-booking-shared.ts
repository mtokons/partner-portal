/**
 * 1-on-1 Session Booking — client-safe shared definitions (types, slot grid,
 * validation, calendar/WhatsApp link builders). No server-only imports.
 */

export const BOOKING_TZ = "Europe/Berlin";
export const SESSION_MINUTES = 30;
/** 0 = Sunday … 6 = Saturday. Sessions run Monday–Friday. */
export const WORKING_DAYS = [1, 2, 3, 4, 5];
export const MAX_ADVANCE_DAYS = 60;
export const MIN_LEAD_MINUTES = 120;
export const BOOKING_SLOT_LIST = "SessionBookings";

export type BookingStatus = "pending" | "confirmed" | "completed" | "cancelled";
export const BOOKING_STATUSES: BookingStatus[] = ["pending", "confirmed", "completed", "cancelled"];
/** Statuses that hold a slot. */
export const SLOT_HOLDING_STATUSES: BookingStatus[] = ["pending", "confirmed", "completed"];

export interface SlotGroup {
  id: "morning" | "afternoon" | "evening";
  label: string;
  range: string;
  slots: string[];
}

export const SLOT_GROUPS: SlotGroup[] = [
  { id: "morning", label: "Morning", range: "09:00 – 11:45 CET", slots: ["09:00", "09:45", "10:30", "11:15"] },
  { id: "afternoon", label: "Afternoon", range: "14:00 – 16:45 CET", slots: ["14:00", "14:45", "15:30", "16:15"] },
  { id: "evening", label: "Evening", range: "17:30 – 20:15 CET", slots: ["17:30", "18:15", "19:00", "19:45"] },
];
export const ALL_SLOTS: string[] = SLOT_GROUPS.flatMap((g) => g.slots);

export const COUNTRY_CODES = [
  { flag: "🇧🇩", code: "+880", name: "Bangladesh" },
  { flag: "🇩🇪", code: "+49", name: "Germany" },
  { flag: "🇦🇪", code: "+971", name: "UAE" },
  { flag: "🇮🇳", code: "+91", name: "India" },
  { flag: "🇵🇰", code: "+92", name: "Pakistan" },
  { flag: "🇳🇵", code: "+977", name: "Nepal" },
  { flag: "🇱🇰", code: "+94", name: "Sri Lanka" },
  { flag: "🇸🇦", code: "+966", name: "Saudi Arabia" },
  { flag: "🇶🇦", code: "+974", name: "Qatar" },
  { flag: "🇲🇾", code: "+60", name: "Malaysia" },
  { flag: "🇬🇧", code: "+44", name: "United Kingdom" },
  { flag: "🇺🇸", code: "+1", name: "USA / Canada" },
];

export const POPULAR_CITIES = ["Dhaka", "Chittagong", "Berlin", "Hamburg", "Dubai"];

export const PROFESSIONS = [
  "Student",
  "Fresh Graduate",
  "Software Engineer / IT",
  "Healthcare & Nursing",
  "Mechanical Engineer",
  "Civil Engineer",
  "Electrical / Electronics Engineer",
  "Business / Management",
  "Teacher / Academic",
  "Other",
];

export const QUALIFICATIONS = [
  "HSC / A-Levels",
  "Diploma in Nursing",
  "Diploma in Engineering",
  "Bachelor's Degree",
  "Master's Degree",
  "PhD",
  "Other",
];

export const HEARD_FROM = [
  "Facebook",
  "YouTube",
  "Instagram / TikTok",
  "SCCG Student / Alumni",
  "Google Search",
  "Webinar / Seminar",
  "Friend / Family",
  "Other",
];

export const REASON_SUGGESTIONS = [
  "Dual Ausbildung",
  "Master's Admissions",
  "Opportunity Card / Chancenkarte",
  "telc Language Voucher",
  "Visa & Blocked Account",
];

export interface BookingInput {
  date: string; // YYYY-MM-DD (Berlin)
  time: string; // HH:mm (Berlin)
  fullName: string;
  whatsapp: string; // +<digits>
  email: string;
  residence: string;
  profession: string;
  qualification: string;
  reason: string;
  source: string;
  referencePerson?: string;
}

export interface BookingStaffMember {
  id: string;
  name: string;
  email: string;
  department?: string;
  roleLabel?: string;
}

export interface SessionBooking extends BookingInput {
  id: string; // SharePoint item id
  refId: string; // SCCG-BKG-YYYY-XXXXX
  status: BookingStatus;
  adminNotes?: string;
  meetingUrl?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignedStaffEmail?: string;
  createdAt: string;
}

export const slotKey = (date: string, time: string) => `${date}T${time}`;

// ---------------------------------------------------------------------------
// Time helpers (Berlin wall-clock <-> UTC)
// ---------------------------------------------------------------------------

function tzOffsetMinutes(utc: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BOOKING_TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(utc);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return (asUtc - Math.floor(utc.getTime() / 1000) * 1000) / 60000;
}

export function berlinToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const off1 = tzOffsetMinutes(new Date(guess));
  let t = guess - off1 * 60000;
  const off2 = tzOffsetMinutes(new Date(t));
  if (off2 !== off1) t = guess - off2 * 60000;
  return new Date(t);
}

export function berlinToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BOOKING_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isWorkingDay(date: string): boolean {
  return WORKING_DAYS.includes(weekdayOf(date));
}

export function isValidDateString(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** True when the date/time is a real, future, working-day slot inside the booking window. */
export function isSlotBookable(date: string, time: string, now: Date = new Date()): boolean {
  if (!isValidDateString(date) || !ALL_SLOTS.includes(time) || !isWorkingDay(date)) return false;
  const today = berlinToday(now);
  if (date > addDays(today, MAX_ADVANCE_DAYS)) return false;
  return berlinToUtc(date, time).getTime() >= now.getTime() + MIN_LEAD_MINUTES * 60000;
}

export function formatLongDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function endTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + SESSION_MINUTES;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Local timezone detection & formatting (Bangladesh, Germany, & worldwide)
// ---------------------------------------------------------------------------

export const DHAKA_TZ = "Asia/Dhaka";

export const COUNTRY_TIMEZONES: Record<string, string> = {
  Bangladesh: "Asia/Dhaka",
  Germany: "Europe/Berlin",
  UAE: "Asia/Dubai",
  India: "Asia/Kolkata",
  Pakistan: "Asia/Karachi",
  Nepal: "Asia/Kathmandu",
  "Sri Lanka": "Asia/Colombo",
  "Saudi Arabia": "Asia/Riyadh",
  Qatar: "Asia/Qatar",
  Malaysia: "Asia/Kuala_Lumpur",
  "United Kingdom": "Europe/London",
  "USA / Canada": "America/New_York",
};

export const DIAL_CODE_TIMEZONES: Record<string, string> = {
  "+880": "Asia/Dhaka",
  "+49": "Europe/Berlin",
  "+971": "Asia/Dubai",
  "+91": "Asia/Kolkata",
  "+92": "Asia/Karachi",
  "+977": "Asia/Kathmandu",
  "+94": "Asia/Colombo",
  "+966": "Asia/Riyadh",
  "+974": "Asia/Qatar",
  "+60": "Asia/Kuala_Lumpur",
  "+44": "Europe/London",
  "+1": "America/New_York",
};

export function isValidTimeZone(tz?: string | null): boolean {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Detect the viewer's browser IANA timezone (e.g. "Asia/Dhaka" or "Europe/Berlin"). */
export function detectBrowserTimeZone(fallback: string = BOOKING_TZ): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(tz) ? tz : fallback;
  } catch {
    return fallback;
  }
}

/** Infer country name from an IANA timezone for pre-selecting country selector. */
export function inferCountryFromTimeZone(tz: string): string | null {
  if (tz === "Asia/Dhaka" || tz === "Asia/Dacca") return "Bangladesh";
  if (tz === "Europe/Berlin" || tz === "Europe/Vienna" || tz === "Europe/Zurich") return "Germany";
  if (tz === "Asia/Dubai" || tz === "Asia/Muscat") return "UAE";
  if (tz === "Asia/Kolkata" || tz === "Asia/Calcutta") return "India";
  if (tz === "Asia/Karachi") return "Pakistan";
  if (tz === "Asia/Kathmandu" || tz === "Asia/Katmandu") return "Nepal";
  if (tz === "Asia/Colombo") return "Sri Lanka";
  if (tz === "Asia/Riyadh") return "Saudi Arabia";
  if (tz === "Asia/Qatar") return "Qatar";
  if (tz === "Asia/Kuala_Lumpur") return "Malaysia";
  if (tz === "Europe/London") return "United Kingdom";
  if (tz.startsWith("America/")) return "USA / Canada";
  return null;
}

/** Infer candidate timezone from their WhatsApp dial code or residence string. */
export function inferTimeZoneFromCandidate(hint?: { whatsapp?: string; residence?: string }): string {
  const wa = (hint?.whatsapp || "").trim();
  for (const [dial, tz] of Object.entries(DIAL_CODE_TIMEZONES)) {
    if (wa.startsWith(dial)) return tz;
  }
  const res = (hint?.residence || "").toLowerCase();
  if (res.includes("bangladesh") || res.includes("dhaka") || res.includes("chittagong") || res.includes("sylhet")) {
    return DHAKA_TZ;
  }
  if (res.includes("germany") || res.includes("berlin") || res.includes("hamburg") || res.includes("munich") || res.includes("frankfurt")) {
    return BOOKING_TZ;
  }
  if (res.includes("dubai") || res.includes("uae") || res.includes("abu dhabi")) return "Asia/Dubai";
  if (res.includes("india") || res.includes("delhi") || res.includes("mumbai") || res.includes("kolkata")) return "Asia/Kolkata";
  if (res.includes("pakistan") || res.includes("karachi") || res.includes("lahore")) return "Asia/Karachi";
  if (res.includes("nepal") || res.includes("kathmandu")) return "Asia/Kathmandu";
  if (res.includes("uk") || res.includes("london") || res.includes("united kingdom")) return "Europe/London";
  return DHAKA_TZ;
}

/** Human-friendly label for any IANA timezone (e.g. "BD Time", "German Time (CET)"). */
export function getTimeZoneInfo(tz?: string, refDate: Date = new Date()): {
  tz: string;
  short: string;
  shortLabel: string;
  full: string;
  friendly: string;
  flag: string;
  offsetLabel: string;
  isBerlin: boolean;
  isDhaka: boolean;
} {
  const safeTz = isValidTimeZone(tz) ? (tz as string) : BOOKING_TZ;
  const isDhaka = safeTz === "Asia/Dhaka" || safeTz === "Asia/Dacca";
  const isBerlin = safeTz === "Europe/Berlin";

  let offsetLabel = "UTC";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      timeZoneName: "shortOffset",
    }).formatToParts(refDate);
    offsetLabel = parts.find((p) => p.type === "timeZoneName")?.value || "UTC";
  } catch {
    offsetLabel = "UTC";
  }

  let berlinShort = "CET";
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: BOOKING_TZ,
      timeZoneName: "short",
    }).formatToParts(refDate);
    const s = parts.find((p) => p.type === "timeZoneName")?.value;
    if (s === "CEST" || s === "CET") berlinShort = s;
  } catch {
    berlinShort = "CET";
  }

  if (isDhaka) {
    return {
      tz: safeTz,
      short: "BD Time",
      shortLabel: "BD Time",
      full: "Bangladesh Time (UTC+6)",
      friendly: "Bangladesh Time",
      flag: "🇧🇩",
      offsetLabel: "UTC+6",
      isBerlin: false,
      isDhaka: true,
    };
  }
  if (isBerlin) {
    return {
      tz: safeTz,
      short: `German Time (${berlinShort})`,
      shortLabel: berlinShort,
      full: `German Time (${berlinShort} · ${offsetLabel})`,
      friendly: "German Time",
      flag: "🇩🇪",
      offsetLabel,
      isBerlin: true,
      isDhaka: false,
    };
  }
  if (safeTz === "Asia/Dubai") {
    return { tz: safeTz, short: "UAE Time", shortLabel: "UAE Time", full: `UAE Time (${offsetLabel})`, friendly: "UAE Time", flag: "🇦🇪", offsetLabel, isBerlin: false, isDhaka: false };
  }
  if (safeTz === "Asia/Kolkata" || safeTz === "Asia/Calcutta") {
    return { tz: safeTz, short: "IST", shortLabel: "IST", full: `India Time (${offsetLabel})`, friendly: "India Time", flag: "🇮🇳", offsetLabel, isBerlin: false, isDhaka: false };
  }
  if (safeTz === "Asia/Karachi") {
    return { tz: safeTz, short: "PKT", shortLabel: "PKT", full: `Pakistan Time (${offsetLabel})`, friendly: "Pakistan Time", flag: "🇵🇰", offsetLabel, isBerlin: false, isDhaka: false };
  }
  if (safeTz === "Europe/London") {
    return { tz: safeTz, short: "UK Time", shortLabel: "UK Time", full: `UK Time (${offsetLabel})`, friendly: "UK Time", flag: "🇬🇧", offsetLabel, isBerlin: false, isDhaka: false };
  }

  const city = safeTz.split("/").pop()?.replace(/_/g, " ") || safeTz;
  return {
    tz: safeTz,
    short: `${city} (${offsetLabel})`,
    shortLabel: `${city} (${offsetLabel})`,
    full: `${city} Time (${offsetLabel})`,
    friendly: `${city} Time`,
    flag: "🌍",
    offsetLabel,
    isBerlin: false,
    isDhaka: false,
  };
}

function fmtHmInTz(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

function fmtYmdInTz(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Convert a canonical Berlin booking slot (date YYYY-MM-DD, time HH:mm)
 * into the viewer's local timezone.
 */
export function formatSlotInTimeZone(
  date: string,
  time: string,
  tz?: string
): {
  startTime: string;
  endTime: string;
  range: string;
  rangeWithTz: string;
  dateStr: string;
  localDate: string;
  localLongDate: string;
  dayOffset: number;
  tzShort: string;
  tzFull: string;
  isBerlin: boolean;
  berlinTime: string;
  berlinRange: string;
} {
  const validDate = isValidDateString(date) ? date : berlinToday();
  const validTime = /^\d{2}:\d{2}$/.test(time) ? time : "09:00";
  const startUtc = berlinToUtc(validDate, validTime);
  const endUtc = new Date(startUtc.getTime() + SESSION_MINUTES * 60000);
  const info = getTimeZoneInfo(tz, startUtc);
  const berlinInfo = getTimeZoneInfo(BOOKING_TZ, startUtc);

  const startLocal = fmtHmInTz(startUtc, info.tz);
  const endLocal = fmtHmInTz(endUtc, info.tz);
  const localDate = fmtYmdInTz(startUtc, info.tz);

  const [by, bm, bd] = validDate.split("-").map(Number);
  const [ly, lm, ld] = localDate.split("-").map(Number);
  const dayOffset = Math.round(
    (Date.UTC(ly, lm - 1, ld) - Date.UTC(by, bm - 1, bd)) / 86400000
  );

  const localLongDate = new Intl.DateTimeFormat("en-GB", {
    timeZone: info.tz,
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(startUtc);

  const berlinEnd = endTime(validTime);
  const berlinShortCode = berlinInfo.short.includes("CEST") ? "CEST" : "CET";

  return {
    startTime: startLocal,
    endTime: endLocal,
    range: `${startLocal} – ${endLocal}`,
    rangeWithTz: `${startLocal} – ${endLocal} (${info.short})`,
    dateStr: localDate,
    localDate,
    localLongDate,
    dayOffset,
    tzShort: info.short,
    tzFull: info.full,
    isBerlin: info.isBerlin,
    berlinTime: `${validTime} ${berlinShortCode}`,
    berlinRange: `${validTime} – ${berlinEnd} ${berlinShortCode}`,
  };
}

/** Format a SlotGroup header range (e.g. Morning 09:00-11:45 CET) in the viewer's local timezone. */
export function formatSlotGroupRange(date: string, group: SlotGroup, tz?: string): string {
  const firstSlot = group.slots[0];
  const lastSlot = group.slots[group.slots.length - 1];
  if (!firstSlot || !lastSlot) return group.range;
  const first = formatSlotInTimeZone(date, firstSlot, tz);
  const last = formatSlotInTimeZone(date, lastSlot, tz);
  return `${first.startTime} – ${last.endTime} (${first.tzShort})`;
}

/** Format full working-hours summary (Morning start to Evening end) in the viewer's local timezone. */
export function formatWorkingHoursSummary(date: string, tz?: string): string {
  const first = formatSlotInTimeZone(date, ALL_SLOTS[0] || "09:00", tz);
  const last = formatSlotInTimeZone(date, ALL_SLOTS[ALL_SLOTS.length - 1] || "19:45", tz);
  return `${first.startTime} – ${last.endTime} (${first.tzShort})`;
}

/**
 * Format a booking slot showing BOTH local/Bangladesh time and German time
 * for emails, WhatsApp messages, and notifications.
 */
export function formatDualBookingSlot(
  date: string,
  time: string,
  candidateHint?: { whatsapp?: string; residence?: string }
): {
  primaryDate: string;
  berlinLine: string;
  localLine: string;
  combinedTime: string;
  combinedFull: string;
} {
  const candTz = inferTimeZoneFromCandidate(candidateHint);
  const berlin = formatSlotInTimeZone(date, time, BOOKING_TZ);
  const local = formatSlotInTimeZone(date, time, candTz === BOOKING_TZ ? DHAKA_TZ : candTz);

  const dayNote = local.localDate !== berlin.localDate ? ` (${local.localLongDate})` : "";
  const localLine = `${local.range} ${local.tzShort}${dayNote}`;
  const berlinLine = `${berlin.berlinRange} (German Time)`;

  return {
    primaryDate: berlin.localLongDate,
    berlinLine,
    localLine,
    combinedTime: `${localLine} / ${berlin.berlinRange}`,
    combinedFull: `${berlin.localLongDate} · ${localLine} (${berlin.berlinRange})`,
  };
}

/**
 * Format an ISO timestamp (used by portal Session.scheduledAt / completedAt)
 * in the viewer's local timezone with explicit timezone label.
 */
export function formatIsoInTimeZone(
  iso?: string,
  durationMinutes: number = 60,
  tz?: string
): {
  dateLabel: string;
  timeLabel: string;
  rangeLabel: string;
  fullLabel: string;
  tzShort: string;
} {
  const fallbackTz = tz || detectBrowserTimeZone();
  if (!iso) {
    const info = getTimeZoneInfo(fallbackTz);
    return { dateLabel: "TBD", timeLabel: "TBD", rangeLabel: "TBD", fullLabel: "TBD", tzShort: info.short };
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const info = getTimeZoneInfo(fallbackTz);
    return { dateLabel: "TBD", timeLabel: "TBD", rangeLabel: "TBD", fullLabel: "TBD", tzShort: info.short };
  }
  const info = getTimeZoneInfo(fallbackTz, d);
  const end = new Date(d.getTime() + (durationMinutes || 60) * 60000);
  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: info.tz,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
  const startHm = fmtHmInTz(d, info.tz);
  const endHm = fmtHmInTz(end, info.tz);
  const timeLabel = `${startHm} (${info.short})`;
  const rangeLabel = `${startHm} – ${endHm} (${info.short})`;
  const fullLabel = `${dateLabel}, ${startHm} – ${endHm} (${info.short})`;
  return { dateLabel, timeLabel, rangeLabel, fullLabel, tzShort: info.short };
}

/**
 * Format an ISO timestamp showing both Bangladesh Time and German Time for server-sent emails.
 */
export function formatDualIsoDateTime(iso?: string, durationMinutes: number = 60): {
  startFormatted: string;
  endFormatted: string;
  whenFormatted: string;
} {
  if (!iso) return { startFormatted: "TBD", endFormatted: "TBD", whenFormatted: "TBD" };
  const start = new Date(iso);
  if (Number.isNaN(start.getTime())) {
    return { startFormatted: "TBD", endFormatted: "TBD", whenFormatted: "TBD" };
  }
  const end = new Date(start.getTime() + (durationMinutes || 60) * 60000);
  const bdStart = formatIsoInTimeZone(start.toISOString(), durationMinutes, DHAKA_TZ);
  const deStart = formatIsoInTimeZone(start.toISOString(), durationMinutes, BOOKING_TZ);

  const bdEndHm = fmtHmInTz(end, DHAKA_TZ);
  const deEndHm = fmtHmInTz(end, BOOKING_TZ);

  const startFormatted = `${bdStart.dateLabel}, ${ fmtHmInTz(start, DHAKA_TZ) } BD Time (${ fmtHmInTz(start, BOOKING_TZ) } German Time)`;
  const endFormatted = `${bdEndHm} BD Time (${deEndHm} German Time)`;
  const whenFormatted = `${bdStart.dateLabel} · ${bdStart.rangeLabel} / ${deStart.rangeLabel}`;
  return { startFormatted, endFormatted, whenFormatted };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function clean(v: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex
  return String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}

export type ValidationResult =
  | { ok: true; value: BookingInput }
  | { ok: false; errors: Record<string, string> };

export function validateBookingInput(raw: unknown): ValidationResult {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const date = clean(r.date, 10);
  const time = clean(r.time, 5);
  if (!isValidDateString(date) || !ALL_SLOTS.includes(time)) errors.slot = "Please select a valid date and time slot.";
  else if (!isSlotBookable(date, time)) errors.slot = "This slot is no longer available. Please pick another one.";

  const fullName = clean(r.fullName, 100).replace(/\s+/g, " ");
  if (fullName.length < 3 || !/^[\p{L}][\p{L}\p{M} .'’-]*$/u.test(fullName)) {
    errors.fullName = "Enter your full name exactly as on your passport / certificates.";
  }

  const whatsapp = clean(r.whatsapp, 20).replace(/[\s()-]/g, "");
  if (!/^\+\d{8,15}$/.test(whatsapp)) errors.whatsapp = "Enter a valid WhatsApp number with country code.";

  const email = clean(r.email, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = "Enter a valid email address.";

  const residence = clean(r.residence, 120);
  if (residence.length < 2) errors.residence = "Enter your city and country.";

  const profession = clean(r.profession, 80);
  if (!profession) errors.profession = "Select your profession.";

  const qualification = clean(r.qualification, 80);
  if (!qualification) errors.qualification = "Select your qualification.";

  const reason = clean(r.reason, 1000);
  if (reason.length < 10) errors.reason = "Tell us briefly why you want this session (min. 10 characters).";

  const source = clean(r.source, 80);
  if (!source) errors.source = "Tell us how you heard about SCCG.";

  const referencePerson = clean(r.referencePerson, 100);

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { date, time, fullName, whatsapp, email, residence, profession, qualification, reason, source, referencePerson: referencePerson || undefined },
  };
}

// ---------------------------------------------------------------------------
// Calendar / WhatsApp builders
// ---------------------------------------------------------------------------

const SESSION_TITLE = "SCCG 1-on-1 Mentorship Session";

function icsStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsEscape(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function icsFold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    out.push(rest.slice(0, 73));
    rest = " " + rest.slice(73);
  }
  out.push(rest);
  return out.join("\r\n");
}

export function bookingWindow(date: string, time: string) {
  const start = berlinToUtc(date, time);
  return { start, end: new Date(start.getTime() + SESSION_MINUTES * 60000) };
}

export interface BuildIcsOptions {
  method?: "PUBLISH" | "REQUEST" | "CANCEL";
  organizer?: { email: string; name?: string };
  attendees?: Array<{ email: string; name?: string }>;
  sequence?: number;
}

export function buildIcs(
  b: Pick<SessionBooking, "refId" | "date" | "time" | "fullName" | "reason" | "meetingUrl"> &
    Partial<Pick<SessionBooking, "email" | "whatsapp" | "residence" | "profession" | "qualification" | "assignedStaffName" | "assignedStaffEmail">>,
  opts: BuildIcsOptions = {}
): string {
  const { start, end } = bookingWindow(b.date, b.time);
  const method = opts.method || "PUBLISH";
  const isCancel = method === "CANCEL";
  const joinUrl = b.meetingUrl || "";
  const location = joinUrl ? "Microsoft Teams Meeting" : "Microsoft Teams (link in your confirmation email)";
  const summary = isCancel
    ? `Canceled: SCCG 1-on-1 Session — ${b.fullName} (${b.refId})`
    : `${SESSION_TITLE} — ${b.fullName} (${b.refId})`;
  const descriptionParts = [
    `Booking ID: ${b.refId}`,
    `Candidate: ${b.fullName}`,
    ...(b.assignedStaffName ? [`Advisor: ${b.assignedStaffName}${b.assignedStaffEmail ? ` (${b.assignedStaffEmail})` : ""}`] : []),
    ...(b.email ? [`Email: ${b.email}`] : []),
    ...(b.whatsapp ? [`WhatsApp: ${b.whatsapp}`] : []),
    ...(b.profession ? [`Profession: ${b.profession}`] : []),
    ...(b.qualification ? [`Qualification: ${b.qualification}`] : []),
    ...(b.residence ? [`Residence: ${b.residence}`] : []),
    `Topic: ${b.reason}`,
    `Mode: Microsoft Teams`,
    ...(joinUrl
      ? [
          "",
          "________________________________________________________________________________",
          "Microsoft Teams meeting",
          `Join: ${joinUrl}`,
          "________________________________________________________________________________",
        ]
      : []),
  ];
  const description = descriptionParts.join("\n");

  const organizerLine = opts.organizer
    ? `ORGANIZER;CN=${icsEscape(opts.organizer.name || opts.organizer.email)}:mailto:${opts.organizer.email}`
    : null;

  const attendeeLines = (opts.attendees || [])
    .filter((a) => a.email && a.email.includes("@"))
    .map(
      (a) =>
        `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${icsEscape(
          a.name || a.email
        )}:mailto:${a.email}`
    );

  let threadId = "19:meeting_OGI4OGNmNzItMjAxNy00OGVlLWIwMjEtM2EyYTQ1Yjk5YTFi@thread.v2";
  if (joinUrl) {
    const m = decodeURIComponent(joinUrl).match(/19:meeting_[^/@]+@thread\.v2/);
    if (m) threadId = m[0];
  }

  const lines = [
    "BEGIN:VCALENDAR",
    `METHOD:${method}`,
    "PRODID:-//SCCG//Session Booking//EN",
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    ...(organizerLine ? [organizerLine] : []),
    ...attendeeLines,
    `UID:${b.refId}@mysccg.de`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:${icsEscape(summary)}`,
    `DESCRIPTION:${icsEscape(description)}`,
    `LOCATION:${icsEscape(location)}`,
    "CLASS:PUBLIC",
    "PRIORITY:5",
    "TRANSP:OPAQUE",
    `STATUS:${isCancel ? "CANCELLED" : "CONFIRMED"}`,
    `SEQUENCE:${opts.sequence ?? (isCancel ? 1 : 0)}`,
    `X-MICROSOFT-CDO-APPT-SEQUENCE:${opts.sequence ?? (isCancel ? 1 : 0)}`,
    `X-MICROSOFT-CDO-BUSYSTATUS:${isCancel ? "FREE" : "TENTATIVE"}`,
    "X-MICROSOFT-CDO-INTENDEDSTATUS:BUSY",
    "X-MICROSOFT-CDO-ALLDAYEVENT:FALSE",
    "X-MICROSOFT-CDO-IMPORTANCE:1",
    "X-MICROSOFT-CDO-INSTTYPE:0",
    "X-MICROSOFT-DONOTFORWARDMEETING:FALSE",
    "X-MICROSOFT-DISALLOW-COUNTER:FALSE",
    "X-MICROSOFT-ISRESPONSEREQUESTED:TRUE",
    ...(joinUrl
      ? [
          'X-MICROSOFT-ONLINEMEETINGINFORMATION:{"OnlineMeetingChannelId":null\\,"OnlineMeetingProvider":3}',
          `X-MICROSOFT-SKYPETEAMSMEETINGURL:${joinUrl}`,
          `X-MICROSOFT-SKYPETEAMSPROPERTIES:{"cid":"${threadId}"\\,"rid":0\\,"mid":0\\,"uid":null\\,"private":true\\,"type":0}`,
          "X-MICROSOFT-LOCATIONDISPLAYNAME:Microsoft Teams Meeting",
        ]
      : []),
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    "DESCRIPTION:SCCG session starts in 30 minutes",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(icsFold).join("\r\n") + "\r\n";
}

export function googleCalendarUrl(b: Pick<SessionBooking, "refId" | "date" | "time" | "reason" | "meetingUrl">): string {
  const { start, end } = bookingWindow(b.date, b.time);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `${SESSION_TITLE} (${b.refId})`,
    dates: `${icsStamp(start)}/${icsStamp(end)}`,
    details: `Booking ID: ${b.refId}\nTopic: ${b.reason}\nMode: Microsoft Teams${b.meetingUrl ? `\nJoin: ${b.meetingUrl}` : ""}`,
    location: b.meetingUrl || "Microsoft Teams",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function whatsappUrl(
  b: Pick<SessionBooking, "refId" | "fullName" | "date" | "time" | "reason"> &
    Partial<Pick<SessionBooking, "whatsapp" | "residence">>,
  sccgNumber: string = ""
): string {
  const dual = formatDualBookingSlot(b.date, b.time, b);
  const text =
    `Hello SCCG team, I have booked a 1-on-1 session.\n` +
    `Booking ID: ${b.refId}\nName: ${b.fullName}\n` +
    `Date: ${formatLongDate(b.date)}\nTime: ${dual.combinedTime}\nTopic: ${b.reason}`;
  const num = sccgNumber.replace(/\D/g, "");
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}

/** Neutralise spreadsheet formula injection in CSV exports. */
export function csvCell(value: unknown): string {
  let s = String(value ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
