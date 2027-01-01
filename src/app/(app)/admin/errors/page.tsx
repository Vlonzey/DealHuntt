import { getAdminErrors } from "@/lib/admin";
import { AdminErrorsView } from "@/components/admin/admin-errors-view";

export const metadata = { title: "Errors & email" };
export const dynamic = "force-dynamic";

export default async function AdminErrorsPage() {
  const data = await getAdminErrors();
  return <AdminErrorsView data={data} />;
}
