"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Download, MessageCircle, Trash2, Upload } from "lucide-react";
import {
  deleteMembersAction,
  getWhatsAppGroupDataAction,
  importParticipantsAction,
  saveGroupSettingsAction,
  sendGroupNotificationAction,
  updateMemberAction,
} from "./actions";
import type { NotifyResult, SendStatus, WhatsAppGroupMember, WhatsAppGroupSettings } from "./types";

const BATCH = 25;
const input = "rounded-lg border border-input bg-background px-3 py-2 text-sm";
const btn =
  "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50";

function StatusBadge({ status }: { status: SendStatus }) {
  const styles: Record<SendStatus, string> = {
    pending: "bg-muted text-muted-foreground",
    sent: "bg-green-100 text-green-700",
    "link-only": "bg-amber-100 text-amber-700",
    failed: "bg-red-100 text-red-700",
  };
  const label = status === "link-only" ? "link ready" : status;
  return <span className={`rounded-full px-2 py-0.5 text-xs ${styles[status]}`}>{label}</span>;
}

export default function WhatsAppGroupClient({
  initialMembers,
  initialSettings,
  providerConfigured,
}: {
  initialMembers: WhatsAppGroupMember[];
  initialSettings: WhatsAppGroupSettings;
  providerConfigured: boolean;
}) {
  const [members, setMembers] = useState(initialMembers);
  const [settings, setSettings] = useState(initialSettings);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [channel, setChannel] = useState<"auto" | "email" | "whatsapp">("auto");
  const [autoInvite, setAutoInvite] = useState(true);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("");
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const data = await getWhatsAppGroupDataAction();
    setMembers(data.members);
    setSettings(data.settings);
  };

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => [m.name, m.email, m.country, m.phone].some((v) => v.toLowerCase().includes(q)));
  }, [members, filter]);

  const stats = useMemo(
    () => ({
      total: members.length,
      review: members.filter((m) => m.phoneStatus === "needs-review").length,
      invited: members.filter((m) => m.emailStatus === "sent" || m.whatsappStatus !== "pending").length,
      joined: members.filter((m) => m.joined).length,
    }),
    [members]
  );

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const inviteText = (name: string) =>
    `Hello ${name},\n\nYou are invited to join the ${settings.groupName} WhatsApp group.\nJoin here: ${settings.inviteLink}\n\n- SCCG Career Lab Germany`;

  const inviteWaLink = (m: WhatsAppGroupMember) => `https://wa.me/${m.phone}?text=${encodeURIComponent(inviteText(m.name))}`;

  const waQueue = useMemo(
    () => members.filter((m) => m.phone && m.whatsappStatus !== "sent" && m.emailStatus !== "sent"),
    [members]
  );

  // Free alternative to a WhatsApp API: opens the next chat with the invite prefilled; press Send in WhatsApp.
  const openNextChat = () => {
    const next = waQueue[0];
    if (!next) return;
    window.open(inviteWaLink(next), "_blank", "noopener");
    run(async () => {
      await updateMemberAction({ id: next.id, whatsappStatus: "sent" });
      setMembers((prev) => prev.map((x) => (x.id === next.id ? { ...x, whatsappStatus: "sent" } : x)));
    });
  };

  const run = (fn: () => Promise<void>) =>
    startTransition(async () => {
      try {
        await fn();
      } catch (err: any) {
        setNotice(err?.message || "Something went wrong.");
      }
    });

  const handleImport = (data: FormData) =>
    run(async () => {
      const res = await importParticipantsAction(data);
      if (!res.success || !res.summary) return setNotice(res.error || "Import failed.");
      const s = res.summary;
      setNotice(
        `Imported ${s.imported} of ${s.total} rows. Country code added for ${s.codeAdded}. ` +
          `${s.needsReview} need a manual number fix. ${s.skipped} skipped (duplicates/empty).`
      );
      if (fileRef.current) fileRef.current.value = "";
      const fresh = await getWhatsAppGroupDataAction();
      setMembers(fresh.members);
      setSettings(fresh.settings);

      if (!autoInvite) return;
      const ids = fresh.members
        .filter((m) => m.emailStatus === "pending" && m.whatsappStatus === "pending" && (m.email || m.phone))
        .map((m) => m.id);
      let sent = 0;
      let linkOnly = 0;
      for (let i = 0; i < ids.length; i += BATCH) {
        const r = await sendGroupNotificationAction({ ids: ids.slice(i, i + BATCH), kind: "invite", channel: "auto" });
        if (!r.success) {
          setNotice(`Auto-invite stopped: ${r.error}`);
          break;
        }
        sent += r.results.filter((x) => x.emailStatus === "sent" || x.whatsappStatus === "sent").length;
        linkOnly += r.results.filter((x) => x.whatsappStatus === "link-only").length;
        setNotice(`Sending invites... ${sent} of ${ids.length}`);
      }
      await refresh();
      setNotice(
        `Imported ${s.imported} of ${s.total} rows (country code added for ${s.codeAdded}, ${s.needsReview} need a number fix). ` +
          `${sent} invites sent automatically, one per person.` +
          (linkOnly ? ` ${linkOnly} have no email and no WhatsApp provider: use the send queue below.` : "")
      );
    });

  const handleSaveSettings = () =>
    run(async () => {
      const res = await saveGroupSettingsAction(settings);
      setNotice(res.success ? "Group settings saved." : res.error || "Could not save settings.");
    });

  const send = (kind: "invite" | "announcement", ids: string[]) =>
    run(async () => {
      if (!ids.length) return setNotice("Select at least one participant.");
      const all: NotifyResult[] = [];
      for (let i = 0; i < ids.length; i += BATCH) {
        const res = await sendGroupNotificationAction({
          ids: ids.slice(i, i + BATCH),
          kind,
          message,
          channel,
        });
        if (!res.success) return setNotice(res.error || "Sending failed.");
        all.push(...res.results);
        setNotice(`Processed ${all.length} of ${ids.length}...`);
      }
      const emailSent = all.filter((r) => r.emailStatus === "sent").length;
      const waSent = all.filter((r) => r.whatsappStatus === "sent").length;
      const waLinks = all.filter((r) => r.whatsappStatus === "link-only").length;
      const failed = all.filter((r) => r.emailStatus === "failed" || r.whatsappStatus === "failed").length;
      setNotice(
        `Done: ${emailSent} emails and ${waSent} WhatsApp messages sent (one channel per person). ` +
          `${waLinks} need a manual WhatsApp send (use the send queue; no WhatsApp provider is connected). ${failed} had no usable email/number.`
      );
      await refresh();
    });

  const download = (content: string, type: string, filename: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // One-file phone-contacts import (vCard) so Broadcast lists can reach everyone
  const exportVcf = () => {
    const rows = (selected.size ? members.filter((m) => selected.has(m.id)) : members).filter((m) => m.phone);
    const vcf = rows
      .map((m) =>
        ["BEGIN:VCARD", "VERSION:3.0", `FN:${m.name.replace(/[\r\n;,]/g, " ")}`, `TEL;TYPE=CELL:+${m.phone}`, ...(m.email ? [`EMAIL:${m.email}`] : []), "END:VCARD"].join("\r\n")
      )
      .join("\r\n");
    download(vcf, "text/vcard", "whatsapp-group-contacts.vcf");
  };

  const copyInvite = async () => {
    await navigator.clipboard.writeText(inviteText("{name}"));
    setNotice("Invite message copied. Replace {name} or paste it as is into a Broadcast list.");
  };

  const exportContacts = () => {
    const rows = members.filter((m) => selected.has(m.id) && m.phone);
    const csv = ["Name,Phone,Email,Country", ...rows.map((m) => [m.name, `+${m.phone}`, m.email, m.country].map((v) => `"${v.replace(/"/g, '""')}"`).join(","))].join("\n");
    download(csv, "text/csv", "whatsapp-group-contacts.csv");
  };

  const fixPhone = (m: WhatsAppGroupMember) =>
    run(async () => {
      const value = window.prompt(`WhatsApp number for ${m.name} (with country code, e.g. +49...)`, m.originalPhone);
      if (value === null) return;
      const res = await updateMemberAction({ id: m.id, phone: value });
      setNotice(res.success ? "Number updated." : res.error || "Could not update number.");
      await refresh();
    });

  const setJoined = (m: WhatsAppGroupMember, joined: boolean) =>
    run(async () => {
      await updateMemberAction({ id: m.id, joined });
      setMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, joined } : x)));
    });

  const remove = () =>
    run(async () => {
      if (!selected.size || !window.confirm(`Delete ${selected.size} participant(s)?`)) return;
      const res = await deleteMembersAction([...selected]);
      setNotice(res.success ? "Deleted." : res.error || "Delete failed.");
      setSelected(new Set());
      await refresh();
    });

  const selectedIds = [...selected];
  const pendingIds = members.filter((m) => m.emailStatus === "pending" && m.whatsappStatus === "pending").map((m) => m.id);

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Participants", stats.total],
          ["Invited", stats.invited],
          ["Joined", stats.joined],
          ["Need number fix", stats.review],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-2xl font-bold">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Group</h2>
          <input
            className={`${input} w-full`}
            value={settings.groupName}
            onChange={(e) => setSettings({ ...settings, groupName: e.target.value })}
            placeholder="Group name"
          />
          <input
            className={`${input} w-full`}
            value={settings.inviteLink}
            onChange={(e) => setSettings({ ...settings, inviteLink: e.target.value })}
            placeholder="https://chat.whatsapp.com/..."
          />
          <div className="flex gap-2">
            <button disabled={pending} onClick={handleSaveSettings} className={`${btn} bg-primary text-primary-foreground`}>
              Save
            </button>
            <a href={settings.inviteLink} target="_blank" rel="noreferrer" className={`${btn} border border-input`}>
              Open group link
            </a>
          </div>
        </div>

        <form action={handleImport} className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Import from Excel</h2>
          <p className="text-xs text-muted-foreground">
            Columns: Full Name, WhatsApp Number, Email Address, Current Profession, Country of Residence. Missing
            country codes are added from the country of residence.
          </p>
          <input ref={fileRef} name="file" type="file" accept=".xlsx" required className={`${input} w-full`} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={autoInvite} onChange={(e) => setAutoInvite(e.target.checked)} />
            Automatically send the group invite to new participants (one channel per person)
          </label>
          <p className="text-xs text-muted-foreground">
            {providerConfigured
              ? "WhatsApp provider connected: each person gets a WhatsApp message from the business number (email only if they have no number)."
              : "No WhatsApp provider connected: each person gets an email. Anyone without an email is added to the send queue below."}
          </p>
          <button disabled={pending} className={`${btn} bg-primary text-primary-foreground`}>
            <Upload className="h-4 w-4" />
            Import participants
          </button>
        </form>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Send notification</h2>
        <p className="text-xs text-muted-foreground">
          WhatsApp does not allow adding people to a group automatically. Each participant receives the group invite
          link and joins with one tap.
        </p>
        <textarea
          className={`${input} w-full`}
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Announcement text (e.g. class time, topic, Zoom link). Not needed for invites."
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="channel">Send via</label>
          <select id="channel" value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)} className={input}>
            <option value="auto">Auto (one channel per person)</option>
            <option value="email">Email only</option>
            <option value="whatsapp">WhatsApp only</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} onClick={() => send("invite", pendingIds)} className={`${btn} bg-green-600 text-white`}>
            Invite all not yet invited ({pendingIds.length})
          </button>
          <button disabled={pending} onClick={() => send("invite", selectedIds)} className={`${btn} border border-input`}>
            Invite selected ({selected.size})
          </button>
          <button disabled={pending} onClick={() => send("announcement", selectedIds)} className={`${btn} border border-input`}>
            Announce to selected
          </button>
          <button disabled={pending} onClick={() => send("announcement", members.map((m) => m.id))} className={`${btn} border border-input`}>
            Announce to all
          </button>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">WhatsApp send queue (one-to-one, free)</h2>
        <p className="text-sm text-muted-foreground">
          {waQueue.length} number(s) waiting. Each click opens a chat with the invite already written; press Send in
          WhatsApp, then click again for the next person.
        </p>
        <button disabled={pending || !waQueue.length} onClick={openNextChat} className={`${btn} bg-green-600 text-white`}>
          <MessageCircle className="h-4 w-4" />
          {waQueue.length ? `Open next chat: ${waQueue[0].name} (+${waQueue[0].phone})` : "All numbers done"}
        </button>
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">WhatsApp Business app broadcast (free)</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Download the contacts file and import it into the phone (or Google Contacts) used for the Business number.</li>
          <li>WhatsApp Business app: Broadcast lists, new list (256 contacts per list), add the imported contacts.</li>
          <li>Paste the invite message below and send. Recipients must have saved your number to receive it.</li>
        </ol>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportVcf} disabled={!members.some((m) => m.phone)} className={`${btn} border border-input`}>
            <Download className="h-4 w-4" /> Download contacts (.vcf){selected.size ? ` - ${selected.size} selected` : " - all"}
          </button>
          <button onClick={copyInvite} className={`${btn} border border-input`}>Copy invite message</button>
        </div>
      </div>

      {notice && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{notice}</p>}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${input} w-64`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search name, email, country, number" />
          <button
            onClick={() => setSelected(selected.size === visible.length ? new Set() : new Set(visible.map((m) => m.id)))}
            className={`${btn} border border-input`}
          >
            {selected.size === visible.length && visible.length > 0 ? "Clear selection" : "Select all shown"}
          </button>
          <button disabled={!selected.size} onClick={exportContacts} className={`${btn} border border-input`}>
            <Download className="h-4 w-4" /> Export contacts CSV
          </button>
          <button disabled={pending || !selected.size} onClick={remove} className={`${btn} border border-red-300 text-red-600`}>
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-2" />
                <th className="p-2">Name</th>
                <th className="p-2">Country</th>
                <th className="p-2">WhatsApp number</th>
                <th className="p-2">Email</th>
                <th className="p-2">Email sent</th>
                <th className="p-2">WhatsApp</th>
                <th className="p-2">Joined</th>
                <th className="p-2" />
              </tr>
            </thead>
            <tbody>
              {visible.map((m) => (
                <tr key={m.id} className="border-t border-border">
                  <td className="p-2">
                    <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} />
                  </td>
                  <td className="p-2 font-medium">{m.name}</td>
                  <td className="p-2">{m.country || "-"}</td>
                  <td className="p-2">
                    {m.phone ? (
                      <span>
                        +{m.phone}
                        {m.phoneStatus === "code-added" && (
                          <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700" title={`Original: ${m.originalPhone}`}>
                            code added
                          </span>
                        )}
                      </span>
                    ) : (
                      <button onClick={() => fixPhone(m)} className="text-red-600 underline" title={m.phoneNote}>
                        Fix number ({m.phoneNote || "invalid"})
                      </button>
                    )}
                  </td>
                  <td className="p-2">{m.email || "-"}</td>
                  <td className="p-2"><StatusBadge status={m.emailStatus} /></td>
                  <td className="p-2"><StatusBadge status={m.whatsappStatus} /></td>
                  <td className="p-2">
                    <input type="checkbox" checked={m.joined} onChange={(e) => setJoined(m, e.target.checked)} />
                  </td>
                  <td className="p-2">
                    {m.phone && (
                      <a href={inviteWaLink(m)} target="_blank" rel="noreferrer" className="text-green-700 hover:underline">
                        WhatsApp
                      </a>
                    )}
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-muted-foreground">
                    No participants yet. Import the Excel list to begin.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
