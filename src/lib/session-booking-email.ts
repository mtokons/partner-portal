import {
  sendEmailViaGraph,
  sendMimeCalendarEmailViaGraph,
  type EmailAttachment,
} from "@/lib/email";
import {
  bookingWindow,
  buildIcs,
  formatDualBookingSlot,
  formatLongDate,
  googleCalendarUrl,
  SESSION_MINUTES,
  type SessionBooking,
} from "@/lib/session-booking-shared";

const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ORGANIZER = process.env.O365_SENDER_USER_ID || "portal@mysccg.de";
const ORGANIZER_NAME = "SCCG Career Lab Germany";

const DEFAULT_BOOKING_ADMINS: Array<{ email: string; name: string }> = [
  { email: "service@mysccg.de", name: "SCCG Service" },
  { email: "faria@mysccg.de", name: "Faria Tabassum" },
  { email: "rabiul@mysccg.de", name: "Rabiul H Chowdhury" },
];

/** Recipients notified on booking emails and invited to the Teams calendar event. Add extras via BOOKING_ADMIN_EMAILS. */
export function getBookingAdminRecipients(): Array<{ email: string; name: string }> {
  const byEmail = new Map<string, { email: string; name: string }>();
  for (const r of DEFAULT_BOOKING_ADMINS) {
    byEmail.set(r.email.toLowerCase(), r);
  }
  for (const raw of (process.env.BOOKING_ADMIN_EMAILS || "").split(",")) {
    const email = raw.trim().toLowerCase();
    if (email.includes("@") && !byEmail.has(email)) {
      byEmail.set(email, { email, name: email });
    }
  }
  return Array.from(byEmail.values());
}

export function getBookingAdminEmails(): string[] {
  return getBookingAdminRecipients().map((r) => r.email);
}

/**
 * Creates a Microsoft Teams meeting for the booking as an Outlook calendar event
 * (invites go to the candidate and admins). Returns the join URL and whether a calendar event exists.
 */
export async function scheduleBookingTeamsMeeting(
  b: SessionBooking
): Promise<{ joinUrl: string; calendarEvent: boolean } | null> {
  try {
    const { createMsTeamsMeeting } = await import("@/lib/graph");
    const { start } = bookingWindow(b.date, b.time);
    const meeting = await createMsTeamsMeeting(
      ORGANIZER,
      `SCCG 1-on-1 Session — ${b.fullName} (${b.refId})`,
      start.toISOString(),
      [{ email: b.email, name: b.fullName }, ...getBookingAdminRecipients()],
      {
        durationMinutes: SESSION_MINUTES,
        bodyHtml: `<p>SCCG 1-on-1 advisory session (${SESSION_MINUTES} minutes) via Microsoft Teams.</p>
          <p><strong>Booking ID:</strong> ${esc(b.refId)}<br/><strong>Candidate:</strong> ${esc(b.fullName)}<br/>
          <strong>WhatsApp:</strong> ${esc(b.whatsapp)}<br/><strong>Email:</strong> ${esc(b.email)}<br/>
          <strong>Topic:</strong> ${esc(b.reason)}</p>`,
      }
    );
    return { joinUrl: meeting.joinWebUrl, calendarEvent: !!meeting.calendarEvent };
  } catch (err) {
    console.error("[book] Teams meeting creation failed:", (err as Error).message);
    return null;
  }
}

