import "server-only";
import { DEFAULT_SESSION_TEMPLATES, SESSION_TEMPLATES_LIST, type SessionTemplate } from "@/lib/session-templates-shared";

let cache: { at: number; data: SessionTemplate[] } | null = null;

/** Session header/agenda templates from the SharePoint `SessionTemplates` list (falls back to built-in defaults). */
export async function getSessionTemplates(): Promise<SessionTemplate[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.data;
  try {
    const { graphGetSafe, getSiteListUrlAsync } = await import("@/lib/graph");
    const res = await graphGetSafe<{ value: Array<{ id: string; fields: Record<string, unknown> }> }>(
      `${await getSiteListUrlAsync(SESSION_TEMPLATES_LIST)}?$expand=fields&$top=500`
    );
    const rows = (res?.value || [])
      .map((item) => {
        const f = item.fields;
        return {
          id: String(item.id),
          candidateType: String(f.CandidateType || "").trim(),
          sessionNumber: Number(f.SessionNumber) || 0,
          title: String(f.Title || "").trim(),
          details: String(f.Details || "")
            .split(/\r?\n/)
            .map((l) => l.replace(/^\s*[•\-*]\s*/, "").trim())
            .filter(Boolean),
          isActive: f.IsActive !== false,
        } satisfies SessionTemplate;
      })
      .filter((t) => t.candidateType && t.sessionNumber > 0 && t.title)
      .sort((a, b) => a.candidateType.localeCompare(b.candidateType) || a.sessionNumber - b.sessionNumber);
    const data = rows.length ? rows : DEFAULT_SESSION_TEMPLATES;
    cache = { at: Date.now(), data };
    return data;
  } catch (err) {
    console.warn("[session-templates] falling back to defaults:", (err as Error).message);
    return DEFAULT_SESSION_TEMPLATES;
  }
}
