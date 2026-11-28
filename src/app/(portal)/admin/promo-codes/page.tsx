import { requireSccgAccess } from "@/lib/admin-guard";
import { getReferralSystemData } from "@/lib/referral-system";
import { getServiceCatalog } from "@/lib/sharepoint";
import ReferralSystemAdminClient from "@/app/(portal)/sccg/referrals/ReferralSystemAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPromoCodesPage() {
  await requireSccgAccess();

  const [referralData, catalog] = await Promise.all([
    getReferralSystemData(),
    getServiceCatalog().catch(() => []),
  ]);

  const catalogItems = catalog.map((c) => ({
    id: c.id,
    title: c.title,
    price: c.priceEur ?? c.price ?? 0,
  }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <ReferralSystemAdminClient
        initialData={referralData}
        catalogItems={catalogItems}
        defaultTab="codes"
      />
    </div>
  );
}

