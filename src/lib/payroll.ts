import "server-only";
import fs from "fs";
import path from "path";
import { createHash } from "crypto";
import jsPDF from "jspdf";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { getEmployeeById, getEmployees, updateEmployee } from "@/lib/firestore-services";
import { sendEmailViaGraph } from "@/lib/email";
import type { Employee, PayrollCountry, Payslip, PayslipStatus, SalaryComponent, SessionUser } from "@/types";
import {
  COUNTRY_LABEL,
  currencyFor,
  isValidPeriod,
  payrollCountryOf,
  payTotals,
  periodLabel,
  salaryComponentsOf,
} from "@/lib/payroll-shared";

const col = () => getAdminFirestore().collection("payslips");
const now = () => new Date().toISOString();
const plain = <T,>(o: unknown): T => JSON.parse(JSON.stringify(o));

/** Payroll is restricted to Admin / SCCG Admin. */
export function isPayrollAdmin(user?: SessionUser | null): boolean {
  if (!user) return false;
  const roles = (user.roles || [user.role]).map((r) => String(r).toLowerCase());
  return roles.includes("admin") || roles.includes("sccg-admin");
}

export async function requirePayrollAdminUser(): Promise<SessionUser> {
  const { auth } = await import("@/auth");
  const session = await auth();
  const user = session?.user as SessionUser | undefined;
  if (!user) throw new Error("UNAUTHENTICATED");
  if (!isPayrollAdmin(user)) throw new Error("FORBIDDEN: payroll is restricted to admins");
  return user;
}

/** Employees who should receive a salary for a period. */
const PAYABLE_STATUSES = new Set(["active", "probation", "onboarding", "on-leave", "notice-period"]);

export async function getPayrollEmployees(): Promise<Employee[]> {
  return getEmployees();
}

export async function savePayrollProfile(
  employeeId: string,
  input: { country: PayrollCountry; components: SalaryComponent[] },
  actor: string
): Promise<void> {
  if (!(await getEmployeeById(employeeId))) throw new Error("Employee not found");
  const basic = input.components.find((c) => c.key === "basic" && c.kind === "earning");
  await updateEmployee(employeeId, {
    payrollCountry: input.country,
    salaryCurrency: currencyFor(input.country),
    salaryComponents: input.components,
    baseSalary: basic?.amount ?? payTotals(input.components).grossEarnings,
    updatedBy: actor,
  });
}

export async function getPayslips(filter: { period?: string; employeeId?: string }): Promise<Payslip[]> {
  let q: FirebaseFirestore.Query = col();
  if (filter.period) q = q.where("period", "==", filter.period);
  if (filter.employeeId) q = q.where("employeeId", "==", filter.employeeId);
  const snap = await q.get();
  return snap.docs
    .map((d) => plain<Payslip>({ id: d.id, ...d.data() }))
    .sort((a, b) => b.period.localeCompare(a.period) || a.employeeName.localeCompare(b.employeeName));
}

export async function getPayslip(id: string): Promise<Payslip | null> {
  if (!id || id.length > 200 || id.includes("/")) return null;
  const snap = await col().doc(id).get();
  return snap.exists ? plain<Payslip>({ id: snap.id, ...snap.data() }) : null;
}

function buildPayslip(e: Employee, period: string, actor: string): Omit<Payslip, "id"> {
  const country = payrollCountryOf(e);
  const components = salaryComponentsOf(e);
  return {
    period,
    employeeId: e.id,
    employeeName: e.fullName,
    employeeEmail: e.email,
    sccgId: e.sccgId,
    designation: e.designation || "",
    department: e.department || "",
    country,
    currency: currencyFor(country),
    components,
    ...payTotals(components),
    status: "draft",
    bankName: e.bankName || "",
    bankAccountNumber: e.bankAccountNumber || "",
    emailCount: 0,
    createdAt: now(),
    createdBy: actor,
    updatedAt: now(),
    updatedBy: actor,
  };
}

