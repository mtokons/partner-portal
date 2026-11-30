import "server-only";
import { headers } from "next/headers";
import { sendEmailViaGraph } from "@/lib/email";
import { formatLongDate, SCCG_COMPANY } from "./templates";
import type { PartnerMou } from "./types";

export async function getAppBaseUrl(): Promise<string> {
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || "").replace(/\/+$/, "");
  if (envUrl) return envUrl;
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    const proto = h.get("x-forwarded-proto") || (host?.startsWith("localhost") ? "http" : "https");
    if (host) return `${proto}://${host}`;
  } catch {
    // headers() unavailable outside a request
  }
  return "https://portal.mysccg.de";
}

const adminRecipient = () => process.env.MOU_NOTIFY_EMAIL || SCCG_COMPANY.email;

function shell(title: string, body: string, cta?: { label: string; url: string }): string {
  return `<!doctype html><html><body style="margin:0;background:#f3f5f9;font-family:Segoe UI,Arial,sans-serif;color:#1f2937">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 4px 18px rgba(15,76,129,.08)">
      <tr><td style="background:linear-gradient(90deg,#0F4C81,#1A5F9E);padding:22px 28px;color:#fff">
        <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;opacity:.8">SCCG Global Partnership Network</div>
        <div style="font-size:20px;font-weight:700;margin-top:4px">${title}</div>
      </td></tr>
      <tr><td style="padding:26px 28px;font-size:14px;line-height:1.65">${body}
        ${cta ? `<div style="margin:26px 0 8px"><a href="${cta.url}" style="background:#0F4C81;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">${cta.label}</a></div>
        <div style="font-size:12px;color:#6b7280">Or open: <a href="${cta.url}" style="color:#0F4C81">${cta.url}</a></div>` : ""}
      </td></tr>
      <tr><td style="background:#f8fafc;padding:16px 28px;font-size:11px;color:#6b7280;border-top:1px solid #e5e7eb">
        ${SCCG_COMPANY.displayName} | HRB 194679 | ${SCCG_COMPANY.website}<br/>Julius-Ludowieg-Straße 46, 21073 Hamburg | ${SCCG_COMPANY.phone} | ${SCCG_COMPANY.email}
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}

function summaryTable(mou: PartnerMou): string {
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 0;color:#6b7280;width:170px">${k}</td><td style="padding:6px 0;font-weight:600">${v}</td></tr>`;
  return `<table cellpadding="0" cellspacing="0" style="width:100%;margin:14px 0;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb">
    ${row("MoU Reference", mou.mouNumber)}
    ${row("Partner", mou.partner.legalName)}
    ${row("Partnership Status", mou.terms.partnershipTier)}
    ${row("Revenue Share", `${mou.terms.commissionPercent}% of Gross Revenue`)}
    ${row("Effective Date", formatLongDate(mou.terms.effectiveDate))}
    ${row("Version", `v${mou.version}`)}
  </table>`;
}

async function safeSend(params: Parameters<typeof sendEmailViaGraph>[0]): Promise<boolean> {
  try {
    await sendEmailViaGraph({ skipWhatsApp: true, ...params });
    return true;
  } catch (err) {
    console.warn("[mou] email failed:", (err as Error)?.message);
    return false;
  }
}

export async function sendMouForReviewEmail(mou: PartnerMou, message?: string): Promise<boolean> {
  const base = await getAppBaseUrl();
  const url = `${base}/mou-review/${mou.reviewToken}`;
  const name = mou.partner.signatoryName || mou.partner.legalName;
  const body = `<p>Dear ${name},</p>
    <p>Please find the <strong>Memorandum of Understanding</strong> between <strong>${SCCG_COMPANY.legalName}</strong> and <strong>${mou.partner.legalName}</strong> ready for your review.</p>
    ${message ? `<p style="background:#f1f5f9;border-left:3px solid #0F4C81;padding:10px 14px;border-radius:6px">${message.replace(/</g, "&lt;").replace(/\n/g, "<br/>")}</p>` : ""}
    ${summaryTable(mou)}
    <p>You can read the full document, request changes, or sign it digitally using the secure link below. Once both parties have signed, the executed MoU and its Execution Certificate will be available in your SCCG Partner Portal under <em>MoU &amp; Agreements</em>.</p>`;
  return safeSend({
    to: mou.partner.contactEmail,
    toName: name,
    subject: `MoU for review & signature — ${mou.mouNumber} | SCCG × ${mou.partner.legalName}`,
    htmlBody: shell("Memorandum of Understanding — Review & Sign", body, { label: "Review & Sign MoU", url }),
  });
}

export async function sendMouChangesRequestedEmail(mou: PartnerMou, comment: string): Promise<boolean> {
  const base = await getAppBaseUrl();
  const body = `<p><strong>${mou.partner.legalName}</strong> has requested changes to MoU <strong>${mou.mouNumber}</strong> (v${mou.version}).</p>
    <p style="background:#fff7ed;border-left:3px solid #f59e0b;padding:10px 14px;border-radius:6px">${comment.replace(/</g, "&lt;").replace(/\n/g, "<br/>")}</p>
    ${summaryTable(mou)}`;
  return safeSend({
    to: adminRecipient(),
    subject: `Changes requested — ${mou.mouNumber} (${mou.partner.legalName})`,
    htmlBody: shell("Partner Requested MoU Changes", body, { label: "Open in SCCG Portal", url: `${base}/sccg/partner-mou/${mou.id}` }),
  });
}

export async function sendMouExecutedEmails(mou: PartnerMou): Promise<void> {
  const base = await getAppBaseUrl();
  const partnerBody = `<p>Dear ${mou.partner.signatoryName || mou.partner.legalName},</p>
    <p>The Memorandum of Understanding <strong>${mou.mouNumber}</strong> has been <strong>fully executed</strong> by both parties. Welcome to the SCCG Global Partnership Network as our <strong>${mou.terms.designation || mou.terms.partnershipTier}</strong>.</p>
    ${summaryTable(mou)}
    <p>Your executed copy, including the Partnership Execution Certificate, is stored in your Partner Portal under <em>MoU &amp; Agreements</em> and is available at the link below.</p>`;
  await Promise.all([
    safeSend({
      to: mou.partner.contactEmail,
      toName: mou.partner.signatoryName || mou.partner.legalName,
      subject: `Executed MoU — ${mou.mouNumber} | SCCG × ${mou.partner.legalName}`,
      htmlBody: shell("Your MoU Is Fully Executed", partnerBody, { label: "View Executed MoU", url: `${base}/mou-review/${mou.reviewToken}` }),
    }),
    safeSend({
      to: adminRecipient(),
      subject: `MoU executed — ${mou.mouNumber} (${mou.partner.legalName})`,
      htmlBody: shell("MoU Fully Executed", `<p>Both parties have signed MoU <strong>${mou.mouNumber}</strong>.</p>${summaryTable(mou)}`, {
        label: "Open in SCCG Portal",
        url: `${base}/sccg/partner-mou/${mou.id}`,
      }),
    }),
  ]);
}
