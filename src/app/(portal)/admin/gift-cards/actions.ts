"use server";

import { getEffectiveSession } from "@/lib/effective-user";
import {
  getGiftCards,
  getGiftCardById,
  createGiftCard,
  updateGiftCard,
  createGiftCardTransaction,
  generateGiftCardNumber,
  getCustomerByEmail,
  getPartnerByEmail,
} from "@/lib/sharepoint";
import { generateGiftCardPinWithHash, hashPin } from "@/lib/pin";
import { generateGiftCardPdf } from "@/lib/pdf";
import { sendEmailViaGraph } from "@/lib/email";
import { revalidatePath } from "next/cache";
import type { SccgCard, SccgCardDesign, SccgCardStatus } from "@/types";

async function requireAdminSession() {
  const session = await getEffectiveSession();
  if (!session?.user) throw new Error("Unauthorized");
  const role = (session.user.role || "").toLowerCase();
  const roles = ((session.user as { roles?: string[] }).roles || [role]).map((r) => r.toLowerCase());
  const isAllowed =
    roles.includes("admin") ||
    roles.includes("superadmin") ||
    roles.includes("finance") ||
    roles.includes("sccg-admin") ||
    roles.includes("sccg-staff") ||
    roles.includes("sccg");
  if (!isAllowed) throw new Error("Forbidden: Admin access required");
  return session.user;
}

export async function fetchAllGiftCardsAdminAction(): Promise<SccgCard[]> {
  await requireAdminSession();
  return await getGiftCards();
}

export interface IssueGiftCardInput {
  recipientName: string;
  recipientEmail?: string;
  amount: number;
  currency?: "EUR" | "BDT";
  tier?: "standard" | "premium" | "platinum";
  designTemplate?: SccgCardDesign;
  notes?: string;
  validityDays?: number;
  customPin?: string;
  sendEmail?: boolean;
}

