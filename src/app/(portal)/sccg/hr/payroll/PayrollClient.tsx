"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Loader2,
  Mail,
  Pencil,
  Save,
  Send,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { Employee, PayrollCountry, PayrollCurrency, Payslip, SalaryComponent } from "@/types";
import {
  COUNTRY_LABEL,
  currencyFor,
  DEDUCTION_PRESETS,
  EARNING_PRESETS,
  formatMoney,
  payrollCountryOf,
  payTotals,
  periodLabel,
  salaryComponentsOf,
} from "@/lib/payroll-shared";
import {
  deletePayslipAction,
  emailPayslipsAction,
  generatePayrollAction,
  listPayrollEmployeesAction,
  listPayslipsAction,
  savePayrollProfileAction,
  setPayslipStatusAction,
  updatePayslipAction,
} from "./actions";

type Tab = "sheet" | "structures" | "records";

const STATUS_STYLE: Record<Payslip["status"], string> = {
  draft: "bg-gray-100 text-gray-700",
  issued: "bg-blue-100 text-blue-700",
  paid: "bg-emerald-100 text-emerald-700",
};

const FLAG: Record<PayrollCountry, string> = { BD: "🇧🇩", DE: "🇩🇪" };
const inputCls = "w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20";
const btn = "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer";
const pdfUrl = (id: string) => `/api/payslip-pdf?id=${encodeURIComponent(id)}&v=${Date.now()}`;

