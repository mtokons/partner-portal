import { requireAdmin } from "@/lib/admin-guard";
import { listMous, toView } from "@/lib/mou/store";
import MouDashboardClient from "./MouDashboardClient";

export const dynamic = "force-dynamic";

export default async function PartnerMouPage() {
  await requireAdmin();
  const mous = await listMous().catch(() => []);
  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <MouDashboardClient mous={mous.map(toView)} />
    </div>
  );
}
