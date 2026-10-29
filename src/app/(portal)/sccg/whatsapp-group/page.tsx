import { requirePermission } from "@/lib/permissions";
import { requireSccgAdmin } from "@/lib/admin-guard";
import { getWhatsAppGroupDataAction } from "./actions";
import WhatsAppGroupClient from "./WhatsAppGroupClient";

export const dynamic = "force-dynamic";

export default async function WhatsAppGroupPage() {
  await requireSccgAdmin();
  await requirePermission("whatsapp-group.manage");
  const { members, settings, providerConfigured } = await getWhatsAppGroupDataAction();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">WhatsApp Group Management</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Import Free Speaking Class participants from Excel, fix country codes automatically, and send the group
          invite and announcements by email and WhatsApp.
        </p>
      </div>
      <WhatsAppGroupClient initialMembers={members} initialSettings={settings} providerConfigured={providerConfigured} />
    </div>
  );
}
