import { getAdminCatalog } from "@/lib/admin";
import { AdminCatalogView } from "@/components/admin/admin-catalog-view";

export const metadata = { title: "Catalog" };
export const dynamic = "force-dynamic";

export default async function AdminCatalogPage() {
  const products = await getAdminCatalog();
  return <AdminCatalogView products={products} />;
}
