"use server";

import { getEffectiveSession } from "@/lib/effective-user";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { SessionUser } from "@/types";
import { completeSession, getSessionById, getSessionsByExpert } from "@/lib/sharepoint";

export async function completeSessionAction(
  sessionId: string,
  expertNotes: string,
  durationMinutes: number
) {
  const authSession = await getEffectiveSession();
  if (!authSession?.user) throw new Error("Unauthorized");
  const user = authSession.user as SessionUser;

  const [session, mySessions] = await Promise.all([
    getSessionById(sessionId),
    getSessionsByExpert(user.expertId || user.id, user.email, user.name),
  ]);
  if (!session || !mySessions.some((s) => s.id === session.id)) {
    throw new Error("Not authorized for this session");
  }
  if (session.status !== "scheduled" && session.status !== "pending" && session.status !== "rescheduled") {
    throw new Error("Session cannot be completed in its current state");
  }

  await completeSession(sessionId, expertNotes, durationMinutes);
  revalidatePath("/expert/sessions");
  revalidatePath("/expert/payments");
  revalidatePath("/expert/dashboard");
  redirect("/expert/sessions");
}

export async function saveExpertSessionNotesAction(input: {
  sessionId: string;
  expertNotes: string;
  markCompleted?: boolean;
  durationMinutes?: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const authSession = await getEffectiveSession();
    if (!authSession?.user) return { success: false, error: "Unauthorized" };
    const user = authSession.user as SessionUser;

    const [session, mySessions] = await Promise.all([
      getSessionById(input.sessionId),
      getSessionsByExpert(user.expertId || user.id, user.email, user.name),
    ]);
    if (!session || !mySessions.some((s) => s.id === session.id)) {
      return { success: false, error: "Not authorized for this session" };
    }

    if (input.markCompleted) {
      await completeSession(input.sessionId, input.expertNotes, input.durationMinutes || session.durationMinutes || 60);
    } else {
      const { graphPatch, getSiteListUrlAsync } = await import("@/lib/graph");
      try {
        await graphPatch(`${await getSiteListUrlAsync("Sessions")}/${input.sessionId}/fields`, {
          ExpertNotes: input.expertNotes,
        });
      } catch {
        // Retain in runtime store even if SharePoint patch fails
      }
      const store: Map<string, any> | undefined = (globalThis as any).__sccg_session_store;
      if (store?.has(input.sessionId)) {
        store.set(input.sessionId, { ...store.get(input.sessionId), expertNotes: input.expertNotes });
      }
    }

    revalidatePath("/expert/sessions");
    revalidatePath("/expert/payments");
    revalidatePath("/expert/dashboard");
    revalidatePath("/sccg/sessions");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to save session notes" };
  }
}
