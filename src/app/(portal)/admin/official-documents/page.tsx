import { requireAdmin } from "@/lib/admin-guard";
import { getOfficialDocumentsAction } from "./actions";
import OfficialDocumentsClient from "./OfficialDocumentsClient";

export const dynamic = "force-dynamic";

export default async function OfficialDocumentsPage() {
  await requireAdmin();
  const initialData = await getOfficialDocumentsAction();

  return (
    <div className="p-4 sm:p-6">
      <OfficialDocumentsClient initialData={initialData} />
    </div>
  );
}