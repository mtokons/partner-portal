"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/admin-guard";
import { logActivity } from "@/lib/activity-log";
import { setPartnerReferralAllocation } from "@/lib/referral-system";
import {
  updatePartner,
  updatePartnerStatus,
  updatePartnerTierAndMargin,
  getPartnerById,
  deletePartner,
  deleteUser,
  createPartner,
} from "@/lib/sharepoint";
import type { PartnerMargin, PartnerType, TierStatus } from "@/types";

const TIERS: TierStatus[] = ["Silver", "Gold", "Diamond", "Platinum"];
const MARGINS: PartnerMargin[] = [8, 15, 20, 25];

export async function updatePartnerSettingsAction(input: {
  partnerId: string;
  partnerType: PartnerType;
  tierStatus: TierStatus;
  marginPercentage: PartnerMargin;
  status: "active" | "suspended";
  /** null = default 20% */
  referralAllocationPct: number | null;
}): Promise<{ success: true; referralAllocationPct: number } | { success: false; error: string }> {
  try {
    const actor = await assertAdmin();
    if (!TIERS.includes(input.tierStatus)) return { success: false, error: "Invalid tier." };
    if (!MARGINS.includes(Number(input.marginPercentage) as PartnerMargin)) {
      return { success: false, error: "Commission must be 8%, 15%, 20% or 25%." };
    }
    if (input.partnerType !== "individual" && input.partnerType !== "institutional") {
      return { success: false, error: "Invalid partner category." };
    }
    const referral = input.referralAllocationPct;
    if (referral !== null && (Number.isNaN(referral) || referral < 0 || referral > 100)) {
      return { success: false, error: "Referral allocation must be between 0 and 100%." };
    }

    const before = await getPartnerById(input.partnerId);
    if (!before || Array.isArray(before) || !before.email) return { success: false, error: "Partner not found." };

    await updatePartner(input.partnerId, { partnerType: input.partnerType });
    await updatePartnerTierAndMargin(input.partnerId, input.tierStatus, Number(input.marginPercentage) as PartnerMargin);
    if (before.status !== input.status) await updatePartnerStatus(input.partnerId, input.status);
    const referralAllocationPct = await setPartnerReferralAllocation({
      email: before.email,
      name: before.name,
      allocationPct: referral,
    });

    await logActivity({
      actorEmail: actor.email || "admin",
      actorId: actor.id,
      actorName: actor.name || undefined,
      actorRole: actor.role,
      action: "user_update",
      description:
        `Updated partner ${before.name || before.email}: category ${input.partnerType}, tier ${input.tierStatus}, ` +
        `commission ${input.marginPercentage}%, referral allocation ${referralAllocationPct}%, status ${input.status}`,
      targetId: input.partnerId,
      targetEmail: before.email,
      targetName: before.name,
      console: "admin",
    });

    revalidatePath("/admin/partners");
    revalidatePath("/sccg/referrals");
    return { success: true, referralAllocationPct };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to update partner." };
  }
}

export async function archiveOrDeletePartnerAction(input: {
  partnerId: string;
  mode: "old" | "delete";
}): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const actor = await assertAdmin();
    const before = await getPartnerById(input.partnerId);
    if (!before || Array.isArray(before)) {
      return { success: false, error: "Partner not found." };
    }

    if (input.mode === "old") {
      await updatePartnerStatus(input.partnerId, "suspended");
      if (before.email) {
        await deleteUser(before.email).catch(() => {});
      }
      await logActivity({
        actorEmail: actor.email || "admin",
        actorId: actor.id,
        actorName: actor.name || undefined,
        actorRole: actor.role,
        action: "user_update",
        description: `Moved partner ${before.name || before.email} to Old/Archived status and disabled portal access`,
        targetId: input.partnerId,
        targetEmail: before.email,
        targetName: before.name,
        console: "admin",
      });
    } else {
      await deletePartner(input.partnerId);
      if (before.email) {
        await deleteUser(before.email).catch(() => {});
      }
      await logActivity({
        actorEmail: actor.email || "admin",
        actorId: actor.id,
        actorName: actor.name || undefined,
        actorRole: actor.role,
        action: "user_delete",
        description: `Deleted partner ${before.name || before.email} and removed associated user access`,
        targetId: input.partnerId,
        targetEmail: before.email,
        targetName: before.name,
        console: "admin",
      });
    }

    revalidatePath("/admin/partners");
    revalidatePath("/sccg/referrals");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to process partner.",
    };
  }
}

export async function createPartnerOnboardingAction(input: {
  name: string;
  email: string;
  company: string;
  phone: string;
  country: string;
  partnerType: PartnerType;
  tierStatus: TierStatus;
  marginPercentage: PartnerMargin;
}): Promise<{ success: true; partnerId: string } | { success: false; error: string }> {
  try {
    const actor = await assertAdmin();
    const email = input.email.trim().toLowerCase();
    if (!input.name.trim() || !email) {
      return { success: false, error: "Partner name and email are required." };
    }

    const created = await createPartner({
      name: input.name.trim(),
      email,
      company: input.company.trim(),
      phone: input.phone.trim(),
      partnerType: input.partnerType,
      tierStatus: input.tierStatus,
      marginPercentage: input.marginPercentage,
      status: "active",
      role: "partner",
    });

    await logActivity({
      actorEmail: actor.email || "admin",
      actorId: actor.id,
      actorName: actor.name || undefined,
      actorRole: actor.role,
      action: "user_create",
      description: `Onboarded new partner ${created.name} (${email}) — ${input.tierStatus} (${input.marginPercentage}%)`,
      targetId: created.id,
      targetEmail: email,
      targetName: created.name,
      console: "admin",
    });

    revalidatePath("/admin/partners");
    return { success: true, partnerId: created.id };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to onboard partner.",
    };
  }
}
