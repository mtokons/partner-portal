"use client";

import { useRouter } from "next/navigation";
import type { Employee } from "@/types";
import { StructureEditor } from "../../payroll/PayrollClient";

/** Salary structure editor (Basic Salary + optional items) on the employee profile. */
export default function EmployeeSalaryEditor({ employee }: { employee: Employee }) {
  const router = useRouter();
  return <StructureEditor employee={employee} onSaved={() => router.refresh()} />;
}