/** Creates draft payslips for every payable employee that has no payslip for the period yet. */
export async function generatePayslips(period: string, actor: string) {
  if (!isValidPeriod(period)) throw new Error("Invalid month");
  const [employees, existing] = await Promise.all([getEmployees(), getPayslips({ period })]);
  const have = new Set(existing.map((p) => p.employeeId));
  let created = 0;
  const missingSalary: string[] = [];
  for (const e of employees) {
    if (!PAYABLE_STATUSES.has(e.status) || have.has(e.id)) continue;
    if (salaryComponentsOf(e).length === 0) {
      missingSalary.push(e.fullName);
      continue;
    }
    // create() fails if another admin generated the same slip concurrently
    await col().doc(`${period}_${e.id}`).create(buildPayslip(e, period, actor)).then(
      () => created++,
      () => undefined
    );
  }
  return { created, skipped: existing.length, missingSalary };
}

export async function updatePayslip(
  id: string,
  patch: { components: SalaryComponent[]; workingDays?: number; paidDays?: number; notes?: string },
  actor: string
): Promise<void> {
  const slip = await getPayslip(id);
  if (!slip) throw new Error("Payslip not found");
  if (slip.status === "paid") throw new Error("Paid payslips cannot be edited");
  await col().doc(id).update({
    components: patch.components,
    ...payTotals(patch.components),
    workingDays: patch.workingDays ?? null,
    paidDays: patch.paidDays ?? null,
    notes: (patch.notes || "").slice(0, 1000),
    updatedAt: now(),
    updatedBy: actor,
  });
}

export async function setPayslipStatus(
  id: string,
  status: PayslipStatus,
  payment: { paymentDate?: string; paymentMethod?: string; paymentReference?: string },
  actor: string
): Promise<void> {
  const slip = await getPayslip(id);
  if (!slip) throw new Error("Payslip not found");
  await col().doc(id).update({
    status,
    paymentDate: status === "paid" ? payment.paymentDate || now().slice(0, 10) : null,
    paymentMethod: status === "paid" ? (payment.paymentMethod || "").slice(0, 60) : null,
    paymentReference: status === "paid" ? (payment.paymentReference || "").slice(0, 120) : null,
    updatedAt: now(),
    updatedBy: actor,
  });
}

export async function deletePayslip(id: string): Promise<void> {
  const slip = await getPayslip(id);
  if (!slip) throw new Error("Payslip not found");
  if (slip.status !== "draft") throw new Error("Only draft payslips can be deleted");
  await col().doc(id).delete();
}

// ── PDF ──

/** jsPDF core fonts lack ৳/€ glyphs, so use currency codes in the PDF. */
const pdfNum = (n: number, cur: string) =>
  Number(n || 0).toLocaleString(cur === "EUR" ? "de-DE" : "en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pdfMoney = (n: number, cur: string) => `${cur} ${pdfNum(n, cur)}`;

const fmtDate = (iso?: string) => {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

// ── Branded assets (cached) ──
const assetCache = new Map<string, string | null>();
function loadAsset(file: string): string | null {
  if (!assetCache.has(file)) {
    try {
      assetCache.set(file, `data:image/png;base64,${fs.readFileSync(path.join(process.cwd(), "public", "assets", file)).toString("base64")}`);
    } catch {
      assetCache.set(file, null);
    }
  }
  return assetCache.get(file) ?? null;
}
const LOGO_RATIO = 307 / 800; // sccg-logo-cropped.png
const HOLO_RATIO = 240 / 640; // sccg-logo-holo.png

/** Helvetica only covers Latin-1; strip anything else so jsPDF doesn't print garbage. */
const safe = (s: string) => String(s ?? "").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "").trim();

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function words999(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const rest = r < 20 ? ONES[r] : `${TENS[Math.floor(r / 10)]}${r % 10 ? `-${ONES[r % 10]}` : ""}`;
  return [h ? `${ONES[h]} Hundred` : "", rest].filter(Boolean).join(" ");
}
function amountInWords(amount: number, currency: string): string {
  const whole = Math.floor(Math.abs(amount));
  const cents = Math.round((Math.abs(amount) - whole) * 100);
  const scales = ["", "Thousand", "Million", "Billion"];
  const parts: string[] = [];
  let n = whole;
  for (let i = 0; n > 0 && i < scales.length; i++, n = Math.floor(n / 1000)) {
    const chunk = n % 1000;
    if (chunk) parts.unshift(`${words999(chunk)}${scales[i] ? ` ${scales[i]}` : ""}`);
  }
  const unit = currency === "EUR" ? ["Euro", "Cent"] : ["Taka", "Paisa"];
  return `${parts.join(" ") || "Zero"} ${unit[0]}${cents ? ` and ${words999(cents)} ${unit[1]}` : ""} Only`;
}

const verificationCode = (p: Payslip) =>
  createHash("sha256").update(`${p.id}|${p.netPay}|${p.currency}|${p.period}`).digest("hex").slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, "$1-");

