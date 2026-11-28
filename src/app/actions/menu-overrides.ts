"use server";

import { assertAdmin } from "@/lib/admin-guard";
import {
  getConsoleMenuConfiguration,
  getUserMenuOverrides,
  replaceConsoleMenuConfiguration,
  replaceUserMenuOverrides,
  type ConsoleMenuItemInput,
  type UserMenuItemInput,
} from "@/lib/menu-overrides";
import { writeAuditLog } from "@/lib/audit-log";
import { CONSOLE_META, type ConsoleType, type MenuConfigRecord } from "@/lib/menu-engine";

export async function getConsoleMenuConfigurationAction(
  consoleTarget: string
): Promise<{ success: boolean; consoles?: Array<{ key: ConsoleType; label: string }>; items?: Awaited<ReturnType<typeof getConsoleMenuConfiguration>>; error?: string }> {
  try {
    await assertAdmin();
    if (!Object.hasOwn(CONSOLE_META, consoleTarget)) return { success: false, error: "Choose a valid console." };
    const key = consoleTarget as ConsoleType;
    const items = await getConsoleMenuConfiguration(key);
    const consoles = Object.entries(CONSOLE_META).map(([consoleKey, meta]) => ({
      key: consoleKey as ConsoleType,
      label: meta.label,
    }));
    return { success: true, consoles, items };
  } catch (err) {
    console.error("getConsoleMenuConfigurationAction error:", err);
    return { success: false, error: (err as Error)?.message || "Failed to load console menus." };
  }
}

export async function saveConsoleMenuConfigurationAction(
  consoleTarget: string,
  items: ConsoleMenuItemInput[]
): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await assertAdmin();
    if (!Object.hasOwn(CONSOLE_META, consoleTarget)) return { success: false, error: "Choose a valid console." };
    const key = consoleTarget as ConsoleType;
    await replaceConsoleMenuConfiguration(key, items, actor.email || "");
    try {
      await writeAuditLog({
        action: "console.menu.update",
        actorId: actor.id || "",
        actorEmail: actor.email || "",
        targetId: key,
        targetType: "console_menu",
        after: { itemCount: items.length, hiddenCount: items.filter((item) => !item.isEnabled).length },
      });
    } catch {
      /* audit failure must not block the operation */
    }
    return { success: true };
  } catch (err) {
    console.error("saveConsoleMenuConfigurationAction error:", err);
    return { success: false, error: (err as Error)?.message || "Failed to save console menus." };
  }
}

/** Load the current user-scope menu overrides for the admin menu-access dialog. */
export async function getUserMenuOverridesAction(
  email: string
): Promise<{ success: boolean; overrides?: MenuConfigRecord[]; error?: string }> {
  try {
    await assertAdmin();
    const overrides = await getUserMenuOverrides(email);
    return { success: true, overrides };
  } catch (err: any) {
    console.error("getUserMenuOverridesAction error:", err);
    return { success: false, error: err?.message || "Failed to load menu access." };
  }
}

/** Replace a user's menu overrides (enable/disable defaults + grant extra items). */
export async function saveUserMenuOverridesAction(
  email: string,
  items: UserMenuItemInput[]
): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await assertAdmin();
    await replaceUserMenuOverrides(email, items, actor.email || "");
    try {
      await writeAuditLog({
        action: "user.menu.update",
        actorId: actor.id || "",
        actorEmail: actor.email || "",
        targetId: (email || "").toLowerCase().trim(),
        targetType: "user",
        after: { overrideCount: items.length },
        metadata: { email: (email || "").toLowerCase().trim() },
      });
    } catch {
      /* audit failure must not block the operation */
    }
    return { success: true };
  } catch (err: any) {
    console.error("saveUserMenuOverridesAction error:", err);
    return { success: false, error: err?.message || "Failed to save menu access." };
  }
}
