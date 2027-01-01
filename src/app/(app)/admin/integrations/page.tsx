import { getIntegrationsOverview, getRecentSyncJobs } from "@/lib/integrations";
import { getBillingConfig } from "@/lib/billing";
import { AdminIntegrationsView } from "@/components/admin/admin-integrations-view";

export const metadata = { title: "Integrations" };
export const dynamic = "force-dynamic";

export default async function AdminIntegrationsPage() {
  const [integrations, billing, jobs] = await Promise.all([getIntegrationsOverview(), Promise.resolve(getBillingConfig()), getRecentSyncJobs(12)]);
  return <AdminIntegrationsView integrations={integrations} billingMode={billing.mode} jobs={jobs} />;
}
