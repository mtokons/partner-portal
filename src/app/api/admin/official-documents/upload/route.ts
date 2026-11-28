import { NextRequest, NextResponse } from "next/server";
import { assertAdmin } from "@/lib/admin-guard";
import { writeAuditLog } from "@/lib/audit-log";
import { ensureDriveFolder, listDriveChildren, uploadDriveFile } from "@/lib/graph";
import {
  cleanDocumentLabel,
  cleanLibraryFolderName,
  cleanOriginalDocumentName,
  getOfficialDocumentFolderPath,
  getOfficialDocumentWings,
  isPartnerSignedDocumentsWing,
  makeOfficialDocumentName,
} from "@/lib/official-documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "rtf", "odt", "ods", "odp", "png", "jpg", "jpeg",
]);

export async function POST(request: NextRequest) {
  let user;
  try {
    user = await assertAdmin();
  } catch {
    return NextResponse.json({ error: "Administrator access is required." }, { status: 403 });
  }

  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "Files must be 25 MB or smaller." }, { status: 413 });
    }

    const wing = cleanLibraryFolderName(String(form.get("wing") || ""));
    const subfolder = cleanLibraryFolderName(String(form.get("subfolder") || ""));
    const label = cleanDocumentLabel(String(form.get("label") || ""));
    const wings = await getOfficialDocumentWings();
    if (!wings.some((existing) => existing.toLowerCase() === wing.toLowerCase())) {
      return NextResponse.json({ error: "Choose an existing document wing." }, { status: 400 });
    }
    if (isPartnerSignedDocumentsWing(wing) && !subfolder) {
      return NextResponse.json({ error: "Create or select a partner folder for signed documents." }, { status: 400 });
    }
    if (!label) return NextResponse.json({ error: "Enter a document label." }, { status: 400 });

    if (subfolder) {
      const wingItems = await listDriveChildren(`OfficialDocuments/${wing}`);
      if (!wingItems.some((item) => item.folder && item.name.toLowerCase() === subfolder.toLowerCase())) {
        return NextResponse.json({ error: "Choose an existing subfolder or create one first." }, { status: 400 });
      }
    }

    const originalName = cleanOriginalDocumentName(file.name);
    const extension = originalName.includes(".") ? originalName.split(".").pop()?.toLowerCase() || "" : "";
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      return NextResponse.json({ error: "Upload a supported document or image file." }, { status: 415 });
    }

    const folderPath = getOfficialDocumentFolderPath(wing, subfolder);
    await ensureDriveFolder(folderPath);
    const storedName = makeOfficialDocumentName(label, originalName);
    await uploadDriveFile(
      `${folderPath}/${storedName}`,
      Buffer.from(await file.arrayBuffer()),
      file.type || "application/octet-stream"
    );
    await writeAuditLog({
      action: "official_document.upload",
      actorId: user.id,
      actorEmail: user.email || "",
      targetId: storedName,
      targetType: "official_document",
      after: { label, originalName, wing, subfolder, size: file.size },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[official-documents] Upload failed:", (error as Error).message);
    return NextResponse.json({ error: "Upload failed. Check SharePoint access and try again." }, { status: 500 });
  }
}