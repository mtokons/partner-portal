import { requireAdmin } from "@/lib/admin-guard";
import MouCreateWizard from "./MouCreateWizard";

export const dynamic = "force-dynamic";

export default async function CreateMouPage() {
  await requireAdmin();
  return (
    <div className="max-w-5xl mx-auto">
      <MouCreateWizard />
    </div>
  );
}
