"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/admin-guard";
import { extractStakeholderFromImage, type StakeholderExtraction } from "@/lib/job-fair-ocr";
import { createStakeholder } from "@/lib/job-fair-stakeholders";
import { uploadDriveFile, sanitizeDrivePath } from "@/lib/graph";
import type { StakeholderSegment } from "@/types";

export async function extractStakeholderAction(
  formData: FormData
): Promise<{ success: boolean; data?: StakeholderExtraction; error?: string }> {
  try {
    await assertAdmin();
    const file = formData.get("image") as File | null;
    if (!file || file.size === 0) return { success: false, error: "No image provided" };
    const buf = Buffer.from(await file.arrayBuffer());
    const data = await extractStakeholderFromImage(buf.toString("base64"), file.type || "image/jpeg");
    return { success: true, data };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Extraction failed" };
  }
}

export async function saveStakeholderAction(
  formData: FormData
): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    const user = await assertAdmin();
    const companyName = String(formData.get("companyName") || "").trim();
    const contactPersonName = String(formData.get("contactPersonName") || "").trim();
    const contactEmail = String(formData.get("contactEmail") || "").trim();
    const contactPhone = String(formData.get("contactPhone") || "").trim();
    if (!companyName || !contactPersonName || !contactEmail) {
      return { success: false, error: "Company name, contact person, and email are required." };
    }

    const segment = (String(formData.get("segment") || "job")) as StakeholderSegment;
    let sectors: string[] = [];
    try { sectors = JSON.parse(String(formData.get("sectorsJson") || "[]")); } catch { sectors = []; }

    let sourcePhotoPath: string | undefined;
    const file = formData.get("image") as File | null;
    if (file && file.size > 0) {
      const buf = Buffer.from(await file.arrayBuffer());
      const eventSlug = String(formData.get("eventName") || "job-fair")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "job-fair";
      const safeCompany = companyName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60) || "company";
      const path = sanitizeDrivePath(`JobFairStakeholders/${eventSlug}/${Date.now()}-${safeCompany}.jpg`);
      await uploadDriveFile(path, buf, file.type || "image/jpeg");
      sourcePhotoPath = path;
    }

    const created = await createStakeholder({
      segment,
      sectors,
      companyName,
      contactPersonName,
      contactEmail,
      contactPhone,
      designation: String(formData.get("designation") || "") || undefined,
      address: String(formData.get("address") || "") || undefined,
      city: String(formData.get("city") || "") || undefined,
      website: String(formData.get("website") || "") || undefined,
      eventName: String(formData.get("eventName") || "") || undefined,
      eventDate: String(formData.get("eventDate") || "") || undefined,
      sourcePhotoPath,
      rawOcrText: String(formData.get("rawOcrText") || "") || undefined,
      notes: String(formData.get("notes") || "") || undefined,
      createdBy: user.email || user.name || "admin",
    });

    revalidatePath("/admin/job-partners");
    revalidatePath("/admin/ausbildung-partners");
    return { success: true, id: created.id };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Save failed" };
  }
}
