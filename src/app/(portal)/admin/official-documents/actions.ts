"use server";

import { assertAdmin } from "@/lib/admin-guard";
import { writeAuditLog } from "@/lib/audit-log";
import { deleteDriveItem, ensureDriveFolder, listDriveChildren, renameDriveItem } from "@/lib/graph";
import {
  cleanDocumentLabel,
  cleanLibraryFolderName,
  findOfficialDocument,
  getOfficialDocumentFolderPath,
  getOfficialDocumentsData,
  getOfficialDocumentWings,
  makeOfficialDocumentName,
  parseOfficialDocumentName,
  type OfficialDocumentsData,
} from "@/lib/official-documents";

export async function getOfficialDocumentsAction(
  wing?: string,
  subfolder?: string
): Promise<OfficialDocumentsData> {
  await assertAdmin();
  try {
    return await getOfficialDocumentsData(wing, subfolder);
  } catch (error) {
    return {
      wings: [],
      activeWing: wing || "Company Documents",
      folders: [],
      documents: [],
      error: (error as Error).message || "Could not load the document library.",
    };
  }
}

export async function createOfficialDocumentWingAction(input: string): Promise<{ success: boolean; wing?: string; error?: string }> {
  try {
    const user = await assertAdmin();
    const wing = cleanLibraryFolderName(input);
    if (!wing) return { success: false, error: "Enter a valid wing name." };
    const wings = await getOfficialDocumentWings();
    if (wings.some((existing) => existing.toLowerCase() === wing.toLowerCase())) {
      return { success: false, error: "That wing already exists." };
    }
    await ensureDriveFolder(`OfficialDocuments/${wing}`);
    await writeAuditLog({
      action: "official_document.wing_create",
      actorId: user.id,
      actorEmail: user.email || "",
      targetId: wing,
      targetType: "official_document_wing",
    });
    return { success: true, wing };
  } catch (error) {
    return { success: false, error: (error as Error).message || "Could not create the wing." };
  }
}

export async function createOfficialDocumentSubfolderAction(input: {
  wing: string;
  folderName: string;
}): Promise<{ success: boolean; folderName?: string; error?: string }> {
  try {
    const user = await assertAdmin();
    const wing = cleanLibraryFolderName(input.wing);
    const folderName = cleanLibraryFolderName(input.folderName);
    const wings = await getOfficialDocumentWings();
    if (!wings.some((existing) => existing.toLowerCase() === wing.toLowerCase())) {
      return { success: false, error: "Choose an existing document wing." };
    }
    if (!folderName) return { success: false, error: "Enter a valid subfolder name." };

    const wingPath = getOfficialDocumentFolderPath(wing);
    const children = await listDriveChildren(wingPath);
    if (children.some((item) => item.folder && item.name.toLowerCase() === folderName.toLowerCase())) {
      return { success: false, error: "That subfolder already exists." };
    }

    await ensureDriveFolder(`${wingPath}/${folderName}`);
    await writeAuditLog({
      action: "official_document.subfolder_create",
      actorId: user.id,
      actorEmail: user.email || "",
      targetId: `${wing}/${folderName}`,
      targetType: "official_document_subfolder",
    });
    return { success: true, folderName };
  } catch (error) {
    return { success: false, error: (error as Error).message || "Could not create the subfolder." };
  }
}

export async function renameOfficialDocumentAction(input: {
  wing: string;
  subfolder?: string;
  itemId: string;
  label: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await assertAdmin();
    const label = cleanDocumentLabel(input.label);
    if (!label) return { success: false, error: "Enter a valid document label." };
    const subfolder = cleanLibraryFolderName(input.subfolder || "");
    const item = await findOfficialDocument(input.wing, subfolder, input.itemId);
    if (!item) return { success: false, error: "Document not found in this wing." };

    const previous = parseOfficialDocumentName(item.name);
    const currentToken = item.name.indexOf("__") > 0 ? item.name.slice(item.name.indexOf("__") + 2, item.name.indexOf("__", item.name.indexOf("__") + 2)) : undefined;
    const nextName = makeOfficialDocumentName(label, previous.originalName, currentToken);
    await renameDriveItem(item.id, nextName);
    await writeAuditLog({
      action: "official_document.label_change",
      actorId: user.id,
      actorEmail: user.email || "",
      targetId: item.id,
      targetType: "official_document",
      before: { label: previous.label, name: item.name },
      after: { label, name: nextName, wing: input.wing, subfolder },
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message || "Could not update the document label." };
  }
}

export async function deleteOfficialDocumentAction(input: {
  wing: string;
  subfolder?: string;
  itemId: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await assertAdmin();
    const subfolder = cleanLibraryFolderName(input.subfolder || "");
    const item = await findOfficialDocument(input.wing, subfolder, input.itemId);
    if (!item) return { success: false, error: "Document not found in this wing." };

    const folderPath = getOfficialDocumentFolderPath(input.wing, subfolder);
    const deleted = await deleteDriveItem(`${folderPath}/${item.name}`);
    if (!deleted) return { success: false, error: "The document could not be deleted." };
    await writeAuditLog({
      action: "official_document.delete",
      actorId: user.id,
      actorEmail: user.email || "",
      targetId: item.id,
      targetType: "official_document",
      before: { name: item.name, wing: input.wing, subfolder },
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message || "Could not delete the document." };
  }
}