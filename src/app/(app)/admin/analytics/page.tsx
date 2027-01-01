import { getAdminAnalytics } from "@/lib/admin";
import { AdminAnalyticsView } from "@/components/admin/admin-analytics-view";

export const metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  const data = await getAdminAnalytics();
  return <AdminAnalyticsView data={data} />;
}
