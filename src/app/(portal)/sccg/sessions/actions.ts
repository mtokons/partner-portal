"use server";

import { requirePermission } from "@/lib/permissions";
import { Repository } from "@/lib/repository";
import { getCandidates } from "@/lib/sharepoint";
import type { Candidate, Expert, Session } from "@/types";

export async function fetchSessionOverviewAction(): Promise<{
  success: boolean;
  data?: { sessions: Session[]; experts: Expert[]; candidates: Candidate[] };
  error?: string;
}> {
  try {
    await requirePermission("session.view.all");
    const [sessions, experts, candidates] = await Promise.all([
      Repository.sessions.getAll(),
      Repository.experts.getAll(),
      getCandidates().catch(() => [] as Candidate[]),
    ]);
    return { success: true, data: { sessions, experts, candidates } };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to load sessions" };
  }
}