export function generatePayslipPdf(p: Payslip): Uint8Array {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 16;
  const NAVY: [number, number, number] = [15, 42, 74];
  const BLUE: [number, number, number] = [15, 76, 129];
  const GState = (doc as unknown as { GState: new (o: { opacity: number }) => unknown }).GState;
  const opacity = (o: number) => (doc as unknown as { setGState: (g: unknown) => void }).setGState(new GState({ opacity: o }));
  const logo = loadAsset("sccg-logo-cropped.png");
  const holo = loadAsset("sccg-logo-holo.png");
  const cur = p.currency;
  const statementNo = `PS-${p.period.replace("-", "")}-${safe(p.sccgId || p.employeeId.slice(0, 8))}`;
  const code = verificationCode(p);

  const label = (text: string, x: number, y: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(120, 134, 156);
    doc.text(text.toUpperCase(), x, y, { charSpace: 0.35 });
  };
  const brandStripe = (y: number, h: number) => {
    const colors: [number, number, number][] = [[17, 24, 39], BLUE, [220, 38, 38], [245, 158, 11]];
    colors.forEach((c, i) => {
      doc.setFillColor(...c);
      doc.rect((W / 4) * i, y, W / 4, h, "F");
    });
  };

  // Watermark first so all content sits on top of it
  if (holo) {
    try {
      opacity(0.07);
      const ww = 165;
      doc.addImage(holo, "PNG", (W - ww) / 2, 128, ww, ww * HOLO_RATIO, "holo", "FAST");
      opacity(0.035);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(60);
      doc.setTextColor(...NAVY);
      doc.text("CONFIDENTIAL", W / 2, 262, { align: "center" });
      opacity(1);
    } catch {
      opacity(1);
    }
  }

  brandStripe(0, 2.6);

  // ── Header ──
  if (logo) doc.addImage(logo, "PNG", M, 9, 50, 50 * LOGO_RATIO, "logo", "FAST");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text("SCCG Career Lab UG (haftungsbeschr\u00e4nkt)", M, 34);
  doc.text("Julius-Ludowieg-Stra\u00dfe 46, 21073 Hamburg, Germany  \u00b7  www.mysccg.de", M, 37.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...NAVY);
  doc.text("SALARY STATEMENT", W - M, 17, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...BLUE);
  doc.text(`Pay period: ${periodLabel(p.period)}`, W - M, 24, { align: "right" });
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Statement No. ${statementNo}`, W - M, 30, { align: "right" });
  doc.text(`Issue date ${fmtDate(p.emailedAt || now())}`, W - M, 34, { align: "right" });

  const status = p.status.toUpperCase();
  const statusColor: [number, number, number] = p.status === "paid" ? [16, 122, 87] : p.status === "issued" ? BLUE : [100, 116, 139];
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  const pillW = doc.getTextWidth(status) + 9;
  doc.setFillColor(...statusColor);
  doc.roundedRect(W - M - pillW, 36.5, pillW, 5.4, 2.7, 2.7, "F");
  doc.setTextColor(255, 255, 255);
  doc.text(status, W - M - pillW / 2, 40.2, { align: "center" });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(M, 45, W - M, 45);

  // ── Employee details card ──
  let y = 50;
  const cardH = 36;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(M, y, W - 2 * M, cardH, 2.5, 2.5, "FD");
  doc.setFillColor(...BLUE);
  doc.rect(M, y + 3, 1.2, cardH - 6, "F");

  const cells: [string, string][] = [
    ["Employee name", safe(p.employeeName)],
    ["Employee ID", safe(p.sccgId) || "-"],
    ["Designation", safe(p.designation) || "-"],
    ["Department", safe((p.department || "-").replace(/-/g, " ")).replace(/\b\w/g, (c) => c.toUpperCase())],
    ["Work country", COUNTRY_LABEL[p.country]],
    ["Pay currency", cur === "EUR" ? "Euro (EUR)" : "Bangladeshi Taka (BDT)"],
    ["Bank", safe(p.bankName || "") || "-"],
    ["Account no.", safe(p.bankAccountNumber || "") || "-"],
    ["Paid days", p.paidDays != null && p.workingDays != null ? `${p.paidDays} of ${p.workingDays}` : "Full month"],
  ];
  const colWidth = (W - 2 * M - 10) / 3;
  cells.forEach(([k, v], i) => {
    const cx = M + 6 + (i % 3) * colWidth;
    const cy = y + 8 + Math.floor(i / 3) * 10.5;
    label(k, cx, cy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    doc.text((doc.splitTextToSize(v, colWidth - 4) as string[])[0] || "-", cx, cy + 4.6);
  });
  y += cardH + 8;

  // ── Earnings & deductions ──
  const earnings = p.components.filter((c) => c.kind === "earning");
  const deductions = p.components.filter((c) => c.kind === "deduction");
  const gap = 6;
  const tw = (W - 2 * M - gap) / 2;
  const rows = Math.max(earnings.length, deductions.length, 1);
  const rowH = rows > 12 ? 5.2 : 7;

  const table = (x: number, title: string, items: typeof earnings, total: number, totalLabel: string, tint: [number, number, number], accent: [number, number, number]) => {
    doc.setFillColor(...NAVY);
    doc.roundedRect(x, y, tw, 8, 1.8, 1.8, "F");
    doc.rect(x, y + 4, tw, 4, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(255, 255, 255);
    doc.text(title, x + 3.5, y + 5.4, { charSpace: 0.5 });
    doc.text(`AMOUNT (${cur})`, x + tw - 3.5, y + 5.4, { align: "right" });
    let ry = y + 8;
    for (let i = 0; i < rows; i++) {
      doc.setFillColor(...(i % 2 ? ([255, 255, 255] as [number, number, number]) : ([248, 250, 252] as [number, number, number])));
      doc.rect(x, ry, tw, rowH, "F");
      const it = items[i];
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.8);
      if (it) {
        doc.setTextColor(30, 41, 59);
        doc.text((doc.splitTextToSize(safe(it.label), tw - 38) as string[])[0], x + 3.5, ry + 4.7);
        doc.text(pdfNum(it.amount, cur), x + tw - 3.5, ry + 4.7, { align: "right" });
      } else if (i === 0) {
        doc.setTextColor(148, 163, 184);
        doc.text(kindEmpty(title), x + 3.5, ry + 4.7);
      }
      ry += rowH;
    }
    doc.setFillColor(...tint);
    doc.rect(x, ry, tw, 8.5, "F");
    doc.setDrawColor(...accent);
    doc.setLineWidth(0.4);
    doc.line(x, ry, x + tw, ry);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...accent);
    doc.text(totalLabel, x + 3.5, ry + 5.6);
    doc.text(pdfMoney(total, cur), x + tw - 3.5, ry + 5.6, { align: "right" });
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.rect(x, y, tw, ry + 8.5 - y, "S");
  };
  const kindEmpty = (title: string) => (title === "EARNINGS" ? "No earnings" : "No deductions");
  table(M, "EARNINGS", earnings, p.grossEarnings, "Gross Earnings", [236, 253, 245], [4, 120, 87]);
  table(M + tw + gap, "DEDUCTIONS", deductions, p.totalDeductions, "Total Deductions", [254, 242, 242], [185, 28, 28]);
  y += 8 + rows * rowH + 8.5 + 8;

  // ── Net pay panel ──
  const netH = 27;
  doc.setFillColor(...NAVY);
  doc.roundedRect(M, y, W - 2 * M, netH, 3, 3, "F");
  doc.setFillColor(245, 158, 11);
  doc.roundedRect(M, y, 2.2, netH, 1.1, 1.1, "F");
  label("Net pay for " + periodLabel(p.period), M + 8, y + 7.5);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfMoney(p.netPay, cur), M + 8, y + 17);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(7.8);
  doc.setTextColor(203, 213, 225);
  doc.text((doc.splitTextToSize(`In words: ${amountInWords(p.netPay, cur)}`, W - 2 * M - 80) as string[])[0], M + 8, y + 23);

  const sx = W - M - 62;
  const summary: [string, string][] = [
    ["Gross earnings", pdfMoney(p.grossEarnings, cur)],
    ["Less deductions", `- ${pdfMoney(p.totalDeductions, cur)}`],
    ["Net payable", pdfMoney(p.netPay, cur)],
  ];
  summary.forEach(([k, v], i) => {
    const ly = y + 8 + i * 6.2;
    doc.setFont("helvetica", i === 2 ? "bold" : "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(i === 2 ? 253 : 203, i === 2 ? 224 : 213, i === 2 ? 71 : 225);
    doc.text(k, sx, ly);
    doc.text(v, W - M - 6, ly, { align: "right" });
  });
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.2);
  doc.line(sx, y + 17.4, W - M - 6, y + 17.4);
  y += netH + 8;

  // ── Payment details + holographic seal ──
  const boxW = W - 2 * M - 58;
  const boxH = 34;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(M, y, boxW, boxH, 2.5, 2.5, "FD");
  label("Payment details", M + 5, y + 7);
  const pay: [string, string][] = [
    ["Status", p.status === "paid" ? "Paid" : p.status === "issued" ? "Issued - payment pending" : "Draft"],
    ["Payment date", p.status === "paid" ? fmtDate(p.paymentDate) : "-"],
    ["Method", safe(p.paymentMethod || "") || "-"],
    ["Reference", safe(p.paymentReference || "") || "-"],
  ];
  pay.forEach(([k, v], i) => {
    const ly = y + 13.5 + i * 5.2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.4);
    doc.setTextColor(100, 116, 139);
    doc.text(k, M + 5, ly);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(v, M + 36, ly);
  });

  // Holographic seal: iridescent rings + holo logo + verification code
  const cx = W - M - 26;
  const cy = y + boxH / 2;
  const ringColors: [number, number, number][] = [[244, 114, 182], [129, 140, 248], [52, 211, 153], [251, 191, 36]];
  ringColors.forEach((c, i) => {
    opacity(0.55);
    doc.setDrawColor(...c);
    doc.setLineWidth(0.7);
    doc.circle(cx, cy, 20 - i * 1.1, "S");
  });
  opacity(0.12);
  doc.setFillColor(165, 180, 252);
  doc.circle(cx, cy, 15.5, "F");
  opacity(1);
  if (holo) doc.addImage(holo, "PNG", cx - 12, cy - 8.5, 24, 24 * HOLO_RATIO, "holo", "FAST");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.8);
  doc.setTextColor(...BLUE);
  doc.text("VERIFIED  \u00b7  SCCG HR", cx, cy + 4.5, { align: "center" });
  doc.setFont("courier", "bold");
  doc.setFontSize(6.2);
  doc.setTextColor(71, 85, 105);
  doc.text(code, cx, cy + 8.5, { align: "center" });
  y += boxH + 7;

  if (p.notes) {
    const lines = (doc.splitTextToSize(safe(p.notes), W - 2 * M - 10) as string[]).slice(0, 5);
    const nh = 10 + lines.length * 4.2;
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.roundedRect(M, y, W - 2 * M, nh, 2, 2, "FD");
    label("Notes", M + 5, y + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.4);
    doc.setTextColor(120, 53, 15);
    doc.text(lines, M + 5, y + 11);
  }

  // ── Footer ──
  const fy = H - 20;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(M, fy, W - M, fy);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text("This is a computer-generated salary statement and does not require a signature.", M, fy + 5);
  doc.text("Confidential - intended solely for the named employee. For questions please contact SCCG HR.", M, fy + 9);
  doc.text(`Verification code ${code}`, W - M, fy + 5, { align: "right" });
  doc.text(`Generated ${fmtDate(now())}  \u00b7  Page 1 of 1`, W - M, fy + 9, { align: "right" });
  brandStripe(H - 2.6, 2.6);

  return new Uint8Array(doc.output("arraybuffer"));
}

export const payslipFileName = (p: Payslip) =>
  `SCCG-Payslip-${p.period}-${p.employeeName.replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 30)}.pdf`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function emailPayslip(id: string, actor: string): Promise<string> {
  const p = await getPayslip(id);
  if (!p) throw new Error("Payslip not found");
  if (!p.employeeEmail?.includes("@")) throw new Error(`No email address for ${p.employeeName}`);

  const pdf = generatePayslipPdf(p);
  const net = pdfMoney(p.netPay, p.currency);
  await sendEmailViaGraph({
    to: p.employeeEmail,
    toName: p.employeeName,
    subject: `Salary Statement — ${periodLabel(p.period)}`,
    htmlBody: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
        <div style="background:linear-gradient(135deg,#0a1628,#1a2a4a);padding:24px;border-radius:12px 12px 0 0;">
          <h1 style="color:#fff;margin:0;font-size:20px;">Salary Statement</h1>
          <p style="color:#94a3b8;margin:6px 0 0;">${esc(periodLabel(p.period))}</p>
        </div>
        <div style="background:#fff;padding:24px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 12px 12px;">
          <p>Dear <strong>${esc(p.employeeName)}</strong>,</p>
          <p>Please find attached your salary statement for <strong>${esc(periodLabel(p.period))}</strong>.</p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;margin:16px 0;">
            <tr><td style="padding:6px 0;color:#64748b;">Gross Earnings</td><td style="text-align:right;">${esc(pdfMoney(p.grossEarnings, p.currency))}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;">Total Deductions</td><td style="text-align:right;">${esc(pdfMoney(p.totalDeductions, p.currency))}</td></tr>
            <tr><td style="padding:8px 0;font-weight:bold;border-top:1px solid #e2e8f0;">Net Pay</td><td style="text-align:right;font-weight:bold;border-top:1px solid #e2e8f0;">${esc(net)}</td></tr>
          </table>
          <p style="color:#64748b;font-size:13px;">This email and its attachment are confidential. If you have questions about your salary, please contact HR.</p>
          <p style="color:#64748b;font-size:13px;">Best regards,<br/>SCCG Career Lab Germany — HR</p>
        </div>
      </div>`,
    attachments: [{ name: payslipFileName(p), contentType: "application/pdf", contentBase64: Buffer.from(pdf).toString("base64") }],
    skipWhatsApp: true,
  });

  await col().doc(id).update({
    emailedAt: now(),
    emailedTo: p.employeeEmail,
    emailCount: (p.emailCount || 0) + 1,
    ...(p.status === "draft" ? { status: "issued" } : {}),
    updatedAt: now(),
    updatedBy: actor,
  });
  return p.employeeEmail;
}
