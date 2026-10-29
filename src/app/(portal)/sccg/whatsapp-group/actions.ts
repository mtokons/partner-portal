"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/permissions";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { writeAuditLog } from "@/lib/audit-log";
import { sendEmailViaGraph } from "@/lib/email";
import { buildWhatsAppLink, sendWhatsAppNotification } from "@/lib/whatsapp";
import { normalizePhoneForCountry } from "@/lib/phone-country";
import type {
  ImportSummary,
  NotifyResult,
  WhatsAppGroupMember,
  WhatsAppGroupSettings,
} from "./types";

const MEMBERS = "whatsappGroupMembers";
const SETTINGS = "whatsappGroupSettings";
const DEFAULT_LINK = "https://chat.whatsapp.com/LTBAgbIwTeF4IvU9vHVx5Q";
const DEFAULT_GROUP_NAME = "SCCG Free Speaking Class";
const INVITE_LINK_RE = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_NOTIFY_BATCH = 25;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function memberId(email: string, phone: string): string {
  return createHash("sha1").update(email || phone).digest("hex").slice(0, 24);
}

function isWhatsAppProviderConfigured(): boolean {
  const env = process.env;
  return (
    !!(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID) ||
    !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WHATSAPP_FROM) ||
    !!(env.WHATSAPP_WEBHOOK_URL || env.PA_WEBHOOK_WHATSAPP)
  );
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function toMember(id: string, d: Record<string, any>): WhatsAppGroupMember {
  return {
    id,
    name: String(d.name || ""),
    email: String(d.email || ""),
    country: String(d.country || ""),
    profession: String(d.profession || ""),
    originalPhone: String(d.originalPhone || ""),
    phone: String(d.phone || ""),
    phoneStatus: d.phoneStatus || "needs-review",
    phoneNote: String(d.phoneNote || ""),
    emailStatus: d.emailStatus || "pending",
    whatsappStatus: d.whatsappStatus || "pending",
    lastNotifiedAt: String(d.lastNotifiedAt || ""),
    joined: !!d.joined,
    createdAt: String(d.createdAt || ""),
  };
}

async function loadSettings(): Promise<WhatsAppGroupSettings> {
  const snap = await getAdminFirestore().collection(SETTINGS).doc("default").get();
  const d = snap.exists ? snap.data() || {} : {};
  return {
    groupName: String(d.groupName || DEFAULT_GROUP_NAME),
    inviteLink: String(d.inviteLink || process.env.WHATSAPP_GROUP_INVITE_LINK || DEFAULT_LINK),
  };
}

export async function getWhatsAppGroupDataAction(): Promise<{
  members: WhatsAppGroupMember[];
  settings: WhatsAppGroupSettings;
  providerConfigured: boolean;
}> {
  await requirePermission("whatsapp-group.manage");
  const [snap, settings] = await Promise.all([getAdminFirestore().collection(MEMBERS).get(), loadSettings()]);
  const members = snap.docs
    .map((doc) => toMember(doc.id, doc.data()))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
  const providerConfigured = isWhatsAppProviderConfigured();
  return { members, settings, providerConfigured };
}

export async function saveGroupSettingsAction(input: {
  groupName: string;
  inviteLink: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requirePermission("whatsapp-group.manage");
    const inviteLink = input.inviteLink.trim();
    const groupName = input.groupName.trim() || DEFAULT_GROUP_NAME;
    if (!INVITE_LINK_RE.test(inviteLink)) {
      return { success: false, error: "Invite link must look like https://chat.whatsapp.com/XXXXXXXX" };
    }
    await getAdminFirestore().collection(SETTINGS).doc("default").set({ groupName, inviteLink }, { merge: true });
    await writeAuditLog({
      action: "whatsapp_group.settings",
      actorId: user.id,
      actorEmail: user.email,
      targetId: "default",
      targetType: "whatsappGroup",
      metadata: { groupName },
    });
    revalidatePath("/sccg/whatsapp-group");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to save settings" };
  }
}

