/**
 * Firestore Services — New modules (HR, School, Payments, SCCG Cards, Certificates)
 *
 * All CRUD operations for features added in the V3 architecture.
 * Uses Firebase Admin SDK for server-side operations.
 */

import { getAdminFirestore } from "./firebase-admin";
import { generateSccgId, generateCardNumber, generateVerificationCode } from "./sccg-id";
import { DEFAULT_EUR_TO_BDT_RATE, summarizeBatchFinancials } from "./school-finance";
import * as admin from "firebase-admin";
import type {
  Employee, EmployeeDocument, OnboardingTask,
  SchoolCourse, SchoolBatch, SchoolEnrollment, SchoolContent,
  SchoolAttendance, SchoolExamResult, SchoolCertificate,
  Payment, PaymentMethodConfig, EnhancedInvoice, EnhancedInstallment,
  InstallmentRule, SccgCard, SccgCardTransaction,
  AuditLogEntry, RoleChangeRequest, SchoolGradingScale, SchoolTeacher, TeacherEarning
} from "@/types";

function db() {
  return getAdminFirestore();
}

function now() {
  return new Date().toISOString();
}

/**
 * Ensures a Firestore document data object is a plain JSON-serializable object.
 * Converts Timestamps to ISO strings.
 */
function toPlainObject<T>(obj: any): T {
  return JSON.parse(JSON.stringify(obj));
}

// ============================================================
// HR — Employees
// ============================================================

export async function getEmployees(filters?: {
  department?: string;
  status?: string;
  search?: string;
}): Promise<Employee[]> {
  let q: FirebaseFirestore.Query = db().collection("employees").orderBy("fullName");
  if (filters?.department) q = q.where("department", "==", filters.department);
  if (filters?.status) q = q.where("status", "==", filters.status);
  const snap = await q.get();
  let results = snap.docs.map((d) => toPlainObject<Employee>({ id: d.id, ...d.data() }));
  if (filters?.search) {
    const s = filters.search.toLowerCase();
    results = results.filter(
      (e) => e.fullName.toLowerCase().includes(s) || e.email.toLowerCase().includes(s) || e.sccgId.toLowerCase().includes(s)
    );
  }
  return results;
}

export async function getEmployeeById(id: string): Promise<Employee | null> {
  const snap = await db().collection("employees").doc(id).get();
  return snap.exists ? toPlainObject<Employee>({ id: snap.id, ...snap.data() }) : null;
}

export async function createEmployee(data: Omit<Employee, "id" | "sccgId" | "createdAt" | "updatedAt">): Promise<Employee> {
  const sccgId = await generateSccgId("EMP");
  const doc: Record<string, unknown> = {
    ...data,
    sccgId,
    createdAt: now(),
    updatedAt: now(),
  };
  const ref = await db().collection("employees").add(doc);
  return { id: ref.id, ...doc } as unknown as Employee;
}

export async function updateEmployee(id: string, data: Partial<Employee>): Promise<void> {
  await db().collection("employees").doc(id).update({ ...data, updatedAt: now() });
}

// ── Employee Documents ──

export async function getEmployeeDocuments(employeeId: string): Promise<EmployeeDocument[]> {
  const snap = await db().collection("employeeDocuments").where("employeeId", "==", employeeId).get();
  return snap.docs.map((d) => toPlainObject<EmployeeDocument>({ id: d.id, ...d.data() }));
}

export async function createEmployeeDocument(data: Omit<EmployeeDocument, "id">): Promise<EmployeeDocument> {
  const ref = await db().collection("employeeDocuments").add(data);
  return { id: ref.id, ...data };
}

export async function deleteEmployeeDocument(id: string): Promise<void> {
  await db().collection("employeeDocuments").doc(id).delete();
}

// ── Onboarding Tasks ──

export async function getOnboardingTasks(employeeId: string): Promise<OnboardingTask[]> {
  const snap = await db().collection("onboardingTasks").where("employeeId", "==", employeeId).get();
  return snap.docs.map((d) => toPlainObject<OnboardingTask>({ id: d.id, ...d.data() }));
}

export async function createOnboardingTask(data: Omit<OnboardingTask, "id">): Promise<OnboardingTask> {
  const ref = await db().collection("onboardingTasks").add(data);
  return { id: ref.id, ...data };
}

export async function completeOnboardingTask(id: string, completedBy: string): Promise<void> {
  await db().collection("onboardingTasks").doc(id).update({
    isCompleted: true,
    completedAt: now(),
    completedBy,
  });
}

/**
 * Create default onboarding checklist for a new employee
 */
export async function createDefaultOnboardingTasks(employeeId: string): Promise<void> {
  const defaults = [
    { taskName: "Upload NID / Passport copy", category: "documents" as const, isRequired: true },
    { taskName: "Upload signed offer letter", category: "documents" as const, isRequired: true },
    { taskName: "Upload photograph", category: "documents" as const, isRequired: true },
    { taskName: "Submit bank details form", category: "documents" as const, isRequired: true },
    { taskName: "Portal account created", category: "access" as const, isRequired: true },
    { taskName: "Office 365 email provisioned", category: "access" as const, isRequired: true },
    { taskName: "Laptop / workstation assigned", category: "equipment" as const, isRequired: false },
    { taskName: "Intro meeting with manager", category: "introduction" as const, isRequired: true },
    { taskName: "NDA signed", category: "documents" as const, isRequired: true },
    { taskName: "Probation review date set", category: "training" as const, isRequired: true },
  ];

  const batch = db().batch();
  for (const task of defaults) {
    const ref = db().collection("onboardingTasks").doc();
    batch.set(ref, {
      employeeId,
      ...task,
      isCompleted: false,
      completedAt: null,
      completedBy: null,
      dueDate: null,
      notes: null,
    });
  }
  await batch.commit();
}