export default function PayrollClient({
  initialPeriod,
  initialPayslips,
  employees: initialEmployees,
}: {
  initialPeriod: string;
  initialPayslips: Payslip[];
  employees: Employee[];
}) {
  const [tab, setTab] = useState<Tab>("sheet");
  const [employees, setEmployees] = useState(initialEmployees);

  async function refreshEmployees() {
    const res = await listPayrollEmployeesAction();
    if (res.ok) setEmployees(res.employees);
  }

  const tabs: [Tab, string, typeof Wallet][] = [
    ["sheet", "Salary Sheet", FileSpreadsheet],
    ["structures", "Salary Structures", Wallet],
    ["records", "Employee Records", History],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {tabs.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              tab === key ? "bg-primary text-primary-foreground" : "bg-muted/50 text-muted-foreground hover:bg-muted"
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>
      {tab === "sheet" && <SalarySheet initialPeriod={initialPeriod} initialPayslips={initialPayslips} />}
      {tab === "structures" && <SalaryStructures employees={employees} onSaved={refreshEmployees} />}
      {tab === "records" && <EmployeeRecords employees={employees} />}
    </div>
  );
}

// ───────────────────────── Salary Sheet ─────────────────────────

function SalarySheet({ initialPeriod, initialPayslips }: { initialPeriod: string; initialPayslips: Payslip[] }) {
  const [period, setPeriod] = useState(initialPeriod);
  const [payslips, setPayslips] = useState(initialPayslips);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Payslip | null>(null);
  const [previewing, setPreviewing] = useState<Payslip | null>(null);
  const [paying, setPaying] = useState<Payslip | null>(null);
  const [busy, start] = useTransition();

  function reload(p = period) {
    start(async () => {
      const res = await listPayslipsAction({ period: p });
      if (res.ok) {
        setPayslips(res.payslips);
        setSelected(new Set());
      } else toast.error(res.error);
    });
  }

  function generate() {
    start(async () => {
      const res = await generatePayrollAction(period);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Salary sheet: ${res.created} new payslip(s) created${res.skipped ? `, ${res.skipped} already existed` : ""}.`);
      if (res.missingSalary.length) toast.warning(`No salary structure for: ${res.missingSalary.join(", ")}. Set it in "Salary Structures".`);
      const list = await listPayslipsAction({ period });
      if (list.ok) setPayslips(list.payslips);
    });
  }

  function sendEmails(ids: string[]) {
    if (ids.length === 0) return;
    start(async () => {
      const res = await emailPayslipsAction(ids);
      if (!res.ok) return void toast.error(res.error);
      if (res.sent.length) toast.success(`Payslip emailed to ${res.sent.length} employee(s).`);
      res.failed.forEach((f) => toast.error(f.error));
      setPreviewing(null);
      reload();
    });
  }

  function remove(p: Payslip) {
    if (!confirm(`Delete the draft payslip for ${p.employeeName}?`)) return;
    start(async () => {
      const res = await deletePayslipAction(p.id);
      if (res.ok) reload();
      else toast.error(res.error);
    });
  }

  function exportCsv() {
    const header = ["Employee", "Employee ID", "Designation", "Country", "Currency", "Gross", "Deductions", "Net Pay", "Status", "Paid On", "Emailed"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = payslips.map((p) =>
      [p.employeeName, p.sccgId, p.designation, COUNTRY_LABEL[p.country], p.currency, p.grossEarnings, p.totalDeductions, p.netPay, p.status, p.paymentDate || "", p.emailedAt ? "yes" : "no"]
        .map(esc)
        .join(",")
    );
    const url = URL.createObjectURL(new Blob([[header.map(esc).join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sccg-salary-sheet-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const summary = useMemo(() => {
    const out: Record<PayrollCurrency, { count: number; gross: number; ded: number; net: number; paid: number }> = {
      BDT: { count: 0, gross: 0, ded: 0, net: 0, paid: 0 },
      EUR: { count: 0, gross: 0, ded: 0, net: 0, paid: 0 },
    };
    for (const p of payslips) {
      const s = out[p.currency];
      s.count++;
      s.gross += p.grossEarnings;
      s.ded += p.totalDeductions;
      s.net += p.netPay;
      if (p.status === "paid") s.paid += p.netPay;
    }
    return out;
  }, [payslips]);

  const allSelected = payslips.length > 0 && selected.size === payslips.length;
  const unsent = payslips.filter((p) => !p.emailedAt).map((p) => p.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-muted-foreground">
          Salary month
          <input
            type="month"
            value={period}
            onChange={(e) => {
              if (!e.target.value) return;
              setPeriod(e.target.value);
              reload(e.target.value);
            }}
            className={`${inputCls} mt-1 w-44`}
          />
        </label>
        <button type="button" onClick={generate} disabled={busy} className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90 py-2`}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Generate Salary Sheet
        </button>
        <button type="button" onClick={() => sendEmails(selected.size ? [...selected] : unsent)} disabled={busy || (selected.size === 0 && unsent.length === 0)} className={`${btn} border hover:bg-muted py-2`}>
          <Mail className="w-4 h-4" /> {selected.size ? `Email selected (${selected.size})` : `Email all unsent (${unsent.length})`}
        </button>
        <button type="button" onClick={exportCsv} disabled={payslips.length === 0} className={`${btn} border hover:bg-muted py-2`}>
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {(["BDT", "EUR"] as const).map((cur) => (
          <div key={cur} className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-foreground">
                {cur === "BDT" ? "🇧🇩 Bangladesh (BDT)" : "🇩🇪 Germany (EUR)"} · {periodLabel(period)}
              </p>
              <span className="text-xs text-muted-foreground">{summary[cur].count} employee(s)</span>
            </div>
            <div className="grid grid-cols-4 gap-2 mt-3 text-xs">
              {[
                ["Gross", summary[cur].gross],
                ["Deductions", summary[cur].ded],
                ["Net Payable", summary[cur].net],
                ["Paid", summary[cur].paid],
              ].map(([label, v]) => (
                <div key={label as string}>
                  <p className="text-muted-foreground">{label}</p>
                  <p className="font-bold text-foreground">{formatMoney(v as number, cur)}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground border-b bg-muted/40">
            <tr>
              <th className="p-3 w-8">
                <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(payslips.map((p) => p.id)))} aria-label="Select all" />
              </th>
              <th className="p-3">Employee</th>
              <th className="p-3">Country</th>
              <th className="p-3 text-right">Gross</th>
              <th className="p-3 text-right">Deductions</th>
              <th className="p-3 text-right">Net Pay</th>
              <th className="p-3">Status</th>
              <th className="p-3">Emailed</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {payslips.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-10 text-center text-muted-foreground">
                  No salary sheet for {periodLabel(period)} yet. Click <strong>Generate Salary Sheet</strong>.
                </td>
              </tr>
            ) : (
              payslips.map((p) => (
                <tr key={p.id} className="border-b last:border-0 hover:bg-muted/20">
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={selected.has(p.id)}
                      onChange={() => {
                        const next = new Set(selected);
                        if (next.has(p.id)) next.delete(p.id);
                        else next.add(p.id);
                        setSelected(next);
                      }}
                      aria-label={`Select ${p.employeeName}`}
                    />
                  </td>
                  <td className="p-3">
                    <p className="font-semibold text-foreground">{p.employeeName}</p>
                    <p className="text-xs text-muted-foreground">{p.sccgId} · {p.designation}</p>
                  </td>
                  <td className="p-3 whitespace-nowrap">{FLAG[p.country]} {p.currency}</td>
                  <td className="p-3 text-right whitespace-nowrap">{formatMoney(p.grossEarnings, p.currency)}</td>
                  <td className="p-3 text-right whitespace-nowrap text-red-600">{formatMoney(p.totalDeductions, p.currency)}</td>
                  <td className="p-3 text-right whitespace-nowrap font-bold">{formatMoney(p.netPay, p.currency)}</td>
                  <td className="p-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLE[p.status]}`}>{p.status}</span>
                    {p.status === "paid" && p.paymentDate && <p className="text-[11px] text-muted-foreground mt-0.5">{p.paymentDate}</p>}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                    {p.emailedAt ? new Date(p.emailedAt).toLocaleDateString("en-GB") : "—"}
                  </td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" title="Preview & send" onClick={() => setPreviewing(p)} className={`${btn} border hover:bg-muted`}><Eye className="w-3.5 h-3.5" /></button>
                      {p.status !== "paid" && <button type="button" title="Edit" onClick={() => setEditing(p)} className={`${btn} border hover:bg-muted`}><Pencil className="w-3.5 h-3.5" /></button>}
                      {p.status !== "paid" && <button type="button" title="Mark paid" onClick={() => setPaying(p)} className={`${btn} border border-emerald-300 text-emerald-700 hover:bg-emerald-50`}><CheckCircle2 className="w-3.5 h-3.5" /></button>}
                      {p.status === "draft" && <button type="button" title="Delete draft" onClick={() => remove(p)} className={`${btn} border border-red-200 text-red-600 hover:bg-red-50`}><Trash2 className="w-3.5 h-3.5" /></button>}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing && <EditPayslipModal payslip={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {paying && <MarkPaidModal payslip={paying} onClose={() => setPaying(null)} onSaved={() => { setPaying(null); reload(); }} />}
      {previewing && (
        <PreviewModal payslip={previewing} busy={busy} onClose={() => setPreviewing(null)} onSend={() => sendEmails([previewing.id])} />
      )}
    </div>
  );
}

// ───────────────────────── Modals ─────────────────────────

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose} role="dialog" aria-modal="true">
      <div className={`w-full ${wide ? "max-w-4xl" : "max-w-2xl"} max-h-[92vh] overflow-y-auto rounded-2xl border bg-card shadow-2xl`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-3 bg-muted/40">
          <h3 className="font-bold text-foreground">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-lg hover:bg-muted"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function PreviewModal({ payslip, busy, onClose, onSend }: { payslip: Payslip; busy: boolean; onClose: () => void; onSend: () => void }) {
  const [src] = useState(() => pdfUrl(payslip.id));
  return (
    <Modal title={`Salary statement — ${payslip.employeeName} · ${periodLabel(payslip.period)}`} onClose={onClose} wide>
      <iframe src={src} title="Payslip preview" className="w-full h-[65vh] rounded-lg border bg-white" />
      <div className="flex flex-wrap items-center justify-between gap-2 mt-4">
        <p className="text-xs text-muted-foreground">
          Will be sent to <strong className="text-foreground">{payslip.employeeEmail || "— no email —"}</strong>
          {payslip.emailedAt ? ` · last sent ${new Date(payslip.emailedAt).toLocaleString("en-GB")}` : ""}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className={`${btn} border hover:bg-muted py-2`}>Close</button>
          <button type="button" onClick={onSend} disabled={busy || !payslip.employeeEmail} className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90 py-2`}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {payslip.emailedAt ? "Resend to Employee" : "Send to Employee"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function EditPayslipModal({ payslip, onClose, onSaved }: { payslip: Payslip; onClose: () => void; onSaved: () => void }) {
  const [components, setComponents] = useState<SalaryComponent[]>(payslip.components);
  const [workingDays, setWorkingDays] = useState(payslip.workingDays?.toString() ?? "");
  const [paidDays, setPaidDays] = useState(payslip.paidDays?.toString() ?? "");
  const [notes, setNotes] = useState(payslip.notes || "");
  const [saving, start] = useTransition();

  function save() {
    start(async () => {
      const res = await updatePayslipAction(payslip.id, {
        components,
        workingDays: workingDays === "" ? null : Number(workingDays),
        paidDays: paidDays === "" ? null : Number(paidDays),
        notes,
      });
      if (res.ok) {
        toast.success("Payslip updated");
        onSaved();
      } else toast.error(res.error);
    });
  }

  return (
    <Modal title={`Edit payslip — ${payslip.employeeName} · ${periodLabel(payslip.period)}`} onClose={onClose}>
      <p className="text-xs text-muted-foreground mb-3">Changes apply to this month only. To change the regular salary, use “Salary Structures”.</p>
      <ComponentEditor components={components} onChange={setComponents} currency={payslip.currency} />
      <div className="grid grid-cols-2 gap-3 mt-4">
        <label className="text-xs font-semibold text-muted-foreground">Working days<input type="number" min={0} max={31} value={workingDays} onChange={(e) => setWorkingDays(e.target.value)} className={`${inputCls} mt-1`} /></label>
        <label className="text-xs font-semibold text-muted-foreground">Paid days<input type="number" min={0} max={31} value={paidDays} onChange={(e) => setPaidDays(e.target.value)} className={`${inputCls} mt-1`} /></label>
      </div>
      <label className="block text-xs font-semibold text-muted-foreground mt-3">
        Notes (shown on the payslip)
        <textarea rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputCls} mt-1`} />
      </label>
      <div className="flex justify-end gap-2 mt-4">
        <button type="button" onClick={onClose} className={`${btn} border hover:bg-muted py-2`}>Cancel</button>
        <button type="button" onClick={save} disabled={saving} className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90 py-2`}>
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
        </button>
      </div>
    </Modal>
  );
}

function MarkPaidModal({ payslip, onClose, onSaved }: { payslip: Payslip; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState(payslip.country === "DE" ? "Bank Transfer (SEPA)" : "Bank Transfer");
  const [ref, setRef] = useState("");
  const [saving, start] = useTransition();

  function save() {
    start(async () => {
      const res = await setPayslipStatusAction(payslip.id, "paid", { paymentDate: date, paymentMethod: method, paymentReference: ref });
      if (res.ok) {
        toast.success(`${payslip.employeeName} marked as paid`);
        onSaved();
      } else toast.error(res.error);
    });
  }

  return (
    <Modal title={`Issue salary — ${payslip.employeeName}`} onClose={onClose}>
      <p className="text-sm mb-4">
        Net pay: <strong>{formatMoney(payslip.netPay, payslip.currency)}</strong> for {periodLabel(payslip.period)}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-semibold text-muted-foreground">Payment date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} mt-1`} /></label>
        <label className="text-xs font-semibold text-muted-foreground">
          Method
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={`${inputCls} mt-1`}>
            {["Bank Transfer", "Bank Transfer (SEPA)", "bKash", "Nagad", "Cash", "Other"].map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-muted-foreground">Reference<input value={ref} maxLength={120} onChange={(e) => setRef(e.target.value)} placeholder="Transaction ID" className={`${inputCls} mt-1`} /></label>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <button type="button" onClick={onClose} className={`${btn} border hover:bg-muted py-2`}>Cancel</button>
        <button type="button" onClick={save} disabled={saving} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700 py-2`}>
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Mark as Paid
        </button>
      </div>
    </Modal>
  );
}

// ───────────────────────── Component editor ─────────────────────────

function ComponentEditor({
  components,
  onChange,
  currency,
}: {
  components: SalaryComponent[];
  onChange: (c: SalaryComponent[]) => void;
  currency: PayrollCurrency;
}) {
  const totals = payTotals(components);
  const update = (i: number, patch: Partial<SalaryComponent>) => onChange(components.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  const add = (kind: SalaryComponent["kind"], key: string, label: string) => onChange([...components, { key, label, amount: 0, kind }]);

  const section = (kind: SalaryComponent["kind"], title: string, presets: { key: string; label: string }[]) => {
    const used = new Set(components.filter((c) => c.kind === kind).map((c) => c.key));
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className={`text-xs font-bold uppercase tracking-wider ${kind === "earning" ? "text-emerald-700" : "text-red-600"}`}>{title}</p>
          <select
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              if (v === "__custom") add(kind, `custom_${Date.now()}`, kind === "earning" ? "Other Allowance" : "Other Deduction");
              else add(kind, v, presets.find((p) => p.key === v)?.label || v);
            }}
            className="rounded-lg border bg-background px-2 py-1 text-xs"
            aria-label={`Add ${kind}`}
          >
            <option value="">+ Add {kind}</option>
            {presets.filter((p) => !used.has(p.key)).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            <option value="__custom">Custom…</option>
          </select>
        </div>
        {components.map((c, i) =>
          c.kind !== kind ? null : (
            <div key={`${c.key}-${i}`} className="flex items-center gap-2">
              <input value={c.label} onChange={(e) => update(i, { label: e.target.value })} className={`${inputCls} flex-1`} aria-label="Component name" />
              <input
                type="number"
                min={0}
                step="0.01"
                value={c.amount}
                onChange={(e) => update(i, { amount: Number(e.target.value) })}
                className={`${inputCls} w-32 text-right font-mono`}
                aria-label={`${c.label} amount`}
              />
              <button type="button" onClick={() => onChange(components.filter((_, idx) => idx !== i))} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50" aria-label={`Remove ${c.label}`}>
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {section("earning", `Earnings (${currency})`, EARNING_PRESETS)}
      {section("deduction", `Deductions (${currency})`, DEDUCTION_PRESETS)}
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-3 text-xs">
        <div><p className="text-muted-foreground">Gross</p><p className="font-bold">{formatMoney(totals.grossEarnings, currency)}</p></div>
        <div><p className="text-muted-foreground">Deductions</p><p className="font-bold text-red-600">{formatMoney(totals.totalDeductions, currency)}</p></div>
        <div><p className="text-muted-foreground">Net Pay</p><p className="font-bold text-emerald-700">{formatMoney(totals.netPay, currency)}</p></div>
      </div>
    </div>
  );
}

// ───────────────────────── Salary Structures ─────────────────────────

function SalaryStructures({ employees, onSaved }: { employees: Employee[]; onSaved: () => Promise<void> }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const list = employees.filter((e) => {
    const q = search.trim().toLowerCase();
    return !q || e.fullName.toLowerCase().includes(q) || e.email.toLowerCase().includes(q) || (e.sccgId || "").toLowerCase().includes(q);
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Set each employee’s country and monthly salary elements. New salary sheets use these values.</p>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employee…" className={`${inputCls} w-64`} />
      </div>
      <div className="rounded-xl border bg-card divide-y">
        {list.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No employees found. Add employees under HR → Employees.</p>}
        {list.map((e) => {
          const country = payrollCountryOf(e);
          const comps = salaryComponentsOf(e);
          const t = payTotals(comps);
          return (
            <div key={e.id}>
              <button type="button" onClick={() => setOpenId(openId === e.id ? null : e.id)} className="w-full flex flex-wrap items-center justify-between gap-3 p-4 text-left hover:bg-muted/30">
                <div>
                  <p className="font-semibold text-foreground">{e.fullName}</p>
                  <p className="text-xs text-muted-foreground">{e.sccgId} · {e.designation} · <span className="capitalize">{e.status.replace(/-/g, " ")}</span></p>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <span>{FLAG[country]} {COUNTRY_LABEL[country]}</span>
                  {comps.length ? (
                    <span className="font-bold">{formatMoney(t.netPay, currencyFor(country))} <span className="text-xs font-normal text-muted-foreground">net / month</span></span>
                  ) : (
                    <span className="text-xs font-semibold text-amber-600">No salary set</span>
                  )}
                  <Pencil className="w-4 h-4 text-muted-foreground" />
                </div>
              </button>
              {openId === e.id && <StructureEditor employee={e} onSaved={async () => { await onSaved(); setOpenId(null); }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StructureEditor({ employee, onSaved }: { employee: Employee; onSaved: () => Promise<void> | void }) {
  const [country, setCountry] = useState<PayrollCountry>(payrollCountryOf(employee));
  const [components, setComponents] = useState<SalaryComponent[]>(() => {
    const c = salaryComponentsOf(employee);
    return c.length ? c : [{ key: "basic", label: "Basic Salary", amount: 0, kind: "earning" }];
  });
  const [saving, start] = useTransition();

  function save() {
    start(async () => {
      const res = await savePayrollProfileAction(employee.id, { country, components });
      if (res.ok) {
        toast.success(`Salary structure saved for ${employee.fullName}`);
        await onSaved();
      } else toast.error(res.error);
    });
  }

  return (
    <div className="border-t bg-muted/10 p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs font-semibold text-muted-foreground">
          Payroll country
          <select value={country} onChange={(e) => setCountry(e.target.value as PayrollCountry)} className={`${inputCls} mt-1 w-56`}>
            <option value="BD">🇧🇩 Bangladesh — paid in BDT</option>
            <option value="DE">🇩🇪 Germany — paid in EUR</option>
          </select>
        </label>
        {employee.bankName && (
          <p className="text-xs text-muted-foreground mt-4">Bank: {employee.bankName} {employee.bankAccountNumber ? `· ${employee.bankAccountNumber}` : ""}</p>
        )}
      </div>
      <ComponentEditor components={components} onChange={setComponents} currency={currencyFor(country)} />
      <div className="flex justify-end">
        <button type="button" onClick={save} disabled={saving} className={`${btn} bg-primary text-primary-foreground hover:bg-primary/90 py-2`}>
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Salary Structure
        </button>
      </div>
    </div>
  );
}

// ───────────────────────── Employee Records ─────────────────────────

function EmployeeRecords({ employees }: { employees: Employee[] }) {
  const [employeeId, setEmployeeId] = useState("");
  const [payslips, setPayslips] = useState<Payslip[] | null>(null);
  const [previewing, setPreviewing] = useState<Payslip | null>(null);
  const [loading, start] = useTransition();
  const [sending, startSend] = useTransition();

  function load(id: string) {
    setEmployeeId(id);
    setPayslips(null);
    if (!id) return;
    start(async () => {
      const res = await listPayslipsAction({ employeeId: id });
      if (res.ok) setPayslips(res.payslips);
      else toast.error(res.error);
    });
  }

  const employee = employees.find((e) => e.id === employeeId);
  const totals = useMemo(() => {
    const out: Partial<Record<PayrollCurrency, { gross: number; net: number; paid: number; ded: number }>> = {};
    for (const p of payslips || []) {
      const t = (out[p.currency] ||= { gross: 0, net: 0, paid: 0, ded: 0 });
      t.gross += p.grossEarnings;
      t.ded += p.totalDeductions;
      t.net += p.netPay;
      if (p.status === "paid") t.paid += p.netPay;
    }
    return out;
  }, [payslips]);

  return (
    <div className="space-y-4">
      <label className="block text-xs font-semibold text-muted-foreground max-w-md">
        Employee
        <select value={employeeId} onChange={(e) => load(e.target.value)} className={`${inputCls} mt-1`}>
          <option value="">Select an employee…</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName} ({e.sccgId})</option>)}
        </select>
      </label>

      {!employee ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <Users className="w-8 h-8 mx-auto mb-2 opacity-40" /> Select an employee to see their full salary history.
        </div>
      ) : loading || !payslips ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <div className="rounded-xl border bg-card p-4 grid gap-3 sm:grid-cols-4 text-sm">
            <div><p className="text-xs text-muted-foreground">Employee</p><p className="font-semibold">{employee.fullName}</p><p className="text-xs text-muted-foreground">{employee.email}</p></div>
            <div><p className="text-xs text-muted-foreground">Designation</p><p className="font-semibold">{employee.designation}</p></div>
            <div><p className="text-xs text-muted-foreground">Payroll country</p><p className="font-semibold">{FLAG[payrollCountryOf(employee)]} {COUNTRY_LABEL[payrollCountryOf(employee)]}</p></div>
            <div><p className="text-xs text-muted-foreground">Joined</p><p className="font-semibold">{employee.joiningDate || "—"}</p></div>
          </div>

          {Object.entries(totals).map(([cur, t]) => (
            <div key={cur} className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                ["Total Gross", t!.gross],
                ["Total Deductions", t!.ded],
                ["Total Net", t!.net],
                ["Total Paid", t!.paid],
              ].map(([label, v]) => (
                <div key={label as string} className="rounded-xl border bg-card p-3">
                  <p className="text-xs text-muted-foreground">{label} ({cur})</p>
                  <p className="text-lg font-bold">{formatMoney(v as number, cur as PayrollCurrency)}</p>
                </div>
              ))}
            </div>
          ))}

          <div className="rounded-xl border bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground border-b bg-muted/40">
                <tr>
                  <th className="p-3">Month</th>
                  <th className="p-3 text-right">Gross</th>
                  <th className="p-3 text-right">Deductions</th>
                  <th className="p-3 text-right">Net Pay</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Paid On</th>
                  <th className="p-3">Emailed</th>
                  <th className="p-3 text-right">Statement</th>
                </tr>
              </thead>
              <tbody>
                {payslips.length === 0 ? (
                  <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">No salary records yet.</td></tr>
                ) : (
                  payslips.map((p) => (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="p-3 font-medium">{periodLabel(p.period)}</td>
                      <td className="p-3 text-right">{formatMoney(p.grossEarnings, p.currency)}</td>
                      <td className="p-3 text-right text-red-600">{formatMoney(p.totalDeductions, p.currency)}</td>
                      <td className="p-3 text-right font-bold">{formatMoney(p.netPay, p.currency)}</td>
                      <td className="p-3"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLE[p.status]}`}>{p.status}</span></td>
                      <td className="p-3 text-xs">{p.paymentDate || "—"}{p.paymentMethod ? ` · ${p.paymentMethod}` : ""}</td>
                      <td className="p-3 text-xs">{p.emailedAt ? `${new Date(p.emailedAt).toLocaleDateString("en-GB")} (${p.emailCount || 1}×)` : "—"}</td>
                      <td className="p-3 text-right">
                        <button type="button" onClick={() => setPreviewing(p)} className={`${btn} border hover:bg-muted`}><Eye className="w-3.5 h-3.5" /> View</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {previewing && (
        <PreviewModal
          payslip={previewing}
          busy={sending}
          onClose={() => setPreviewing(null)}
          onSend={() =>
            startSend(async () => {
              const res = await emailPayslipsAction([previewing.id]);
              if (!res.ok) return void toast.error(res.error);
              if (res.sent.length) toast.success(`Payslip emailed to ${res.sent[0]}`);
              res.failed.forEach((f) => toast.error(f.error));
              setPreviewing(null);
              load(employeeId);
            })
          }
        />
      )}
    </div>
  );
}
