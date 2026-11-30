import { requireAdmin } from "@/lib/admin-guard";
import { getPartners } from "@/lib/sharepoint";
import { getReferralSystemData, PARTNER_REFERRAL_ALLOCATION_PCT } from "@/lib/referral-system";
import PartnersAdminClient, { type PartnerAdminRow } from "./PartnersAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPartnersPage() {
  await requireAdmin();

  const [partners, referral] = await Promise.all([
    getPartners(),
    getReferralSystemData().catch(() => null),
  ]);

  // One row per email: older provisioning races could leave duplicate SharePoint records.
  const byEmail = new Map<string, (typeof partners)[number]>();
  for (const p of partners) {
    if (!String(p.role || "partner").toLowerCase().startsWith("partner")) continue;
    const key = (p.email || p.id).toLowerCase();
    const current = byEmail.get(key);
    const better =
      !current ||
      (current.status === "suspended" && p.status !== "suspended") ||
      (!current.marginPercentage && !!p.marginPercentage) ||
      ((p.createdAt || "") < (current.createdAt || "") && !!p.marginPercentage === !!current.marginPercentage);
    if (better) byEmail.set(key, p);
  }

  const rows: PartnerAdminRow[] = Array.from(byEmail.values())
    .map((p) => {
      const email = (p.email || "").toLowerCase();
      const promoter = referral?.promoters.find((pr) => pr.email.toLowerCase() === email);
      const codes = referral?.codes.filter((c) => c.promoterEmail.toLowerCase() === email) || [];
      const conversions =
        referral?.conversions.filter(
          (c) => c.promoterEmail.toLowerCase() === email && c.status !== "cancelled" && c.status !== "rejected"
        ) || [];
      const customAllocation = promoter?.commissionAllocationPct && promoter.commissionAllocationPct > 0;
      return {
        id: p.id,
        name: p.name || email,
        email,
        company: p.company || "",
        phone: p.phone || "",
        partnerCode: p.partnerCode || "",
        partnerType: p.partnerType === "institutional" ? "institutional" : "individual",
        tierStatus: p.tierStatus || "Silver",
        marginPercentage: p.marginPercentage || 15,
        marginIsDefault: !p.marginPercentage,
        referralAllocationPct: customAllocation ? Number(promoter!.commissionAllocationPct) : PARTNER_REFERRAL_ALLOCATION_PCT,
        referralIsDefault: !customAllocation,
        referralCode: promoter?.referralCode || "",
        customCodes: codes.filter((c) => c.codeOrigin === "custom").length,
        referralSalesEur: conversions.reduce((s, c) => s + c.finalPaidEur, 0),
        status: p.status === "suspended" ? "suspended" : "active",
        createdAt: p.createdAt || "",
      } satisfies PartnerAdminRow;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PartnersAdminClient initialRows={rows} defaultReferralPct={PARTNER_REFERRAL_ALLOCATION_PCT} />
    </div>
  );
}
