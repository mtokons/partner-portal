import { redirect } from "next/navigation";
import type { Expert } from "@/types";
import { getEffectiveUser } from "@/lib/effective-user";
import {
  getExpertById,
  getSessionsByExpert,
  getExpertPayments,
  getCustomerPackages,
  DEFAULT_SESSION_RATE_BDT,
} from "@/lib/sharepoint";
import { loadRate, fmtBdt } from "@/lib/serverCurrency";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import ExpertCharts from "@/components/expert/ExpertCharts";

function fmt(n: number, rate: number | null): string {
  return fmtBdt(n, rate, { compact: true });
}

import { getAdminFirestore } from "@/lib/firebase-admin";

export default async function ExpertDashboardPage() {
  const user = await getEffectiveUser();
  if (!user) redirect("/expert-login");

  // 1. Fetch data from SharePoint and Firestore
  let [[expert, sessions, payments], rate, dbProfile] = await Promise.all([
    Promise.all([
      getExpertById(user.expertId || user.id),
      getSessionsByExpert(user.expertId || user.id, user.email, user.name),
      getExpertPayments(user.expertId || user.id),
    ]),
    loadRate(),
    getAdminFirestore().collection("users").doc(user.id).get().then(s => s.data()),
  ]);

  if (!expert && user.email) {
    const { getExpertByEmail } = await import("@/lib/sharepoint");
    expert = await getExpertByEmail(user.email);
  }

  // 1b. Auto-provision if missing in SharePoint (Bypass manual review)
  if (!expert) {
    const { createExpert } = await import("@/lib/sharepoint");
    try {
      const expertData: Expert = {
        id: user.id,
        name: dbProfile?.displayName || user.name || "Expert",
        email: dbProfile?.email || user.email,
        phone: dbProfile?.phone || "",
        specialization: dbProfile?.specialization || "General",
        bio: "",
        status: "active",
        rating: 5,
        totalSessionsCompleted: 0,
        ratePerSession: 0,
        createdAt: new Date().toISOString(),
      };
      expert = await createExpert(expertData);
    } catch (err) {
      console.error("Auto-provision loop failed:", err);
    }
  }

  // 2. Handle failure to provision
  if (!expert) {
    const isPending = !dbProfile || dbProfile.status === "pending";
    
    return (
      <div className="flex flex-col flex-1 items-center justify-center min-h-[70vh] text-center px-4">
        {/* Auto-refresh when in finalizing state */}
        {!isPending && (
          <meta httpEquiv="refresh" content="3" />
        )}
        <div className={`h-20 w-20 ${isPending ? "bg-indigo-500/10" : "bg-emerald-500/10"} rounded-full flex items-center justify-center mb-6`}>
          <span className="text-4xl">{isPending ? "⏳" : "⚙️"}</span>
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          {isPending ? "Account Under Review" : "Finalizing Your Profile"}
        </h1>
        <p className="text-gray-500 max-w-md mx-auto">
          {isPending 
            ? "Your expert application is currently being reviewed by the SCCG administrators. You will receive access to your dashboard once approved."
            : "Your account has been approved! We are currently synchronizing your professional profile. This page will refresh automatically."}
        </p>
        {!isPending && (
          <Link 
            href="/expert/dashboard"
            className="mt-6 px-6 py-2 bg-emerald-600 text-white rounded-xl font-semibold hover:bg-emerald-700 transition-all inline-block"
          >
            Refresh Dashboard
          </Link>
        )}
      </div>
    );
  }
  // Get unique customer packages this expert is assigned to
  const packageIds = [...new Set(sessions.map((s) => s.customerPackageId))];
  const allPackages = await getCustomerPackages(undefined, undefined, user.id);
  const myPackages = allPackages.filter((p) => p.expertId === user.id);

  // Session stats
  const completed = sessions.filter((s) => s.status === "completed").length;
  const scheduled = sessions.filter((s) => s.status === "scheduled").length;
  const pending = sessions.filter((s) => s.status === "pending").length;

  // Honorarium earnings: recorded payment amounts, plus the current rate for completed sessions not yet recorded
  const HONORARIUM_BDT = expert.sessionRateBdt || DEFAULT_SESSION_RATE_BDT;
  const recordedSessionIds = new Set(payments.map((p) => String(p.sessionId)));
  const totalHonorariumBdt =
    payments.reduce((sum, p) => sum + (p.amount || HONORARIUM_BDT), 0) +
    sessions.filter((s) => s.status === "completed" && !recordedSessionIds.has(String(s.id))).length * HONORARIUM_BDT;
  const totalEarned = payments.filter((p) => p.status === "paid").reduce((sum, p) => sum + (p.amount || HONORARIUM_BDT), 0);
  const pendingApproval = payments.filter((p) => p.status === "eligible").reduce((sum, p) => sum + (p.amount || HONORARIUM_BDT), 0);
  const approved = Math.max(
    payments.filter((p) => p.status === "approved").reduce((sum, p) => sum + (p.amount || HONORARIUM_BDT), 0),
    Math.max(0, totalHonorariumBdt - totalEarned - pendingApproval)
  );
  const fmtHonorarium = (n: number) => `৳${Number(n || 0).toLocaleString("en-IN")} BDT`;

  // Upcoming sessions
  const upcomingSessions = sessions.filter((s) => s.status === "scheduled").slice(0, 5);
  // Recent completions
  const recentCompleted = sessions
    .filter((s) => s.status === "completed")
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime())
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Welcome back, {expert.name}</h1>
        <p className="text-gray-500 text-sm mt-1">{expert.specialization} · Rating: ⭐ {expert.rating}/5</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Link href="/expert/teaching" className="block group focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg">
          <Card className="transition-all duration-200 hover:shadow-lg hover:border-indigo-500/40 hover:scale-[1.01] cursor-pointer">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-gray-500 group-hover:text-indigo-600 transition-colors">Active Packages</CardTitle>
            </CardHeader>
            <CardContent><p className="text-2xl font-bold text-indigo-700">{myPackages.length}</p></CardContent>
          </Card>
        </Link>
        <Link href="/expert/sessions?status=completed" className="block group focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg">
          <Card className="transition-all duration-200 hover:shadow-lg hover:border-green-500/40 hover:scale-[1.01] cursor-pointer">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-gray-500 group-hover:text-green-600 transition-colors">Sessions Completed</CardTitle>
            </CardHeader>
            <CardContent><p className="text-2xl font-bold text-green-700">{completed}</p></CardContent>
          </Card>
        </Link>
        <Link href="/expert/sessions?status=scheduled" className="block group focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg">
          <Card className="transition-all duration-200 hover:shadow-lg hover:border-blue-500/40 hover:scale-[1.01] cursor-pointer">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-gray-500 group-hover:text-blue-600 transition-colors">Upcoming Sessions</CardTitle>
            </CardHeader>
            <CardContent><p className="text-2xl font-bold text-blue-700">{scheduled}</p></CardContent>
          </Card>
        </Link>
        <Link href="/expert/payments" className="block group focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg">
          <Card className="transition-all duration-200 hover:shadow-lg hover:border-gray-400 hover:scale-[1.01] cursor-pointer">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-gray-500 group-hover:text-gray-900 transition-colors">Total Honorarium</CardTitle>
            </CardHeader>
            <CardContent><p className="text-2xl font-bold text-gray-900">{fmtHonorarium(totalHonorariumBdt)}</p></CardContent>
          </Card>
        </Link>
      </div>

      {/* Earnings Summary */}
      <Card>
        <CardHeader><CardTitle>Earnings Summary (৳{HONORARIUM_BDT.toLocaleString("en-IN")} BDT / Session)</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-yellow-50 rounded-lg p-4">
              <p className="text-xs text-yellow-700 font-medium">Awaiting Approval</p>
              <p className="text-xl font-bold text-yellow-800 mt-1">{fmtHonorarium(pendingApproval)}</p>
            </div>
            <div className="bg-blue-50 rounded-lg p-4">
              <p className="text-xs text-blue-700 font-medium">Approved / Available</p>
              <p className="text-xl font-bold text-blue-800 mt-1">{fmtHonorarium(approved)}</p>
            </div>
            <div className="bg-green-50 rounded-lg p-4">
              <p className="text-xs text-green-700 font-medium">Paid Out</p>
              <p className="text-xl font-bold text-green-800 mt-1">{fmtHonorarium(totalEarned)}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Visual analytics */}
      <ExpertCharts
        sessions={[
          { name: "Completed", value: completed },
          { name: "Scheduled", value: scheduled },
          { name: "Pending", value: pending },
        ].filter((d) => d.value > 0)}
        earnings={[
          { name: "Awaiting", value: pendingApproval },
          { name: "Approved", value: approved },
          { name: "Paid Out", value: totalEarned },
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming Sessions */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Upcoming Sessions</CardTitle>
            <Link href="/expert/candidates" className="text-sm text-indigo-600 hover:underline">View all</Link>
          </CardHeader>
          <CardContent>
            {upcomingSessions.length === 0 ? (
              <p className="text-gray-500 text-sm">No upcoming sessions scheduled.</p>
            ) : (
              <div className="space-y-3">
                {upcomingSessions.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 py-2 border-b last:border-0">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{s.customerName}</p>
                      <p className="text-xs text-gray-500">
                        Session {s.sessionNumber}/{s.totalSessions} ·{" "}
                        {s.scheduledAt ? new Date(s.scheduledAt).toLocaleDateString("en-GB") : "TBD"}
                      </p>
                    </div>
                    <Link href={`/expert/sessions/${s.id}`} className="text-xs text-indigo-600 hover:underline">
                      Prepare
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Completions */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Completions</CardTitle>
            <Link href="/expert/candidates" className="text-sm text-indigo-600 hover:underline">View all</Link>
          </CardHeader>
          <CardContent>
            {recentCompleted.length === 0 ? (
              <p className="text-gray-500 text-sm">No completed sessions yet.</p>
            ) : (
              <div className="space-y-3">
                {recentCompleted.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 py-2 border-b last:border-0">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{s.customerName} — Session {s.sessionNumber}</p>
                      <p className="text-xs text-gray-500">
                        {s.completedAt ? new Date(s.completedAt).toLocaleDateString("en-GB") : ""}{" "}
                        {s.durationMinutes ? `· ${s.durationMinutes} min` : ""}
                        {s.customerRating ? ` · ⭐ ${s.customerRating}` : ""}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-green-700 border-green-200 bg-green-50">Done</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
