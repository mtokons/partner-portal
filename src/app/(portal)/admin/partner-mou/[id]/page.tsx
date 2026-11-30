import { requireAdmin } from "@/lib/admin-guard";
import { getMouById, toView } from "@/lib/mou/store";
import { notFound } from "next/navigation";
import MouDetailClient from "./MouDetailClient";

export const dynamic = "force-dynamic";

export default async function MouDetailPage(props: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await props.params;
  const mou = await getMouById(id);
  if (!mou) notFound();
  return <MouDetailClient mou={toView(mou)} />;
}
