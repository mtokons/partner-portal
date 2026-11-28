import { requirePermission } from "@/lib/permissions";
import { getCustomers, getSccgIncomeRecords, getTransactions } from "@/lib/sharepoint";
import { getEurToRate } from "@/lib/currency";
import { recordIncomeAction } from "../actions";
import { TrendingUp, Euro, CalendarDays, User2, StickyNote, BadgeCheck, Building2, Wallet } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

function fmt(amount: number) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(amount);
}

export default async function FinanceIncomePage() {
  await requirePermission("payment.record");

  const [customers, transactions, sccgIncomeRecords, liveEurToBdtRate] = await Promise.all([
    getCustomers(),
    getTransactions(),
    getSccgIncomeRecords().catch(() => []),
    getEurToRate("BDT").catch(() => 142.72),
  ]);

  // Only income-type transactions (purchase / payment)
  const incomeEntries = transactions
    .filter((t) => t.type === "purchase" || t.type === "payment")
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalIncome = incomeEntries.reduce((sum, t) => sum + (t.amountEur ?? t.amount), 0);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const monthlyIncome = incomeEntries
    .filter((t) => t.date.startsWith(thisMonth))
    .reduce((sum, t) => sum + (t.amountEur ?? t.amount), 0);

  // Custodian / Gateway breakdowns from SharePoint SCCG Income
  const hasnainReceipts = sccgIncomeRecords.filter((r) => r.custodianKey === "hasnain" || r.custodianKey === "admin_hasnain");
  const rabiulReceipts = sccgIncomeRecords.filter((r) => r.custodianKey === "rabiul");
  const hasnainGrossBdt = hasnainReceipts.reduce((s, r) => s + r.amountBdt, 0);
  const hasnainSccgBdt = hasnainReceipts.reduce((s, r) => s + r.sccgIncomeBdt, 0);
  const rabiulGrossBdt = rabiulReceipts.reduce((s, r) => s + r.amountBdt, 0);
  const rabiulSccgBdt = rabiulReceipts.reduce((s, r) => s + r.sccgIncomeBdt, 0);

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-emerald-500" />
            Income &amp; Payment Gateway Entry
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Record payments received via <strong>bKash (rabiul@mysccg.de)</strong> or <strong>PayPal &amp; Bangladesh Bank (hasnain@mysccg.de)</strong>. Syncs live to Power BI Income vs Expense &amp; Cash-in-Hand report.
          </p>
        </div>
        <Link
          href="/sccg/power-bi"
          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow hover:bg-amber-400"
        >
          Open Live Income vs Expense &amp; Cash-in-Hand Report →
        </Link>
      </div>

      {/* Gateway Custodian Live Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
          <p className="text-xs font-bold text-sky-600 dark:text-sky-400 uppercase tracking-wide flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> hasnain@mysccg.de (PayPal &amp; BD Bank)
          </p>
          <p className="mt-2 text-2xl font-black text-foreground">৳{Math.round(hasnainGrossBdt).toLocaleString("en-US")}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            SCCG Share: <strong>৳{Math.round(hasnainSccgBdt).toLocaleString("en-US")}</strong> · {hasnainReceipts.length} receipts
          </p>
        </div>
        <div className="rounded-xl border border-pink-500/30 bg-pink-500/5 p-4">
          <p className="text-xs font-bold text-pink-600 dark:text-pink-400 uppercase tracking-wide flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5" /> rabiul@mysccg.de (bKash)
          </p>
          <p className="mt-2 text-2xl font-black text-foreground">৳{Math.round(rabiulGrossBdt).toLocaleString("en-US")}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            SCCG Share: <strong>৳{Math.round(rabiulSccgBdt).toLocaleString("en-US")}</strong> · {rabiulReceipts.length} receipts
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wide">Portal Ledger Income (EUR)</p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">{fmt(totalIncome)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">This Month: {fmt(monthlyIncome)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground uppercase tracking-wide">Combined SCCG Net Income</p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">
            ৳{Math.round(hasnainSccgBdt + rabiulSccgBdt).toLocaleString("en-US")}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{sccgIncomeRecords.length} SharePoint SCCG Income rows</p>
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <Euro className="h-4 w-4 text-emerald-500" />
          Record New Income (With Custodian Account &amp; Payment Gateway)
        </h2>
        <p className="text-xs text-muted-foreground">
          Select which custodian received the payment (<strong>hasnain@mysccg.de</strong> for PayPal / Bangladesh Bank or <strong>rabiul@mysccg.de</strong> for bKash). Both the Portal Ledger and the SharePoint <strong>SCCG Income</strong> Power BI dataset are updated in real time.
        </p>

        <form action={recordIncomeAction} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="income-custodian" className="text-xs font-bold text-foreground">
                Received By Account (Custodian)
              </label>
              <select
                id="income-custodian"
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
              <label htmlFor="income-gateway" className="text-xs font-bold text-foreground">
                Payment Gateway
              </label>
              <select
                id="income-gateway"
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
              <label htmlFor="income-category" className="text-xs font-medium text-muted-foreground">
                Income Category
              </label>
              <select
                id="income-category"
                name="incomeCategory"
                defaultValue="Consultation Service"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="Consultation Service">Consultation Service</option>
                <option value="Language Class">Language Class</option>
                <option value="Package">Package / Career Program</option>
                <option value="B2B / Partner">B2B / Partner Settlement</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="income-client" className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <User2 className="h-3.5 w-3.5" /> Client (Optional for Direct)
              </label>
              <select
                id="income-client"
                name="clientId"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="SCCG-DIRECT">— Direct / General Client —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.email ? `(${c.email})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="income-amount-bdt" className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                Gross Amount Received (BDT ৳)
              </label>
              <input
                id="income-amount-bdt"
                name="amountBdt"
                type="number"
                min="0"
                step="1"
                placeholder="e.g. 12500"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm font-bold focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="income-amount" className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <Euro className="h-3.5 w-3.5" /> OR Amount (EUR €)
              </label>
              <input
                id="income-amount"
                name="amount"
                type="number"
                min="0"
                step="0.01"
                placeholder="Auto-calculated if BDT given"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="income-rate" className="text-xs font-medium text-muted-foreground">
                EUR → BDT Conversion Rate (Live)
              </label>
              <input
                id="income-rate"
                name="conversionRate"
                type="number"
                defaultValue={liveEurToBdtRate.toFixed(2)}
                step="0.01"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="income-expert-share" className="text-xs font-medium text-muted-foreground">
                Expert Portion % (Default 40%)
              </label>
              <input
                id="income-expert-share"
                name="expertSharePct"
                type="number"
                min="0"
                max="100"
                defaultValue="40"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="income-type" className="text-xs font-medium text-muted-foreground">
                Settlement Type
              </label>
              <select
                id="income-type"
                name="paymentType"
                required
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="payment">Full Payment (complete settlement)</option>
                <option value="purchase">Installment / Partial Payment</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="income-ref" className="text-xs font-medium text-muted-foreground">
                Reference / Invoice No.
              </label>
              <input
                id="income-ref"
                name="reference"
                type="text"
                required
                placeholder="e.g. SCCG-45 or INV-2026-001"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="income-date" className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" /> Payment Date
              </label>
              <input
                id="income-date"
                name="date"
                type="date"
                required
                defaultValue={new Date().toISOString().slice(0, 10)}
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="income-desc" className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <StickyNote className="h-3.5 w-3.5" /> Package / Details
              </label>
              <input
                id="income-desc"
                name="description"
                type="text"
                placeholder="e.g. Package-1 / German B1 Batch"
                className="h-10 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-emerald-500/5 border border-emerald-500/20 p-3">
            <BadgeCheck className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              Updates the live custodian cash-in-hand balance for <strong>hasnain@mysccg.de</strong> or <strong>rabiul@mysccg.de</strong> and sends a Payment Confirmation notification to the client.
            </p>
          </div>

          <button
            type="submit"
            className="h-10 px-6 rounded-md bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            Save Income Entry
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold text-foreground">Income History</h2>
          <span className="text-xs text-muted-foreground">{incomeEntries.length} records</span>
        </div>
        {incomeEntries.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">No income entries recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Date</th>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Reference</th>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Type</th>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Client</th>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Description</th>
                  <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {incomeEntries.map((entry) => {
                  const client = customers.find((c) => c.id === entry.clientId);
                  return (
                    <tr key={entry.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{entry.date?.slice(0, 10)}</td>
                      <td className="px-4 py-3 font-medium whitespace-nowrap">{entry.reference}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          entry.type === "payment"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400"
                            : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400"
                        }`}>
                          {entry.type === "payment" ? "Full Payment" : "Installment"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{client?.name || entry.clientName || entry.clientId}</td>
                      <td className="px-4 py-3 text-muted-foreground max-w-xs truncate">{entry.description || "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600">{fmt(entry.amountEur ?? entry.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
