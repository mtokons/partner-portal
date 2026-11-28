import { NextResponse } from "next/server";
import { getEffectiveSession } from "@/lib/effective-user";
import type { SessionUser } from "@/types";
import {
  generateSessionFeedbackPdf,
  getAuthorizedFeedbackSession,
  resolveSessionCandidate,
  sessionFeedbackFileName,
} from "@/lib/session-feedback";

export async function GET(request: Request) {
  const authSession = await getEffectiveSession();
  if (!authSession?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing session id" }, { status: 400 });

  const session = await getAuthorizedFeedbackSession(authSession.user as SessionUser, id);
  if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const candidate = await resolveSessionCandidate(session);
  const bytes = generateSessionFeedbackPdf(session, candidate);

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${sessionFeedbackFileName(session)}"`,
      "Cache-Control": "no-store",
    },
  });
}
