"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEquivalent } from "@/lib/admin-guard";
import { writeAuditLog } from "@/lib/audit-log";
import {
  BOOKING_STATUSES,
  csvCell,
  DHAKA_TZ,
  formatDualBookingSlot,
  formatLongDate,
  formatSlotInTimeZone,
  type BookingStatus,
  type SessionBooking,
} from "@/lib/session-booking-shared";
import {
  SlotTakenError,
  deleteSessionBooking,
  getAllSessionBookings,
  updateSessionBooking,
} from "@/lib/session-bookings";
import {
  scheduleBookingTeamsMeeting,
  sendBookingCancellationEmail,
  sendBookingConfirmationEmail,
  sendBookingRescheduledEmail,
  sendBookingStaffAssignmentEmail,
} from "@/lib/session-booking-email";
import { createNotification } from "@/lib/sharepoint";
import type { SessionUser } from "@/types";

async function requireBookingManager(): Promise<SessionUser> {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;
  if (!user) throw new Error("Not authenticated");
  const roles = (user.roles || [user.role]) as string[];
  if (!isAdminEquivalent(roles)) throw new Error("Unauthorized");
  return user;
}

export async function updateBookingAction(input: {
  id: string;
  date?: string;
  time?: string;
  status?: BookingStatus;
  adminNotes?: string;
  meetingUrl?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  assignedStaffEmail?: string;
}): Promise<{ ok: true; booking?: SessionBooking } | { ok: false; error: string }> {
  try {
    const user = await requireBookingManager();
    if (input.status && !BOOKING_STATUSES.includes(input.status)) return { ok: false, error: "Invalid status" };
    if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
      return { ok: false, error: "Invalid appointment date (YYYY-MM-DD)" };
    }
    if (input.time && !/^\d{2}:\d{2}$/.test(input.time)) {
      return { ok: false, error: "Invalid appointment time (HH:mm)" };
    }
    if (input.meetingUrl && !/^https:\/\/[^\s]+$/i.test(input.meetingUrl)) {
      return { ok: false, error: "Meeting link must be a valid https:// URL" };
    }

    const current = (await getAllSessionBookings()).find((b) => b.id === input.id);
    if (!current) return { ok: false, error: "Booking not found" };

    const nextDate = input.date || current.date;
    const nextTime = input.time || current.time;
    const slotChanged = nextDate !== current.date || nextTime !== current.time;

    await updateSessionBooking(input.id, current, {
      date: input.date,
      time: input.time,
      status: input.status,
      adminNotes: input.adminNotes,
      meetingUrl: input.meetingUrl,
      assignedStaffId: input.assignedStaffId,
      assignedStaffName: input.assignedStaffName,
      assignedStaffEmail: input.assignedStaffEmail,
    });

    const updated: SessionBooking = {
      ...current,
      date: nextDate,
      time: nextTime,
      ...(input.status ? { status: input.status } : {}),
      ...(input.adminNotes !== undefined ? { adminNotes: input.adminNotes } : {}),
      ...(input.meetingUrl !== undefined ? { meetingUrl: input.meetingUrl } : {}),
      ...(input.assignedStaffId !== undefined ? { assignedStaffId: input.assignedStaffId || undefined } : {}),
      ...(input.assignedStaffName !== undefined ? { assignedStaffName: input.assignedStaffName || undefined } : {}),
      ...(input.assignedStaffEmail !== undefined ? { assignedStaffEmail: input.assignedStaffEmail || undefined } : {}),
    };

    const actorLabel = (user as any).name || (user as any).displayName || user.email || "SCCG Admin";

    // When date or time changes on an active booking, refresh Teams meeting (if not manually overridden) and notify client + staff + admins
    if (slotChanged && updated.status !== "cancelled") {
      if (input.meetingUrl === undefined) {
        try {
          const teams = await scheduleBookingTeamsMeeting(updated);
          if (teams?.joinUrl && teams.joinUrl !== updated.meetingUrl) {
            updated.meetingUrl = teams.joinUrl;
            await updateSessionBooking(input.id, updated, { meetingUrl: teams.joinUrl }).catch(() => undefined);
          }
        } catch {
          // non-fatal
        }
      }

      void sendBookingRescheduledEmail(
        updated,
        { date: current.date, time: current.time },
        actorLabel
      ).catch(() => undefined);

      if (updated.assignedStaffId) {
        const dual = formatDualBookingSlot(updated.date, updated.time, updated);
        void createNotification({
          userId: updated.assignedStaffId,
          userType: "admin",
          type: "session_scheduled",
          title: "1-on-1 Session Rescheduled",
          message: `${updated.fullName}'s session (${updated.refId}) has been moved to ${formatLongDate(updated.date)} (${dual.combinedTime}) by ${actorLabel}.`,
          read: false,
          relatedId: updated.refId,
          createdAt: new Date().toISOString(),
        }).catch(() => undefined);
      }

      void writeAuditLog({
        action: "session_booking.reschedule",
        actorId: user.id,
        actorEmail: user.email || "",
        targetId: current.refId,
        targetType: "session_booking",
        before: { date: current.date, time: current.time },
        after: { date: updated.date, time: updated.time },
      }).catch(() => undefined);
    }

    const staffChanged =
      input.assignedStaffEmail !== undefined &&
      (input.assignedStaffEmail || "").toLowerCase() !== (current.assignedStaffEmail || "").toLowerCase();

    if (staffChanged) {
      if (updated.assignedStaffEmail) {
        void sendBookingStaffAssignmentEmail(updated, actorLabel).catch(() => undefined);
        if (updated.assignedStaffId) {
          const dual = formatDualBookingSlot(updated.date, updated.time, updated);
          void createNotification({
            userId: updated.assignedStaffId,
            userType: "admin",
            type: "session_scheduled",
            title: "1-on-1 Session Assigned",
            message: `You have been assigned to host ${updated.fullName}'s session on ${formatLongDate(updated.date)} (${dual.combinedTime}) (${updated.refId}).`,
            read: false,
            relatedId: updated.refId,
            createdAt: new Date().toISOString(),
          }).catch(() => undefined);
        }
      }
      void writeAuditLog({
        action: "session_booking.assign_staff",
        actorId: user.id,
        actorEmail: user.email || "",
        targetId: current.refId,
        targetType: "session_booking",
        before: {
          assignedStaffId: current.assignedStaffId || null,
          assignedStaffName: current.assignedStaffName || null,
          assignedStaffEmail: current.assignedStaffEmail || null,
        },
        after: {
          assignedStaffId: updated.assignedStaffId || null,
          assignedStaffName: updated.assignedStaffName || null,
          assignedStaffEmail: updated.assignedStaffEmail || null,
        },
      }).catch(() => undefined);
    }

    if (input.status && input.status !== current.status) {
      if (input.status === "cancelled") {
        void sendBookingCancellationEmail(updated).catch(() => undefined);
      } else if (input.status === "confirmed" && !slotChanged) {
        void sendBookingConfirmationEmail(updated).catch(() => undefined);
      }
      void writeAuditLog({
        action: "session_booking.status_change",
        actorId: user.id,
        actorEmail: user.email || "",
        targetId: current.refId,
        targetType: "session_booking",
        before: { status: current.status },
        after: { status: input.status },
      }).catch(() => undefined);
    } else if (input.meetingUrl && input.meetingUrl !== current.meetingUrl && !slotChanged) {
      void sendBookingConfirmationEmail(updated).catch(() => undefined);
    }

    revalidatePath("/sales/bookings");
    revalidatePath("/book");
    return { ok: true, booking: updated };
  } catch (err) {
    if (err instanceof SlotTakenError) {
      return { ok: false, error: "That slot is already held by another active booking." };
    }
    return { ok: false, error: (err as Error).message || "Update failed" };
  }
}

