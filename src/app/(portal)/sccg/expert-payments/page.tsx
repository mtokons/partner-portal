import { requireSccgAdmin } from "@/lib/admin-guard";
import { fetchExpertPaymentsAction } from "../finance/actions";
import ExpertPaymentsClient from "./ExpertPaymentsClient";

export const dynamic = "force-dynamic";

export default async function SccgExpertPaymentsPage() {
  await requireSccgAdmin();
  const result = await fetchExpertPaymentsAction();
  if (!result.success || !result.data) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
        {result.error || "Failed to load expert payments."}
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Expert Payments & Withdrawal Requests</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            SCCG Admin Exclusive — Review, modify, change payout status, and add payment comments before or after paying.
          </p>
        </div>
        <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
          SCCG Admin Only
        </span>
      </div>
      <ExpertPaymentsClient payments={result.data} withdrawals={result.withdrawals || []} />
    </div>
  );
}