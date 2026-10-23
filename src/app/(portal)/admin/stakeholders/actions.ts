"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/admin-guard";
import { getStakeholders, updateStakeholder, deleteStakeholder } from "@/lib/job-fair-stakeholders";
import type { JobFairStakeholder, StakeholderSegment } from "@/types";

export async function fetchStakeholdersAction(
  segment?: StakeholderSegment
): Promise<{ success: boolean; data?: JobFairStakeholder[]; error?: string }> {
  try {
    await assertAdmin();
    const data = await getStakeholders(segment ? { segment } : undefined);
    return { success: true, data };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to load stakeholders" };
  }
}

export async function updateStakeholderAction(
  id: string,
  patch: Partial<Pick<JobFairStakeholder,
    "companyName" | "contactPersonName" | "contactEmail" | "contactPhone" | "designation" |
    "address" | "city" | "website" | "eventName" | "eventDate" | "segment" | "sectors" | "status" | "notes"
  >>
): Promise<{ success: boolean; error?: string }> {
  try {
    await assertAdmin();
    await updateStakeholder(id, patch);
    revalidatePath("/admin/job-partners");
    revalidatePath("/admin/ausbildung-partners");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Update failed" };
  }
}

export async function deleteStakeholderAction(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    await assertAdmin();
    await deleteStakeholder(id);
    revalidatePath("/admin/job-partners");
    revalidatePath("/admin/ausbildung-partners");
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Delete failed" };
  }
}
