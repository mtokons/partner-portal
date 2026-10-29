import { getEffectiveSession } from "@/lib/effective-user";
import { redirect } from "next/navigation";
import type { SessionUser } from "@/types";
import { getSessionsByExpert } from "@/lib/sharepoint";
import ExpertSessionsClient from "./ExpertSessionsClient";

export const dynamic = "force-dynamic";

export default async function ExpertSessionsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; status?: string }>;
}) {
  const session = await getEffectiveSession();
  if (!session?.user) redirect("/login");
  const user = session.user as SessionUser;

  const { tab, status } = await searchParams;
  const sessions = await getSessionsByExpert(user.expertId || user.id, user.email, user.name);

  const initialTab =
    tab === "completed" || status === "completed"
      ? "completed"
      : tab === "history"
      ? "history"
      : "upcoming";

  return <ExpertSessionsClient sessions={sessions} initialTab={initialTab} />;
}
