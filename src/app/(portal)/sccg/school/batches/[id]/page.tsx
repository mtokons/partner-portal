import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/permissions";
import {
  getSchoolBatchById,
  getSchoolCourseById,
  getSchoolEnrollments,
  getSchoolTeacherById,
  getSchoolTeachers,
  getSchoolWaitingList,
} from "@/lib/firestore-services";
import { getEurToRate } from "@/lib/currency";
import { DEFAULT_EUR_TO_BDT_RATE } from "@/lib/school-finance";
import { loadSchoolExistingClients } from "@/lib/school-client-options";
import BatchDetailClient from "./BatchDetailClient";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const batch = await getSchoolBatchById(id);
  return {
    title: batch ? `${batch.batchName} (${batch.batchCode}) | SCCG Language School` : "Batch Details",
  };
}

export default async function BatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("school.batch.manage");
  const rawParams = await params;
  const id = decodeURIComponent(rawParams.id);
  const batch = await getSchoolBatchById(id);
  if (!batch) notFound();

  const [course, enrollments, waitingList, teacher, coordinator, existingClients, teachers, exchangeRate] = await Promise.all([
    getSchoolCourseById(batch.courseId).catch(() => null),
    getSchoolEnrollments({ batchId: batch.id }).catch(() => []),
    getSchoolWaitingList(batch.level || undefined).catch(() => []),
    batch.teacherId ? getSchoolTeacherById(batch.teacherId).catch(() => null) : null,
    batch.coordinatorId ? getSchoolTeacherById(batch.coordinatorId).catch(() => null) : null,
    loadSchoolExistingClients(),
    getSchoolTeachers().catch(() => []),
    getEurToRate("BDT").catch(() => DEFAULT_EUR_TO_BDT_RATE),
  ]);

  return (
    <BatchDetailClient
      batch={batch}
      course={course}
      enrollments={enrollments}
      waitingList={waitingList}
      teacher={teacher}
      coordinator={coordinator}
      existingClients={existingClients}
      teachers={teachers}
      exchangeRate={exchangeRate}
    />
  );
}
