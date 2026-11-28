"use server";

import { revalidatePath } from "next/cache";
import type { Employee, PayrollCountry, Payslip, PayslipStatus } from "@/types";
import { isValidPeriod, sanitizeComponents } from "@/lib/payroll-shared";
import {
  deletePayslip,
  emailPayslip,
  generatePayslips,
  getPayrollEmployees,
  getPayslips,
  requirePayrollAdminUser,
  savePayrollProfile,
  setPayslipStatus,
  updatePayslip,
} from "@/lib/payroll";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const actorOf = (u: { email?: string | null; id: string }) => u.email || u.id;
const PATH = "/sccg/hr/payroll";

export async function listPayslipsAction(filter: { period?: string; employeeId?: string }): Promise<Res<{ payslips: Payslip[] }>> {
  try {
    await requirePayrollAdminUser();
    if (filter.period && !isValidPeriod(filter.period)) return { ok: false, error: "Invalid month" };
    return { ok: true, payslips: await getPayslips(filter) };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function listPayrollEmployeesAction(): Promise<Res<{ employees: Employee[] }>> {
  try {
    await requirePayrollAdminUser();
    return { ok: true, employees: await getPayrollEmployees() };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function savePayrollProfileAction(
  employeeId: string,
  input: { country: PayrollCountry; components: unknown }
): Promise<Res> {
  try {
    const user = await requirePayrollAdminUser();
    if (input.country !== "BD" && input.country !== "DE") return { ok: false, error: "Invalid country" };
    await savePayrollProfile(employeeId, { country: input.country, components: sanitizeComponents(input.components) }, actorOf(user));
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function generatePayrollAction(period: string): Promise<Res<{ created: number; skipped: number; missingSalary: string[] }>> {
  try {
    const user = await requirePayrollAdminUser();
    const result = await generatePayslips(period, actorOf(user));
    revalidatePath(PATH);
    return { ok: true, ...result };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function updatePayslipAction(
  id: string,
  input: { components: unknown; workingDays?: number | null; paidDays?: number | null; notes?: string }
): Promise<Res> {
  try {
    const user = await requirePayrollAdminUser();
    const days = (v: unknown) => {
      if (v === null || v === undefined || v === "") return undefined;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 31) throw new Error("Days must be between 0 and 31");
      return n;
    };
    await updatePayslip(
      id,
      {
        components: sanitizeComponents(input.components),
        workingDays: days(input.workingDays),
        paidDays: days(input.paidDays),
        notes: String(input.notes || ""),
      },
      actorOf(user)
    );
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function setPayslipStatusAction(
  id: string,
  status: PayslipStatus,
  payment: { paymentDate?: string; paymentMethod?: string; paymentReference?: string } = {}
): Promise<Res> {
  try {
    const user = await requirePayrollAdminUser();
    if (!["draft", "issued", "paid"].includes(status)) return { ok: false, error: "Invalid status" };
    if (payment.paymentDate && !/^\d{4}-\d{2}-\d{2}$/.test(payment.paymentDate)) return { ok: false, error: "Invalid payment date" };
    await setPayslipStatus(id, status, payment, actorOf(user));
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function deletePayslipAction(id: string): Promise<Res> {
  try {
    await requirePayrollAdminUser();
    await deletePayslip(id);
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}

export async function emailPayslipsAction(ids: string[]): Promise<Res<{ sent: string[]; failed: { id: string; error: string }[] }>> {
  try {
    const user = await requirePayrollAdminUser();
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200) return { ok: false, error: "Select 1–200 payslips" };
    const sent: string[] = [];
    const failed: { id: string; error: string }[] = [];
    for (const id of ids) {
      try {
        sent.push(await emailPayslip(String(id), actorOf(user)));
      } catch (e) {
        failed.push({ id: String(id), error: errMsg(e) });
      }
    }
    revalidatePath(PATH);
    return { ok: true, sent, failed };
  } catch (e) {
    return { ok: false, error: errMsg(e) };
  }
}
