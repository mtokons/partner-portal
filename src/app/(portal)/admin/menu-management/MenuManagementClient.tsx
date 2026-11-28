"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  GripVertical,
  Loader2,
  Pencil,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  getConsoleMenuConfigurationAction,
  saveConsoleMenuConfigurationAction,
} from "@/app/actions/menu-overrides";
import type { ConsoleType } from "@/lib/menu-engine";

interface ConsoleChoice {
  key: ConsoleType;
  label: string;
}

interface MenuEntry {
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
  isDefault?: boolean;
}

interface GroupEntry {
  key: string;
  name: string;
  order: number;
  items: MenuEntry[];
}

export default function MenuManagementClient({
  initialConsole,
  initialConsoles,
  initialItems,
}: {
  initialConsole: ConsoleType;
  initialConsoles: ConsoleChoice[];
  initialItems: MenuEntry[];
}) {
  const router = useRouter();
  const [consoleTarget, setConsoleTarget] = useState(initialConsole);
  const [consoles, setConsoles] = useState(initialConsoles);
  const [items, setItems] = useState(initialItems);
  const [savedItems, setSavedItems] = useState(initialItems);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editingGroup, setEditingGroup] = useState<{ key: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const hasChanges = JSON.stringify(items) !== JSON.stringify(savedItems);

  const groups = useMemo(() => {
    const map = new Map<string, GroupEntry>();
    for (const item of items) {
      const current = map.get(item.groupKey);
      if (!current) {
        map.set(item.groupKey, {
          key: item.groupKey,
          name: item.groupName,
          order: item.groupOrder,
          items: [item],
        });
      } else {
        current.items.push(item);
        current.order = Math.min(current.order, item.groupOrder);
      }
    }
    if (!map.has("other")) map.set("other", { key: "other", name: "Other", order: 999, items: [] });
    return Array.from(map.values())
      .map((group) => ({
        ...group,
        items: group.items.sort((a, b) => a.itemOrder - b.itemOrder || a.label.localeCompare(b.label)),
      }))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  }, [items]);

  async function loadConsole(nextConsole: ConsoleType) {
    if (nextConsole !== consoleTarget && hasChanges && !window.confirm("Discard unsaved menu changes and switch consoles?")) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const result = await getConsoleMenuConfigurationAction(nextConsole);
      if (!result.success || !result.items || !result.consoles) throw new Error(result.error || "Could not load this console.");
      setConsoleTarget(nextConsole);
      setConsoles(result.consoles);
      setItems(result.items);
      setSavedItems(result.items);
      setCollapsedGroups({});
    } catch (loadError) {
      setError((loadError as Error).message || "Could not load menu configuration.");
    } finally {
      setLoading(false);
    }
  }

  function setItem(menuKey: string, patch: Partial<MenuEntry>) {
    setItems((current) => current.map((item) => item.menuKey === menuKey ? { ...item, ...patch } : item));
  }

  function saveGroupName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = editingGroup?.name.trim().slice(0, 50);
    if (!editingGroup || !name) return;
    setItems((current) => current.map((item) => item.groupKey === editingGroup.key ? { ...item, groupName: name } : item));
    setEditingGroup(null);
  }

  function reorderGroupItems(groupKey: string, nextItems: MenuEntry[]) {
    const group = groups.find((entry) => entry.key === groupKey);
    const moved = nextItems.map((item, index) => ({
      ...item,
      groupKey,
      groupName: group?.name || item.groupName,
      groupOrder: group?.order ?? item.groupOrder,
      itemOrder: index + 1,
    }));
    setItems((current) => [...current.filter((item) => item.groupKey !== groupKey), ...moved]);
  }

  function moveItem(menuKey: string, delta: number) {
    const item = items.find((entry) => entry.menuKey === menuKey);
    if (!item) return;
    const groupItems = groups.find((group) => group.key === item.groupKey)?.items || [];
    const index = groupItems.findIndex((entry) => entry.menuKey === menuKey);
    const target = index + delta;
    if (target < 0 || target >= groupItems.length) return;
    const next = [...groupItems];
    [next[index], next[target]] = [next[target], next[index]];
    reorderGroupItems(item.groupKey, next);
  }

  function moveItemToGroup(menuKey: string, groupKey: string) {
    const item = items.find((entry) => entry.menuKey === menuKey);
    const destination = groups.find((group) => group.key === groupKey);
    if (!item || !destination || item.groupKey === destination.key) return;
    const destinationItems = [
      ...destination.items,
      { ...item, groupKey: destination.key, groupName: destination.name, groupOrder: destination.order },
    ];
    setItems((current) => [
      ...current.filter((entry) => entry.groupKey !== destination.key && entry.menuKey !== menuKey),
      ...destinationItems.map((entry, index) => ({
        ...entry,
        groupKey: destination.key,
        groupName: destination.name,
        groupOrder: destination.order,
        itemOrder: index + 1,
      })),
    ]);
  }

  function handleDropOnGroup(group: GroupEntry) {
    if (!draggedKey) return;
    const item = items.find((entry) => entry.menuKey === draggedKey);
    if (!item || item.groupKey === group.key) {
      setDraggedKey(null);
      return;
    }
    const destinationItems = [
      ...group.items,
      { ...item, groupKey: group.key, groupName: group.name, groupOrder: group.order },
    ];
    setItems((current) => [
      ...current.filter((entry) => entry.groupKey !== group.key && entry.menuKey !== draggedKey),
      ...destinationItems.map((entry, index) => ({
        ...entry,
        groupKey: group.key,
        groupName: group.name,
        groupOrder: group.order,
        itemOrder: index + 1,
      })),
    ]);
    setDraggedKey(null);
  }

  function handleDropOnItem(targetKey: string) {
    if (!draggedKey || draggedKey === targetKey) return;
    const source = items.find((item) => item.menuKey === draggedKey);
    const target = items.find((item) => item.menuKey === targetKey);
    if (!source || !target) return;
    const targetGroup = groups.find((group) => group.key === target.groupKey);
    if (!targetGroup) return;
    const targetItems = targetGroup.items.filter((item) => item.menuKey !== draggedKey);
    const insertionIndex = targetItems.findIndex((item) => item.menuKey === targetKey);
    targetItems.splice(Math.max(0, insertionIndex), 0, {
      ...source,
      groupKey: targetGroup.key,
      groupName: targetGroup.name,
      groupOrder: targetGroup.order,
    });
    setItems((current) => [
      ...current.filter((item) => item.groupKey !== targetGroup.key && item.menuKey !== draggedKey),
      ...targetItems.map((item, index) => ({
        ...item,
        groupKey: targetGroup.key,
        groupName: targetGroup.name,
        groupOrder: targetGroup.order,
        itemOrder: index + 1,
      })),
    ]);
    setDraggedKey(null);
  }

  function moveGroup(groupKey: string, delta: number) {
    const currentIndex = groups.findIndex((group) => group.key === groupKey);
    const nextIndex = currentIndex + delta;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= groups.length) return;
    const ordered = [...groups];
    [ordered[currentIndex], ordered[nextIndex]] = [ordered[nextIndex], ordered[currentIndex]];
    const orderByKey = new Map(ordered.map((group, index) => [group.key, index + 1]));
    setItems((current) => current.map((item) => ({
      ...item,
      groupOrder: orderByKey.get(item.groupKey) ?? item.groupOrder,
    })));
  }

  function deleteMenu(item: MenuEntry) {
    if (item.isLocked) return;
    const confirmed = window.confirm(`Remove “${item.label}” from the ${consoleTarget} console menu? You can restore it later from this manager.`);
    if (confirmed) setItem(item.menuKey, { isEnabled: false });
  }

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    const result = await saveConsoleMenuConfigurationAction(consoleTarget, items);
    setSaving(false);
    if (!result.success) {
      setError(result.error || "Could not save menu configuration.");
      return;
    }
    setSavedItems(items);
    setNotice("Menu changes saved for this console.");
    router.refresh();
  }

  function discard() {
    setItems(savedItems);
    setError("");
    setNotice("Unsaved changes discarded.");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <ShieldCheck className="h-4 w-4 text-[#14306B]" /> Administrator workspace
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Menu Management</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Organize each console menu, rename items, move less-used links to Other, or hide links that are no longer needed.
          </p>
        </div>
        <div className="flex gap-2 self-start sm:self-auto">
          <button type="button" onClick={discard} disabled={!hasChanges || saving} className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RotateCcw className="h-4 w-4" /> Discard
          </button>
          <button type="button" onClick={() => void save()} disabled={!hasChanges || saving || loading} className="inline-flex h-10 items-center gap-2 rounded-md bg-[#14306B] px-4 text-sm font-semibold text-white hover:bg-[#102653] disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving" : "Save changes"}
          </button>
        </div>
      </header>

      {(error || notice) && (
        <div className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`} role="status">
          {error ? <EyeOff className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{error || notice}</span>
          <button type="button" className="ml-auto" onClick={() => { setError(""); setNotice(""); }} aria-label="Dismiss message">×</button>
        </div>
      )}

      <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between">
        <label className="block w-full text-xs font-semibold text-slate-600 sm:max-w-sm">
          Console to manage
          <select
            value={consoleTarget}
            disabled={loading || saving}
            onChange={(event) => void loadConsole(event.target.value as ConsoleType)}
            className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#14306B] focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
          >
            {consoles.map((consoleItem) => <option key={consoleItem.key} value={consoleItem.key}>{consoleItem.label}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-4 text-xs text-slate-500">
          <span>{items.length} menu items</span>
          <span>{items.filter((item) => item.isEnabled).length} visible</span>
          {hasChanges && <span className="font-semibold text-[#9A6A13]">Unsaved changes</span>}
        </div>
      </section>

      <section className="space-y-3" aria-label={`${consoleTarget} menu tree`}>
        {loading ? (
          <div className="flex min-h-48 items-center justify-center rounded-lg border border-slate-200 bg-white text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading console menus
          </div>
        ) : groups.map((group, groupIndex) => (
          <section
            key={group.key}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => handleDropOnGroup(group)}
            className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
          >
            <header className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 sm:px-4">
              <button
                type="button"
                onClick={() => setCollapsedGroups((current) => ({ ...current, [group.key]: !current[group.key] }))}
                className="flex min-w-0 items-center gap-2 text-left"
                aria-expanded={!collapsedGroups[group.key]}
              >
                {collapsedGroups[group.key] ? <ChevronRight className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
                <FolderOpen className="h-4 w-4 text-[#14306B]" />
              </button>
              {editingGroup?.key === group.key ? (
                <form onSubmit={saveGroupName} className="flex min-w-0 flex-1 items-center gap-1.5">
                  <input
                    autoFocus
                    value={editingGroup.name}
                    onChange={(event) => setEditingGroup({ ...editingGroup, name: event.target.value })}
                    maxLength={50}
                    aria-label="Submenu name"
                    className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-800 focus:border-[#14306B] focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
                  />
                  <button type="submit" disabled={!editingGroup.name.trim()} title="Save submenu name" aria-label="Save submenu name" className="rounded p-1.5 text-[#14306B] hover:bg-white disabled:opacity-40">
                    <Check className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => setEditingGroup(null)} title="Cancel rename" aria-label="Cancel submenu rename" className="rounded p-1.5 text-slate-500 hover:bg-white">
                    ×
                  </button>
                </form>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate text-sm font-bold text-slate-800">{group.name}</span>
                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{group.items.length}</span>
                  {group.items.length > 0 && (
                    <button type="button" onClick={() => setEditingGroup({ key: group.key, name: group.name })} title="Rename submenu" aria-label={`Rename ${group.name}`} className="rounded p-1 text-slate-500 hover:bg-white hover:text-[#14306B]">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
              <button type="button" onClick={() => moveGroup(group.key, -1)} disabled={groupIndex === 0} title="Move group up" aria-label={`Move ${group.name} group up`} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30">
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => moveGroup(group.key, 1)} disabled={groupIndex === groups.length - 1} title="Move group down" aria-label={`Move ${group.name} group down`} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30">
                <ArrowDown className="h-4 w-4" />
              </button>
            </header>

            {!collapsedGroups[group.key] && (
              <div className="divide-y divide-slate-100" onDragOver={(event) => event.preventDefault()}>
                {group.items.map((item, index) => (
                  <article
                    key={item.menuKey}
                    draggable={!item.isLocked}
                    onDragStart={() => setDraggedKey(item.menuKey)}
                    onDragEnd={() => setDraggedKey(null)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => { event.stopPropagation(); handleDropOnItem(item.menuKey); }}
                    className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_minmax(160px,0.8fr)_auto] sm:px-4 ${draggedKey === item.menuKey ? "opacity-40" : ""} ${!item.isEnabled ? "bg-slate-50/70" : ""}`}
                  >
                    <button type="button" draggable={!item.isLocked} onDragStart={() => setDraggedKey(item.menuKey)} onDragEnd={() => setDraggedKey(null)} title="Drag to reorder or move to another group" aria-label={`Drag ${item.label}`} className={`cursor-grab touch-none rounded p-1 text-slate-400 hover:bg-slate-100 active:cursor-grabbing ${item.isLocked ? "invisible" : ""}`}>
                      <GripVertical className="h-4 w-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <input
                          value={item.label}
                          maxLength={80}
                          onChange={(event) => setItem(item.menuKey, { label: event.target.value })}
                          aria-label={`Label for ${item.menuKey}`}
                          className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm font-semibold text-slate-900 hover:border-slate-200 focus:border-[#14306B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
                        />
                        {item.isLocked && <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#14306B]">Pinned</span>}
                        {!item.isEnabled && <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Hidden</span>}
                      </div>
                      <p className="truncate px-2 text-[11px] text-slate-500" title={item.href}>{item.href}</p>
                    </div>
                    <label className="col-start-2 flex items-center gap-2 sm:col-start-auto">
                      <span className="text-[11px] font-medium text-slate-500">Group</span>
                      <select
                        value={item.groupKey}
                        onChange={(event) => moveItemToGroup(item.menuKey, event.target.value)}
                        className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 sm:flex-none"
                      >
                        {groups.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}
                      </select>
                    </label>
                    <div className="col-start-2 flex items-center justify-end gap-1 sm:col-start-auto">
                      <button type="button" onClick={() => moveItem(item.menuKey, -1)} disabled={index === 0} title="Move up" aria-label={`Move ${item.label} up`} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => moveItem(item.menuKey, 1)} disabled={index === group.items.length - 1} title="Move down" aria-label={`Move ${item.label} down`} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      {item.isEnabled ? (
                        <button type="button" onClick={() => deleteMenu(item)} disabled={item.isLocked} title={item.isLocked ? "This menu item is pinned" : "Delete menu item"} aria-label={`Delete ${item.label}`} className="rounded p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-30">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : (
                        <button type="button" onClick={() => setItem(item.menuKey, { isEnabled: true })} title="Restore menu item" aria-label={`Restore ${item.label}`} className="rounded p-1.5 text-[#14306B] hover:bg-blue-50">
                          <Eye className="h-4 w-4" />
                        </button>
                      )}
                      <button type="button" onClick={() => setItem(item.menuKey, { isEnabled: false })} disabled={item.isLocked || !item.isEnabled} title="Hide from sidebar" aria-label={`Hide ${item.label}`} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                        <EyeOff className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                ))}
                {group.items.length === 0 && (
                  <div className="px-12 py-5 text-xs text-slate-400">Drag a menu item here to place it in {group.name}.</div>
                )}
              </div>
            )}
          </section>
        ))}
      </section>
    </div>
  );
}