/**
 * Menu Overrides — per-user and per-role sidebar customization.
 *
 * Stored in Firestore collection `menuOverrides`. Each document mirrors the
 * `MenuConfigRecord` shape consumed by `resolveMenu()` in menu-engine.
 *
 * Server-side only (Admin SDK). Loaded by console layouts and passed to
 * `ConsoleShell` so admins can enable/disable default menu items for a user or
 * grant them access to additional (real, existing) menu routes.
 */

import { getAdminFirestore } from "@/lib/firebase-admin";
import {
  DEFAULT_MENUS,
  getAllAvailableMenuItems,
  resolveConsole,
  UNAVAILABLE_MENU_KEYS,
  type ConsoleType,
  type MenuConfigRecord,
} from "@/lib/menu-engine";

const COLLECTION = "menuOverrides";

function toRecord(id: string, d: Record<string, any>): MenuConfigRecord {
  return {
    id,
    scope: d.scope === "console" ? "console" : d.scope === "role" ? "role" : "user",
    consoleTarget: d.consoleTarget || undefined,
    roleTarget: d.roleTarget || undefined,
    userTarget: d.userTarget || undefined,
    menuKey: String(d.menuKey || ""),
    label: String(d.label || ""),
    href: String(d.href || ""),
    icon: String(d.icon || "Circle"),
    groupKey: d.groupKey ? String(d.groupKey) : undefined,
    groupName: String(d.groupName || "General"),
    groupOrder: Number(d.groupOrder ?? 99),
    itemOrder: Number(d.itemOrder ?? 99),
    isEnabled: d.isEnabled !== false,
    isDefault: !!d.isDefault,
    isLocked: !!d.isLocked,
    createdAt: String(d.createdAt || ""),
    updatedAt: d.updatedAt ? String(d.updatedAt) : undefined,
    createdBy: String(d.createdBy || ""),
  };
}

/** All user-scope overrides for a single user (by email). */
export async function getUserMenuOverrides(email: string): Promise<MenuConfigRecord[]> {
  const clean = (email || "").toLowerCase().trim();
  if (!clean) return [];
  try {
    const db = getAdminFirestore();
    const snap = await db
      .collection(COLLECTION)
      .where("scope", "==", "user")
      .where("userTarget", "==", clean)
      .get();
    return snap.docs.map((doc) => toRecord(doc.id, doc.data()));
  } catch (err) {
    console.warn("[menu-overrides] getUserMenuOverrides failed:", err);
    return [];
  }
}

/** All role-scope overrides that apply to any of the supplied roles. */
export async function getRoleMenuOverrides(roles: string[]): Promise<MenuConfigRecord[]> {
  const clean = Array.from(
    new Set((roles || []).map((r) => (r || "").toLowerCase().trim()).filter(Boolean))
  ).slice(0, 30); // Firestore 'in' supports up to 30 values
  if (!clean.length) return [];
  try {
    const db = getAdminFirestore();
    const snap = await db
      .collection(COLLECTION)
      .where("scope", "==", "role")
      .where("roleTarget", "in", clean)
      .get();
    return snap.docs.map((doc) => toRecord(doc.id, doc.data()));
  } catch (err) {
    console.warn("[menu-overrides] getRoleMenuOverrides failed:", err);
    return [];
  }
}

export async function getConsoleMenuOverrides(consoleTarget: ConsoleType): Promise<MenuConfigRecord[]> {
  try {
    const db = getAdminFirestore();
    const snap = await db
      .collection(COLLECTION)
      .where("consoleTarget", "==", consoleTarget)
      .get();
    return snap.docs
      .filter((doc) => doc.data().scope === "console")
      .map((doc) => toRecord(doc.id, doc.data()));
  } catch (err) {
    console.warn("[menu-overrides] getConsoleMenuOverrides failed:", err);
    return [];
  }
}

/** Combined role + user overrides for a rendering layout. */
export async function getMenuOverridesForUser(
  email: string | null | undefined,
  roles: string[]
): Promise<{ roleOverrides: MenuConfigRecord[]; userOverrides: MenuConfigRecord[] }> {
  const [consoleOverrides, roleOverrides, userOverrides] = await Promise.all([
    getConsoleMenuOverrides(resolveConsole(roles)),
    getRoleMenuOverrides(roles),
    getUserMenuOverrides(email || ""),
  ]);
  return { roleOverrides: [...consoleOverrides, ...roleOverrides], userOverrides };
}

export interface ConsoleMenuItemInput {
  menuKey: string;
  label: string;
  href: string;
  icon: string;
  groupKey: string;
  groupName: string;
  groupOrder: number;
  itemOrder: number;
  isEnabled: boolean;
  isLocked: boolean;
}

export interface ConsoleMenuItem extends ConsoleMenuItemInput {
  isDefault: boolean;
}

