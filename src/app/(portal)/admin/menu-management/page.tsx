import { requireAdmin } from "@/lib/admin-guard";
import { CONSOLE_META, type ConsoleType } from "@/lib/menu-engine";
import { getConsoleMenuConfiguration } from "@/lib/menu-overrides";
import MenuManagementClient from "./MenuManagementClient";

export const dynamic = "force-dynamic";

export default async function MenuManagementPage() {
  await requireAdmin();
  const consoles = Object.entries(CONSOLE_META).map(([key, meta]) => ({
    key: key as ConsoleType,
    label: meta.label,
  }));
  const initialItems = await getConsoleMenuConfiguration("admin");

  return (
    <div className="p-4 sm:p-6">
      <MenuManagementClient
        initialConsole="admin"
        initialConsoles={consoles}
        initialItems={initialItems}
      />
    </div>
  );
}