// ============================================================
// Language School — Courses
// ============================================================

export async function getSchoolCourses(status?: string): Promise<SchoolCourse[]> {
  let q: FirebaseFirestore.Query = db().collection("schoolCourses").orderBy("courseName");
  if (status) q = q.where("status", "==", status);
  const snap = await q.get();
  return snap.docs.map((d) => toPlainObject<SchoolCourse>({ id: d.id, ...d.data() }));
}

export async function getSchoolCourseById(id: string): Promise<SchoolCourse | null> {
  const snap = await db().collection("schoolCourses").doc(id).get();
  return snap.exists ? toPlainObject<SchoolCourse>({ id: snap.id, ...snap.data() }) : null;
}

export async function createSchoolCourse(data: Omit<SchoolCourse, "id" | "sccgId" | "createdAt" | "updatedAt">): Promise<SchoolCourse> {
  const sccgId = await generateSccgId("CRS");
  const doc = { ...data, sccgId, createdAt: now(), updatedAt: now() };
  const ref = await db().collection("schoolCourses").add(doc);
  return { id: ref.id, ...doc } as unknown as SchoolCourse;
}

export async function updateSchoolCourse(id: string, data: Partial<SchoolCourse>): Promise<void> {
  await db().collection("schoolCourses").doc(id).update({ ...data, updatedAt: now() });
}

export async function deleteSchoolCourse(id: string): Promise<void> {
  await db().collection("schoolCourses").doc(id).delete();
}

// ── Batches ──

