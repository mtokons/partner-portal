import { requireSccgAdmin } from "@/lib/admin-guard";
import { getPayrollEmployees, getPayslips } from "@/lib/payroll";
import PayrollClient from "./PayrollClient";

export const dynamic = "force-dynamic";

function currentPeriod(): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}`;
}

export default async function PayrollPage() {
  await requireSccgAdmin();
  const period = currentPeriod();
  const [employees, payslips] = await Promise.all([getPayrollEmployees(), getPayslips({ period })]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Payroll & Salary Slips</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Generate monthly salary sheets, issue detailed salary statements and email them to employees. Bangladesh staff are paid in BDT, Germany staff in EUR.
        </p>
      </div>
      <PayrollClient initialPeriod={period} initialPayslips={payslips} employees={employees} />
    </div>
  );
}
