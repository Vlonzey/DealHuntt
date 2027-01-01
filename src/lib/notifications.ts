import { prisma } from "./prisma";

export const NOTIFICATION_TYPES = ["PRICE_DROP", "TARGET_REACHED", "WISHLIST_UPDATE", "DEAL", "SUBSCRIPTION", "SYSTEM"] as const;

export const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  PRICE_DROP: "Price drop",
  TARGET_REACHED: "Target reached",
  WISHLIST_UPDATE: "Wishlist",
  DEAL: "Deal",
  SUBSCRIPTION: "Subscription",
  SYSTEM: "System",
};

export interface NotificationFilter {
  type?: string;
  status?: "all" | "unread" | "read";
  page?: number;
}

export async function getNotifications(userId: string, filter: NotificationFilter = {}) {
  const perPage = 15;
  const page = Math.max(1, filter.page ?? 1);
  const where: { userId: string; type?: string; readAt?: null | { not: null } } = { userId };
  if (filter.type && NOTIFICATION_TYPES.includes(filter.type as (typeof NOTIFICATION_TYPES)[number])) where.type = filter.type;
  if (filter.status === "unread") where.readAt = null;
  if (filter.status === "read") where.readAt = { not: null };

  const [items, total, unreadCount, allCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, readAt: null } }),
    prisma.notification.count({ where: { userId } }),
  ]);
  return {
    items: items.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      href: n.href,
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    })),
    total,
    unreadCount,
    allCount,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  };
}

export async function markNotificationRead(userId: string, id: string): Promise<boolean> {
  const res = await prisma.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (res.count > 0) return true;
  const exists = await prisma.notification.findFirst({ where: { id, userId }, select: { id: true } });
  return Boolean(exists);
}

export async function markNotificationUnread(userId: string, id: string): Promise<boolean> {
  const res = await prisma.notification.updateMany({ where: { id, userId }, data: { readAt: null } });
  return res.count > 0;
}

export async function markAllNotificationsRead(userId: string): Promise<number> {
  const res = await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return res.count;
}

export async function deleteNotification(userId: string, id: string): Promise<boolean> {
  const res = await prisma.notification.deleteMany({ where: { id, userId } });
  return res.count > 0;
}

export async function clearReadNotifications(userId: string): Promise<number> {
  const res = await prisma.notification.deleteMany({ where: { userId, readAt: { not: null } } });
  return res.count;
}

export async function clearAllNotifications(userId: string): Promise<number> {
  const res = await prisma.notification.deleteMany({ where: { userId } });
  return res.count;
}
