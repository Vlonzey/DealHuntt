import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";

/** Export the signed-in user's account data as a JSON download. Never includes secrets. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to export your data.", 401, "UNAUTHENTICATED");

  const [wishlist, collections, alerts, notifications, searchHistory, savedPrompts, subscription, paymentEvents] = await Promise.all([
    prisma.wishlistItem.findMany({ where: { userId: user.id }, include: { product: { select: { slug: true, name: true, brand: true } }, collection: { select: { name: true } } } }),
    prisma.collection.findMany({ where: { userId: user.id } }),
    prisma.priceAlert.findMany({ where: { userId: user.id }, include: { product: { select: { slug: true, name: true } }, variant: { select: { name: true, sku: true } } } }),
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
    prisma.searchHistory.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 500 }),
    prisma.savedPrompt.findMany({ where: { userId: user.id } }),
    prisma.subscription.findUnique({ where: { userId: user.id } }),
    prisma.paymentEvent.findMany({ where: { userId: user.id }, orderBy: { receivedAt: "desc" } }),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    notice: "This export contains your DEAL HUNT account data, including your saved items, alerts, saved searches and preferences.",
    profile: {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      role: user.role,
      emailVerified: Boolean(user.emailVerified),
      createdAt: user.createdAt.toISOString(),
    },
    preferences: user.preferences
      ? {
          theme: user.preferences.theme,
          accent: user.preferences.accent,
          density: user.preferences.density,
          reducedMotion: user.preferences.reducedMotion,
          notifications: {
            priceAlerts: user.preferences.notifyPriceAlerts,
            wishlist: user.preferences.notifyWishlist,
            recommendations: user.preferences.notifyRecommendations,
            subscription: user.preferences.notifySubscription,
          },
          saveSearchHistory: user.preferences.saveSearchHistory,
          personalization: user.preferences.personalization,
          preferredCategories: JSON.parse(user.preferences.preferredCategories || "[]"),
          preferredBrands: JSON.parse(user.preferences.preferredBrands || "[]"),
          preferredRetailers: JSON.parse(user.preferences.preferredRetailers || "[]"),
          minPrice: user.preferences.minPrice,
          maxPrice: user.preferences.maxPrice,
        }
      : null,
    subscription: subscription
      ? {
          plan: subscription.plan,
          status: subscription.status,
          provider: subscription.provider,
          currentPeriodStart: subscription.currentPeriodStart,
          currentPeriodEnd: subscription.currentPeriodEnd,
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
          canceledAt: subscription.canceledAt,
        }
      : null,
    wishlist: wishlist.map((w) => ({
      productSlug: w.product.slug,
      productName: w.product.name,
      brand: w.product.brand,
      collection: w.collection?.name ?? null,
      note: w.note,
      savedAt: w.createdAt,
    })),
    collections: collections.map((c) => ({ name: c.name, description: c.description, createdAt: c.createdAt })),
    priceAlerts: alerts.map((a) => ({
      productSlug: a.product.slug,
      productName: a.product.name,
      variant: a.variant.name,
      sku: a.variant.sku,
      targetPriceCents: a.targetPrice,
      active: a.active,
      notifyOnAnyDrop: a.notifyOnAnyDrop,
      createdAt: a.createdAt,
    })),
    notifications: notifications.map((n) => ({ type: n.type, title: n.title, body: n.body, href: n.href, read: Boolean(n.readAt), createdAt: n.createdAt })),
    searchHistory: searchHistory.map((s) => ({ query: s.query, resultCount: s.resultCount, createdAt: s.createdAt })),
    savedPrompts: savedPrompts.map((p) => ({ kind: p.kind, title: p.title, prompt: p.prompt, createdAt: p.createdAt })),
    paymentEvents: paymentEvents.map((p) => ({
      provider: p.provider,
      type: p.type,
      status: p.status,
      amountCents: p.amount,
      currency: p.currency,
      receivedAt: p.receivedAt,
    })),
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="deal-hunt-export-${user.username}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
