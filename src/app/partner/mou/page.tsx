import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { listMousForPartner, toView } from "@/lib/mou/store";
import PartnerMouListClient from "./PartnerMouListClient";

export const dynamic = "force-dynamic";

export default async function PartnerMouPage() {
  const session = await auth();
  if (!session?.user?.email) {
    redirect("/login");
  }

  const mous = await listMousForPartner({
    email: session.user.email,
    partnerId: (session.user as { id?: string }).id,
  }).catch(() => []);

  const views = mous.map(toView);

  return <PartnerMouListClient mous={views} partnerEmail={session.user.email} />;
}
