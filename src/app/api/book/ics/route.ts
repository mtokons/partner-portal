import { NextRequest, NextResponse } from "next/server";
import { buildIcs } from "@/lib/session-booking-shared";
import { findBookingByRef } from "@/lib/session-bookings";

export const dynamic = "force-dynamic";

// GET /api/book/ics?ref=SCCG-BKG-...&email=... -> RFC 5545 .ics download
export async function GET(req: NextRequest) {
  const ref = (req.nextUrl.searchParams.get("ref") || "").trim().toUpperCase();
  const email = (req.nextUrl.searchParams.get("email") || "").trim().toLowerCase();
  if (!/^SCCG-BKG-\d{4}-[A-Z0-9]{5}$/.test(ref) || !email) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const booking = await findBookingByRef(ref);
    if (!booking || booking.email.toLowerCase() !== email || booking.status === "cancelled") {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }
    return new NextResponse(buildIcs(booking), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${ref}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[book] ics failed:", (err as Error).message);
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
}