function buildBookingEmailHtml(b: SessionBooking): string {
  const joinBtn = b.meetingUrl
    ? `<div style="margin:20px 0">
         <a href="${esc(b.meetingUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#5B5FC7;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;font-size:14px">
           Join Microsoft Teams Meeting
         </a>
         <a href="${esc(googleCalendarUrl(b))}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-left:8px;background:#0F4C81;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 18px;border-radius:8px;font-size:14px">
           Add to Google Calendar
         </a>
       </div>`
    : "";

  const meetingRow = b.meetingUrl
    ? `<a href="${esc(b.meetingUrl)}" style="color:#0F4C81;font-weight:bold">Join Microsoft Teams meeting</a>`
    : "Microsoft Teams (link shared after confirmation)";

  const waDigits = b.whatsapp.replace(/\D/g, "");
  const waHref = `https://wa.me/${waDigits}`;

  const heading = "Your SCCG session is booked";

  const intro = `<p>Dear ${esc(b.fullName)},</p>
       <p>Thank you for booking a ${SESSION_MINUTES}-minute 1-on-1 session with SCCG. A Microsoft Teams calendar invitation is included with this email.</p>`;

  const staffRow = b.assignedStaffName
    ? `<tr><td style="padding:6px 0;color:#64748b">Assigned Advisor</td><td><strong>${esc(b.assignedStaffName)}</strong>${
        b.assignedStaffEmail ? ` (<a href="mailto:${esc(b.assignedStaffEmail)}" style="color:#0F4C81">${esc(b.assignedStaffEmail)}</a>)` : ""
      }</td></tr>`
    : "";

  const dual = formatDualBookingSlot(b.date, b.time, b);

  const detailsRows = `
        <tr><td style="padding:6px 0;color:#64748b;width:140px">Date</td><td><strong>${esc(formatLongDate(b.date))}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Local Time</td><td><strong>${esc(dual.localLine)}</strong> (${SESSION_MINUTES} min)</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">German Time</td><td><strong>${esc(dual.berlinLine)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Mode</td><td>${meetingRow}</td></tr>
        ${staffRow}
        <tr><td style="padding:6px 0;color:#64748b">Candidate</td><td><strong>${esc(b.fullName)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Email</td><td><a href="mailto:${esc(b.email)}" style="color:#0F4C81">${esc(b.email)}</a></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">WhatsApp</td><td><a href="${esc(waHref)}" style="color:#16A34A;font-weight:bold">${esc(b.whatsapp)}</a></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Residence</td><td>${esc(b.residence)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Profession</td><td>${esc(b.profession)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Qualification</td><td>${esc(b.qualification)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Heard From</td><td>${esc(b.source)}${b.referencePerson ? ` (Ref: ${esc(b.referencePerson)})` : ""}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;vertical-align:top">Topic / Goal</td><td>${esc(b.reason)}</td></tr>`;

  return `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
    <div style="height:6px;background:linear-gradient(90deg,#111827 0%,#0F4C81 33%,#DC2626 66%,#F59E0B 100%)"></div>
    <div style="padding:24px;color:#111827">
      <h2 style="margin:0 0 4px;color:#0F4C81">${heading}</h2>
      <p style="margin:0 0 16px;color:#475569">Booking ID <strong>${esc(b.refId)}</strong></p>
      ${intro}
      ${joinBtn}
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        ${detailsRows}
      </table>
      <p style="color:#64748b;font-size:12px;margin-top:20px">SCCG — Study &amp; Career Coach Germany, Hamburg · <a href="https://portal.mysccg.de/sales/bookings" style="color:#0F4C81">Manage Bookings</a></p>
    </div>
  </div>`;
}

export async function sendBookingConfirmationEmail(b: SessionBooking, opts: { calendarEvent?: boolean } = {}): Promise<void> {
  const admins = getBookingAdminRecipients().filter((r) => r.email !== b.email.toLowerCase());
  const extraStaff =
    b.assignedStaffEmail &&
    b.assignedStaffEmail.includes("@") &&
    b.assignedStaffEmail.toLowerCase() !== b.email.toLowerCase() &&
    !admins.some((a) => a.email.toLowerCase() === b.assignedStaffEmail!.toLowerCase())
      ? [{ email: b.assignedStaffEmail, name: b.assignedStaffName || b.assignedStaffEmail }]
      : [];
  const allAttendees = [{ email: b.email, name: b.fullName }, ...admins, ...extraStaff];
  const dual = formatDualBookingSlot(b.date, b.time, b);
  const subject = `Session booked — ${formatLongDate(b.date)}, ${dual.combinedTime} (${b.refId})`;

  const icsRequest = buildIcs(b, {
    method: "REQUEST",
    organizer: { email: ORGANIZER, name: ORGANIZER_NAME },
    attendees: allAttendees,
  });

  const html = buildBookingEmailHtml(b);

  // Note: Exchange Online automatically expands all `ATTENDEE` entries in a `method=REQUEST`
  // calendar MIME message into envelope recipients. Sending a single MIME message addressed to
  // `allAttendees` delivers exactly ONE email + calendar invite to the client and to each
  // admin (`service@mysccg.de`, `faria@mysccg.de`, `rabiul@mysccg.de`).
  try {
    await sendMimeCalendarEmailViaGraph({
      fromEmail: ORGANIZER,
      fromName: ORGANIZER_NAME,
      to: allAttendees,
      subject,
      htmlBody: html,
      icsContent: icsRequest,
      method: "REQUEST",
      attachmentName: `SCCG-Session-${b.refId}.ics`,
    });
  } catch (mimeErr) {
    console.warn("[book] MIME calendar send failed, falling back to JSON sendMail:", (mimeErr as Error).message);
    const attachments: EmailAttachment[] = opts.calendarEvent
      ? []
      : [{ name: `SCCG-Session-${b.refId}.ics`, contentType: "text/calendar", contentBase64: Buffer.from(icsRequest).toString("base64") }];
    await sendEmailViaGraph({
      to: b.email,
      toName: b.fullName,
      subject,
      htmlBody: html,
      cc: admins,
      attachments,
      skipWhatsApp: true,
    });
  }
}

