"use server";

import { revalidatePath } from "next/cache";
import { getEffectiveSession } from "@/lib/effective-user";
import { sendEmailViaGraph } from "@/lib/email";
import type { SessionUser } from "@/types";
import {
  generateSessionFeedbackPdf,
  getAuthorizedFeedbackSession,
  resolveSessionCandidate,
  sessionFeedbackFileName,
} from "@/lib/session-feedback";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function sendSessionFeedbackEmailAction(
  sessionId: string
): Promise<{ success: boolean; error?: string; sentTo?: string }> {
  try {
    const authSession = await getEffectiveSession();
    if (!authSession?.user) return { success: false, error: "Unauthorized" };
    const user = authSession.user as SessionUser;

    const session = await getAuthorizedFeedbackSession(user, sessionId);
    if (!session) return { success: false, error: "Not authorized for this session" };
    if (!session.expertNotes?.trim()) return { success: false, error: "Please save expert feedback before sending." };

    const candidate = await resolveSessionCandidate(session);
    if (!candidate?.email || !candidate.email.includes("@")) {
      return { success: false, error: "Candidate email address not found." };
    }

    const pdf = generateSessionFeedbackPdf(session, candidate);
    const title = session.sessionTitle || `Session ${session.sessionNumber}`;

    await sendEmailViaGraph({
      to: candidate.email,
      toName: candidate.fullName,
      toPhone: candidate.phone,
      subject: `Your Expert Session Feedback — ${title}`,
      htmlBody: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #0a1628, #1a2a4a); padding: 28px; border-radius: 12px 12px 0 0;">
            <h1 style="color: #ffffff; margin: 0; font-size: 22px;">Expert Session Feedback</h1>
            <p style="color: #94a3b8; margin: 8px 0 0;">${esc(title)} · Session ${session.sessionNumber} of ${session.totalSessions}</p>
          </div>
          <div style="background: #ffffff; padding: 28px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 12px 12px;">
            <p>Dear <strong>${esc(candidate.fullName || "Candidate")}</strong>,</p>
            <p>Thank you for attending your session with <strong>${esc(session.expertName || "your SCCG expert")}</strong>.
            Please find your expert feedback attached as a PDF.</p>
            <p style="color: #64748b; font-size: 13px;">Best regards,<br/>SCCG Career Lab Germany</p>
          </div>
        </div>`,
      attachments: [
        {
          name: sessionFeedbackFileName(session),
          contentType: "application/pdf",
          contentBase64: Buffer.from(pdf).toString("base64"),
        },
      ],
    });

    try {
      const { writeAuditLog } = await import("@/lib/audit-log");
      await writeAuditLog({
        action: "session.feedback.emailed",
        actorId: user.id,
        actorEmail: user.email,
        targetId: session.id,
        targetType: "session",
        metadata: { to: candidate.email, candidateId: candidate.id },
      });
    } catch {
      // audit log is best-effort
    }

    revalidatePath("/expert/sessions");
    revalidatePath("/sccg/sessions");
    return { success: true, sentTo: candidate.email };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to send feedback email" };
  }
}
