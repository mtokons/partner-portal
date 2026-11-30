import { requirePermission } from "@/lib/permissions";
import { getSchoolBatches, getSchoolCourses, getSchoolTeachers } from "@/lib/firestore-services";
import { getEurToRate } from "@/lib/currency";
import { DEFAULT_EUR_TO_BDT_RATE } from "@/lib/school-finance";
import { loadSchoolExistingClients } from "@/lib/school-client-options";
import BatchesClient from "./BatchesClient";

export const metadata = {
  title: "Training Batches | SCCG Language School",
  description: "Manage German Language cohorts, instructors, coordinators, and automated revenue shares.",
};

export default async function BatchesPage() {
  await requirePermission("school.batch.manage");
  const [batches, courses, teachers, existingClients, exchangeRate] = await Promise.all([
    getSchoolBatches().catch(() => []),
    getSchoolCourses().catch(() => []),
    getSchoolTeachers().catch(() => []),
    loadSchoolExistingClients(),
    getEurToRate("BDT").catch(() => DEFAULT_EUR_TO_BDT_RATE),
  ]);

  return (
    <BatchesClient
      initialBatches={batches}
      courses={courses}
      teachers={teachers}
      existingClients={existingClients}
      exchangeRate={exchangeRate}
    />
  );
}