import { requireSccgAccess } from "@/lib/admin-guard";
import { fetchSessionTrackerAction } from "./actions";
import SessionTrackerClient from "./SessionTrackerClient";

export const dynamic = "force-dynamic";

export default async function SessionTrackerPage() {
  await requireSccgAccess();
  const result = await fetchSessionTrackerAction();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Session Tracker &amp; Honorarium Ledger</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Consolidated expert session counts, Career Consultancy honorariums (৳2,000 BDT/session), Language School batch &amp; teacher payouts, and top expert leaderboard.
        </p>
      </div>
      {!result.success || !result.data ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
          {result.error || "Failed to load session tracker."}
        </div>
      ) : (
        <SessionTrackerClient
          initialSessions={result.data.sessions}
          initialExperts={result.data.experts}
          candidates={result.data.candidates}
          initialExpertPayments={result.data.expertPayments}
          initialSchoolTeachers={result.data.schoolTeachers}
          initialSchoolBatches={result.data.schoolBatches}
        />
      )}
    </div>
  );
}
