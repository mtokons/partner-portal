/**
 * WhatsApp Notification & Click-to-Chat Service
 *
 * Supports:
 * 1. Meta WhatsApp Business Cloud API (`WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`)
 * 2. Twilio WhatsApp API (`TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_WHATSAPP_FROM`)
 * 3. Custom / Power Automate / UltraMsg Webhook (`WHATSAPP_WEBHOOK_URL`)
 * 4. Click-to-Chat URL generation (`https://wa.me/<phone>?text=...`)
 * 5. Automatic recipient phone lookup by email across Candidates, Customers, Experts, Partners, and Firestore Users
 */

export interface WhatsAppNotificationParams {
  toPhone?: string;
  toEmail?: string;
  toName?: string;
  subject?: string;
  textMessage?: string;
  htmlBody?: string;
}

export interface WhatsAppSendResult {
  sent: boolean;
  provider?: "meta" | "twilio" | "webhook" | "wa_link_only";
  phone?: string;
  waLink?: string;
  error?: string;
}

/**
 * Normalize a phone number to international digits (without '+' or leading '00') suitable for WhatsApp API & wa.me.
 * Automatically prefixes Bangladesh local numbers (`01XXXXXXXXX` -> `8801XXXXXXXXX`) and German local numbers (`015...`/`017...` -> `49...`).
 */
export function normalizeWhatsAppPhone(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = String(raw).trim();
  if (!trimmed) return "";

  const hasPlus = trimmed.startsWith("+");
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (!hasPlus) {
    // Bangladesh mobile format: 11 digits starting with 01 (e.g. 017XXXXXXXX)
    if (digits.length === 11 && /^01[3-9]\d{8}$/.test(digits)) {
      digits = `88${digits}`;
    } else if (digits.startsWith("0") && digits.length >= 10) {
      // Default to Germany (+49) for other 0-prefixed local numbers if not BD
      digits = `49${digits.slice(1)}`;
    }
  }

  return digits.length >= 8 ? digits : "";
}

/**
 * Convert HTML email content and subject into a clean, readable WhatsApp plain-text notification.
 */
export function htmlEmailToWhatsAppText(subject: string, htmlBody: string, recipientName?: string): string {
  const cleanHtml = (htmlBody || "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<\/(p|div|h1|h2|h3|h4|tr|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const cleanLabel = String(label).replace(/<[^>]+>/g, "").trim();
      if (!href || href.startsWith("mailto:")) return cleanLabel;
      if (cleanLabel === href) return href;
      return `${cleanLabel} (${href})`;
    })
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();

  const maxBodyLength = 1200;
  const truncatedBody =
    cleanHtml.length > maxBodyLength ? `${cleanHtml.slice(0, maxBodyLength).trim()}…` : cleanHtml;

  const header = subject ? `*${subject.trim()}*\n\n` : "";
  const greeting =
    recipientName && !truncatedBody.toLowerCase().startsWith("dear ") && !truncatedBody.toLowerCase().startsWith("hi ")
      ? `Hello ${recipientName},\n\n`
      : "";

  return `${header}${greeting}${truncatedBody}\n\n— *SCCG Career Lab Germany*`;
}

/**
 * Build a WhatsApp Click-to-Chat link (`https://wa.me/<phone>?text=...`).
 */
export function buildWhatsAppLink(phone: string | undefined | null, message: string): string {
  const cleanPhone = normalizeWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message || "");
  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}

/**
 * Look up a recipient's phone/WhatsApp number by their email address across Firestore and SharePoint.
 */