export async function importParticipantsAction(
  formData: FormData
): Promise<{ success: boolean; summary?: ImportSummary; error?: string }> {
  try {
    const user = await requirePermission("whatsapp-group.manage");
    const file = formData.get("file") as File | null;
    if (!file || !file.name.toLowerCase().endsWith(".xlsx")) {
      return { success: false, error: "Please upload an .xlsx file." };
    }
    if (file.size > MAX_FILE_BYTES) return { success: false, error: "File must be 5 MB or smaller." };

    const { readSheet } = await import("read-excel-file/node");
    const rows = (await readSheet(Buffer.from(await file.arrayBuffer()))) as unknown[][];
    if (rows.length < 2) return { success: false, error: "The sheet has no data rows." };

    const headers = rows[0].map((h) => String(h ?? "").trim().toLowerCase());
    const find = (...needles: string[]) => headers.findIndex((h) => needles.some((n) => h.includes(n)));
    const col = {
      name: find("name"),
      phone: find("whatsapp", "phone", "mobile", "number"),
      email: find("email", "e-mail"),
      country: find("country", "location", "residence"),
      profession: find("profession", "occupation"),
    };
    if (col.name < 0 || col.phone < 0) {
      return { success: false, error: "Could not find 'Full Name' and 'WhatsApp Number' columns in the first row." };
    }
    const cell = (row: unknown[], idx: number) => (idx >= 0 ? String(row[idx] ?? "").trim() : "");

    const db = getAdminFirestore();
    const now = new Date().toISOString();
    const summary: ImportSummary = { total: 0, imported: 0, codeAdded: 0, needsReview: 0, skipped: 0 };
    const seen = new Set<string>();
    const batchOps: Array<{ id: string; data: Record<string, unknown> }> = [];

    for (const row of rows.slice(1)) {
      const name = cell(row, col.name);
      const originalPhone = cell(row, col.phone);
      const email = cell(row, col.email).toLowerCase();
      if (!name && !originalPhone && !email) continue;
      summary.total++;

      const country = cell(row, col.country);
      const fixed = normalizePhoneForCountry(originalPhone, country);
      const id = memberId(EMAIL_RE.test(email) ? email : "", fixed.phone || originalPhone);
      if (seen.has(id) || (!name && !fixed.phone)) {
        summary.skipped++;
        continue;
      }
      seen.add(id);

      if (fixed.status === "code-added") summary.codeAdded++;
      if (fixed.status === "needs-review") summary.needsReview++;
      summary.imported++;
      batchOps.push({
        id,
        data: {
          name,
          email: EMAIL_RE.test(email) ? email : "",
          country,
          profession: cell(row, col.profession),
          originalPhone,
          phone: fixed.phone,
          phoneStatus: fixed.status,
          phoneNote: fixed.note || "",
          updatedAt: now,
        },
      });
    }

    for (let i = 0; i < batchOps.length; i += 400) {
      const batch = db.batch();
      for (const op of batchOps.slice(i, i + 400)) {
        const ref = db.collection(MEMBERS).doc(op.id);
        const exists = (await ref.get()).exists;
        batch.set(
          ref,
          exists
            ? op.data
            : { ...op.data, emailStatus: "pending", whatsappStatus: "pending", joined: false, createdAt: now },
          { merge: true }
        );
      }
      await batch.commit();
    }

    await writeAuditLog({
      action: "whatsapp_group.import",
      actorId: user.id,
      actorEmail: user.email,
      targetId: file.name,
      targetType: "whatsappGroup",
      metadata: { ...summary },
    });
    revalidatePath("/sccg/whatsapp-group");
    return { success: true, summary };
  } catch (err: any) {
    return { success: false, error: err.message || "Import failed" };
  }
}

export async function updateMemberAction(input: {
  id: string;
  phone?: string;
  joined?: boolean;
  whatsappStatus?: "sent";
}): Promise<{ success: boolean; error?: string; phone?: string }> {
  try {
    await requirePermission("whatsapp-group.manage");
    const ref = getAdminFirestore().collection(MEMBERS).doc(input.id);
    const snap = await ref.get();
    if (!snap.exists) return { success: false, error: "Participant not found" };

    const update: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (typeof input.joined === "boolean") update.joined = input.joined;
    if (input.whatsappStatus === "sent") {
      update.whatsappStatus = "sent";
      update.lastNotifiedAt = new Date().toISOString();
    }
    let phone: string | undefined;
    if (typeof input.phone === "string") {
      const fixed = normalizePhoneForCountry(input.phone, String(snap.data()?.country || ""));
      if (!fixed.phone) return { success: false, error: fixed.note || "Invalid phone number" };
      Object.assign(update, {
        phone: fixed.phone,
        originalPhone: input.phone.trim(),
        phoneStatus: fixed.status,
        phoneNote: fixed.note || "",
      });
      phone = fixed.phone;
    }
    await ref.update(update);
    revalidatePath("/sccg/whatsapp-group");
    return { success: true, phone };
  } catch (err: any) {
    return { success: false, error: err.message || "Update failed" };
  }
}

