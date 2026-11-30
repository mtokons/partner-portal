import { redirect } from "next/navigation";
import { unstable_cache } from "next/cache";
import { auth } from "@/auth";
import type { SessionUser } from "@/types";
import { getInstallments, getInvoices, getPartnerByEmail, getSharePointConnectionInfo } from "@/lib/sharepoint";
import ConsoleShell from "@/components/layout/ConsoleShell";
import NotificationsLiveBridge from "@/components/providers/NotificationsLiveBridge";
import { resolveConsole } from "@/lib/menu-engine";
import { getMenuOverridesForUser } from "@/lib/menu-overrides";
import { getImpersonationSession } from "@/lib/impersonation";
import ImpersonationBanner from "@/components/layout/ImpersonationBanner";
import JobFairScanFab from "@/components/admin/JobFairScanFab";

const getCachedLayoutData = unstable_cache(
  async (partnerId: string | undefined, email: string | undefined, targetEmail: string | undefined, rolesKey: string) => {
    const roles = rolesKey.split(",").filter(Boolean);
    const [installments, invoices, spInfo, partnerData, menuOverrides] = await Promise.all([
      getInstallments(partnerId).catch(() => []),
      getInvoices(partnerId).catch(() => []),
      getSharePointConnectionInfo().catch(() => ({
        isProduction: false,
        env: "error",
        hasConfig: false,
        siteUrl: null,
        listUrls: {} as Record<string, string>,
      })),
      email ? getPartnerByEmail(email).catch(() => null) : Promise.resolve(null),
      getMenuOverridesForUser(targetEmail, roles).catch(() => ({ roleOverrides: [], userOverrides: [] })),
    ]);
    return { installments, invoices, spInfo, partnerData, menuOverrides };
  },
  ["portal-layout-data"],
  { revalidate: 60 }
);

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const user = session.user as SessionUser;
  const userRoles = user.roles || [user.role];

  // --- Impersonation: check for active "View As" session ---
  const impersonation = await getImpersonationSession();

  // When impersonating, render the target user's console instead of admin's
  const effectiveRoles = impersonation ? impersonation.targetRoles : userRoles;
  const effectiveName = impersonation ? impersonation.targetName : user.name || "User";
  const effectiveCompany = user.company;

  // Determine which console to show
  const consoleName = resolveConsole(effectiveRoles);
  const isAdmin = userRoles.some((r) => ["admin", "project-admin", "sccg-admin"].includes(r.toLowerCase()));

  const {
    installments,
    invoices,
    spInfo,
    partnerData,
    menuOverrides: { roleOverrides, userOverrides },
  } = await getCachedLayoutData(
    isAdmin ? undefined : user.partnerId,
    user.email,
    impersonation ? impersonation.targetEmail : user.email,
    effectiveRoles.join(",")
  );

  const overdueCount = installments.filter((i) => i.status === "overdue").length;
  const unpaidInvoicesCount = invoices.filter(
    (i) => i.status === "overdue" || i.status === "sent"
  ).length;

  return (
    <>
      {impersonation && (
        <ImpersonationBanner
          adminName={impersonation.adminName}
          targetName={impersonation.targetName}
          targetEmail={impersonation.targetEmail}
          targetRoles={impersonation.targetRoles}
        />
      )}
      <ConsoleShell
        console={consoleName}
        roles={effectiveRoles}
        userName={effectiveName}
        company={effectiveCompany}
        overdueCount={overdueCount}
        unpaidInvoicesCount={unpaidInvoicesCount}
        siteUrl={spInfo.siteUrl}
        listUrls={spInfo.listUrls}
        tierStatus={partnerData?.tierStatus}
        marginPercentage={partnerData?.marginPercentage}
        roleMenuOverrides={roleOverrides}
        userMenuOverrides={userOverrides}
        impersonating={!!impersonation}
        isAdmin={isAdmin}
      >
        <NotificationsLiveBridge />
        {children}
      </ConsoleShell>
      {isAdmin && <JobFairScanFab />}
    </>
  );
}