export async function resolvePhoneByEmail(email?: string): Promise<string> {
  if (!email || !email.includes("@")) return "";
  const normEmail = email.trim().toLowerCase();

  // 1. Check Firestore users collection
  try {
    const { getAdminFirestore } = await import("@/lib/firebase-admin");
    const db = getAdminFirestore();
    const snap = await db.collection("users").where("email", "==", normEmail).limit(1).get();
    if (!snap.empty) {
      const data = snap.docs[0].data();
      const phone = data?.phone || data?.whatsapp || data?.phoneNumber;
      if (phone) return String(phone);
    }
  } catch {
    // Ignore and continue to SharePoint lookup
  }

  // 2. Check SharePoint Candidates, Experts, Customers, Partners
  try {
    const { getCandidates, getExpertByEmail, getCustomerByEmail, getPartnerByEmail } = await import("@/lib/sharepoint");
    const [candidates, expert, customer, partner] = await Promise.all([
      getCandidates().catch(() => []),
      getExpertByEmail(normEmail).catch(() => null),
      getCustomerByEmail(normEmail).catch(() => null),
      getPartnerByEmail(normEmail).catch(() => null),
    ]);

    if (expert?.phone) return expert.phone;
    if (customer?.phone) return customer.phone;
    if (partner?.phone) return partner.phone;

    const matchedCandidate = candidates.find((c) => (c.email || "").trim().toLowerCase() === normEmail);
    if (matchedCandidate?.phone) return matchedCandidate.phone;
  } catch {
    // Non-fatal
  }

  return "";
}

/**
 * Send a WhatsApp notification via configured provider (Meta Cloud API, Twilio, or Webhook)
 * and always return the generated `waLink` for Click-to-Chat fallback.
 */
export async function sendWhatsAppNotification(params: WhatsAppNotificationParams): Promise<WhatsAppSendResult> {
  const rawPhone = params.toPhone || (await resolvePhoneByEmail(params.toEmail));
  const phone = normalizeWhatsAppPhone(rawPhone);

  const message =
    params.textMessage?.trim() ||
    htmlEmailToWhatsAppText(params.subject || "SCCG Notification", params.htmlBody || "", params.toName);

  const waLink = buildWhatsAppLink(phone, message);

  if (!phone) {
    return {
      sent: false,
      provider: "wa_link_only",
      waLink,
      error: "Recipient phone number not found",
    };
  }

  // 1. Meta WhatsApp Business Cloud API
  const metaToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const metaPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (metaToken && metaPhoneId) {
    try {
      const res = await fetch(`https://graph.facebook.com/v20.0/${metaPhoneId}/messages`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${metaToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: phone,
          type: "text",
          text: {
            preview_url: true,
            body: message,
          },
        }),
      });
      if (res.ok) {
        return { sent: true, provider: "meta", phone, waLink };
      }
      const errText = await res.text().catch(() => "");
      console.warn(`[WhatsApp Meta API] Failed (${res.status}):`, errText);
    } catch (err: any) {
      console.warn("[WhatsApp Meta API] Error:", err?.message);
    }
  }

  // 2. Twilio WhatsApp API
  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioFrom = process.env.TWILIO_WHATSAPP_FROM; // e.g. "whatsapp:+14155238886" or "+4915905840718"
  if (twilioSid && twilioToken && twilioFrom) {
    try {
      const fromFormatted = twilioFrom.startsWith("whatsapp:") ? twilioFrom : `whatsapp:+${normalizeWhatsAppPhone(twilioFrom)}`;
      const toFormatted = `whatsapp:+${phone}`;
      const bodyParams = new URLSearchParams({
        From: fromFormatted,
        To: toFormatted,
        Body: message,
      });

      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: bodyParams.toString(),
      });
      if (res.ok) {
        return { sent: true, provider: "twilio", phone, waLink };
      }
      const errText = await res.text().catch(() => "");
      console.warn(`[WhatsApp Twilio API] Failed (${res.status}):`, errText);
    } catch (err: any) {
      console.warn("[WhatsApp Twilio API] Error:", err?.message);
    }
  }

  // 3. Generic / Power Automate / UltraMsg Webhook
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL || process.env.PA_WEBHOOK_WHATSAPP;
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: `+${phone}`,
          phone,
          recipientName: params.toName || "",
          recipientEmail: params.toEmail || "",
          subject: params.subject || "",
          message,
          waLink,
          timestamp: new Date().toISOString(),
        }),
      });
      if (res.ok) {
        return { sent: true, provider: "webhook", phone, waLink };
      }
    } catch (err: any) {
      console.warn("[WhatsApp Webhook] Error:", err?.message);
    }
  }

  return {
    sent: false,
    provider: "wa_link_only",
    phone,
    waLink,
  };
}
