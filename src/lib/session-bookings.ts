import { randomInt } from "crypto";
import {
  BOOKING_SLOT_LIST,
  SLOT_HOLDING_STATUSES,
  slotKey,
  type BookingInput,
  type BookingStaffMember,
  type BookingStatus,
  type SessionBooking,
} from "@/lib/session-booking-shared";

type SpItem = { id: string; fields: Record<string, unknown> };
type SpPage = { value: SpItem[]; "@odata.nextLink"?: string };

export class SlotTakenError extends Error {
  constructor() {
    super("SLOT_TAKEN");
    this.name = "SlotTakenError";
  }
}

const COL = {
  refId: "Title",
  slotKey: "SlotKey",
  date: "BookingDate",
  time: "BookingTime",
  fullName: "FullName",
  whatsapp: "Whatsapp",
  email: "Email",
  residence: "Residence",
  profession: "Profession",
  qualification: "Qualification",
  reason: "Reason",
  source: "HeardFrom",
  referencePerson: "ReferencePerson",
  status: "BookingStatus",
  adminNotes: "AdminNotes",
  meetingUrl: "MeetingUrl",
  assignedStaffId: "AssignedStaffId",
  assignedStaffName: "AssignedStaffName",
  assignedStaffEmail: "AssignedStaffEmail",
  createdAt: "CreatedAt",
} as const;

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

function mapBooking(item: SpItem): SessionBooking {
  const f = item.fields;
  const status = str(f[COL.status]) as BookingStatus;
  return {
    id: String(item.id),
    refId: str(f[COL.refId]),
    date: str(f[COL.date]),
    time: str(f[COL.time]),
    fullName: str(f[COL.fullName]),
    whatsapp: str(f[COL.whatsapp]),
    email: str(f[COL.email]),
    residence: str(f[COL.residence]),
    profession: str(f[COL.profession]),
    qualification: str(f[COL.qualification]),
    reason: str(f[COL.reason]),
    source: str(f[COL.source]),
    referencePerson: str(f[COL.referencePerson]) || undefined,
    status: status || "pending",
    adminNotes: str(f[COL.adminNotes]) || undefined,
    meetingUrl: str(f[COL.meetingUrl]) || undefined,
    assignedStaffId: str(f[COL.assignedStaffId]) || undefined,
    assignedStaffName: str(f[COL.assignedStaffName]) || undefined,
    assignedStaffEmail: str(f[COL.assignedStaffEmail]) || undefined,
    createdAt: str(f[COL.createdAt]) || new Date().toISOString(),
  };
}

async function listUrl() {
  const { getSiteListUrlAsync } = await import("@/lib/graph");
  return getSiteListUrlAsync(BOOKING_SLOT_LIST);
}

async function fetchAll(url: string): Promise<SpItem[]> {
  const { graphGet } = await import("@/lib/graph");
  const items: SpItem[] = [];
  let next: string | undefined = url;
  for (let i = 0; next && i < 20; i++) {
    const page: SpPage = await graphGet<SpPage>(next);
    items.push(...(page.value || []));
    next = page["@odata.nextLink"];
  }
  return items;
}

/** Serialises creates within this server process; the unique SlotKey column covers other instances. */
let createQueue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = createQueue.then(fn, fn);
  createQueue = run.catch(() => undefined);
  return run;
}

function newRefId(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 5; i++) suffix += alphabet[randomInt(alphabet.length)];
  return `SCCG-BKG-${new Date().getFullYear()}-${suffix}`;
}

function isDuplicateError(err: unknown): boolean {
  const e = err as { statusCode?: number; code?: string; message?: string };
  return e?.statusCode === 409 || /unique|duplicate|already exists|nameAlreadyExists/i.test(`${e?.code} ${e?.message}`);
}

/** Active (slot-holding) bookings for a slot, oldest first. */
async function activeForSlot(key: string): Promise<SpItem[]> {
  const { escapeOData } = await import("@/lib/graph");
  const base = await listUrl();
  const items = await fetchAll(`${base}?$expand=fields&$top=50&$filter=fields/${COL.slotKey} eq '${escapeOData(key)}'`);
  return items
    .filter((i) => SLOT_HOLDING_STATUSES.includes(str(i.fields[COL.status]) as BookingStatus))
    .sort((a, b) => Number(a.id) - Number(b.id));
}

