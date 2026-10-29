"use server";

import { getEffectiveSession } from "@/lib/effective-user";
import { revalidatePath } from "next/cache";
import { 
  createWithdrawalRequest, 
  updateExpertPaymentPreferences 
} from "@/lib/withdrawals";
import type { WithdrawalRequest, SessionUser } from "@/types";

export async function savePaymentPreferencesAction(
  methodType: "bank_transfer" | "ewallet", 
  methodDetails: string
) {
  try {
    const session = await getEffectiveSession();
    if (!session?.user) return { success: false, error: "Unauthorized" };

    const user = session.user as SessionUser;
    const roles = (user.roles?.length ? user.roles : [user.role]).map((r) => String(r || "").toLowerCase());
    if (!roles.some((r) => ["expert", "teacher", "admin", "sccg-admin"].includes(r))) {
      return { success: false, error: "Only experts can set payment preferences" };
    }

    await updateExpertPaymentPreferences(user.id, methodType, methodDetails);

    revalidatePath("/expert/payments");
    return { success: true };
  } catch (err: any) {
    console.error("savePaymentPreferencesAction Error:", err);
    return { success: false, error: err.message || "Failed to save preferences" };
  }
}

export async function submitWithdrawalRequestAction(
  amount: number, 
  currency: "BDT" | "EUR", 
  methodType: "bank_transfer" | "ewallet",
  methodDetails: string,
  notes?: string
) {
  try {
    const session = await getEffectiveSession();
    if (!session?.user) return { success: false, error: "Unauthorized" };

    const user = session.user as SessionUser;
    const roles = (user.roles?.length ? user.roles : [user.role]).map((r) => String(r || "").toLowerCase());
    if (!roles.some((r) => ["expert", "teacher", "admin", "sccg-admin"].includes(r))) {
      return { success: false, error: "Only experts can request withdrawals" };
    }

    if (!methodDetails || methodDetails.trim() === "") {
      return { success: false, error: "Please provide payment method details before requesting a withdrawal." };
    }

    const payload: Omit<WithdrawalRequest, "id"> = {
      expertId: user.expertId || user.id,
      expertName: user.name || "Expert",
      amount,
      currency,
      status: "requested",
      paymentMethodType: methodType,
      paymentMethodDetails: methodDetails,
      notes,
      requestedAt: new Date().toISOString()
    };

    const newReq = await createWithdrawalRequest(payload);

    // Send email notification to admin@mysccg.de
    try {
      const { sendEmailViaGraph } = await import("@/lib/email");
      const formattedAmount =
        currency === "BDT"
          ? `৳${Number(amount).toLocaleString("en-US")}`
          : `€${Number(amount).toLocaleString("en-US")}`;
      const methodLabel = methodType === "bank_transfer" ? "Bank Transfer" : "Mobile Wallet (bKash / Nagad)";
      const requestedTime = new Date(newReq.requestedAt).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      const htmlBody = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #0a1628, #1a2a4a); padding: 28px 32px; border-radius: 12px 12px 0 0;">
            <h1 style="color: #ffffff; margin: 0; font-size: 22px;">New Expert Withdrawal Request</h1>
            <p style="color: #94a3b8; margin: 6px 0 0; font-size: 14px;">SCCG Partner Portal — Expert Earnings</p>
          </div>
          <div style="background: #ffffff; padding: 28px 32px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px;">
            <p style="margin-top: 0;">Hello Admin,</p>
            <p>An expert has submitted a new withdrawal request for their completed session honorarium:</p>
            <table style="width: 100%; margin: 20px 0; border-collapse: collapse; font-size: 14px;">
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b; width: 40%;">Request ID</td>
                <td style="padding: 10px 0; font-weight: bold; font-family: monospace;">${newReq.id}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b;">Expert Name</td>
                <td style="padding: 10px 0; font-weight: bold;">${user.name || "Expert"}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b;">Expert Email</td>
                <td style="padding: 10px 0;">${user.email || "—"}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b;">Requested Amount</td>
                <td style="padding: 10px 0; font-weight: bold; color: #059669; font-size: 16px;">${formattedAmount} (${currency})</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b;">Payment Method</td>
                <td style="padding: 10px 0; font-weight: 600;">${methodLabel}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 10px 0; color: #64748b;">Payment Account Details</td>
                <td style="padding: 10px 0; white-space: pre-wrap;">${methodDetails}</td>
              </tr>
              ${
                notes
                  ? `<tr style="border-bottom: 1px solid #f1f5f9;">
                      <td style="padding: 10px 0; color: #64748b;">Additional Notes</td>
                      <td style="padding: 10px 0; white-space: pre-wrap;">${notes}</td>
                    </tr>`
                  : ""
              }
              <tr>
                <td style="padding: 10px 0; color: #64748b;">Requested At</td>
                <td style="padding: 10px 0;">${requestedTime}</td>
              </tr>
            </table>
            <div style="text-align: center; margin: 24px 0;">
              <a href="https://portal.mysccg.de/sccg/expert-payments" style="display: inline-block; background: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 14px;">Review Expert Payments →</a>
            </div>
            <p style="color: #64748b; font-size: 12px; margin-bottom: 0;">— SCCG Partner Portal</p>
          </div>
        </div>
      `;

      await sendEmailViaGraph({
        to: "admin@mysccg.de",
        toName: "SCCG Admin",
        subject: `Withdrawal Request: ${formattedAmount} from ${user.name || user.email || "Expert"}`,
        htmlBody,
      });
    } catch (emailErr: any) {
      console.warn("Non-fatal: failed to send withdrawal request email to admin@mysccg.de:", emailErr?.message);
    }

    revalidatePath("/expert/payments");
    revalidatePath("/sccg/expert-payments");
    return { success: true, request: newReq };
  } catch (err: any) {
    console.error("submitWithdrawalRequestAction Error:", err);
    return { success: false, error: err.message || "Failed to submit withdrawal request" };
  }
}