export async function sendBookingCancellationEmail(b: SessionBooking): Promise<void> {
  const admins = getBookingAdminRecipients().filter((r) => r.email !== b.email.toLowerCase());
  const extraStaff =
    b.assignedStaffEmail &&
    b.assignedStaffEmail.includes("@") &&
    b.assignedStaffEmail.toLowerCase() !== b.email.toLowerCase() &&
    !admins.some((a) => a.email.toLowerCase() === b.assignedStaffEmail!.toLowerCase())
      ? [{ email: b.assignedStaffEmail, name: b.assignedStaffName || b.assignedStaffEmail }]
      : [];
  const allAttendees = [{ email: b.email, name: b.fullName }, ...admins, ...extraStaff];
  const dual = formatDualBookingSlot(b.date, b.time, b);
  const subject = `Canceled: SCCG Session — ${formatLongDate(b.date)}, ${dual.combinedTime} (${b.refId})`;

  const icsCancel = buildIcs(b, {
    method: "CANCEL",
    organizer: { email: ORGANIZER, name: ORGANIZER_NAME },
    attendees: allAttendees,
    sequence: 1,
  });

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
    <div style="height:6px;background:#DC2626"></div>
    <div style="padding:24px;color:#111827">
      <h2 style="margin:0 0 4px;color:#DC2626">SCCG session cancelled</h2>
      <p style="margin:0 0 16px;color:#475569">Booking ID <strong>${esc(b.refId)}</strong></p>
      <p>The 1-on-1 session for <strong>${esc(b.fullName)}</strong> on <strong>${esc(formatLongDate(b.date))} (${esc(dual.combinedTime)})</strong> has been cancelled and removed from the calendar.</p>
    </div>
  </div>`;

  await sendMimeCalendarEmailViaGraph({
    fromEmail: ORGANIZER,
    fromName: ORGANIZER_NAME,
    to: allAttendees,
    subject,
    htmlBody: html,
    icsContent: icsCancel,
    method: "CANCEL",
    attachmentName: `SCCG-Session-Cancel-${b.refId}.ics`,
  }).catch((err) => console.warn("[book] Cancellation calendar email failed:", (err as Error).message));
}

export async function sendBookingStaffAssignmentEmail(
  b: SessionBooking,
  assignedBy?: string
): Promise<void> {
  if (!b.assignedStaffEmail || !b.assignedStaffEmail.includes("@")) return;
  const staffRecipient = {
    email: b.assignedStaffEmail.toLowerCase(),
    name: b.assignedStaffName || b.assignedStaffEmail,
  };
  const admins = getBookingAdminRecipients().filter(
    (r) => r.email.toLowerCase() !== staffRecipient.email && r.email.toLowerCase() !== b.email.toLowerCase()
  );
  const attendees = [
    { email: b.email, name: b.fullName },
    staffRecipient,
    ...admins,
  ];
  const dual = formatDualBookingSlot(b.date, b.time, b);
  const subject = `Assigned to you: SCCG 1-on-1 Session — ${b.fullName} (${formatLongDate(b.date)}, ${dual.combinedTime})`;

  const icsRequest = buildIcs(b, {
    method: "REQUEST",
    organizer: { email: ORGANIZER, name: ORGANIZER_NAME },
    attendees,
  });

  const waDigits = b.whatsapp.replace(/\D/g, "");
  const waHref = `https://wa.me/${waDigits}`;
  const joinBtn = b.meetingUrl
    ? `<div style="margin:16px 0">
         <a href="${esc(b.meetingUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#5B5FC7;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px;font-size:14px">
           Join Microsoft Teams Meeting
         </a>
         <a href="https://portal.mysccg.de/sales/bookings?date=${encodeURIComponent(b.date)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-left:8px;background:#0F4C81;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px;font-size:14px">
           Open Booking Calendar
         </a>
       </div>`
    : `<div style="margin:16px 0">
         <a href="https://portal.mysccg.de/sales/bookings?date=${encodeURIComponent(b.date)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#0F4C81;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px;font-size:14px">
           Open Booking Calendar
         </a>
       </div>`;

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
    <div style="height:6px;background:linear-gradient(90deg,#111827 0%,#0F4C81 33%,#DC2626 66%,#F59E0B 100%)"></div>
    <div style="padding:24px;color:#111827">
      <h2 style="margin:0 0 4px;color:#0F4C81">Session Assigned to You</h2>
      <p style="margin:0 0 16px;color:#475569">Booking ID <strong>${esc(b.refId)}</strong>${assignedBy ? ` · Assigned by ${esc(assignedBy)}` : ""}</p>
      <p>Hi <strong>${esc(staffRecipient.name)}</strong>,</p>
      <p>You have been assigned to host this ${SESSION_MINUTES}-minute 1-on-1 mentorship session with <strong>${esc(b.fullName)}</strong>. A calendar invitation is attached.</p>
      ${joinBtn}
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:6px 0;color:#64748b;width:140px">Date</td><td><strong>${esc(formatLongDate(b.date))}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Local / BD Time</td><td><strong>${esc(dual.localLine)}</strong> (${SESSION_MINUTES} min)</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">German Time</td><td><strong>${esc(dual.berlinLine)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Candidate</td><td><strong>${esc(b.fullName)}</strong></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Email</td><td><a href="mailto:${esc(b.email)}" style="color:#0F4C81">${esc(b.email)}</a></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">WhatsApp</td><td><a href="${esc(waHref)}" style="color:#16A34A;font-weight:bold">${esc(b.whatsapp)}</a></td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Residence</td><td>${esc(b.residence)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Profession</td><td>${esc(b.profession)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">Qualification</td><td>${esc(b.qualification)}</td></tr>
        <tr><td style="padding:6px 0;color:#64748b;vertical-align:top">Topic / Goal</td><td>${esc(b.reason)}</td></tr>
        ${b.adminNotes ? `<tr><td style="padding:6px 0;color:#64748b;vertical-align:top">Internal Notes</td><td>${esc(b.adminNotes)}</td></tr>` : ""}
      </table>
      <p style="color:#64748b;font-size:12px;margin-top:20px">SCCG — Study &amp; Career Coach Germany, Hamburg · <a href="https://portal.mysccg.de/sales/bookings" style="color:#0F4C81">Manage Bookings</a></p>
    </div>
  </div>`;

  try {
    await sendMimeCalendarEmailViaGraph({
      fromEmail: ORGANIZER,
      fromName: ORGANIZER_NAME,
      to: [staffRecipient],
      subject,
      htmlBody: html,
      icsContent: icsRequest,
      method: "REQUEST",
      attachmentName: `SCCG-Session-${b.refId}.ics`,
    });
  } catch (mimeErr) {
    console.warn("[book] Staff assignment MIME calendar send failed, falling back to JSON sendMail:", (mimeErr as Error).message);
    await sendEmailViaGraph({
      to: staffRecipient.email,
      toName: staffRecipient.name,
      subject,
      htmlBody: html,
      attachments: [
        {
          name: `SCCG-Session-${b.refId}.ics`,
          contentType: "text/calendar",
          contentBase64: Buffer.from(icsRequest).toString("base64"),
        },
      ],
      skipWhatsApp: true,
    }).catch((err) => console.warn("[book] Staff assignment fallback email failed:", (err as Error).message));
  }
}

export async function sendBookingRescheduledEmail(
  b: SessionBooking,
  previous: { date: string; time: string },
  updatedBy?: string
): Promise<void> {
  const admins = getBookingAdminRecipients().filter((r) => r.email.toLowerCase() !== b.email.toLowerCase());
  const extraStaff =
    b.assignedStaffEmail &&
    b.assignedStaffEmail.includes("@") &&
    b.assignedStaffEmail.toLowerCase() !== b.email.toLowerCase() &&
    !admins.some((a) => a.email.toLowerCase() === b.assignedStaffEmail!.toLowerCase())
      ? [{ email: b.assignedStaffEmail, name: b.assignedStaffName || b.assignedStaffEmail }]
      : [];
  const allAttendees = [{ email: b.email, name: b.fullName }, ...admins, ...extraStaff];

  const newDual = formatDualBookingSlot(b.date, b.time, b);
  const prevDual = formatDualBookingSlot(previous.date, previous.time, b);
  const subject = `Updated Appointment: SCCG 1-on-1 Session — ${formatLongDate(b.date)}, ${newDual.combinedTime} (${b.refId})`;

  const icsUpdate = buildIcs(b, {
    method: "REQUEST",
    organizer: { email: ORGANIZER, name: ORGANIZER_NAME },
    attendees: allAttendees,
    sequence: 2,
  });

  const joinBtn = b.meetingUrl
    ? `<div style="margin:18px 0">
         <a href="${esc(b.meetingUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#5B5FC7;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;font-size:14px">
           Join Microsoft Teams Meeting
         </a>
       </div>`
    : "";

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
    <div style="height:6px;background:linear-gradient(90deg,#111827 0%,#0F4C81 33%,#DC2626 66%,#F59E0B 100%)"></div>
    <div style="padding:24px;color:#111827">
      <h2 style="margin:0 0 4px;color:#0F4C81">Your SCCG 1-on-1 Session Has Been Rescheduled</h2>
      <p style="margin:0 0 16px;color:#475569">Booking ID <strong>${esc(b.refId)}</strong>${updatedBy ? ` · Updated by ${esc(updatedBy)}` : ""}</p>
      <p>Dear <strong>${esc(b.fullName)}</strong>,</p>
      <p>Your ${SESSION_MINUTES}-minute 1-on-1 career mentorship session with SCCG has been updated to a new date and time. Please find the updated details and calendar invitation below:</p>
      ${joinBtn}
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 16px;margin:14px 0">
        <p style="margin:0 0 6px;font-size:12px;font-weight:bold;color:#166534;text-transform:uppercase">New Appointment Time</p>
        <p style="margin:0;font-size:14px;color:#111827"><strong>Date:</strong> ${esc(formatLongDate(b.date))}</p>
        <p style="margin:4px 0 0;font-size:14px;color:#111827"><strong>Local / BD Time:</strong> ${esc(newDual.localLine)} (${SESSION_MINUTES} min)</p>
        <p style="margin:4px 0 0;font-size:14px;color:#111827"><strong>German Time:</strong> ${esc(newDual.berlinLine)}</p>
      </div>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 16px;margin:10px 0;color:#64748b;font-size:13px">
        <p style="margin:0"><strong>Previous Slot:</strong> <span style="text-decoration:line-through">${esc(formatLongDate(previous.date))} · ${esc(prevDual.combinedTime)}</span></p>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:14px">
        <tr><td style="padding:6px 0;color:#64748b;width:140px">Candidate</td><td><strong>${esc(b.fullName)}</strong> (${esc(b.email)})</td></tr>
        <tr><td style="padding:6px 0;color:#64748b">WhatsApp</td><td>${esc(b.whatsapp)}</td></tr>
        ${b.assignedStaffName ? `<tr><td style="padding:6px 0;color:#64748b">Assigned Advisor</td><td><strong>${esc(b.assignedStaffName)}</strong>${b.assignedStaffEmail ? ` (${esc(b.assignedStaffEmail)})` : ""}</td></tr>` : ""}
        <tr><td style="padding:6px 0;color:#64748b">Topic</td><td>${esc(b.reason)}</td></tr>
      </table>
      <p style="color:#64748b;font-size:12px;margin-top:20px">SCCG — Study &amp; Career Coach Germany, Hamburg · <a href="mailto:service@mysccg.de" style="color:#0F4C81">service@mysccg.de</a></p>
    </div>
  </div>`;

  try {
    await sendMimeCalendarEmailViaGraph({
      fromEmail: ORGANIZER,
      fromName: ORGANIZER_NAME,
      to: allAttendees,
      subject,
      htmlBody: html,
      icsContent: icsUpdate,
      method: "REQUEST",
      attachmentName: `SCCG-Session-${b.refId}.ics`,
    });
  } catch (mimeErr) {
    console.warn("[book] Reschedule MIME calendar send failed, falling back to JSON sendMail:", (mimeErr as Error).message);
    await sendEmailViaGraph({
      to: b.email,
      toName: b.fullName,
      subject,
      htmlBody: html,
      cc: [...admins, ...extraStaff],
      attachments: [
        {
          name: `SCCG-Session-${b.refId}.ics`,
          contentType: "text/calendar",
          contentBase64: Buffer.from(icsUpdate).toString("base64"),
        },
      ],
      skipWhatsApp: true,
    }).catch((err) => console.warn("[book] Reschedule fallback email failed:", (err as Error).message));
  }
}
