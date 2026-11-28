import { requireSccgAccess } from "@/lib/admin-guard";
import { fetchPowerBiDatasetAction } from "../finance/reports/actions";
import FinanceReportsClient from "../finance/reports/FinanceReportsClient";

export const dynamic = "force-dynamic";

export default async function SccgPowerBiPage() {
  await requireSccgAccess();
  const res = await fetchPowerBiDatasetAction();

  if (!res.success || !res.data) {
    return (
      <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
        {res.error || "Failed to load Power BI reporting hub."}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <FinanceReportsClient {...res.data} initialTab="income-vs-expense-pbi" />
    </div>
  );
}
