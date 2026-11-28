import { NextResponse } from "next/server";
import { auth } from "@/auth";
import type { SessionUser } from "@/types";
import { generatePayslipPdf, getPayslip, isPayrollAdmin, payslipFileName } from "@/lib/payroll";

export async function GET(request: Request) {
  const session = await auth();
  if (!isPayrollAdmin(session?.user as SessionUser | undefined)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const id = new URL(request.url).searchParams.get("id") || "";
  const slip = await getPayslip(id);
  if (!slip) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return new NextResponse(Buffer.from(generatePayslipPdf(slip)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${payslipFileName(slip)}"`,
      "Cache-Control": "no-store",
    },
  });
}
