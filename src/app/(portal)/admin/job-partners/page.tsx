import { requireAdmin } from "@/lib/admin-guard";
import { getStakeholders } from "@/lib/job-fair-stakeholders";
import StakeholdersClient from "@/components/admin/stakeholders/StakeholdersClient";

export const dynamic = "force-dynamic";

export default async function JobPartnersPage() {
  await requireAdmin();
  const stakeholders = await getStakeholders({ segment: "job" });
  return <StakeholdersClient initial={stakeholders} title="Job Partners" />;
}
