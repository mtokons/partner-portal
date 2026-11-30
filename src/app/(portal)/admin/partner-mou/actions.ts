"use server";

import { requireAdmin } from "@/lib/admin-guard";
import {
  createMou,
  updateMouContent,
  signAsSccg,
  markMouSent,
  recallMouToDraft,
  voidMou,
  deleteMouDraft,
  listMous,
  getMouById,
  toView,
} from "@/lib/mou/store";
import {
  sendMouForReviewEmail,
  sendMouExecutedEmails,
} from "@/lib/mou/notify";
import { buildMouSections } from "@/lib/mou/templates";
import type { MouFormData, MouSignatureInput, PartnerMouView } from "@/lib/mou/types";
import { headers } from "next/headers";
import { auth } from "@/auth";

async function getAdminIdentity() {
  const session = await auth();
  return session?.user?.email || "admin";
}

export async function listAllMous(): Promise<PartnerMouView[]> {
  await requireAdmin();
  const mous = await listMous();
  return mous.map(toView);
}

export async function getMouView(id: string): Promise<PartnerMouView | null> {
  await requireAdmin();
  const mou = await getMouById(id);
  return mou ? toView(mou) : null;
}

export async function createMouAction(
  data: MouFormData
): Promise<{ id: string; error?: string }> {
  await requireAdmin();
  try {
    const admin = await getAdminIdentity();
    const mou = await createMou(data, admin);
    return { id: mou.id };
  } catch (err) {
    return { id: "", error: (err as Error).message };
  }
}

export async function updateMouAction(
  id: string,
  data: MouFormData
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();
  try {
    const admin = await getAdminIdentity();
    await updateMouContent(id, data, admin);
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function signMouAsSccgAction(
  id: string,
  sig: MouSignatureInput,
  expectedHash: string
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();
  try {
    const admin = await getAdminIdentity();
    const h = await headers();
    const mou = await signAsSccg(id, sig, {
      by: admin,
      email: admin,
      expectedHash,
      ip: h.get("x-forwarded-for") || undefined,
      userAgent: h.get("user-agent") || undefined,
    });
    if (mou.status === "executed") {
      await sendMouExecutedEmails(mou);
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function sendMouToPartnerAction(
  id: string,
  message?: string
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();
  try {
    const admin = await getAdminIdentity();
    const mou = await markMouSent(id, admin);
    await sendMouForReviewEmail(mou, message);
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function recallMouAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();
  try {
    const admin = await getAdminIdentity();
    await recallMouToDraft(id, admin);
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function voidMouAction(
  id: string,
  reason: string
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();
  try {
    const admin = await getAdminIdentity();
    await voidMou(id, admin, reason);
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function deleteMouAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  await requireAdmin();
  try {
    await deleteMouDraft(id);
    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function previewMouSections(data: MouFormData) {
  await requireAdmin();
  return buildMouSections(data);
}
