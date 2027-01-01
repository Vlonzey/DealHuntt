import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getNotifications, NOTIFICATION_TYPES, NOTIFICATION_TYPE_LABELS } from "@/lib/notifications";
import { NotificationsView } from "@/components/notifications/notifications-view";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Price alerts, target-reached updates and account messages.",
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/notifications");

  const sp = await searchParams;
  const rawType = typeof sp.type === "string" ? sp.type : "";
  const type = (NOTIFICATION_TYPES as readonly string[]).includes(rawType) ? rawType : undefined;
  const status = sp.status === "unread" || sp.status === "read" ? sp.status : "all";
  const page = Math.max(1, Math.min(500, parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1));

  const data = await getNotifications(user.id, { type, status, page });

  return (
    <NotificationsView
      data={data}
      filters={{ type: type ?? "", status, page }}
      types={[...NOTIFICATION_TYPES]}
      typeLabels={NOTIFICATION_TYPE_LABELS}
    />
  );
}
