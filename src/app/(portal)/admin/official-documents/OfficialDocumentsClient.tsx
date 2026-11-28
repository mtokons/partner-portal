"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArrowDownToLine,
  Building2,
  Check,
  FileText,
  FolderPlus,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  createOfficialDocumentSubfolderAction,
  createOfficialDocumentWingAction,
  deleteOfficialDocumentAction,
  getOfficialDocumentsAction,
  renameOfficialDocumentAction,
} from "./actions";

const PARTNER_SIGNED_DOCUMENTS_WING = "Partner Signed Documents";

interface OfficialDocument {
  id: string;
  name: string;
  label: string;
  originalName: string;
  size: number;
  modifiedAt: string;
  contentType: string;
  folderName: string;
}

interface LibraryData {
  wings: string[];
  activeWing: string;
  folders: string[];
  documents: OfficialDocument[];
  error?: string;
}

const MAX_FILE_SIZE = 25 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function downloadUrl(wing: string, doc: OfficialDocument): string {
  const params = new URLSearchParams({ wing, subfolder: doc.folderName, item: doc.id });
  return `/api/admin/official-documents/download?${params.toString()}`;
}

export default function OfficialDocumentsClient({ initialData }: { initialData: LibraryData }) {
  const [library, setLibrary] = useState(initialData);
  const [activeWing, setActiveWing] = useState(initialData.activeWing || "Company Documents");
  const [selectedFolder, setSelectedFolder] = useState("");
  const [search, setSearch] = useState("");
  const [showAddWing, setShowAddWing] = useState(false);
  const [newWingName, setNewWingName] = useState("");
  const [showAddSubfolder, setShowAddSubfolder] = useState(false);
  const [newSubfolderName, setNewSubfolderName] = useState("");
  const [label, setLabel] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; label: string } | null>(null);
  const [error, setError] = useState(initialData.error || "");
  const [notice, setNotice] = useState("");

  const isPartnerWing = activeWing.toLowerCase() === PARTNER_SIGNED_DOCUMENTS_WING.toLowerCase();
  const visibleDocuments = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return library.documents;
    return library.documents.filter((doc) =>
      [doc.label, doc.originalName, doc.folderName].some((value) => value.toLowerCase().includes(query))
    );
  }, [library.documents, search]);

  async function reload(wing = activeWing, subfolder = selectedFolder) {
    const result = await getOfficialDocumentsAction(wing, subfolder);
    setLibrary(result);
    setError(result.error || "");
  }

  async function handleWingChange(value: string) {
    setActiveWing(value);
    setSelectedFolder("");
    setSearch("");
    setError("");
    await reload(value, "");
  }

  async function handleAddSubfolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const result = await createOfficialDocumentSubfolderAction({ wing: activeWing, folderName: newSubfolderName });
    if (!result.success || !result.folderName) {
      setError(result.error || "Could not add that subfolder.");
      return;
    }
    setNewSubfolderName("");
    setShowAddSubfolder(false);
    setSelectedFolder(result.folderName);
    setNotice(`${result.folderName} is ready in ${activeWing}.`);
    await reload(activeWing, result.folderName);
  }

  async function handleAddWing(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const result = await createOfficialDocumentWingAction(newWingName);
    if (!result.success || !result.wing) {
      setError(result.error || "Could not add that wing.");
      return;
    }
    setNewWingName("");
    setShowAddWing(false);
    setSelectedFolder("");
    setNotice(`${result.wing} is ready.`);
    await reload(result.wing, "");
    setActiveWing(result.wing);
  }

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!file) {
      setError("Choose a document to upload.");
      return;
    }
    if (!label.trim()) {
      setError("Enter a clear document label.");
      return;
    }
    if (isPartnerWing && !selectedFolder) {
      setError("Create or select a partner folder for the signed document.");
      return;
    }

    const form = new FormData();
    form.set("file", file);
    form.set("wing", activeWing);
    form.set("subfolder", selectedFolder);
    form.set("label", label);
    setUploading(true);
    try {
      const response = await fetch("/api/admin/official-documents/upload", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      setFile(null);
      setLabel("");
      const input = document.getElementById("official-document-file") as HTMLInputElement | null;
      if (input) input.value = "";
      setNotice("Document uploaded to SharePoint.");
      await reload(activeWing, selectedFolder);
    } catch (uploadError) {
      setError((uploadError as Error).message || "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function saveLabel(doc: OfficialDocument) {
    if (!editing) return;
    setBusyId(doc.id);
    setError("");
    const result = await renameOfficialDocumentAction({
      wing: activeWing,
      subfolder: doc.folderName,
      itemId: doc.id,
      label: editing.label,
    });
    setBusyId(null);
    if (!result.success) {
      setError(result.error || "Could not update the label.");
      return;
    }
    setEditing(null);
    setNotice("Document label updated.");
    await reload();
  }

  async function removeDocument(doc: OfficialDocument) {
    if (!window.confirm(`Permanently delete “${doc.label}” from SharePoint?`)) return;
    setBusyId(doc.id);
    setError("");
    const result = await deleteOfficialDocumentAction({
      wing: activeWing,
      subfolder: doc.folderName,
      itemId: doc.id,
    });
    setBusyId(null);
    if (!result.success) {
      setError(result.error || "Could not delete the document.");
      return;
    }
    setNotice("Document deleted.");
    await reload();
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <ShieldCheck className="h-4 w-4 text-[#14306B]" /> Administrator workspace
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Official Documents</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Store and manage company records and signed partner documents in the SharePoint document library.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600">
            <Archive className="h-3.5 w-3.5" /> {library.documents.length} files
          </span>
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            title="Refresh library"
            aria-label="Refresh library"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </header>

      {(error || notice) && (
        <div className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`} role="status">
          {error ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{error || notice}</span>
          <button type="button" className="ml-auto" onClick={() => { setError(""); setNotice(""); }} aria-label="Dismiss message">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-xs font-semibold text-slate-600 sm:max-w-sm">
          Document wing
          <select
            value={activeWing}
            onChange={(event) => void handleWingChange(event.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#14306B] focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
          >
            {library.wings.map((wing) => <option key={wing} value={wing}>{wing}</option>)}
          </select>
        </label>

        <label className="min-w-0 flex-1 text-xs font-semibold text-slate-600 sm:max-w-sm">
          {isPartnerWing ? "Partner / company folder" : "Subfolder"}
          <select
            value={selectedFolder}
            onChange={(event) => {
              setSelectedFolder(event.target.value);
              void reload(activeWing, event.target.value);
            }}
            className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#14306B] focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
          >
            <option value="">{isPartnerWing ? "All partner folders" : "All folders and wing root"}</option>
            {library.folders.map((folder) => <option key={folder} value={folder}>{folder}</option>)}
          </select>
        </label>

        <button
          type="button"
          onClick={() => setShowAddSubfolder((open) => !open)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#14306B] px-4 text-sm font-semibold text-[#14306B] hover:bg-slate-50"
        >
          <FolderPlus className="h-4 w-4" /> Add subfolder
        </button>
      </section>

      {showAddSubfolder && (
        <form onSubmit={handleAddSubfolder} className="flex flex-col gap-2 rounded-lg border border-[#E6C780] bg-[#FFF9EC] p-4 sm:flex-row">
          <input
            value={newSubfolderName}
            onChange={(event) => setNewSubfolderName(event.target.value)}
            maxLength={80}
            required
            placeholder={isPartnerWing ? "Partner or company name" : "Subfolder name"}
            className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-[#14306B] focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
          />
          <button type="submit" className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[#14306B] px-4 text-sm font-semibold text-white hover:bg-[#102653]">
            <Plus className="h-4 w-4" /> Create subfolder
          </button>
        </form>
      )}

      {showAddWing && (
        <form onSubmit={handleAddWing} className="flex flex-col gap-2 rounded-lg border border-[#E6C780] bg-[#FFF9EC] p-4 sm:flex-row">
          <input
            value={newWingName}
            onChange={(event) => setNewWingName(event.target.value)}
            maxLength={80}
            required
            placeholder="For example: Finance or Human Resources"
            className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-[#14306B] focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
          />
          <button type="submit" className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[#14306B] px-4 text-sm font-semibold text-white hover:bg-[#102653]">
            <Plus className="h-4 w-4" /> Create wing
          </button>
        </form>
      )}

      <form onSubmit={handleUpload} className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm lg:grid-cols-[1fr_1fr_1.2fr_auto] lg:items-end">
        <label className="text-xs font-semibold text-slate-600">
          Document label
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={100}
            required
            placeholder="Signed service agreement"
            className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#14306B] focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
          />
        </label>
        <div className="flex h-10 items-center gap-2 rounded-md bg-slate-50 px-3 text-xs text-slate-600">
          <Building2 className="h-4 w-4 shrink-0 text-[#14306B]" />
          <span className="truncate">
            Saving to {activeWing}{selectedFolder ? ` / ${selectedFolder}` : isPartnerWing ? " / select a partner folder" : " / wing root"}
          </span>
        </div>
        <label className="min-w-0 text-xs font-semibold text-slate-600">
          Choose file
          <input
            id="official-document-file"
            type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.rtf,.odt,.ods,.odp,.png,.jpg,.jpeg"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
            required
            className="mt-1.5 block h-10 w-full rounded-md border border-slate-300 bg-white text-xs text-slate-700 file:mr-3 file:h-full file:border-0 file:border-r file:border-slate-300 file:bg-slate-50 file:px-3 file:text-xs file:font-semibold file:text-slate-700"
          />
          <span className="mt-1 block font-normal text-slate-500">PDF, Office files or images; up to {formatBytes(MAX_FILE_SIZE)}.</span>
        </label>
        <button
          type="submit"
          disabled={uploading || !activeWing}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#14306B] px-5 text-sm font-semibold text-white hover:bg-[#102653] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {uploading ? "Uploading" : "Upload document"}
        </button>
      </form>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">{activeWing}</h2>
            <p className="text-xs text-slate-500">
              {isPartnerWing ? "Signed agreements are stored in a partner or company subfolder." : "Create folders to group documents within this wing."}
            </p>
          </div>
          <label className="relative block w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search labels and folders"
              className="h-9 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-[#14306B] focus:outline-none focus:ring-2 focus:ring-[#14306B]/15"
            />
          </label>
        </div>

        {visibleDocuments.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {visibleDocuments.map((doc) => (
              <article key={doc.id} className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#F3F4F6] text-[#14306B]">
                    <FileText className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    {editing?.id === doc.id ? (
                      <div className="flex gap-1.5">
                        <input
                          value={editing.label}
                          onChange={(event) => setEditing({ ...editing, label: event.target.value })}
                          maxLength={100}
                          className="h-8 min-w-0 flex-1 rounded border border-slate-300 px-2 text-sm focus:border-[#14306B] focus:outline-none"
                          aria-label="Document label"
                        />
                        <button type="button" onClick={() => void saveLabel(doc)} disabled={busyId === doc.id} className="flex h-8 w-8 items-center justify-center rounded bg-[#14306B] text-white" title="Save label" aria-label="Save label">
                          {busyId === doc.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        </button>
                        <button type="button" onClick={() => setEditing(null)} className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-500" title="Cancel" aria-label="Cancel editing">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <h3 className="truncate text-sm font-semibold text-slate-900" title={doc.label}>{doc.label}</h3>
                    )}
                    <p className="mt-1 truncate text-xs text-slate-500" title={doc.originalName}>{doc.originalName}</p>
                    {doc.folderName && <p className="mt-1 truncate text-xs font-medium text-[#14306B]">{doc.folderName}</p>}
                    <p className="mt-2 text-[11px] text-slate-500">{formatBytes(doc.size)} <span className="px-1">·</span> {formatDate(doc.modifiedAt)}</p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-end gap-1 border-t border-slate-100 pt-3">
                  <a href={downloadUrl(activeWing, doc)} className="inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-semibold text-[#14306B] hover:bg-slate-100">
                    <ArrowDownToLine className="h-3.5 w-3.5" /> Download
                  </a>
                  <button
                    type="button"
                    onClick={() => setEditing({ id: doc.id, label: doc.label })}
                    className="inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit label
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeDocument(doc)}
                    disabled={busyId === doc.id}
                    className="inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="flex min-h-48 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-6 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <FileText className="h-5 w-5" />
            </span>
            <h3 className="mt-3 text-sm font-semibold text-slate-900">{search ? "No matching documents" : "No documents in this wing yet"}</h3>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              {search ? "Try a different label or folder name." : "Upload an official copy above. It will be saved in the selected SharePoint folder."}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}