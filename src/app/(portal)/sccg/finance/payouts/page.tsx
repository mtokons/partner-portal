import { requirePermission } from "@/lib/permissions";
import { fetchFinancePayoutsDataAction } from "./actions";
import PayoutsClient from "./PayoutsClient";

export const dynamic = "force-dynamic";

export default async function FinancePayoutsPage() {
  await requirePermission("payout.approve");
  const res = await fetchFinancePayoutsDataAction();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">
          Payouts &amp; Honorarium Disbursements
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Unified finance ledger for Career Consultancy honorariums (৳2,000 BDT/session), Language School teacher batch payouts, and partner commissions — migrated from <em>SCCG Expert Payment</em>.
        </p>
      </div>

      {!res.success || !res.data ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
          {res.error || "Failed to load payouts."}
        </div>
      ) : (
        <PayoutsClient
          initialPayouts={res.data.payouts}
          initialExpertPayments={res.data.expertPayments}
          initialExperts={res.data.experts}
          initialSessions={res.data.sessions}
          initialSchoolTeachers={res.data.schoolTeachers}
          initialSchoolBatches={res.data.schoolBatches}
        />
      )}
    </div>
  );
}