export async function deleteBookingAction(
  id: string,
  notifyClient: boolean = true
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const user = await requireBookingManager();
    const current = (await getAllSessionBookings()).find((b) => b.id === id);
    if (!current) return { ok: false, error: "Booking not found" };

    if (notifyClient && current.status !== "cancelled") {
      void sendBookingCancellationEmail(current).catch(() => undefined);
    }

    await deleteSessionBooking(id);

    void writeAuditLog({
      action: "session_booking.delete",
      actorId: user.id,
      actorEmail: user.email || "",
      targetId: current.refId,
      targetType: "session_booking",
      before: {
        refId: current.refId,
        fullName: current.fullName,
        email: current.email,
        date: current.date,
        time: current.time,
        status: current.status,
      },
      after: null,
    }).catch(() => undefined);

    revalidatePath("/sales/bookings");
    revalidatePath("/book");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message || "Delete failed" };
  }
}

export async function exportBookingsCsvAction(): Promise<{ csv: string } | { error: string }> {
  try {
    await requireBookingManager();
    const rows = await getAllSessionBookings();
    const header = [
      "Reference ID", "Status", "Date", "Time (German CET/CEST)", "Time (BD Time)", "Full Name", "WhatsApp", "Email", "Residence",
      "Profession", "Qualification", "Reason", "Heard From", "Reference Person", "Assigned Staff", "Assigned Staff Email",
      "Meeting URL", "Admin Notes", "Created At",
    ];
    const lines = rows.map((b) => {
      const bdSlot = formatSlotInTimeZone(b.date, b.time, DHAKA_TZ);
      const bdStr = `${bdSlot.startTime}-${bdSlot.endTime} (${bdSlot.dateStr})`;
      return [b.refId, b.status, b.date, b.time, bdStr, b.fullName, b.whatsapp, b.email, b.residence, b.profession, b.qualification,
        b.reason, b.source, b.referencePerson, b.assignedStaffName, b.assignedStaffEmail, b.meetingUrl, b.adminNotes, b.createdAt].map(csvCell).join(",");
    });
    // BOM so Excel opens UTF-8 correctly
    return { csv: "\uFEFF" + [header.map(csvCell).join(","), ...lines].join("\r\n") };
  } catch (err) {
    return { error: (err as Error).message || "Export failed" };
  }
}

/** Pre-filled new-candidate URL built from a stored booking. */
export async function getConvertToLeadUrlAction(
  booking: Pick<SessionBooking, "id" | "fullName" | "email" | "whatsapp" | "date" | "time" | "reason" | "refId">
): Promise<{ url: string } | { error: string }> {
  try {
    await requireBookingManager();
  } catch (err) {
    return { error: (err as Error).message };
  }
  const dual = formatDualBookingSlot(booking.date, booking.time, booking);
  const params = new URLSearchParams({
    prefill: "1",
    name: booking.fullName,
    email: booking.email,
    phone: booking.whatsapp,
    notes: `Session ${booking.refId} on ${formatLongDate(booking.date)} (${dual.combinedTime}). ${booking.reason}`.slice(0, 500),
    source: "booking",
    bookingId: booking.refId,
  });
  return { url: `/sccg/candidates/new?${params.toString()}` };
}
