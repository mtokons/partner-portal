import { requireAdmin } from "@/lib/admin-guard";
import { listMailboxMessagesAction } from "./actions";
import MailboxClient from "./MailboxClient";

export const dynamic = "force-dynamic";

export default async function PortalMailboxPage() {
  await requireAdmin();
  const initial = await listMailboxMessagesAction({ folder: "sent" });

  return (
    <div className="p-6">
      <MailboxClient initial={initial} />
    </div>
  );
}
