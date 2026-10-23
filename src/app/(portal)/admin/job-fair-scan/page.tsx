import { requireAdmin } from "@/lib/admin-guard";
import JobFairScanClient from "./JobFairScanClient";

export const dynamic = "force-dynamic";

export default async function JobFairScanPage() {
  await requireAdmin();
  return <JobFairScanClient />;
}
