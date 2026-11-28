import { NextRequest, NextResponse } from "next/server";
import { assertAdmin } from "@/lib/admin-guard";
import { getDriveFile } from "@/lib/graph";
import { findOfficialDocument, getOfficialDocumentFolderPath, parseOfficialDocumentName } from "@/lib/official-documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await assertAdmin();
  } catch {
    return NextResponse.json({ error: "Administrator access is required." }, { status: 403 });
  }

  const params = request.nextUrl.searchParams;
  const wing = params.get("wing") || "";
  const subfolder = params.get("subfolder") || "";
  const itemId = params.get("item") || "";

  try {
    const item = await findOfficialDocument(wing, subfolder, itemId);
    if (!item) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    const path = `${getOfficialDocumentFolderPath(wing, subfolder)}/${item.name}`;
    const file = await getDriveFile(path);
    if (!file) return NextResponse.json({ error: "Document not found." }, { status: 404 });

    const downloadName = parseOfficialDocumentName(file.name).originalName;
    const asciiName = downloadName.replace(/[^\x20-\x7e]|["\\;]/g, "_");
    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("[official-documents] Download failed:", (error as Error).message);
    return NextResponse.json({ error: "Could not download this document." }, { status: 500 });
  }
}