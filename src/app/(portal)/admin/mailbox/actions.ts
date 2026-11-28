"use server";

import { requireAdmin } from "@/lib/admin-guard";

const MAILBOX = process.env.O365_SENDER_USER_ID || "portal@mysccg.de";
const FOLDERS = { inbox: "inbox", sent: "sentitems" } as const;
export type MailboxFolder = keyof typeof FOLDERS;

export interface MailAddress {
  name: string;
  address: string;
}

export interface MailSummary {
  id: string;
  subject: string;
  from: MailAddress | null;
  to: MailAddress[];
  cc: MailAddress[];
  date: string;
  preview: string;
  hasAttachments: boolean;
  isRead: boolean;
}

export interface MailDetail extends MailSummary {
  bodyHtml: string;
  bodyType: "html" | "text";
  attachments: { name: string; size: number; contentType: string }[];
}

type GraphAddr = { emailAddress?: { name?: string; address?: string } };
type GraphMessage = {
  id: string;
  subject?: string;
  from?: GraphAddr;
  toRecipients?: GraphAddr[];
  ccRecipients?: GraphAddr[];
  receivedDateTime?: string;
  sentDateTime?: string;
  bodyPreview?: string;
  hasAttachments?: boolean;
  isRead?: boolean;
  body?: { contentType?: string; content?: string };
  attachments?: { name?: string; size?: number; contentType?: string }[];
};

const addr = (a?: GraphAddr): MailAddress | null =>
  a?.emailAddress?.address ? { name: a.emailAddress.name || a.emailAddress.address, address: a.emailAddress.address } : null;
const addrs = (list?: GraphAddr[]) => (list || []).map(addr).filter((a): a is MailAddress => !!a);

function toSummary(m: GraphMessage, folder: MailboxFolder): MailSummary {
  return {
    id: m.id,
    subject: m.subject || "(no subject)",
    from: addr(m.from),
    to: addrs(m.toRecipients),
    cc: addrs(m.ccRecipients),
    date: (folder === "sent" ? m.sentDateTime : m.receivedDateTime) || m.receivedDateTime || "",
    preview: m.bodyPreview || "",
    hasAttachments: !!m.hasAttachments,
    isRead: m.isRead !== false,
  };
}

function graphErrorMessage(err: unknown): string {
  const e = err as { statusCode?: number; code?: string; message?: string };
  if (e?.statusCode === 403 || e?.code === "ErrorAccessDenied" || /access is denied|accessdenied/i.test(e?.message || "")) {
    return `The portal app is not allowed to read the ${MAILBOX} mailbox. Grant the "Mail.Read" (Application) permission to the Azure AD app and give admin consent.`;
  }
  return e?.message || "Failed to load mailbox";
}

const SELECT = "id,subject,from,toRecipients,ccRecipients,receivedDateTime,sentDateTime,bodyPreview,hasAttachments,isRead";

export async function listMailboxMessagesAction(input: {
  folder: MailboxFolder;
  page?: number;
  search?: string;
}): Promise<{ ok: true; mailbox: string; messages: MailSummary[]; hasMore: boolean } | { ok: false; error: string }> {
  await requireAdmin();
  const folderId = FOLDERS[input.folder];
  if (!folderId) return { ok: false, error: "Unknown folder" };

  const pageSize = 25;
  const page = Math.max(0, Math.floor(input.page || 0));
  const search = (input.search || "").replace(/["\\]/g, "").trim().slice(0, 100);
  const dateField = input.folder === "sent" ? "sentDateTime" : "receivedDateTime";

  const params = new URLSearchParams({ $select: SELECT, $top: String(pageSize + 1) });
  // Graph does not allow $orderby/$skip together with $search; search results come back by relevance.
  if (search) params.set("$search", `"${search}"`);
  else {
    params.set("$orderby", `${dateField} desc`);
    params.set("$skip", String(page * pageSize));
  }

  try {
    const { getGraphClient } = await import("@/lib/graph");
    const client = await getGraphClient();
    const res = await client
      .api(`/users/${encodeURIComponent(MAILBOX)}/mailFolders/${folderId}/messages?${params.toString()}`)
      .get();
    const items = ((res?.value || []) as GraphMessage[]).map((m) => toSummary(m, input.folder));
    return { ok: true, mailbox: MAILBOX, messages: items.slice(0, pageSize), hasMore: !search && items.length > pageSize };
  } catch (err) {
    return { ok: false, error: graphErrorMessage(err) };
  }
}

export async function getMailboxMessageAction(
  id: string,
  folder: MailboxFolder
): Promise<{ ok: true; message: MailDetail } | { ok: false; error: string }> {
  await requireAdmin();
  if (!id || id.length > 500) return { ok: false, error: "Invalid message id" };

  try {
    const { getGraphClient } = await import("@/lib/graph");
    const client = await getGraphClient();
    const base = `/users/${encodeURIComponent(MAILBOX)}/messages/${encodeURIComponent(id)}`;
    const m = (await client.api(`${base}?$select=${SELECT},body`).get()) as GraphMessage;
    let attachments: MailDetail["attachments"] = [];
    if (m.hasAttachments) {
      const att = await client.api(`${base}/attachments?$select=name,size,contentType`).get().catch(() => null);
      attachments = ((att?.value || []) as NonNullable<GraphMessage["attachments"]>).map((a) => ({
        name: a.name || "attachment",
        size: a.size || 0,
        contentType: a.contentType || "",
      }));
    }
    return {
      ok: true,
      message: {
        ...toSummary(m, folder),
        bodyHtml: m.body?.content || "",
        bodyType: m.body?.contentType?.toLowerCase() === "html" ? "html" : "text",
        attachments,
      },
    };
  } catch (err) {
    return { ok: false, error: graphErrorMessage(err) };
  }
}