export async function getConsoleMenuConfiguration(consoleTarget: ConsoleType): Promise<ConsoleMenuItem[]> {
  const defaults = DEFAULT_MENUS[consoleTarget].filter((item) => !UNAVAILABLE_MENU_KEYS.has(item.key));
  const overrides = await getConsoleMenuOverrides(consoleTarget);
  const overrideByKey = new Map(overrides.map((override) => [override.menuKey, override]));

  return defaults.map((item) => {
    const override = overrideByKey.get(item.key);
    return {
      menuKey: item.key,
      label: override?.label || item.label,
      href: item.href,
      icon: item.icon,
      groupKey: override?.groupKey || item.group,
      groupName: override?.groupName || item.groupLabel,
      groupOrder: override?.groupOrder ?? item.groupOrder,
      itemOrder: override?.itemOrder ?? item.itemOrder,
      isEnabled: item.isLocked ? true : (override?.isEnabled ?? item.isEnabled),
      isLocked: item.isLocked,
      isDefault: item.isDefault,
    };
  });
}

export async function replaceConsoleMenuConfiguration(
  consoleTarget: ConsoleType,
  items: ConsoleMenuItemInput[],
  actorEmail: string
): Promise<void> {
  const defaults = DEFAULT_MENUS[consoleTarget];
  if (!defaults) throw new Error("Choose a valid console.");
  if (!Array.isArray(items) || items.length !== defaults.filter((item) => !UNAVAILABLE_MENU_KEYS.has(item.key)).length) {
    throw new Error("Menu configuration is incomplete. Reload the page and try again.");
  }

  const catalog = new Map(defaults.map((item) => [item.key, item]));
  const seen = new Set<string>();
  const prepared = items.map((item) => {
    const known = catalog.get(item.menuKey);
    if (!known || UNAVAILABLE_MENU_KEYS.has(item.menuKey)) throw new Error(`Unknown menu item: ${item.menuKey}`);
    if (seen.has(item.menuKey)) throw new Error(`Duplicate menu item: ${item.menuKey}`);
    seen.add(item.menuKey);
    if (item.href !== known.href || item.icon !== known.icon) {
      throw new Error(`Menu route or icon does not match its catalog entry: ${item.menuKey}`);
    }

    const label = String(item.label || "").trim().slice(0, 80);
    const groupName = String(item.groupName || "").trim().slice(0, 50);
    const groupKey = String(item.groupKey || "").trim().toLowerCase();
    if (!label || !groupName || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(groupKey)) {
      throw new Error(`Menu label or group is invalid: ${item.menuKey}`);
    }
    if (!Number.isFinite(item.groupOrder) || !Number.isFinite(item.itemOrder)) {
      throw new Error(`Menu order is invalid: ${item.menuKey}`);
    }

    return {
      ...item,
      label,
      groupKey,
      groupName,
      isEnabled: known.isLocked ? true : item.isEnabled === true,
      isLocked: known.isLocked,
    };
  });
  if (seen.size !== defaults.filter((item) => !UNAVAILABLE_MENU_KEYS.has(item.key)).length) {
    throw new Error("Menu configuration is incomplete. Reload the page and try again.");
  }

  const db = getAdminFirestore();
  const col = db.collection(COLLECTION);
  const existing = await col
    .where("consoleTarget", "==", consoleTarget)
    .get();
  const batch = db.batch();
  existing.docs.filter((doc) => doc.data().scope === "console").forEach((doc) => batch.delete(doc.ref));

  const now = new Date().toISOString();
  for (const item of prepared) {
    batch.set(col.doc(), {
      ...item,
      scope: "console",
      consoleTarget,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
      createdBy: actorEmail || "",
    });
  }
  await batch.commit();
}

export interface UserMenuItemInput {
  menuKey: string;
  label: string;
  href: string;
  icon: string;
  groupName: string;
  groupOrder: number;
  itemOrder: number;
  isEnabled: boolean;
}

/**
 * Replace ALL user-scope overrides for a user in a single atomic batch.
 * Passing an empty array clears every override (restores defaults).
 */
export async function replaceUserMenuOverrides(
  email: string,
  items: UserMenuItemInput[],
  actorEmail: string
): Promise<void> {
  const clean = (email || "").toLowerCase().trim();
  if (!clean) throw new Error("A user email is required.");

  const catalog = new Map(getAllAvailableMenuItems().map((item) => [item.key, item]));
  const seen = new Set<string>();
  for (const item of items) {
    const known = catalog.get(item.menuKey);
    if (!known) throw new Error(`Unknown menu item: ${item.menuKey}`);
    if (seen.has(item.menuKey)) throw new Error(`Duplicate menu item: ${item.menuKey}`);
    if (item.href !== known.href) throw new Error(`Menu route does not match its catalog entry: ${item.menuKey}`);
    seen.add(item.menuKey);
  }

  const db = getAdminFirestore();
  const col = db.collection(COLLECTION);

  const existing = await col
    .where("scope", "==", "user")
    .where("userTarget", "==", clean)
    .get();

  const batch = db.batch();
  existing.docs.forEach((doc) => batch.delete(doc.ref));

  const now = new Date().toISOString();
  for (const item of items) {
    const ref = col.doc();
    batch.set(ref, {
      scope: "user",
      userTarget: clean,
      menuKey: item.menuKey,
      label: item.label,
      href: item.href,
      icon: item.icon,
      groupName: item.groupName,
      groupOrder: item.groupOrder,
      itemOrder: item.itemOrder,
      isEnabled: item.isEnabled,
      isDefault: false,
      isLocked: false,
      createdAt: now,
      createdBy: actorEmail || "",
    });
  }

  await batch.commit();
}