/** Map of date -> booked times for a date range (inclusive). No personal data. */
export async function getBookedSlots(fromDate: string, toDate: string): Promise<Record<string, string[]>> {
  const base = await listUrl();
  const items = await fetchAll(
    `${base}?$expand=fields($select=${COL.date},${COL.time},${COL.status})&$top=999` +
      `&$filter=fields/${COL.date} ge '${fromDate}' and fields/${COL.date} le '${toDate}'`
  );
  const out: Record<string, string[]> = {};
  for (const i of items) {
    const status = str(i.fields[COL.status]) as BookingStatus;
    if (!SLOT_HOLDING_STATUSES.includes(status)) continue;
    const d = str(i.fields[COL.date]);
    (out[d] ||= []).push(str(i.fields[COL.time]));
  }
  return out;
}

export async function getAllSessionBookings(): Promise<SessionBooking[]> {
  const base = await listUrl();
  const items = await fetchAll(`${base}?$expand=fields&$top=999`);
  return items
    .map(mapBooking)
    .sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
}

export async function findBookingByRef(refId: string): Promise<SessionBooking | null> {
  const { escapeOData } = await import("@/lib/graph");
  const base = await listUrl();
  const items = await fetchAll(`${base}?$expand=fields&$top=5&$filter=fields/Title eq '${escapeOData(refId)}'`);
  return items[0] ? mapBooking(items[0]) : null;
}

export async function createSessionBooking(input: BookingInput): Promise<SessionBooking> {
  return exclusive(async () => {
    const { graphPost, graphDelete } = await import("@/lib/graph");
    const base = await listUrl();
    const key = slotKey(input.date, input.time);

    if ((await activeForSlot(key)).length > 0) throw new SlotTakenError();

    const fields: Record<string, unknown> = {
      [COL.refId]: newRefId(),
      [COL.slotKey]: key,
      [COL.date]: input.date,
      [COL.time]: input.time,
      [COL.fullName]: input.fullName,
      [COL.whatsapp]: input.whatsapp,
      [COL.email]: input.email,
      [COL.residence]: input.residence,
      [COL.profession]: input.profession,
      [COL.qualification]: input.qualification,
      [COL.reason]: input.reason,
      [COL.source]: input.source,
      [COL.referencePerson]: input.referencePerson ?? "",
      [COL.status]: "pending",
      [COL.createdAt]: new Date().toISOString(),
    };

    let created: SpItem;
    try {
      created = await graphPost<SpItem>(base, { fields });
    } catch (err) {
      if (isDuplicateError(err)) throw new SlotTakenError();
      throw err;
    }

    // Cross-instance race guard: earliest item wins, later ones withdraw.
    const holders = await activeForSlot(key);
    if (holders.length > 1 && holders[0].id !== created.id) {
      await graphDelete(`${base}/${created.id}`).catch(() => undefined);
      throw new SlotTakenError();
    }

    return mapBooking(created);
  });
}

export async function updateSessionBooking(
  id: string,
  current: Pick<SessionBooking, "refId" | "date" | "time" | "status">,
  patch: {
    date?: string;
    time?: string;
    status?: BookingStatus;
    adminNotes?: string;
    meetingUrl?: string;
    assignedStaffId?: string;
    assignedStaffName?: string;
    assignedStaffEmail?: string;
  }
): Promise<void> {
  const { graphPatch } = await import("@/lib/graph");
  const base = await listUrl();
  const fields: Record<string, unknown> = {};

  if (patch.adminNotes !== undefined) fields[COL.adminNotes] = patch.adminNotes.slice(0, 4000);
  if (patch.meetingUrl !== undefined) fields[COL.meetingUrl] = patch.meetingUrl.slice(0, 500);
  if (patch.assignedStaffId !== undefined) fields[COL.assignedStaffId] = patch.assignedStaffId.slice(0, 200);
  if (patch.assignedStaffName !== undefined) fields[COL.assignedStaffName] = patch.assignedStaffName.slice(0, 200);
  if (patch.assignedStaffEmail !== undefined) fields[COL.assignedStaffEmail] = patch.assignedStaffEmail.slice(0, 200);

  const nextDate = patch.date && /^\d{4}-\d{2}-\d{2}$/.test(patch.date) ? patch.date : current.date;
  const nextTime = patch.time && /^\d{2}:\d{2}$/.test(patch.time) ? patch.time : current.time;
  const nextStatus = patch.status || current.status;
  const slotChanged = nextDate !== current.date || nextTime !== current.time;
  const statusChanged = nextStatus !== current.status;

  if (nextDate !== current.date) fields[COL.date] = nextDate;
  if (nextTime !== current.time) fields[COL.time] = nextTime;
  if (statusChanged) fields[COL.status] = nextStatus;

  if (slotChanged || statusChanged) {
    const nextKey = slotKey(nextDate, nextTime);
    if (nextStatus === "cancelled") {
      fields[COL.slotKey] = `${nextKey}#x-${current.refId}`; // frees the slot
    } else if (slotChanged || current.status === "cancelled") {
      const holders = (await activeForSlot(nextKey)).filter((item) => item.id !== id);
      if (holders.length > 0) throw new SlotTakenError();
      fields[COL.slotKey] = nextKey;
    }
  }

  if (Object.keys(fields).length === 0) return;
  try {
    await graphPatch(`${base}/${id}/fields`, fields);
  } catch (err) {
    if (isDuplicateError(err)) throw new SlotTakenError();
    throw err;
  }
}

