import "server-only";
import { randomBytes } from "node:crypto";
import { ensureDriveFolder, listDriveChildren } from "@/lib/graph";

export const OFFICIAL_DOCUMENTS_ROOT = "OfficialDocuments";
export const PARTNER_SIGNED_DOCUMENTS_WING = "Partner Signed Documents";
export const DEFAULT_DOCUMENT_WINGS = ["Company Documents", PARTNER_SIGNED_DOCUMENTS_WING];

export interface OfficialDocumentEntry {
  id: string;
  name: string;
  label: string;
  originalName: string;
  size: number;
  modifiedAt: string;
  contentType: string;
  folderName: string;
}

export interface OfficialDocumentsData {
  wings: string[];
  activeWing: string;
  folders: string[];
  documents: OfficialDocumentEntry[];
  error?: string;
}

export function cleanLibraryFolderName(input: string): string {
  return String(input || "")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, " ")
    .replace(/\.{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 80);
}

export function cleanDocumentLabel(input: string): string {
  return String(input || "")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, " ")
    .replace(/\.{2,}/g, ".")
    .replace(/__+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export function cleanOriginalDocumentName(input: string): string {
  const basename = String(input || "document").replace(/\\/g, "/").split("/").pop() || "document";
  return basename
    .normalize("NFKC")
    .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, "_")
    .replace(/\.{2,}/g, ".")
    .trim()
    .slice(0, 140) || "document";
}

export function getOfficialDocumentFolderPath(wingInput: string, subfolderInput = ""): string {
  const wing = cleanLibraryFolderName(wingInput);
  if (!wing) throw new Error("Choose a valid document wing.");
  const parts = [OFFICIAL_DOCUMENTS_ROOT, wing];
  const subfolder = cleanLibraryFolderName(subfolderInput);
  if (subfolder) parts.push(subfolder);
  return parts.join("/");
}

export function isPartnerSignedDocumentsWing(wing: string): boolean {
  return cleanLibraryFolderName(wing).toLowerCase() === PARTNER_SIGNED_DOCUMENTS_WING.toLowerCase();
}

export function parseOfficialDocumentName(name: string): { label: string; originalName: string } {
  const firstSeparator = name.indexOf("__");
  const secondSeparator = firstSeparator < 0 ? -1 : name.indexOf("__", firstSeparator + 2);
  if (firstSeparator > 0 && secondSeparator > firstSeparator) {
    return {
      label: name.slice(0, firstSeparator),
      originalName: name.slice(secondSeparator + 2),
    };
  }
  const dot = name.lastIndexOf(".");
  return { label: dot > 0 ? name.slice(0, dot) : name, originalName: name };
}

export function makeOfficialDocumentName(labelInput: string, originalNameInput: string, token?: string): string {
  const label = cleanDocumentLabel(labelInput);
  const originalName = cleanOriginalDocumentName(originalNameInput);
  if (!label) throw new Error("Enter a document label.");
  return `${label}__${token || randomBytes(6).toString("hex")}__${originalName}`;
}

export async function getOfficialDocumentWings(): Promise<string[]> {
  await ensureDriveFolder(OFFICIAL_DOCUMENTS_ROOT);
  await Promise.all(DEFAULT_DOCUMENT_WINGS.map((wing) => ensureDriveFolder(`${OFFICIAL_DOCUMENTS_ROOT}/${wing}`)));
  const items = await listDriveChildren(OFFICIAL_DOCUMENTS_ROOT);
  const folders = items.filter((item) => item.folder).map((item) => item.name);
  return Array.from(new Set([...DEFAULT_DOCUMENT_WINGS, ...folders])).sort((a, b) => a.localeCompare(b));
}

function toEntry(item: {
  id: string;
  name: string;
  size?: number;
  lastModifiedDateTime?: string;
  file?: { mimeType?: string };
}, folderName = ""): OfficialDocumentEntry {
  const parsed = parseOfficialDocumentName(item.name);
  return {
    id: item.id,
    name: item.name,
    label: parsed.label,
    originalName: parsed.originalName,
    size: item.size || 0,
    modifiedAt: item.lastModifiedDateTime || "",
    contentType: item.file?.mimeType || "application/octet-stream",
    folderName,
  };
}

export async function getOfficialDocumentsData(
  requestedWing = DEFAULT_DOCUMENT_WINGS[0],
  folderFilter = ""
): Promise<OfficialDocumentsData> {
  const wings = await getOfficialDocumentWings();
  const normalizedRequest = cleanLibraryFolderName(requestedWing);
  const activeWing = wings.find((wing) => wing.toLowerCase() === normalizedRequest.toLowerCase()) || wings[0];
  const wingPath = `${OFFICIAL_DOCUMENTS_ROOT}/${activeWing}`;

  const rootItems = await listDriveChildren(wingPath);
  const folders = rootItems.filter((item) => item.folder).map((item) => item.name);
  const directFiles = rootItems.filter((item) => item.file).map((item) => toEntry(item));
  const normalizedFilter = cleanLibraryFolderName(folderFilter).toLowerCase();
  const selectedFolders = normalizedFilter
    ? folders.filter((name) => name.toLowerCase() === normalizedFilter)
    : folders;

  const nestedFiles = await Promise.all(
    selectedFolders.map(async (folderName) => {
      const items = await listDriveChildren(`${wingPath}/${folderName}`);
      return items.filter((item) => item.file).map((item) => toEntry(item, folderName));
    })
  );
  const documents = [...(normalizedFilter ? [] : directFiles), ...nestedFiles.flat()]
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  return { wings, activeWing, folders: folders.sort((a, b) => a.localeCompare(b)), documents };
}

export async function findOfficialDocument(wing: string, subfolder: string, itemId: string) {
  if (!itemId || itemId.length > 500) return null;
  const folderPath = getOfficialDocumentFolderPath(wing, subfolder);
  const items = await listDriveChildren(folderPath);
  return items.find((item) => item.id === itemId && item.file) || null;
}