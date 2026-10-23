import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import type { SessionUser } from "@/types";
import { getStakeholderById } from "@/lib/job-fair-stakeholders";
import { getDriveFile } from "@/lib/graph";

export const dynamic = "force-dynamic";

/** Stream the captured business-card/poster photo for a stakeholder. Admin-only. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;
  const roles = (user?.roles || (user?.role ? [user.role] : [])).map((r) => (r || "").toLowerCase());
  const isAdmin = roles.some((r) => ["admin", "project-admin", "sccg-admin"].includes(r));
  if (!user || !isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const stakeholder = await getStakeholderById(id);
  if (!stakeholder?.sourcePhotoPath) return NextResponse.json({ error: "Photo not found" }, { status: 404 });

  const file = await getDriveFile(stakeholder.sourcePhotoPath);
  if (!file) return NextResponse.json({ error: "File not found in storage" }, { status: 404 });

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: { "Content-Type": file.contentType, "Cache-Control": "private, no-store" },
  });
}