export async function deleteSessionBooking(id: string): Promise<void> {
  const { graphDelete } = await import("@/lib/graph");
  const base = await listUrl();
  await graphDelete(`${base}/${id}`);
}

const DEFAULT_STAFF_FALLBACKS: BookingStaffMember[] = [
  { id: "staff-rabiul", name: "Rabiul H Chowdhury", email: "rabiul@mysccg.de", department: "Management", roleLabel: "SCCG Admin" },
  { id: "staff-faria", name: "Faria Tabassum", email: "faria@mysccg.de", department: "Operations", roleLabel: "SCCG Admin" },
  { id: "staff-hasnain", name: "Md. Hasnain", email: "hasnain@mysccg.de", department: "Technology", roleLabel: "SCCG Admin" },
  { id: "staff-service", name: "SCCG Service Team", email: "service@mysccg.de", department: "Support", roleLabel: "SCCG Staff" },
];

/** Returns deduplicated list of SCCG staff & employees available to host 1-on-1 sessions. */
export async function getBookingStaffRoster(): Promise<BookingStaffMember[]> {
  const byEmail = new Map<string, BookingStaffMember>();

  const put = (item: BookingStaffMember) => {
    const email = (item.email || "").toLowerCase().trim();
    if (!email || !email.includes("@")) return;
    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, { ...item, email });
    } else {
      if (!existing.department && item.department) existing.department = item.department;
      if (!existing.roleLabel && item.roleLabel) existing.roleLabel = item.roleLabel;
      if ((existing.name === existing.email || existing.name === email.split("@")[0]) && item.name) {
        existing.name = item.name;
      }
    }
  };

  for (const fb of DEFAULT_STAFF_FALLBACKS) put(fb);

  try {
    const { getAllManagedUsers } = await import("@/lib/admin-users");
    const { resolveCategory } = await import("@/lib/role-options");
    const managedUsers = await getAllManagedUsers();
    for (const u of managedUsers) {
      if (u.status === "suspended") continue;
      const cat = resolveCategory(u.category, u.primaryRole);
      const role = String(u.primaryRole || "").toLowerCase().trim();
      const sccgRoles = ["admin", "sccg-admin", "sccg-staff", "finance", "hr", "school-manager", "project-admin", "teacher"];
      const company = String(u.company || "").toLowerCase();
      const email = String(u.email || "").toLowerCase().trim();
      const partnerKeywords = ["partner", "gfa", "educraft", "gopa", "integration", "icon", "qa.", "test.", "viewer."];
      const isInternalDomain = email.endsWith("@mysccg.de") && !partnerKeywords.some((pk) => email.includes(pk));

      if (cat === "sccg-admin" || cat === "sccg-staff" || sccgRoles.includes(role) || company.includes("sccg") || isInternalDomain) {
        put({
          id: u.id,
          name: u.displayName || email.split("@")[0],
          email,
          department: u.company || (cat === "sccg-admin" ? "Management" : "Operations"),
          roleLabel: cat === "sccg-admin" ? "SCCG Admin" : "SCCG Staff",
        });
      }
    }
  } catch (err) {
    console.warn("[session-bookings] getAllManagedUsers skipped:", (err as Error)?.message);
  }

  try {
    const { getEmployees } = await import("@/lib/firestore-services");
    const employees = await getEmployees({});
    for (const emp of employees) {
      if (["suspended", "terminated", "resigned", "retired"].includes(emp.status)) continue;
      put({
        id: emp.firebaseUid || emp.id,
        name: emp.fullName,
        email: emp.email,
        department: emp.department ? emp.department.replace(/-/g, " ") : "SCCG Team",
        roleLabel: emp.designation || "SCCG Employee",
      });
    }
  } catch (err) {
    console.warn("[session-bookings] getEmployees skipped:", (err as Error)?.message);
  }

  return Array.from(byEmail.values()).sort((a, b) => a.name.localeCompare(b.name));
}
