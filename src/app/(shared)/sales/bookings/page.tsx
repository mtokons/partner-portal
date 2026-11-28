import { redirect } from "next/navigation";
import { Calendar } from "lucide-react";
import { getEffectiveSession } from "@/lib/effective-user";
import { isAdminEquivalent } from "@/lib/admin-guard";
import { getAllSessionBookings, getBookingStaffRoster } from "@/lib/session-bookings";
import { berlinToday, isValidDateString } from "@/lib/session-booking-shared";
import type { SessionUser } from "@/types";
import { BookingsClient } from "./BookingsClient";

export const dynamic = "force-dynamic";

export default async function BookingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ date?: string; view?: string }>;
}) {
  const session = await getEffectiveSession();
  if (!session?.user) redirect("/login");

  const user = session.user as SessionUser;
  const roles = (user.roles || [user.role]) as string[];
  if (!isAdminEquivalent(roles)) redirect("/partner/dashboard");

  const [bookings, staffRoster, params] = await Promise.all([
    getAllSessionBookings().catch(() => []),
    getBookingStaffRoster().catch(() => []),
    searchParams ? searchParams.catch(() => ({})) : Promise.resolve({}),
  ]);

  const today = berlinToday();
  const initialDate = params?.date && isValidDateString(params.date) ? params.date : today;
  const initialView =
    params?.view === "week" || params?.view === "month" || params?.view === "list" || params?.view === "day"
      ? params.view
      : "day";

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="bg-card rounded-2xl border overflow-hidden">
        <div className="h-1.5" style={{ background: "linear-gradient(90deg,#111827 0%,#0F4C81 33%,#DC2626 66%,#F59E0B 100%)" }} />
        <div className="p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10">
            <Calendar className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Session Bookings &amp; Daily Calendar</h1>
            <p className="text-sm text-muted-foreground">
              1-on-1 mentorship sessions — daily schedule, calendar view, and SCCG staff/employee assignment
            </p>
          </div>
        </div>
      </div>
      <BookingsClient
        initialBookings={bookings}
        staffRoster={staffRoster}
        today={today}
        initialDate={initialDate}
        initialView={initialView}
      />
    </div>
  );
}
