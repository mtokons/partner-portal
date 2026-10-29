import { redirect } from "next/navigation";
import { getEffectiveUser } from "@/lib/effective-user";
import { getSessionsByCustomer, getAllSessions } from "@/lib/sharepoint";
import CustomerSessionsClient from "./CustomerSessionsClient";

export const dynamic = "force-dynamic";

export default async function CustomerSessionsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await getEffectiveUser();
  if (!user) redirect("/customer-login");

  const params = await searchParams;
  const tabParam = params.tab;
  const initialTab =
    tabParam === "completed" || tabParam === "history" ? tabParam : "upcoming";

  const isStaff = user.role === "super-admin" || user.role === "admin" || user.role === "staff";
  let sessions = await getSessionsByCustomer(user.customerId || user.id, user.email, user.name);
  if (sessions.length === 0 && isStaff) {
    sessions = await getAllSessions();
  }

  return <CustomerSessionsClient sessions={sessions} initialTab={initialTab} />;
}
