/** Client-safe payroll helpers (no server imports). */
import type { Employee, PayrollCountry, PayrollCurrency, SalaryComponent } from "@/types";

export const COUNTRY_LABEL: Record<PayrollCountry, string> = { BD: "Bangladesh", DE: "Germany" };

export const EARNING_PRESETS: { key: string; label: string }[] = [
  { key: "basic", label: "Basic Salary" },
  { key: "accommodation", label: "Accommodation / House Rent" },
  { key: "transport", label: "Transport Allowance" },
  { key: "mobile", label: "Mobile Bill" },
  { key: "logistics", label: "Logistics Allowance" },
  { key: "medical", label: "Medical Allowance" },
  { key: "overtime", label: "Overtime" },
  { key: "bonus", label: "Bonus / Incentive" },
];

export const DEDUCTION_PRESETS: { key: string; label: string }[] = [
  { key: "income_tax", label: "Income Tax" },
  { key: "social_insurance", label: "Social / Health Insurance" },
  { key: "advance", label: "Salary Advance Adjustment" },
  { key: "unpaid_leave", label: "Unpaid Leave" },
  { key: "other_deduction", label: "Other Deduction" },
];

export const currencyFor = (country: PayrollCountry): PayrollCurrency => (country === "DE" ? "EUR" : "BDT");

/** Country stored on the employee, else inferred from salary currency / nationality. */
export function payrollCountryOf(e: Pick<Employee, "payrollCountry" | "salaryCurrency" | "nationality">): PayrollCountry {
  if (e.payrollCountry) return e.payrollCountry;
  if (e.salaryCurrency === "EUR") return "DE";
  return /german|deutsch|germany/i.test(e.nationality || "") ? "DE" : "BD";
}

/** Salary structure stored on the employee, falling back to the legacy baseSalary as Basic Salary. */
export function salaryComponentsOf(e: Pick<Employee, "salaryComponents" | "baseSalary">): SalaryComponent[] {
  if (e.salaryComponents?.length) return e.salaryComponents;
  return e.baseSalary ? [{ key: "basic", label: "Basic Salary", amount: e.baseSalary, kind: "earning" }] : [];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function payTotals(components: SalaryComponent[]) {
  const grossEarnings = round2(components.filter((c) => c.kind === "earning").reduce((s, c) => s + (c.amount || 0), 0));
  const totalDeductions = round2(components.filter((c) => c.kind === "deduction").reduce((s, c) => s + (c.amount || 0), 0));
  return { grossEarnings, totalDeductions, netPay: round2(grossEarnings - totalDeductions) };
}

export function formatMoney(amount: number, currency: PayrollCurrency): string {
  const n = Number(amount || 0).toLocaleString(currency === "EUR" ? "de-DE" : "en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency === "EUR" ? `€${n}` : `৳${n}`;
}

export const isValidPeriod = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p);

export function periodLabel(period: string): string {
  if (!isValidPeriod(period)) return period;
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** Validates and normalises components coming from the client. */
export function sanitizeComponents(raw: unknown): SalaryComponent[] {
  if (!Array.isArray(raw)) throw new Error("Invalid salary components");
  if (raw.length > 40) throw new Error("Too many salary components");
  return raw.map((r, i) => {
    const c = r as Partial<SalaryComponent>;
    const label = String(c.label || "").trim().slice(0, 80);
    const amount = Number(c.amount);
    const kind = c.kind === "deduction" ? "deduction" : "earning";
    if (!label) throw new Error(`Component #${i + 1} needs a name`);
    if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) throw new Error(`Invalid amount for "${label}"`);
    const key = String(c.key || label).toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40) || `item_${i}`;
    return { key, label, amount: round2(amount), kind };
  });
}
