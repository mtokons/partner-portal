import { getEffectiveUser } from "@/lib/effective-user";
import { getProducts } from "@/lib/sharepoint";
import ShopClient from "./ShopClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "SCCG Marketplace | Direct E-Commerce & Service Packages",
  description: "Buy SCCG service packages and products directly with instant order fulfillment.",
};

export default async function MarketplacePage() {
  const [user, products] = await Promise.all([getEffectiveUser(), getProducts()]);

  return <ShopClient products={products} user={user || undefined} />;
}
