import { getGiftCards } from "@/lib/sharepoint";
import { AdminGiftCardsClient } from "./AdminGiftCardsClient";

export const dynamic = "force-dynamic";

export default async function AdminGiftCardsPage() {
  const cards = await getGiftCards().catch(() => []);
  return <AdminGiftCardsClient initialCards={cards} />;
}

