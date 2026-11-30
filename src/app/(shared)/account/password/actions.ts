"use server";

import * as admin from "firebase-admin";
import { compare, hash } from "bcryptjs";
import { auth } from "@/auth";
import { getAdminApp } from "@/lib/firebase-admin";
import { getImpersonationSession } from "@/lib/impersonation";
import { getPartnerByEmail, updatePartner } from "@/lib/sharepoint";
import { logActivity } from "@/lib/activity-log";
import { checkNewPassword } from "@/lib/password-policy";
import type { SessionUser } from "@/types";

type Result = { success: true; message: string } | { success: false; error: string };

/** Verifies an email/password pair against Firebase Auth without creating a browser session. */
async function verifyFirebasePassword(email: string, password: string): Promise<"ok" | "invalid" | "rate_limited" | "unavailable"> {
  const apiKey = (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "").replace(/^"|"$/g, "").trim();
  if (!apiKey) return "unavailable";
  try {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
      cache: "no-store",
    });
    if (res.ok) return "ok";
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    return String(body.error?.message || "").startsWith("TOO_MANY_ATTEMPTS") ? "rate_limited" : "invalid";
  } catch {
    return "unavailable";
  }
}

async function verifyLegacyHash(password: string, storedHash?: string): Promise<boolean> {
  const h = (storedHash || "").trim();
  if (!h) return false;
  if (h === password) return true;
  return compare(password, h).catch(() => false);
}

/** Lets the signed-in user change their own password after confirming the current one. */
export async function changeMyPasswordAction(input: { currentPassword: string; newPassword: string }): Promise<Result> {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;
  const email = (user?.email || "").trim().toLowerCase();
  if (!email) return { success: false, error: "Please sign in again." };
  if (await getImpersonationSession()) {
    return { success: false, error: "Passwords can't be changed while viewing as another user." };
  }

  const currentPassword = input.currentPassword || "";
  const newPassword = input.newPassword || "";
  if (!currentPassword) return { success: false, error: "Please enter your current password." };
  const policyError = checkNewPassword(newPassword, currentPassword);
  if (policyError) return { success: false, error: policyError };

  const app = getAdminApp();
  const firebaseUser = app ? await admin.auth(app).getUserByEmail(email).catch(() => null) : null;
  const legacy = await getPartnerByEmail(email).catch(() => null);
  const legacyHash = legacy && !Array.isArray(legacy) ? legacy.passwordHash : "";

  if (firebaseUser && !firebaseUser.providerData.some((p) => p.providerId === "password") && !legacyHash) {
    return {
      success: false,
      error: "Your account signs in with Google, so there's no portal password to change.",
    };
  }

  const firebaseCheck = firebaseUser ? await verifyFirebasePassword(email, currentPassword) : "invalid";
  if (firebaseCheck === "rate_limited") {
    return { success: false, error: "Too many attempts. Please wait a few minutes and try again." };
  }
  const legacyOk = await verifyLegacyHash(currentPassword, legacyHash);
  if (firebaseCheck !== "ok" && !legacyOk) {
    return { success: false, error: "Your current password is incorrect." };
  }

  let updated = false;
  if (firebaseUser && app) {
    try {
      await admin.auth(app).updateUser(firebaseUser.uid, { password: newPassword });
      updated = true;
    } catch {
      return { success: false, error: "Could not update your password right now. Please try again." };
    }
  }
  if (legacy && !Array.isArray(legacy) && legacyHash) {
    try {
      await updatePartner(legacy.id, { passwordHash: await hash(newPassword, 10) });
      updated = true;
    } catch {
      if (!updated) return { success: false, error: "Could not update your password right now. Please try again." };
    }
  }
  if (!updated) return { success: false, error: "No password login was found for your account." };

  await logActivity({
    actorEmail: email,
    actorId: user?.id,
    actorName: user?.name || undefined,
    actorRole: user?.role,
    action: "user_update",
    description: `${user?.name || email} changed their own password`,
    targetEmail: email,
  });

  return { success: true, message: "Your password has been changed. Use the new password next time you sign in." };
}
