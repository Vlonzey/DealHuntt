import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlements, subscriptionStatusLabel } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { ProfileView, type ProfileData } from "@/components/profile/profile-view";

export const metadata: Metadata = {
  title: "Profile",
  description: "Your DEAL HUNT profile, plan summary and saved prompts.",
};

function parseFilters(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/profile");

  const ent = getEntitlements(user.subscription);
  const sub = user.subscription;

  const [savedRows, wishlistCount, alertCount, collectionCount, notificationCount] = await Promise.all([
    prisma.savedPrompt.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.wishlistItem.count({ where: { userId: user.id } }),
    prisma.priceAlert.count({ where: { userId: user.id } }),
    prisma.collection.count({ where: { userId: user.id } }),
    prisma.notification.count({ where: { userId: user.id } }),
  ]);

  const data: ProfileData = {
    profile: {
      displayName: user.displayName,
      username: user.username,
      email: user.email,
      avatarUrl: user.avatarUrl,
      role: user.role,
      emailVerified: Boolean(user.emailVerified),
      createdAt: user.createdAt.toISOString(),
    },
    plan: {
      effectivePlan: ent.plan,
      isPlus: ent.isPlus,
      statusLabel: subscriptionStatusLabel(sub?.status ?? "ACTIVE", sub?.cancelAtPeriodEnd, ent.plan),
      provider: sub?.provider ?? "none",
      currentPeriodEnd: sub?.currentPeriodEnd ? sub.currentPeriodEnd.toISOString() : null,
      cancelAtPeriodEnd: Boolean(sub?.cancelAtPeriodEnd),
    },
    limits: {
      savedPrompts: ent.limits.savedPrompts,
      wishlist: ent.limits.wishlist,
      collections: ent.limits.collections,
      tracker: ent.limits.tracker,
      dealPromptMessages: ent.limits.dealPromptMessages,
      historyDays: ent.limits.historyDays,
      isPlus: ent.isPlus,
    },
    counts: {
      wishlist: wishlistCount,
      alerts: alertCount,
      collections: collectionCount,
      notifications: notificationCount,
      savedPrompts: savedRows.length,
    },
    savedPrompts: savedRows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      prompt: r.prompt,
      filters: parseFilters(r.filters),
      createdAt: r.createdAt.toISOString(),
      lastRunAt: r.lastRunAt ? r.lastRunAt.toISOString() : null,
    })),
  };

  return <ProfileView data={data} />;
}
