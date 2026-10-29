import { NextResponse } from "next/server";
import { getGiftCardById, getGiftCardByNumber } from "@/lib/sharepoint";
import { generateGiftCardPdf } from "@/lib/pdf";
import { requireSessionUser } from "@/lib/api-auth";

export async function GET(request: Request) {
  const user = await requireSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const cardNumber = searchParams.get("cardNumber");
  const pinParam = searchParams.get("pin");

  if (!id && !cardNumber) {
    return NextResponse.json({ error: "Missing gift card id or cardNumber" }, { status: 400 });
  }

  const card = id
    ? await getGiftCardById(id)
    : cardNumber
    ? await getGiftCardByNumber(cardNumber)
    : null;

  if (!card) {
    return NextResponse.json({ error: "Gift card not found" }, { status: 404 });
  }

  // Authorization check: Admin/Finance/SCCG staff or the card recipient
  const roles = ((user as { roles?: string[] }).roles || [user.role || ""]).map((r) => r.toLowerCase());
  const isAdminOrStaff =
    roles.includes("admin") ||
    roles.includes("superadmin") ||
    roles.includes("finance") ||
    roles.includes("sccg-admin") ||
    roles.includes("sccg-staff") ||
    roles.includes("sccg");

  const userEmail = (user.email || "").trim().toLowerCase();
  const cardEmail = (card.issuedToEmail || card.clientEmail || "").trim().toLowerCase();
  const isOwner =
    card.issuedToUserId === user.id ||
    card.clientId === user.id ||
    (userEmail && cardEmail === userEmail);

  if (!isAdminOrStaff && !isOwner) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const displayPin = pinParam || card.qrCodeData || "****";

  let pdfBytes: Uint8Array;
  try {
    pdfBytes = generateGiftCardPdf({
      sccgId: card.sccgId || `GC-${card.id}`,
      cardNumber: card.cardNumber,
      pin: displayPin,
      recipientName: card.issuedToName || card.clientName || "Valued Participant",
      recipientEmail: card.issuedToEmail || card.clientEmail,
      amount: card.initialBalance || card.balance || 25,
      currency: card.currency || "EUR",
      tier: card.tier || "standard",
      issuedAt: card.issuedAt || card.activatedAt || new Date().toISOString(),
      expiresAt: card.expiresAt,
      notes: card.notes,
      issuedBy: card.issuedBy || "SCCG Career Lab",
    });
  } catch (err) {
    console.error("gift-card-pdf generation failed:", err);
    return NextResponse.json({ error: "PDF generation failed" }, { status: 500 });
  }

  const safeName = (card.issuedToName || card.cardNumber || "GiftCard")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 32);
  const filename = `SCCG-GiftCard-${safeName}-${card.cardNumber}.pdf`;

  return new NextResponse(Buffer.from(pdfBytes as unknown as ArrayBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