export async function getSchoolBatches(filters?: {
  courseId?: string;
  status?: string;
  teacherId?: string;
}): Promise<SchoolBatch[]> {
  const hasFilter = filters?.courseId || filters?.status || filters?.teacherId;
  let q: FirebaseFirestore.Query = hasFilter
    ? db().collection("schoolBatches")
    : db().collection("schoolBatches").orderBy("startDate", "desc");
  if (filters?.courseId) q = q.where("courseId", "==", filters.courseId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  if (filters?.teacherId) q = q.where("teacherId", "==", filters.teacherId);
  const snap = await q.get();
  const results = snap.docs.map((d) => toPlainObject<SchoolBatch>({ id: d.id, ...d.data() }));
  if (hasFilter) {
    results.sort((a, b) => ((b.startDate || "") > (a.startDate || "") ? 1 : -1));
  }
  return results;
}

export async function getSchoolBatchById(id: string): Promise<SchoolBatch | null> {
  const snap = await db().collection("schoolBatches").doc(id).get();
  return snap.exists ? toPlainObject<SchoolBatch>({ id: snap.id, ...snap.data() }) : null;
}

export async function createSchoolBatch(data: Omit<SchoolBatch, "id" | "sccgId" | "createdAt" | "updatedAt" | "enrolledStudents">): Promise<SchoolBatch> {
  const sccgId = await generateSccgId("BCH");
  const doc = { ...data, sccgId, enrolledStudents: 0, createdAt: now(), updatedAt: now() };
  const ref = await db().collection("schoolBatches").add(doc);

  // Link batch to assigned teacher
  if (data.teacherId) {
    try {
      const tRef = db().collection("schoolTeachers").doc(data.teacherId);
      const tSnap = await tRef.get();
      if (tSnap.exists) {
        await tRef.update({
          assignedBatches: admin.firestore.FieldValue.arrayUnion(ref.id),
          updatedAt: now(),
        });
      }
    } catch (err) {
      console.warn("[createSchoolBatch] Teacher assignedBatches update skipped:", err);
    }
  }

  return { id: ref.id, ...doc } as unknown as SchoolBatch;
}

export async function updateSchoolBatch(id: string, data: Partial<SchoolBatch>): Promise<void> {
  await db().collection("schoolBatches").doc(id).update({ ...data, updatedAt: now() });
}

export async function deleteSchoolBatch(id: string): Promise<void> {
  await db().collection("schoolBatches").doc(id).delete();
}

// ── Enrollments ──

export async function getSchoolEnrollments(filters?: {
  batchId?: string;
  courseId?: string;
  studentUserId?: string;
  status?: string;
}): Promise<SchoolEnrollment[]> {
  // Avoid composite index by only applying orderBy when no equality filters are used.
  const hasFilter = filters?.batchId || filters?.courseId || filters?.studentUserId || filters?.status;
  let q: FirebaseFirestore.Query = hasFilter
    ? db().collection("schoolEnrollments")
    : db().collection("schoolEnrollments").orderBy("createdAt", "desc");
  if (filters?.batchId) q = q.where("batchId", "==", filters.batchId);
  if (filters?.courseId) q = q.where("courseId", "==", filters.courseId);
  if (filters?.studentUserId) q = q.where("studentUserId", "==", filters.studentUserId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  const snap = await q.get();
  const results = snap.docs.map((d) => toPlainObject<SchoolEnrollment>({ id: d.id, ...d.data() }));
  // Sort client-side when filters were applied (avoids composite index requirement)
  if (hasFilter) results.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
  return results;
}

export async function getSchoolEnrollmentById(id: string): Promise<SchoolEnrollment | null> {
  const snap = await db().collection("schoolEnrollments").doc(id).get();
  return snap.exists ? toPlainObject<SchoolEnrollment>({ id: snap.id, ...snap.data() }) : null;
}

export async function createSchoolEnrollment(
  data: Omit<SchoolEnrollment, "id" | "sccgId" | "amountPaid" | "amountRemaining" | "createdAt" | "updatedAt"> & {
    amountPaid?: number;
    amountRemaining?: number;
  }
): Promise<SchoolEnrollment> {
  const sccgId = await generateSccgId("ENR");
  const netFee = data.netFee ?? data.totalFee ?? 0;
  const amountPaid =
    data.amountPaid !== undefined
      ? data.amountPaid
      : data.paymentStatus === "paid"
      ? netFee
      : 0;
  const amountRemaining =
    data.amountRemaining !== undefined
      ? data.amountRemaining
      : Math.max(0, netFee - amountPaid);

  const cleanData = Object.fromEntries(
    Object.entries(data).filter(([, v]) => v !== undefined)
  );

  const doc = {
    ...cleanData,
    sccgId,
    amountPaid,
    amountRemaining,
    createdAt: now(),
    updatedAt: now(),
  };
  const ref = await db().collection("schoolEnrollments").add(doc);

  // Only increment batch enrolled count if a real batch is assigned and exists
  if (data.batchId && data.batchId !== "" && data.batchId !== "pending" && data.batchId !== "waiting-list") {
    try {
      const bRef = db().collection("schoolBatches").doc(data.batchId);
      const bSnap = await bRef.get();
      if (bSnap.exists) {
        await bRef.update({
          enrolledStudents: admin.firestore.FieldValue.increment(1),
          updatedAt: now(),
        });
      }
    } catch (err) {
      console.warn("[createSchoolEnrollment] Batch update skipped:", err);
    }
  }

  return { id: ref.id, ...doc } as unknown as SchoolEnrollment;
}

export async function assignBatchToEnrollment(enrollmentId: string, batchId: string): Promise<void> {
  const enrollSnap = await db().collection("schoolEnrollments").doc(enrollmentId).get();
  if (!enrollSnap.exists) throw new Error("Enrollment not found");
  const enrollment = enrollSnap.data() as SchoolEnrollment;

  const batchSnap = await db().collection("schoolBatches").doc(batchId).get();
  if (!batchSnap.exists) throw new Error("Batch not found");
  const batch = batchSnap.data() as SchoolBatch;

  await db().collection("schoolEnrollments").doc(enrollmentId).update({
    batchId,
    batchCode: batch.batchCode,
    courseName: batch.courseName,
    courseId: batch.courseId,
    batchConfirmed: true,
    status: "enrolled",
    updatedAt: now(),
  });

  // Increment new batch count
  await db().collection("schoolBatches").doc(batchId).update({
    enrolledStudents: admin.firestore.FieldValue.increment(1),
  });

  // Decrement old batch count if old batch existed
  if (enrollment.batchId && enrollment.batchId !== "" && enrollment.batchId !== "pending" && enrollment.batchId !== batchId) {
    await db().collection("schoolBatches").doc(enrollment.batchId).update({
      enrolledStudents: admin.firestore.FieldValue.increment(-1),
    });
  }
}

export async function updateSchoolEnrollment(id: string, data: Partial<SchoolEnrollment>): Promise<void> {
  const cleanData = Object.fromEntries(
    Object.entries(data).filter(([, v]) => v !== undefined)
  );
  await db().collection("schoolEnrollments").doc(id).update({ ...cleanData, updatedAt: now() });
}

export async function deleteSchoolEnrollment(id: string): Promise<void> {
  const enrollment = await getSchoolEnrollmentById(id);
  if (enrollment && enrollment.batchId) {
    // Decrement batch count
    await db().collection("schoolBatches").doc(enrollment.batchId).update({
      enrolledStudents: admin.firestore.FieldValue.increment(-1),
    });
  }
  await db().collection("schoolEnrollments").doc(id).delete();
}

interface SchoolStudentRecord {
  id: string;
  name?: string;
  fullName?: string;
  email: string;
  phone?: string;
  role?: string;
  sccgId?: string;
  [key: string]: unknown;
}

export async function getSchoolStudents(filters?: { search?: string }): Promise<SchoolStudentRecord[]> {
  const snap = await db().collection("users").get();
  let students: SchoolStudentRecord[] = snap.docs.map((d) => toPlainObject<SchoolStudentRecord>({ id: d.id, ...d.data() }));

  if (filters?.search) {
    const s = filters.search.toLowerCase();
    students = students.filter(
      (st) =>
        (st.name || "").toLowerCase().includes(s) ||
        (st.fullName || "").toLowerCase().includes(s) ||
        (st.email || "").toLowerCase().includes(s) ||
        (st.sccgId || "").toLowerCase().includes(s)
    );
  }
  // Limit to 30 results
  return students.slice(0, 30);
}

// ── Content ──

export async function getSchoolContent(filters?: { courseId?: string; batchId?: string }): Promise<SchoolContent[]> {
  let q: FirebaseFirestore.Query = db().collection("schoolContent").orderBy("sortOrder");
  if (filters?.courseId) q = q.where("courseId", "==", filters.courseId);
  if (filters?.batchId) q = q.where("batchId", "==", filters.batchId);
  const snap = await q.get();
  return snap.docs.map((d) => toPlainObject<SchoolContent>({ id: d.id, ...d.data() }));
}

export async function createSchoolContent(data: Omit<SchoolContent, "id" | "createdAt" | "updatedAt">): Promise<SchoolContent> {
  const doc = { ...data, createdAt: now(), updatedAt: now() };
  const ref = await db().collection("schoolContent").add(doc);
  return { id: ref.id, ...doc } as unknown as SchoolContent;
}

export async function updateSchoolContent(id: string, data: Partial<SchoolContent>): Promise<void> {
  await db().collection("schoolContent").doc(id).update({ ...data, updatedAt: now() });
}

export async function deleteSchoolContent(id: string): Promise<void> {
  await db().collection("schoolContent").doc(id).delete();
}

// ── Attendance ──

export async function getSchoolAttendance(batchId: string, sessionNumber?: number): Promise<SchoolAttendance[]> {
  let q: FirebaseFirestore.Query = db().collection("schoolAttendance").where("batchId", "==", batchId);
  if (sessionNumber !== undefined) q = q.where("sessionNumber", "==", sessionNumber);
  const snap = await q.get();
  return snap.docs.map((d) => toPlainObject<SchoolAttendance>({ id: d.id, ...d.data() }));
}

export async function recordAttendanceBatch(records: Omit<SchoolAttendance, "id">[]): Promise<void> {
  // Idempotent: upsert by deterministic key (batchId|sessionNumber|studentUserId).
  // Re-submitting the same roster overwrites status rather than creating duplicates.
  const batch = db().batch();
  for (const rec of records) {
    const sanitize = (s: string) => String(s).replace(/[^A-Za-z0-9_-]/g, "_");
    const key = `${sanitize(rec.batchId)}__${rec.sessionNumber}__${sanitize(rec.studentUserId)}`;
    const ref = db().collection("schoolAttendance").doc(key);
    batch.set(ref, rec, { merge: true });
  }
  await batch.commit();
}

// ── Exam Results ──

export async function getSchoolExamResults(filters?: {
  batchId?: string;
  studentUserId?: string;
  status?: string;
}): Promise<SchoolExamResult[]> {
  let q: FirebaseFirestore.Query = db().collection("schoolExamResults");
  if (filters?.batchId) q = q.where("batchId", "==", filters.batchId);
  if (filters?.studentUserId) q = q.where("studentUserId", "==", filters.studentUserId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  const snap = await q.get();
  const results = snap.docs.map((d) => toPlainObject<SchoolExamResult>({ id: d.id, ...d.data() }));
  // Sort by createdAt descending in memory to avoid composite index requirement
  return results.sort((a, b) => {
    const aTime = typeof a.createdAt === "string" ? new Date(a.createdAt).getTime() : (a.createdAt as unknown as { seconds: number })?.seconds ?? 0;
    const bTime = typeof b.createdAt === "string" ? new Date(b.createdAt).getTime() : (b.createdAt as unknown as { seconds: number })?.seconds ?? 0;
    return bTime - aTime;
  });
}

export async function createSchoolExamResult(data: Omit<SchoolExamResult, "id" | "createdAt" | "updatedAt">): Promise<SchoolExamResult> {
  const doc = { ...data, createdAt: now(), updatedAt: now() };
  const ref = await db().collection("schoolExamResults").add(doc);
  return { id: ref.id, ...doc } as unknown as SchoolExamResult;
}

export async function updateSchoolExamResult(id: string, data: Partial<SchoolExamResult>): Promise<void> {
  await db().collection("schoolExamResults").doc(id).update({ ...data, updatedAt: now() });
}

export async function publishExamResults(batchId: string, examType: string): Promise<number> {
  const snap = await db()
    .collection("schoolExamResults")
    .where("batchId", "==", batchId)
    .where("examType", "==", examType)
    .where("status", "==", "draft")
    .get();

  const batch = db().batch();
  const publishedAt = now();
  snap.docs.forEach((d) => {
    batch.update(d.ref, { status: "published", publishedAt, updatedAt: publishedAt });
  });
  await batch.commit();
  return snap.size;
}

// ── Certificates ──

export async function getSchoolCertificates(filters?: {
  studentUserId?: string;
  batchId?: string;
  status?: string;
  verificationCode?: string;
}): Promise<SchoolCertificate[]> {
  let q: FirebaseFirestore.Query = db().collection("schoolCertificates");
  if (filters?.studentUserId) q = q.where("studentUserId", "==", filters.studentUserId);
  if (filters?.batchId) q = q.where("batchId", "==", filters.batchId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  if (filters?.verificationCode) q = q.where("verificationCode", "==", filters.verificationCode);
  const snap = await q.get();
  return snap.docs.map((d) => toPlainObject<SchoolCertificate>({ id: d.id, ...d.data() }));
}

export async function getSchoolCertificateById(id: string): Promise<SchoolCertificate | null> {
  const snap = await db().collection("schoolCertificates").doc(id).get();
  return snap.exists ? toPlainObject<SchoolCertificate>({ id: snap.id, ...snap.data() }) : null;
}

export async function createSchoolCertificate(
  data: Omit<SchoolCertificate, "id" | "sccgId" | "certificateNumber" | "verificationCode" | "verificationUrl" | "qrCodeData" | "createdAt">
): Promise<SchoolCertificate> {
  const sccgId = await generateSccgId("CERT");
  const prefix = data.certificateType === "participation" ? "CERT-PART" : "CERT-COMP";
  const year = new Date().getFullYear();
  const seqId = await generateSccgId("CERT"); // reuse for numbering
  const seq = seqId.split("-").pop() || "00001";
  const certificateNumber = `${prefix}-${year}-${seq}`;
  const verificationCode = generateVerificationCode();
  const rawUrl = process.env.NEXT_PUBLIC_APP_URL || "";
  const baseUrl = rawUrl && !rawUrl.includes("localhost") ? rawUrl : "https://portal.mysccg.de";
  const verificationUrl = `${baseUrl}/verify/${verificationCode}`;

  const doc = {
    ...data,
    sccgId,
    certificateNumber,
    verificationCode,
    verificationUrl,
    qrCodeData: verificationUrl, // QR encodes the URL
    createdAt: now(),
  };
  const ref = await db().collection("schoolCertificates").add(doc);
  return { id: ref.id, ...doc } as unknown as SchoolCertificate;
}

export async function revokeSchoolCertificate(id: string, reason: string, revokedBy: string): Promise<void> {
  await db().collection("schoolCertificates").doc(id).update({
    status: "revoked",
    revokedAt: now(),
    revocationReason: reason,
    revokedBy,
  });
}

export async function updateSchoolCertificate(id: string, data: Partial<SchoolCertificate>): Promise<void> {
  const docRef = db().collection("schoolCertificates").doc(id);
  const snap = await docRef.get();
  if (snap.exists) {
    await docRef.update({
      ...data,
      updatedAt: now(),
    });
  }
}

export async function deleteSchoolCertificate(id: string): Promise<void> {
  await db().collection("schoolCertificates").doc(id).delete();
}

// ── Teachers ──

export async function getSchoolTeachers(filters?: { search?: string }): Promise<SchoolTeacher[]> {
  const q: FirebaseFirestore.Query = db().collection("schoolTeachers").orderBy("name");
  const snap = await q.get();
  let results = snap.docs.map((d) => toPlainObject<SchoolTeacher>({ id: d.id, ...d.data() }));
  if (filters?.search) {
    const s = filters.search.toLowerCase();
    results = results.filter(
      (t) =>
        t.name.toLowerCase().includes(s) ||
        t.email.toLowerCase().includes(s) ||
        (t.specialization || "").toLowerCase().includes(s)
    );
  }
  return results;
}

export async function getSchoolTeacherById(id: string): Promise<SchoolTeacher | null> {
  const snap = await db().collection("schoolTeachers").doc(id).get();
  return snap.exists ? toPlainObject<SchoolTeacher>({ id: snap.id, ...snap.data() }) : null;
}

export async function createSchoolTeacher(data: Omit<SchoolTeacher, "id" | "sccgId" | "createdAt" | "updatedAt">): Promise<SchoolTeacher> {
  const sccgId = await generateSccgId("TCH");
  const doc = { ...data, sccgId, createdAt: now(), updatedAt: now() };
  const ref = await db().collection("schoolTeachers").add(doc);
  return { id: ref.id, ...doc } as unknown as SchoolTeacher;
}

export async function updateSchoolTeacher(id: string, data: Partial<SchoolTeacher>): Promise<void> {
  await db().collection("schoolTeachers").doc(id).update({ ...data, updatedAt: now() });
}

export async function deleteSchoolTeacher(id: string): Promise<void> {
  await db().collection("schoolTeachers").doc(id).delete();
}

// ── Teacher Earnings ──

export async function getTeacherEarnings(filters?: { teacherId?: string; batchId?: string; status?: string }): Promise<TeacherEarning[]> {
  let q: FirebaseFirestore.Query = db().collection("teacherEarnings").orderBy("createdAt", "desc");
  if (filters?.teacherId) q = db().collection("teacherEarnings").where("teacherId", "==", filters.teacherId).orderBy("createdAt", "desc");
  if (filters?.batchId) q = q.where("batchId", "==", filters.batchId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  const snap = await q.get();
  return snap.docs.map((d) => toPlainObject<TeacherEarning>({ id: d.id, ...d.data() }));
}

export async function createTeacherEarning(data: Omit<TeacherEarning, "id" | "sccgId" | "createdAt" | "updatedAt">): Promise<TeacherEarning> {
  const sccgId = await generateSccgId("TEA");
  const doc = { ...data, sccgId, createdAt: now(), updatedAt: now() };
  const ref = await db().collection("teacherEarnings").add(doc);
  return { id: ref.id, ...doc } as unknown as TeacherEarning;
}

export async function updateTeacherEarning(id: string, data: Partial<TeacherEarning>): Promise<void> {
  await db().collection("teacherEarnings").doc(id).update({ ...data, updatedAt: now() });
}

// ── Grading Scale ──

export async function getGradingScale(courseId?: string): Promise<SchoolGradingScale[]> {
  let q: FirebaseFirestore.Query = db().collection("schoolGradingScales").orderBy("minScore", "desc");
  if (courseId) q = q.where("courseId", "==", courseId);
  const snap = await q.get();
  return snap.docs.map((d) => toPlainObject<SchoolGradingScale>({ id: d.id, ...d.data() }));
}

// ── Smart Waiting List & Batch Operations ──

export async function getSchoolWaitingList(level?: string): Promise<SchoolEnrollment[]> {
  const allEnrollments = await getSchoolEnrollments();
  let list = allEnrollments.filter(
    (e) => e.status === "waiting-list" || (!e.batchId || e.batchId === "" || e.batchId === "waiting-list")
  );
  if (level) {
    const l = level.trim().toUpperCase();
    list = list.filter((e) => (e.desiredLevel || "").toUpperCase() === l || (e.courseName || "").toUpperCase().includes(l));
  }
  return list.sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
}

export async function fillBatchFromWaitingList(batchId: string): Promise<{ addedCount: number; assignedStudents: string[] }> {
  const batch = await getSchoolBatchById(batchId);
  if (!batch) throw new Error("Batch not found");
  if (["completed", "cancelled", "archived"].includes(batch.status)) {
    throw new Error("Batch is not open for adding students");
  }

  const availableSlots = Math.max(0, (batch.maxStudents || 20) - (batch.enrolledStudents || 0));
  if (availableSlots <= 0) {
    return { addedCount: 0, assignedStudents: [] };
  }

  const course = await getSchoolCourseById(batch.courseId);
  const level = batch.level || course?.level;
  const waitingStudents = await getSchoolWaitingList(level);
  const candidatesToAssign = waitingStudents.slice(0, availableSlots);

  const assignedStudents: string[] = [];
  const batchFee = Number(batch.courseFeeEur) || Number(course?.courseFee) || 500;

  for (const student of candidatesToAssign) {
    const isPaid = student.paymentStatus === "paid";
    await db().collection("schoolEnrollments").doc(student.id).update({
      batchId: batch.id,
      batchCode: batch.batchCode,
      courseId: batch.courseId,
      courseName: batch.courseName,
      totalFee: batchFee,
      netFee: batchFee,
      amountRemaining: isPaid ? 0 : batchFee,
      status: "enrolled",
      batchConfirmed: true,
      updatedAt: now(),
    });
    assignedStudents.push(student.studentName);
  }

  if (candidatesToAssign.length > 0) {
    const newEnrolledCount = (Number(batch.enrolledStudents) || 0) + candidatesToAssign.length;
    await db().collection("schoolBatches").doc(batch.id).update({
      enrolledStudents: admin.firestore.FieldValue.increment(candidatesToAssign.length),
      totalRevenueEur: newEnrolledCount * batchFee,
      updatedAt: now(),
    });
  }

  return { addedCount: candidatesToAssign.length, assignedStudents };
}

export async function syncBatchFinancials(
  batchId: string,
  fallbackRate = DEFAULT_EUR_TO_BDT_RATE
): Promise<void> {
  if (!batchId || batchId === "waiting-list" || batchId === "pending") return;
  const batch = await getSchoolBatchById(batchId);
  if (!batch) return;

  const [course, enrollments] = await Promise.all([
    batch.courseId ? getSchoolCourseById(batch.courseId).catch(() => null) : Promise.resolve(null),
    getSchoolEnrollments({ batchId }).catch(() => []),
  ]);

  const summary = summarizeBatchFinancials(enrollments, batch, course, fallbackRate);
  await updateSchoolBatch(batchId, {
    enrolledStudents: summary.enrolledCount,
    totalRevenueEur: summary.agreedNetEur,
    grossRevenueBdt: summary.collectedBdt,
    teacherPayableBdt: summary.teacherShareBdt,
    coordinatorPayableBdt: summary.coordinatorShareBdt,
  });
}

export async function creditBatchWallets(batchId: string): Promise<{ teacherCredit: number; coordinatorCredit: number; sccgCredit: number }> {
  const batch = await getSchoolBatchById(batchId);
  if (!batch) throw new Error("Batch not found");

  const [course, enrollments] = await Promise.all([
    batch.courseId ? getSchoolCourseById(batch.courseId).catch(() => null) : Promise.resolve(null),
    getSchoolEnrollments({ batchId }),
  ]);

  const summary = summarizeBatchFinancials(enrollments, batch, course, DEFAULT_EUR_TO_BDT_RATE);
  await updateSchoolBatch(batchId, {
    enrolledStudents: summary.enrolledCount,
    totalRevenueEur: summary.agreedNetEur,
    grossRevenueBdt: summary.collectedBdt,
    teacherPayableBdt: summary.teacherShareBdt,
    coordinatorPayableBdt: summary.coordinatorShareBdt,
  }).catch(() => {});

  const teacherPercent = batch.teacherSharePercent ?? 70;
  const coordinatorPercent = batch.coordinatorSharePercent ?? 5;

  // Use actual collected student shares (adjusted if client paid less / discounted)
  const totalRevenue = summary.collectedEur > 0 ? summary.collectedEur : summary.agreedNetEur;
  const teacherAmount =
    summary.collectedEur > 0
      ? Math.round(summary.teacherShareEur * 100) / 100
      : Math.round((totalRevenue * teacherPercent) / 100);
  const coordinatorAmount =
    summary.collectedEur > 0
      ? Math.round(summary.coordinatorShareEur * 100) / 100
      : batch.coordinatorId
      ? Math.round((totalRevenue * coordinatorPercent) / 100)
      : 0;
  const sccgAmount = Math.round((totalRevenue - teacherAmount - coordinatorAmount) * 100) / 100;

  // Credit Teacher wallet
  if (batch.teacherId) {
    const teacherDoc = await db().collection("schoolTeachers").doc(batch.teacherId).get();
    if (teacherDoc.exists) {
      await db().collection("schoolTeachers").doc(batch.teacherId).update({
        walletBalance: admin.firestore.FieldValue.increment(teacherAmount),
        updatedAt: now(),
      });
    }

    await createTeacherEarning({
      teacherId: batch.teacherId,
      teacherName: batch.teacherName,
      teacherEmail: teacherDoc.exists ? (teacherDoc.data()?.email || "") : "",
      batchId: batch.id,
      batchCode: batch.batchCode,
      courseName: batch.courseName,
      enrollmentId: batch.id,
      studentName: `Batch ${batch.batchCode} (${enrollments.length} students)`,
      grossAmount: totalRevenue,
      revenueSharePercent: teacherPercent,
      earningAmount: teacherAmount,
      currency: "EUR",
      status: "eligible",
      notes: `Batch completed revenue share (${teacherPercent}% — ৳${summary.teacherShareBdt.toLocaleString()} BDT)`,
    });
  }

  // Credit Coordinator wallet if assigned
  if (batch.coordinatorId && coordinatorAmount > 0) {
    const coordDoc = await db().collection("schoolTeachers").doc(batch.coordinatorId).get();
    if (coordDoc.exists) {
      await db().collection("schoolTeachers").doc(batch.coordinatorId).update({
        walletBalance: admin.firestore.FieldValue.increment(coordinatorAmount),
        updatedAt: now(),
      });
    }

    await createTeacherEarning({
      teacherId: batch.coordinatorId,
      teacherName: batch.coordinatorName || (coordDoc.exists ? (coordDoc.data()?.name || "Coordinator") : "Coordinator"),
      teacherEmail: coordDoc.exists ? (coordDoc.data()?.email || "") : "",
      batchId: batch.id,
      batchCode: batch.batchCode,
      courseName: batch.courseName,
      enrollmentId: `${batch.id}_coord`,
      studentName: `Batch ${batch.batchCode} Coordinator (${enrollments.length} students)`,
      grossAmount: totalRevenue,
      revenueSharePercent: coordinatorPercent,
      earningAmount: coordinatorAmount,
      currency: "EUR",
      status: "eligible",
      notes: `Batch completed coordinator share (${coordinatorPercent}% — ৳${summary.coordinatorShareBdt.toLocaleString()} BDT)`,
    });
  }

  return { teacherCredit: teacherAmount, coordinatorCredit: coordinatorAmount, sccgCredit: sccgAmount };
}

// ============================================================
// Payment Module
// ============================================================

export async function getPayments(filters?: {
  payerUserId?: string;
  salesOrderId?: string;
  status?: string;
  paymentContext?: string;
}): Promise<Payment[]> {
  let q: FirebaseFirestore.Query = db().collection("payments").orderBy("createdAt", "desc");
  if (filters?.payerUserId) q = q.where("payerUserId", "==", filters.payerUserId);
  if (filters?.salesOrderId) q = q.where("salesOrderId", "==", filters.salesOrderId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  if (filters?.paymentContext) q = q.where("paymentContext", "==", filters.paymentContext);
  const snap = await q.get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Payment);
}

export async function getPaymentById(id: string): Promise<Payment | null> {
  const snap = await db().collection("payments").doc(id).get();
  return snap.exists ? ({ id: snap.id, ...snap.data() } as Payment) : null;
}

export async function createPayment(data: Omit<Payment, "id" | "sccgId" | "createdAt" | "updatedAt">): Promise<Payment> {
  const sccgId = await generateSccgId("PAY");
  const doc = { ...data, sccgId, createdAt: now(), updatedAt: now() };
  const ref = await db().collection("payments").add(doc);
  return { id: ref.id, ...doc } as unknown as Payment;
}

export async function updatePayment(id: string, data: Partial<Payment>): Promise<void> {
  await db().collection("payments").doc(id).update({ ...data, updatedAt: now() });
}

export async function deletePayment(id: string): Promise<void> {
  await db().collection("payments").doc(id).delete();
}

// ── Payment Methods Config ──

export async function getPaymentMethods(): Promise<PaymentMethodConfig[]> {
  const snap = await db().collection("paymentMethods").get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PaymentMethodConfig);
}

export async function getActivePaymentMethods(): Promise<PaymentMethodConfig[]> {
  const snap = await db().collection("paymentMethods").where("isActive", "==", true).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PaymentMethodConfig);
}

// ============================================================
// Enhanced Invoices
// ============================================================

export async function getEnhancedInvoices(filters?: {
  clientId?: string;
  salesOrderId?: string;
  status?: string;
  invoiceType?: string;
}): Promise<EnhancedInvoice[]> {
  let q: FirebaseFirestore.Query = db().collection("enhancedInvoices").orderBy("createdAt", "desc");
  if (filters?.clientId) q = q.where("clientId", "==", filters.clientId);
  if (filters?.salesOrderId) q = q.where("salesOrderId", "==", filters.salesOrderId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  if (filters?.invoiceType) q = q.where("invoiceType", "==", filters.invoiceType);
  const snap = await q.get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as EnhancedInvoice);
}

export async function createEnhancedInvoice(
  data: Omit<EnhancedInvoice, "id" | "sccgId" | "invoiceNumber" | "amountPaid" | "amountRemaining" | "createdAt" | "updatedAt">
): Promise<EnhancedInvoice> {
  const sccgId = await generateSccgId("INV");
  const prefixMap: Record<string, string> = { proforma: "PI", "tax-invoice": "INV", receipt: "RCP", "credit-note": "CN" };
  const prefix = prefixMap[data.invoiceType] || "INV";
  const year = new Date().getFullYear();
  const seq = sccgId.split("-").pop() || "00001";
  const invoiceNumber = `${prefix}-${year}-${seq}`;

  const doc = {
    ...data,
    sccgId,
    invoiceNumber,
    amountPaid: 0,
    amountRemaining: data.amount,
    createdAt: now(),
    updatedAt: now(),
  };
  const ref = await db().collection("enhancedInvoices").add(doc);
  return { id: ref.id, ...doc } as unknown as EnhancedInvoice;
}

export async function updateEnhancedInvoice(id: string, data: Partial<EnhancedInvoice>): Promise<void> {
  await db().collection("enhancedInvoices").doc(id).update({ ...data, updatedAt: now() });
}

export async function deleteEnhancedInvoice(id: string): Promise<void> {
  await db().collection("enhancedInvoices").doc(id).delete();
}

// ============================================================
// Enhanced Installments
// ============================================================

export async function getInstallmentRules(): Promise<InstallmentRule[]> {
  const snap = await db().collection("installmentRules").where("isActive", "==", true).orderBy("minAmount").get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as InstallmentRule);
}

export async function getEnhancedInstallments(filters?: {
  relatedEntityId?: string;
  clientId?: string;
  status?: string;
}): Promise<EnhancedInstallment[]> {
  let q: FirebaseFirestore.Query = db().collection("enhancedInstallments").orderBy("dueDate");
  if (filters?.relatedEntityId) q = q.where("relatedEntityId", "==", filters.relatedEntityId);
  if (filters?.clientId) q = q.where("clientId", "==", filters.clientId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  const snap = await q.get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as EnhancedInstallment);
}

export async function createEnhancedInstallment(
  data: Omit<EnhancedInstallment, "id" | "sccgId" | "amountPaid" | "createdAt" | "updatedAt">
): Promise<EnhancedInstallment> {
  const sccgId = await generateSccgId("IST");
  const doc = { ...data, sccgId, amountPaid: 0, createdAt: now(), updatedAt: now() };
  const ref = await db().collection("enhancedInstallments").add(doc);
  return { id: ref.id, ...doc } as unknown as EnhancedInstallment;
}

export async function updateEnhancedInstallment(id: string, data: Partial<EnhancedInstallment>): Promise<void> {
  await db().collection("enhancedInstallments").doc(id).update({ ...data, updatedAt: now() });
}

/**
 * Auto-generate installments based on rules
 */
export async function generateInstallmentSchedule(params: {
  totalAmount: number;
  relatedEntityType: "sales-order" | "school-enrollment";
  relatedEntityId: string;
  orderId?: string;
  orderNumber?: string;
  schoolEnrollmentId?: string;
  clientId: string;
  clientName?: string;
  partnerId?: string;
  orderDate: Date;
}): Promise<EnhancedInstallment[]> {
  const rules = await getInstallmentRules();
  const rule = rules.find((r) => params.totalAmount >= r.minAmount && params.totalAmount <= r.maxAmount);

  if (!rule) {
    // Single payment — create one installment for full amount
    return [
      await createEnhancedInstallment({
        relatedEntityType: params.relatedEntityType,
        relatedEntityId: params.relatedEntityId,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        schoolEnrollmentId: params.schoolEnrollmentId,
        clientId: params.clientId,
        clientName: params.clientName,
        partnerId: params.partnerId,
        installmentNumber: 1,
        totalInstallments: 1,
        amount: params.totalAmount,
        dueDate: params.orderDate.toISOString().split("T")[0],
        status: "due",
      }),
    ];
  }

  const installments: EnhancedInstallment[] = [];
  for (let i = 0; i < rule.installments; i++) {
    const amount = Math.round((params.totalAmount * rule.splitPercents[i]) / 100);
    const dueDate = new Date(params.orderDate);
    dueDate.setDate(dueDate.getDate() + rule.dueDaysFromOrder[i]);

    installments.push(
      await createEnhancedInstallment({
        relatedEntityType: params.relatedEntityType,
        relatedEntityId: params.relatedEntityId,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        schoolEnrollmentId: params.schoolEnrollmentId,
        clientId: params.clientId,
        clientName: params.clientName,
        partnerId: params.partnerId,
        installmentNumber: i + 1,
        totalInstallments: rule.installments,
        amount,
        dueDate: dueDate.toISOString().split("T")[0],
        status: i === 0 ? "due" : "upcoming",
      })
    );
  }
  return installments;
}

// ============================================================
// SCCG Cards
// ============================================================

export async function getSccgCards(filters?: {
  issuedToUserId?: string;
  status?: string;
}): Promise<SccgCard[]> {
  let q: FirebaseFirestore.Query = db().collection("sccgCards").orderBy("createdAt", "desc");
  if (filters?.issuedToUserId) q = q.where("issuedToUserId", "==", filters.issuedToUserId);
  if (filters?.status) q = q.where("status", "==", filters.status);
  const snap = await q.get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SccgCard);
}

export async function getSccgCardById(id: string): Promise<SccgCard | null> {
  const snap = await db().collection("sccgCards").doc(id).get();
  return snap.exists ? ({ id: snap.id, ...snap.data() } as SccgCard) : null;
}

export async function createSccgCard(
  data: Omit<SccgCard, "id" | "sccgId" | "cardNumber" | "pinAttempts" | "createdAt" | "updatedAt">
): Promise<SccgCard> {
  const sccgId = await generateSccgId("CRD");
  const cardNumber = generateCardNumber();
  const doc = { ...data, sccgId, cardNumber, pinAttempts: 0, createdAt: now() };
  const ref = await db().collection("sccgCards").add(doc);
  return { id: ref.id, ...doc } as unknown as SccgCard;
}

export async function updateSccgCard(id: string, data: Partial<SccgCard>): Promise<void> {
  await db().collection("sccgCards").doc(id).update(data);
}

export async function deleteSccgCard(id: string): Promise<void> {
  await db().collection("sccgCards").doc(id).delete();
}

export async function getSccgCardTransactions(cardId: string): Promise<SccgCardTransaction[]> {
  const snap = await db().collection("sccgCardTransactions").where("sccgCardId", "==", cardId).orderBy("createdAt", "desc").get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SccgCardTransaction);
}

export async function createSccgCardTransaction(data: Omit<SccgCardTransaction, "id">): Promise<SccgCardTransaction> {
  const ref = await db().collection("sccgCardTransactions").add(data);
  return { id: ref.id, ...data };
}

// ============================================================
// Role Change Requests (two-admin approval)
// ============================================================

export async function getRoleChangeRequests(status?: string): Promise<RoleChangeRequest[]> {
  let q: FirebaseFirestore.Query = db().collection("roleChangeRequests").orderBy("createdAt", "desc");
  if (status) q = q.where("status", "==", status);
  const snap = await q.get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as RoleChangeRequest);
}

export async function createRoleChangeRequest(data: Omit<RoleChangeRequest, "id" | "createdAt">): Promise<RoleChangeRequest> {
  const doc = { ...data, createdAt: now() };
  const ref = await db().collection("roleChangeRequests").add(doc);
  return { id: ref.id, ...doc } as unknown as RoleChangeRequest;
}

export async function resolveRoleChangeRequest(id: string, approvedBy: string, status: "approved" | "rejected"): Promise<void> {
  await db().collection("roleChangeRequests").doc(id).update({
    status,
    approvedBy,
    resolvedAt: now(),
  });
}
