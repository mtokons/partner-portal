"use server";

import { revalidatePath } from "next/cache";
import { requireSccgAccess } from "@/lib/admin-guard";
import { Repository } from "@/lib/repository";
import {
  createExpertPayment,
  createPayout,
  createSession,
  getCandidates,
  getExpertPayments,
  updateExpert,
  updateExpertSessionRateBdt,
} from "@/lib/sharepoint";
import {
  createSchoolBatch,
  getSchoolBatches,
  getSchoolCourses,
  getSchoolEnrollments,
  getSchoolTeachers,
  updateSchoolBatch,
  updateSchoolTeacher,
} from "@/lib/firestore-services";
import type {
  Candidate,
  Expert,
  ExpertPayment,
  SchoolBatch,
  SchoolCourse,
  SchoolEnrollment,
  SchoolTeacher,
  Session,
} from "@/types";

export async function fetchSessionTrackerAction(): Promise<{
  success: boolean;
  data?: {
    sessions: Session[];
    experts: Expert[];
    candidates: Candidate[];
    expertPayments: ExpertPayment[];
    schoolTeachers: SchoolTeacher[];
    schoolBatches: SchoolBatch[];
    schoolCourses: SchoolCourse[];
    schoolEnrollments: SchoolEnrollment[];
  };
  error?: string;
}> {
  try {
    await requireSccgAccess();
    const [
      sessions,
      experts,
      candidates,
      expertPayments,
      schoolTeachers,
      schoolBatches,
      schoolCourses,
      schoolEnrollments,
    ] = await Promise.all([
      Repository.sessions.getAll(),
      Repository.experts.getAll(),
      getCandidates().catch(() => [] as Candidate[]),
      getExpertPayments().catch(() => [] as ExpertPayment[]),
      getSchoolTeachers().catch(() => [] as SchoolTeacher[]),
      getSchoolBatches().catch(() => [] as SchoolBatch[]),
      getSchoolCourses().catch(() => [] as SchoolCourse[]),
      getSchoolEnrollments().catch(() => [] as SchoolEnrollment[]),
    ]);
    return {
      success: true,
      data: {
        sessions,
        experts,
        candidates,
        expertPayments,
        schoolTeachers,
        schoolBatches,
        schoolCourses,
        schoolEnrollments,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to load session tracker data." };
  }
}

export async function updateExpertManualSessionsAction(
  expertId: string,
  updatedByRabiulCount: number,
  sessionRateBdt?: number
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireSccgAccess();
    const clean = Math.round(Number(updatedByRabiulCount) || 0);
    await updateExpert(expertId, { updatedByRabiulCount: clean });
    if (sessionRateBdt !== undefined && Number.isFinite(Number(sessionRateBdt)) && Number(sessionRateBdt) > 0) {
      await updateExpertSessionRateBdt(expertId, Math.round(Number(sessionRateBdt)));
    }
    revalidatePath("/sccg/session-tracker");
    revalidatePath("/sccg/sessions");
    revalidatePath("/admin/experts");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update manual count." };
  }
}

export async function logCompletedSessionAction(input: {
  dateIso: string;
  sessionNumber: number;
  sessionType: "Professional" | "Academic";
  candidateName: string;
  expertId: string;
  expertName: string;
  notes?: string;
}): Promise<{ success: boolean; session?: Session; error?: string }> {
  try {
    await requireSccgAccess();
    const candidateName = input.candidateName.trim();
    if (!candidateName) return { success: false, error: "Candidate name is required." };
    if (!input.expertId && !input.expertName.trim()) {
      return { success: false, error: "Expert is required." };
    }
    const ordMap: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th" };
    const ord = ordMap[input.sessionNumber] || `${input.sessionNumber}th`;
    const candidateType = input.sessionType === "Academic" ? "Student Visa" : "Ausbildung / Opportunity Card";
    const sessionTitle = `${ord} ${input.sessionType} Session — ${candidateName}`;
    const iso = input.dateIso ? new Date(input.dateIso).toISOString() : new Date().toISOString();

    const created = await createSession({
      customerPackageId: `manual-${Date.now()}`,
      customerId: `manual-${Date.now()}`,
      customerName: candidateName,
      expertId: input.expertId || undefined,
      expertName: input.expertName.trim(),
      partnerId: "SCCG",
      sessionNumber: input.sessionNumber || 1,
      totalSessions: 5,
      scheduledAt: iso,
      completedAt: iso,
      durationMinutes: 60,
      status: "completed",
      sessionTitle,
      candidateType,
      notes: input.notes?.trim() || `${ord} ${input.sessionType} Session`,
      createdAt: iso,
    });

    revalidatePath("/sccg/session-tracker");
    revalidatePath("/sccg/sessions");
    return { success: true, session: created };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to log session." };
  }
}

export async function recordExpertOrTeacherPayoutAction(input: {
  expertId: string;
  expertName: string;
  serviceType: "Career Consultancy" | "Language Class";
  amountBdt: number;
  conversionRate: number;
  batchCode?: string;
  status?: "paid" | "approved";
  dateIso?: string;
  notes?: string;
}): Promise<{ success: boolean; payment?: ExpertPayment; error?: string }> {
  try {
    const user = await requireSccgAccess();
    const amountBdt = Math.round(Number(input.amountBdt) || 0);
    if (amountBdt <= 0) return { success: false, error: "Amount (BDT) must be greater than 0." };
    const rate = Number(input.conversionRate) > 0 ? Number(input.conversionRate) : 140;
    const amountEur = Number((amountBdt / rate).toFixed(2));
    const status = input.status || "paid";
    const iso = input.dateIso ? new Date(input.dateIso).toISOString() : new Date().toISOString();
    const refTag = `PAY-${Date.now().toString(36).toUpperCase()}`;

    const fullNotes = [
      input.serviceType,
      input.batchCode ? `Batch: ${input.batchCode}` : "",
      input.notes?.trim() || "",
      `Converted: €${amountEur.toFixed(2)} @ ${rate} BDT/EUR`,
    ]
      .filter(Boolean)
      .join(" · ");

    const payment = await createExpertPayment({
      expertId: input.expertId,
      expertName: input.expertName,
      sessionId: input.batchCode ? `BATCH-${input.batchCode}-${refTag}` : refTag,
      customerId: input.serviceType === "Language Class" ? "LANGUAGE-SCHOOL" : "CAREER-CONSULTANCY",
      customerName:
        input.serviceType === "Language Class"
          ? `Language School${input.batchCode ? ` (${input.batchCode})` : ""}`
          : `Career Consultancy (${Math.round(amountBdt / 2000)} sessions)`,
      partnerId: "SCCG",
      serviceType: input.serviceType,
      amount: amountBdt,
      currency: "BDT",
      amountEur,
      conversionRate: rate,
      status,
      eligibleAt: iso,
      approvedAt: iso,
      paidAt: status === "paid" ? iso : undefined,
      approvedBy: user.email || user.name || "SCCG Admin",
      notes: fullNotes,
      createdAt: iso,
    });

    await createPayout({
      recipientId: input.expertId,
      recipientName: input.expertName,
      recipientType: "expert",
      relatedOrderId: payment.sessionId,
      relatedOrderNumber: payment.sessionId,
      gross: amountBdt,
      deductions: 0,
      net: amountBdt,
      currency: "BDT",
      status,
      payoutDate: status === "paid" ? iso : undefined,
      notes: fullNotes,
      createdAt: iso,
    }).catch(() => {});

    revalidatePath("/sccg/session-tracker");
    revalidatePath("/sccg/finance/payouts");
    revalidatePath("/sccg/expert-payments");
    return { success: true, payment };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to record payout." };
  }
}

export async function updateLanguageBatchFinanceAction(input: {
  batchId: string;
  completedSessions: number;
  totalSessions: number;
  grossRevenueBdt: number;
  teacherSharePercent: number;
  sccgSharePercent: number;
  sccgAdjustmentBdt: number;
  sccgAdjustmentNote?: string;
  teacherPayableBdt: number;
  status?: SchoolBatch["status"];
}): Promise<{ success: boolean; error?: string }> {
  try {
    await requireSccgAccess();
    await updateSchoolBatch(input.batchId, {
      completedSessions: Math.max(0, Math.round(Number(input.completedSessions) || 0)),
      totalSessions: Math.max(1, Math.round(Number(input.totalSessions) || 24)),
      grossRevenueBdt: Math.max(0, Math.round(Number(input.grossRevenueBdt) || 0)),
      teacherSharePercent: Math.max(0, Math.min(100, Math.round(Number(input.teacherSharePercent) || 70))),
      sccgSharePercent: Math.max(0, Math.min(100, Math.round(Number(input.sccgSharePercent) || 30))),
      sccgAdjustmentBdt: Math.round(Number(input.sccgAdjustmentBdt) || 0),
      sccgAdjustmentNote: input.sccgAdjustmentNote?.trim() || "",
      teacherPayableBdt: Math.max(0, Math.round(Number(input.teacherPayableBdt) || 0)),
      ...(input.status ? { status: input.status } : {}),
    });
    revalidatePath("/sccg/session-tracker");
    revalidatePath("/sccg/school");
    revalidatePath("/sccg/school/batches");
    revalidatePath("/sccg/school/team");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update language batch." };
  }
}

export async function updateLanguageTeacherAdjustmentAction(input: {
  teacherId: string;
  revenueSharePercent: number;
  sccgAdjustmentBdt: number;
  sccgAdjustmentNote?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    await requireSccgAccess();
    await updateSchoolTeacher(input.teacherId, {
      revenueSharePercent: Math.max(0, Math.min(100, Math.round(Number(input.revenueSharePercent) || 70))),
      sccgAdjustmentBdt: Math.round(Number(input.sccgAdjustmentBdt) || 0),
      sccgAdjustmentNote: input.sccgAdjustmentNote?.trim() || "",
    });
    revalidatePath("/sccg/session-tracker");
    revalidatePath("/sccg/school");
    revalidatePath("/sccg/school/team");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update teacher SCCG portion adjustment." };
  }
}

export async function createLanguageBatchFromTrackerAction(input: {
  batchCode: string;
  level: string;
  teacherId: string;
  teacherName: string;
  expertId?: string;
  startDate: string;
  endDate: string;
  totalSessions: number;
  completedSessions: number;
  enrolledStudents: number;
  grossRevenueBdt: number;
  teacherSharePercent: number;
  sccgAdjustmentBdt: number;
}): Promise<{ success: boolean; batch?: SchoolBatch; error?: string }> {
  try {
    const user = await requireSccgAccess();
    const code = input.batchCode.trim().toUpperCase();
    if (!code) return { success: false, error: "Batch code is required." };
    const courses = await getSchoolCourses().catch(() => [] as SchoolCourse[]);
    const matchedCourse = courses.find((c) => c.level === input.level) || courses[0];
    const teacherSharePct = Math.max(0, Math.min(100, Math.round(Number(input.teacherSharePercent) || 70)));
    const sccgSharePct = Math.max(0, 100 - teacherSharePct);
    const grossBdt = Math.max(0, Math.round(Number(input.grossRevenueBdt) || 0));
    const adjBdt = Math.round(Number(input.sccgAdjustmentBdt) || 0);
    const basePayable = Math.round((grossBdt * teacherSharePct) / 100);
    const teacherPayableBdt = Math.max(0, basePayable - adjBdt);

    const created = await createSchoolBatch({
      courseId: matchedCourse?.id || "GER-A1",
      courseName: `German ${input.level}`,
      level: input.level,
      batchCode: code,
      batchName: `German ${input.level} (${code})`,
      teacherId: input.teacherId,
      teacherName: input.teacherName,
      expertId: input.expertId || "",
      startDate: input.startDate || new Date().toISOString().slice(0, 10),
      endDate: input.endDate || new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
      schedule: "Mon, Wed & Fri 19:00 CET",
      maxStudents: 15,
      totalSessions: Math.max(1, Math.round(Number(input.totalSessions) || 24)),
      completedSessions: Math.max(0, Math.round(Number(input.completedSessions) || 0)),
      status: "running",
      courseFeeEur: 120,
      totalRevenueEur: Math.round(grossBdt / 140),
      grossRevenueBdt: grossBdt,
      teacherPayableBdt,
      sccgAdjustmentBdt: adjBdt,
      teacherSharePercent: teacherSharePct,
      coordinatorSharePercent: 0,
      sccgSharePercent: sccgSharePct,
      createdBy: user.email || "admin@mysccg.de",
    });

    if (input.enrolledStudents > 0) {
      await updateSchoolBatch(created.id, { enrolledStudents: Math.round(Number(input.enrolledStudents)) });
      created.enrolledStudents = Math.round(Number(input.enrolledStudents));
    }

    revalidatePath("/sccg/session-tracker");
    revalidatePath("/sccg/school");
    revalidatePath("/sccg/school/batches");
    return { success: true, batch: created };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to create language batch." };
  }
}
