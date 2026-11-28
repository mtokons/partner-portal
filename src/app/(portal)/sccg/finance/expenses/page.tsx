import { requirePermission } from "@/lib/permissions";
import { getExpenses, getSccgExpenseRecords } from "@/lib/sharepoint";
import { getEurToRate } from "@/lib/currency";
import { createSccgExpenseAction } from "../actions";
import { Receipt, CalendarDays, StickyNote, Tag, Euro, Building2, Wallet } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

// Includes the categories used in the former "SCCG Expenses" SharePoint list so entries stay comparable.
const EXPENSE_CATEGORIES = [
  "OPEX",
  "CAPEX",
  "HR",
  "Salary",
  "Marketing and Promotions",
  "Development",
  "Events",
  "Founder Talk",
  "Language  School Teacher Fee",
  "Career Expert Fee",
  "Expert Management",
  "Donations",
  "Refund",
  "Office Rent",
  "Software & Subscriptions",
  "Travel & Transport",
  "Utilities",
  "Equipment & Hardware",
  "Professional Services",
  "Training & Development",
  "Others",
];

function fmt(amount: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(amount);
}

export default async function FinanceExpensesPage() {
  await requirePermission("payment.record");

  const [expensesRaw, sccgExpenseRecords, liveEurToBdtRate] = await Promise.all([
    getExpenses(),
    getSccgExpenseRecords().catch(() => []),
    getEurToRate("BDT").catch(() => 142.72),
  ]);
  const expenses = expensesRaw.sort((a, b) => b.date.localeCompare(a.date));

  const totalExpenses = expenses.reduce((sum, e) => sum + (e.amountEur ?? e.amount), 0);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const monthlyExpenses = expenses
    .filter((e) => e.date.startsWith(thisMonth))
    .reduce((sum, e) => sum + (e.amountEur ?? e.amount), 0);

  const byCategory: Record<string, number> = {};
  for (const e of expenses) {
    byCategory[e.category] = (byCategory[e.category] ?? 0) + (e.amountEur ?? e.amount);
  }
  const topCategory = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0];

  const hasnainExpensesBdt = sccgExpenseRecords
    .filter((e) => e.custodianKey === "hasnain" || e.custodianKey === "admin_hasnain")
    .reduce((s, e) => s + e.amountBdt, 0);
  const rabiulExpensesBdt = sccgExpenseRecords
    .filter((e) => e.custodianKey === "rabiul")
    .reduce((s, e) => s + e.amountBdt, 0);

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Receipt className="h-6 w-6 text-red-500" />
            Expenses &amp; Custodian Outflows
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Record operating expenses paid from <strong>hasnain@mysccg.de (PayPal / Bangladesh Bank)</strong> or <strong>rabiul@mysccg.de (bKash)</strong>. Syncs live to Power BI Income vs Expense &amp; Cash-in-Hand.
          </p>
        </div>
        <Link
          href="/sccg/power-bi"
          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow hover:bg-amber-400"
        >
          Open Live Income vs Expense &amp; Cash-in-Hand Report →
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
          <p className="text-xs font-bold text-sky-600 dark:text-sky-400 uppercase tracking-wide flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> Paid by hasnain@mysccg.de
          </p>
          <p className="mt-2 text-2xl font-black text-red-600">৳{Math.round(hasnainExpensesBdt).toLocaleString("en-US")}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">PayPal &amp; Bangladesh Bank Outflows</p>
        </div>
        <div className="rounded-xl border border-pink-500/30 bg-pink-500/5 p-4">
          <p className="text-xs font-bold text-pink-600 dark:text-pink-400 uppercase tracking-wide flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5" /> Paid by rabiul@mysccg.de
          </p>
          <p className="mt-2 text-2xl font-black text-red-600">৳{Math.round(rabiulExpensesBdt).toLocaleString("en-US")}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">bKash Outflows</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wide">Portal Ledger Expenses (EUR)</p>
          <p className="mt-2 text-2xl font-bold text-red-600">{fmt(totalExpenses)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">This Month: {fmt(monthlyExpenses)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wide">Top Category</p>
          <p className="mt-2 text-2xl font-bold text-foreground truncate">{topCategory?.[0] ?? "—"}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{topCategory ? fmt(topCategory[1]) : "No data yet"}</p>
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <Tag className="h-4 w-4 text-red-500" />
          Record New Expense (With Paying Custodian Account &amp; Gateway)
        </h2>

        <form action={createSccgExpenseAction} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="expense-custodian" className="text-xs font-bold text-foreground">
                Paid By Account (Custodian)
              </label>
              <select
                id="expense-custodian"
                name="custodianKey"
                required
                defaultValue="hasnain"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm font-medium focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="hasnain">Muhammad Hasnain (hasnain@mysccg.de — PayPal / BD Bank)</option>
                <option value="rabiul">Rabiul H Chowdhury (rabiul@mysccg.de — bKash)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="expense-gateway" className="text-xs font-bold text-foreground">
                Payment Gateway Used
              </label>
              <select
                id="expense-gateway"
                name="gateway"
                required
                defaultValue="BD Bank Account"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm font-medium focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="BD Bank Account">BD Bank Account — City Bank PLC (hasnain@mysccg.de)</option>
                <option value="Paypal">PayPal — mhasnainn@hotmail.com (hasnain@mysccg.de)</option>
                <option value="Bkash">bKash — +880 1835-898287 (rabiul@mysccg.de)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="expense-category" className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <Tag className="h-3.5 w-3.5" /> Category (Expense Type)
              </label>
              <select
                id="expense-category"
                name="category"
                required
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">— Select category —</option>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="expense-desc" className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <StickyNote className="h-3.5 w-3.5" /> Description / Details
              </label>
              <input
                id="expense-desc"
                name="description"
                required
                type="text"
                placeholder="e.g. Office rent / Marketing campaign"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end">
            <div className="flex flex-col gap-1">
              <label htmlFor="expense-amount-bdt" className="text-xs font-bold text-red-600 dark:text-red-400">
                Amount in BDT (৳)
              </label>
              <input
                id="expense-amount-bdt"
                name="amountBdt"
                type="number"
                min="0"
                step="1"
                placeholder="e.g. 25000"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm font-bold focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="expense-amount" className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <Euro className="h-3.5 w-3.5" /> OR Amount (EUR €)
              </label>
              <input
                id="expense-amount"
                name="amount"
                type="number"
                min="0"
                step="0.01"
                placeholder="Auto-calculated if BDT given"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="expense-rate" className="text-xs font-medium text-muted-foreground">
                EUR → BDT Conversion Rate (Live)
              </label>
              <input
                id="expense-rate"
                name="conversionRate"
                type="number"
                defaultValue={liveEurToBdtRate.toFixed(2)}
                step="0.01"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="expense-date" className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" /> Date
              </label>
              <input
                id="expense-date"
                name="date"
                type="date"
                required
                defaultValue={new Date().toISOString().slice(0, 10)}
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="h-10 px-6 rounded-md bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
            >
              Record Expense
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold text-foreground">Expense History</h2>
          <span className="text-xs text-muted-foreground">{expenses.length} records</span>
        </div>
        {expenses.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">No expenses recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Date</th>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Category</th>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Description</th>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {expenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{expense.date?.slice(0, 10)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400">
                        {expense.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground max-w-xs truncate">{expense.description}</td>
                    <td className="px-4 py-3 text-right font-semibold text-red-600">{fmt(expense.amountEur ?? expense.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