export async function issueGiftCardAdminAction(input: IssueGiftCardInput) {
  const adminUser = await requireAdminSession();

  const recipientName = (input.recipientName || "").trim();
  if (!recipientName) throw new Error("Recipient name is required.");

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Gift card amount must be greater than 0.");
  }

  const recipientEmail = (input.recipientEmail || "").trim().toLowerCase();
  const now = new Date().toISOString();
  const validityDays = input.validityDays && input.validityDays > 0 ? input.validityDays : 730;
  const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000).toISOString();

  // Resolve existing user ID if the recipient already has an account
  let issuedToUserId = "open";
  if (recipientEmail) {
    try {
      const [cust, part] = await Promise.all([
        getCustomerByEmail(recipientEmail).catch(() => null),
        getPartnerByEmail(recipientEmail).catch(() => null),
      ]);
      issuedToUserId = cust?.id || part?.id || "open";
    } catch {
      issuedToUserId = "open";
    }
  }

  const cardNumber = generateGiftCardNumber();
  const sccgId = `GC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

  let plainPin = "";
  let pinHash = "";
  if (input.customPin && /^\d{4,6}$/.test(input.customPin.trim())) {
    plainPin = input.customPin.trim();
    pinHash = hashPin(plainPin);
  } else {
    const generated = generateGiftCardPinWithHash(4);
    plainPin = generated.plain;
    pinHash = generated.hash;
  }

  const created = await createGiftCard({
    sccgId,
    cardNumber,
    pinHash,
    plainPin,
    qrCodeData: plainPin,
    pinAttempts: 0,
    clientId: issuedToUserId,
    clientName: recipientName,
    clientEmail: recipientEmail,
    issuedToUserId,
    issuedToName: recipientName,
    issuedToEmail: recipientEmail,
    issuedByUserId: adminUser.id || "admin",
    issuedBy: adminUser.name || "SCCG Admin",
    initialBalance: amount,
    currentBalance: amount,
    balance: amount,
    currency: input.currency || "EUR",
    tier: input.tier || "premium",
    status: "active",
    designTemplate: input.designTemplate || "premium",
    notes: input.notes || "SCCG Quiz Winner Gift Card Award",
    activatedAt: now,
    issuedAt: now,
    expiresAt,
    createdAt: now,
  });

  // Record initial issuance ledger transaction
  try {
    await createGiftCardTransaction({
      sccgCardId: created.id,
      giftCardId: created.id,
      transactionType: "activation",
      type: "activation",
      amount,
      runningBalance: amount,
      balanceAfter: amount,
      description: `Issued €${amount} Gift Card to ${recipientName}${input.notes ? ` (${input.notes})` : ""}`,
      createdAt: now,
      createdBy: adminUser.name || adminUser.id || "admin",
    });
  } catch (txErr) {
    console.warn("Could not log initial gift card transaction:", txErr);
  }

  // Optionally email the recipient with the PDF attached
  let emailSent = false;
  let emailError: string | undefined;
  if (input.sendEmail && recipientEmail) {
    try {
      await sendGiftCardEmailInternal(created, plainPin);
      emailSent = true;
    } catch (err) {
      emailError = err instanceof Error ? err.message : "Failed to send email";
      console.warn("Failed sending gift card email:", emailError);
    }
  }

  revalidatePath("/admin/gift-cards");
  revalidatePath("/admin/sccg-cards");
  revalidatePath("/wallets");

  return {
    success: true,
    card: {
      ...created,
      qrCodeData: plainPin,
    },
    plainPin,
    emailSent,
    emailError,
  };
}

export async function issueBatchQuizGiftCardsAction(
  participants: Array<{ name: string; email?: string }>,
  amount: number = 25,
  occasionNote: string = "SCCG Quiz Award — €25 Gift Card",
  sendEmail: boolean = true
) {
  await requireAdminSession();

  const validParticipants = participants.filter((p) => (p.name || "").trim().length > 0);
  if (validParticipants.length === 0) {
    throw new Error("Please enter at least one participant name.");
  }

  const results = [];
  for (const p of validParticipants) {
    const res = await issueGiftCardAdminAction({
      recipientName: p.name.trim(),
      recipientEmail: p.email?.trim() || undefined,
      amount,
      currency: "EUR",
      tier: "premium",
      designTemplate: "premium",
      notes: occasionNote,
      validityDays: 730,
      sendEmail: Boolean(sendEmail && p.email?.trim()),
    });
    results.push(res);
  }

  return {
    success: true,
    issuedCount: results.length,
    results,
  };
}

export async function sendGiftCardEmailAdminAction(cardId: string, overrideEmail?: string) {
  await requireAdminSession();
  const card = await getGiftCardById(cardId);
  if (!card) throw new Error("Gift card not found.");

  const targetEmail = (overrideEmail || card.issuedToEmail || card.clientEmail || "").trim();
  if (!targetEmail) {
    throw new Error("No recipient email address is set for this card. Please provide an email address.");
  }

  // Update card email if overridden
  if (overrideEmail && overrideEmail.trim() !== card.issuedToEmail) {
    await updateGiftCard(card.id, {
      issuedToEmail: overrideEmail.trim(),
    });
    card.issuedToEmail = overrideEmail.trim();
  }

  const plainPin = card.qrCodeData || "****";
  await sendGiftCardEmailInternal(card, plainPin);

  return { success: true, sentTo: targetEmail };
}

export async function updateGiftCardStatusAdminAction(cardId: string, status: SccgCardStatus) {
  await requireAdminSession();
  await updateGiftCard(cardId, { status });
  revalidatePath("/admin/gift-cards");
  revalidatePath("/admin/sccg-cards");
  return { success: true };
}

export async function resetGiftCardPinAdminAction(cardId: string) {
  await requireAdminSession();
  const { plain, hash } = generateGiftCardPinWithHash(4);
  await updateGiftCard(cardId, {
    pinHash: hash,
    pinAttempts: 0,
    status: "active",
  });
  revalidatePath("/admin/gift-cards");
  return { success: true, newPin: plain };
}

async function sendGiftCardEmailInternal(card: SccgCard, plainPin: string) {
  const recipientEmail = (card.issuedToEmail || card.clientEmail || "").trim();
  if (!recipientEmail) throw new Error("Recipient email is missing");

  const recipientName = card.issuedToName || card.clientName || "Valued Participant";
  const amount = card.initialBalance || card.balance || 25;
  const currency = card.currency || "EUR";
  const expiryStr = card.expiresAt
    ? new Date(card.expiresAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    : "2 Years";

  const pdfBytes = generateGiftCardPdf({
    sccgId: card.sccgId || `GC-${card.id}`,
    cardNumber: card.cardNumber,
    pin: plainPin,
    recipientName,
    recipientEmail,
    amount,
    currency,
    tier: card.tier || "premium",
    issuedAt: card.issuedAt || new Date().toISOString(),
    expiresAt: card.expiresAt,
    notes: card.notes || "SCCG Gift Card Award",
    issuedBy: card.issuedBy || "SCCG Career Lab Germany",
  });

  const pdfBase64 = Buffer.from(pdfBytes as unknown as ArrayBuffer).toString("base64");
  const safeName = recipientName.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 25);

  const htmlBody = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #f8fafc; padding: 24px; border-radius: 16px; border: 1px solid #e2e8f0;">
      <div style="background: linear-gradient(135deg, #0F4C81 0%, #16213e 100%); color: #ffffff; padding: 28px 24px; border-radius: 14px; text-align: center;">
        <p style="margin: 0 0 6px 0; font-size: 11px; font-weight: 800; letter-spacing: 2px; text-transform: uppercase; color: #93c5fd;">
          SCCG Career Lab Germany
        </p>
        <h1 style="margin: 0; font-size: 24px; font-weight: 900;">
          🎉 Congratulations, ${recipientName}!
        </h1>
        <p style="margin: 8px 0 0 0; font-size: 14px; color: #e2e8f0;">
          You have been awarded an official <strong>€${amount} EUR SCCG Gift Card</strong>!
        </p>
      </div>

      <div style="background: #ffffff; padding: 24px; border-radius: 14px; margin-top: 16px; border: 1px solid #e2e8f0;">
        ${card.notes ? `<p style="margin: 0 0 16px 0; padding: 10px 14px; background: #f0f9ff; border-left: 4px solid #0284c7; color: #0369a1; font-size: 13px; font-weight: 600; border-radius: 6px;">Award Note: ${card.notes}</p>` : ""}

        <p style="margin: 0 0 14px 0; font-size: 13px; color: #334155; line-height: 1.6;">
          Your official digital SCCG Gift Card is ready to use on any course, language program, or career service package in the SCCG Marketplace. We have also attached your printable <strong>Gift Card Certificate PDF</strong> to this email.
        </p>

        <!-- Visual Digital Card Box -->
        <div style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); color: #ffffff; padding: 22px; border-radius: 16px; margin: 18px 0; box-shadow: 0 10px 25px rgba(15, 52, 96, 0.25);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
            <span style="font-size: 11px; font-weight: 800; letter-spacing: 1.5px; color: #34d399;">● SCCG VERIFIED GIFT CARD</span>
            <span style="font-size: 22px; font-weight: 900; color: #34d399;">€${amount} EUR</span>
          </div>
          <p style="margin: 0 0 4px 0; font-size: 10px; text-transform: uppercase; letter-spacing: 1.5px; color: #94a3b8;">Gift Card Number</p>
          <p style="margin: 0 0 16px 0; font-family: 'Courier New', monospace; font-size: 20px; font-weight: 800; letter-spacing: 2px; color: #ffffff;">
            ${card.cardNumber}
          </p>
          <table style="width: 100%; border-collapse: collapse; font-size: 12px; color: #cbd5e1;">
            <tr>
              <td>
                <span style="font-size: 9px; text-transform: uppercase; color: #94a3b8; display: block;">Cardholder</span>
                <strong style="color: #ffffff;">${recipientName.toUpperCase()}</strong>
              </td>
              <td>
                <span style="font-size: 9px; text-transform: uppercase; color: #94a3b8; display: block;">Security PIN</span>
                <strong style="font-family: monospace; font-size: 15px; color: #fde047;">${plainPin}</strong>
              </td>
              <td style="text-align: right;">
                <span style="font-size: 9px; text-transform: uppercase; color: #94a3b8; display: block;">Valid Until</span>
                <strong style="color: #ffffff;">${expiryStr}</strong>
              </td>
            </tr>
          </table>
        </div>

        <h3 style="margin: 20px 0 10px 0; font-size: 14px; font-weight: 800; color: #0F4C81;">
          How to Use Your Gift Card When Buying a Product:
        </h3>
        <ol style="margin: 0; padding-left: 18px; font-size: 12.5px; color: #475569; line-height: 1.7;">
          <li>Visit the <strong><a href="https://portal.mysccg.de/marketplace" style="color: #0F4C81;">SCCG Marketplace</a></strong> and add any course or service package to your cart.</li>
          <li>On the <strong>Checkout</strong> page, open the <strong>"Apply SCCG Gift Card / Voucher"</strong> section.</li>
          <li>Enter your Card Number (<code>${card.cardNumber}</code>) and Security PIN (<code>${plainPin}</code>) to immediately deduct <strong>€${amount} EUR</strong> from your order!</li>
          <li>Alternatively, sign in to your portal account and redeem the card in <strong>SCCG Wallet &amp; Identity</strong>.</li>
        </ol>

        <div style="margin-top: 22px; text-align: center;">
          <a href="https://portal.mysccg.de/marketplace" style="display: inline-block; background: #0F4C81; color: #ffffff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 12px 28px; border-radius: 10px;">
            Browse SCCG Marketplace &rarr;
          </a>
        </div>
      </div>

      <p style="margin: 16px 0 0 0; text-align: center; font-size: 11px; color: #94a3b8;">
        SCCG Career Lab UG (haftungsbeschränkt) &middot; Germany &middot; service@mysccg.de
      </p>
    </div>
  `;

  await sendEmailViaGraph({
    to: recipientEmail,
    toName: recipientName,
    subject: `🎁 Your €${amount} EUR SCCG Gift Card (${card.cardNumber})`,
    htmlBody,
    attachments: [
      {
        name: `SCCG-GiftCard-${safeName}-${card.cardNumber}.pdf`,
        contentType: "application/pdf",
        contentBase64: pdfBase64,
      },
    ],
  });
}
