import { NextRequest, NextResponse } from "next/server";
import { validateBookingInput, isValidDateString, addDays, berlinToday, MAX_ADVANCE_DAYS } from "@/lib/session-booking-shared";
import { createSessionBooking, getBookedSlots, SlotTakenError, updateSessionBooking } from "@/lib/session-bookings";
import { scheduleBookingTeamsMeeting, sendBookingConfirmationEmail } from "@/lib/session-booking-email";

export const dynamic = "force-dynamic";

const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 10 * 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 6;
}

// GET /api/book?from=YYYY-MM-DD&to=YYYY-MM-DD -> { booked: { date: ["HH:mm"] } }
export async function GET(req: NextRequest) {
  const today = berlinToday();
  const from = req.nextUrl.searchParams.get("from") || today;
  const to = req.nextUrl.searchParams.get("to") || addDays(today, MAX_ADVANCE_DAYS);
  if (!isValidDateString(from) || !isValidDateString(to) || to < from || to > addDays(today, MAX_ADVANCE_DAYS + 31)) {
    return NextResponse.json({ error: "Invalid date range" }, { status: 400 });
  }
  try {
    const booked = await getBookedSlots(from, to);
    return NextResponse.json({ booked }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[book] slots failed:", (err as Error).message);
    return NextResponse.json({ error: "Could not load availability" }, { status: 503 });
  }
}

// POST /api/book -> 201 { booking } | 400 { errors } | 409 conflict
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const parsed = validateBookingInput(body);
  if (!parsed.ok) return NextResponse.json({ error: "Validation failed", errors: parsed.errors }, { status: 400 });

  try {
    const booking = await createSessionBooking(parsed.value);
    const meeting = await scheduleBookingTeamsMeeting(booking);
    if (meeting) {
      booking.meetingUrl = meeting.joinUrl;
      await updateSessionBooking(booking.id, booking, { meetingUrl: meeting.joinUrl }).catch((e) =>
        console.error("[book] saving Teams link failed:", (e as Error).message)
      );
    }
    void sendBookingConfirmationEmail(booking, { calendarEvent: meeting?.calendarEvent }).catch((e) =>
      console.error("[book] email failed:", (e as Error).message)
    );
    return NextResponse.json({ booking }, { status: 201 });
  } catch (err) {
    if (err instanceof SlotTakenError) {
      return NextResponse.json(
        { error: "This time slot has just been booked by someone else. Please pick another open slot." },
        { status: 409 }
      );
    }
    console.error("[book] create failed:", (err as Error).message);
    return NextResponse.json({ error: "Could not save your booking. Please try again." }, { status: 503 });
  }
}