export async function deleteMembersAction(ids: string[]): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requirePermission("whatsapp-group.manage");
    const db = getAdminFirestore();
    for (let i = 0; i < ids.length; i += 400) {
      const batch = db.batch();
      ids.slice(i, i + 400).forEach((id) => batch.delete(db.collection(MEMBERS).doc(id)));
      await batch.commit();
    }
    await writeAuditLog({
      action: "whatsapp_group.delete",
      actorId: user.id,
      actorEmail: user.email,
      targetId: `${ids.length} participants`,
      targetType: "whatsappGroup",
    });
    revalidatePath("/sccg/whatsapp-group");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Delete failed" };
  }
}

/**
 * WhatsApp does not let apps add people to a group directly, so each participant gets the
 * group invite link on ONE channel. "auto" picks WhatsApp when a provider is connected and the person has a number,
 * otherwise email, otherwise a click-to-chat link.
 */
export async function sendGroupNotificationAction(input: {
  ids: string[];
  kind: "invite" | "announcement";
  message?: string;
  channel: "auto" | "email" | "whatsapp";
}): Promise<{ success: boolean; results: NotifyResult[]; error?: string }> {
  try {
    const user = await requirePermission("whatsapp-group.manage");
    const ids = Array.from(new Set(input.ids)).slice(0, MAX_NOTIFY_BATCH);
    const customMessage = (input.message || "").trim().slice(0, 1500);
    if (input.kind === "announcement" && !customMessage) {
      return { success: false, results: [], error: "Enter the announcement message." };
    }

    const providerOn = isWhatsAppProviderConfigured();
    const settings = await loadSettings();
    const db = getAdminFirestore();
    const results: NotifyResult[] = [];

    for (const id of ids) {
      const ref = db.collection(MEMBERS).doc(id);
      const snap = await ref.get();
      if (!snap.exists) continue;
      const m = toMember(id, snap.data() || {});
      const result: NotifyResult = { id, name: m.name };
      const update: Record<string, unknown> = { lastNotifiedAt: new Date().toISOString() };

      let viaWhatsApp: boolean;
      if (input.channel === "auto") {
        viaWhatsApp = !!m.phone && (providerOn || !m.email);
      } else {
        viaWhatsApp = input.channel === "whatsapp";
      }
      const viaEmail = !viaWhatsApp;

      const body =
        input.kind === "invite"
          ? `You are invited to join the ${settings.groupName} WhatsApp group.`
          : customMessage;
      const waText =
        input.kind === "invite"
          ? `Hello ${m.name},\n\nYou are invited to join the *${settings.groupName}* WhatsApp group.\nJoin here: ${settings.inviteLink}\n\n— *SCCG Career Lab Germany*`
          : `Hello ${m.name},\n\n${customMessage}\n\nGroup link: ${settings.inviteLink}\n\n— *SCCG Career Lab Germany*`;

      if (viaEmail) {
        if (!m.email) {
          result.emailStatus = "failed";
        } else {
          try {
            await sendEmailViaGraph({
              to: m.email,
              toName: m.name,
              skipWhatsApp: true,
              subject:
                input.kind === "invite"
                  ? `Join the ${settings.groupName} WhatsApp group`
                  : `${settings.groupName} - Notification`,
              htmlBody: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px">
<p>Dear <strong>${esc(m.name)}</strong>,</p>
<p style="white-space:pre-line">${esc(body)}</p>
<p><a href="${esc(settings.inviteLink)}" style="display:inline-block;background:#25D366;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">Join WhatsApp Group</a></p>
<p style="color:#64748b;font-size:13px">If the button does not work, copy this link: ${esc(settings.inviteLink)}</p>
<p>Best regards,<br/>SCCG Career Lab Germany</p></div>`,
            });
            result.emailStatus = "sent";
          } catch (err: any) {
            result.emailStatus = "failed";
            result.error = err?.message;
          }
        }
        update.emailStatus = result.emailStatus;
      }

      if (viaWhatsApp) {
        if (!m.phone) {
          result.whatsappStatus = "failed";
        } else {
          const wa = await sendWhatsAppNotification({ toPhone: m.phone, toName: m.name, textMessage: waText });
          result.whatsappStatus = wa.sent ? "sent" : "link-only";
          result.waLink = wa.waLink || buildWhatsAppLink(m.phone, waText);
        }
        update.whatsappStatus = result.whatsappStatus;
      }

      await ref.update(update);
      results.push(result);
    }

    await writeAuditLog({
      action: `whatsapp_group.notify.${input.kind}`,
      actorId: user.id,
      actorEmail: user.email,
      targetId: `${results.length} participants`,
      targetType: "whatsappGroup",
      metadata: {
        channel: input.channel,
        sent: results.filter((r) => r.emailStatus === "sent" || r.whatsappStatus === "sent").length,
      },
    });
    revalidatePath("/sccg/whatsapp-group");
    return { success: true, results };
  } catch (err: any) {
    return { success: false, results: [], error: err.message || "Sending failed" };
  }
}
