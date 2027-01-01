import { prisma } from "./prisma";
import { getCurrentUser, type CurrentUser } from "./auth";
import { getEntitlements } from "./entitlements";
import { discountPercent } from "./format";
import { safeParseArray } from "./search";

export class AdminAuthError extends Error {
  status: number;
  constructor(message = "Administrator access is required.", status = 403) {
    super(message);
    this.status = status;
  }
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AdminAuthError("Please sign in to continue.", 401);
  if (user.role !== "ADMIN") throw new AdminAuthError("Administrator access is required.", 403);
  return user;
}

export async function logAdminAudit(input: {
  actorId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  meta?: Record<string, unknown>;
}) {
  await prisma.adminAuditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      meta: JSON.stringify(input.meta ?? {}),
    },
  });
}

const DAY_MS = 86_400_000;

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export interface DaySeriesPoint {
  date: string;
  label: string;
  value: number;
}

function buildDaySeries(days: number, rows: { createdAt: Date; value?: number }[]): DaySeriesPoint[] {
  const today = startOfUtcDay(new Date());
  const buckets = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * DAY_MS);
    buckets.set(dayKey(d), 0);
  }
  for (const row of rows) {
    const key = dayKey(row.createdAt);
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + (row.value ?? 1));
  }
  return [...buckets.entries()].map(([date, value]) => ({
    date,
    label: new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    value,
  }));
}

export async function getAdminOverview() {
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * DAY_MS);
  const since14 = new Date(startOfUtcDay(now).getTime() - 13 * DAY_MS);

  const [
    users,
    subscriptions,
    products,
    offers,
    wishlistItems,
    alerts,
    clicks30,
    clicksAll,
    paymentEvents,
    analytics14,
    signups14,
    errorCount,
    auditLogs,
    recentPayments,
  ] = await Promise.all([
    prisma.user.findMany({ select: { id: true, createdAt: true, role: true } }),
    prisma.subscription.findMany({ select: { plan: true, status: true, cancelAtPeriodEnd: true, currentPeriodEnd: true, provider: true, createdAt: true } }),
    prisma.product.count({ where: { isActive: true, isDemo: false } }),
    prisma.offer.count({ where: { isDemo: false } }),
    prisma.wishlistItem.count(),
    prisma.priceAlert.count(),
    prisma.affiliateClick.findMany({ where: { createdAt: { gte: since30 } } }),
    prisma.affiliateClick.findMany({ select: { converted: true, conversionValue: true, createdAt: true } }),
    prisma.paymentEvent.findMany({ where: { status: "PROCESSED" }, include: { user: { select: { email: true, displayName: true } } }, orderBy: { receivedAt: "desc" } }),
    prisma.analyticsEvent.findMany({ where: { createdAt: { gte: since14 } }, select: { type: true, createdAt: true } }),
    prisma.user.findMany({ where: { createdAt: { gte: since14 } }, select: { createdAt: true } }),
    prisma.errorLog.count({ where: { resolved: false } }),
    prisma.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { displayName: true, email: true } } } }),
    prisma.paymentEvent.findMany({ orderBy: { receivedAt: "desc" }, take: 6, include: { user: { select: { email: true, displayName: true } } } }),
  ]);

  const plusActive = subscriptions.filter(
    (s) =>
      s.plan === "PLUS" &&
      (s.status === "ACTIVE" || s.status === "TRIALING") &&
      !(s.cancelAtPeriodEnd && s.currentPeriodEnd && s.currentPeriodEnd.getTime() <= now.getTime())
  ).length;

  const mrrCents = plusActive * 1500;
  const revenueEvents = paymentEvents.filter((e) => e.type === "invoice.paid");
  const revenue30 = revenueEvents.filter((e) => e.receivedAt >= since30);
  const revenue30Cents = revenue30.reduce((a, e) => a + (e.amount ?? 0), 0);
  const revenueAllCents = revenueEvents.reduce((a, e) => a + (e.amount ?? 0), 0);

  const clicks30Converted = clicks30.filter((c) => c.converted);
  const conversionRate = clicks30.length > 0 ? Math.round((clicks30Converted.length / clicks30.length) * 1000) / 10 : 0;
  const conversionValue30 = clicks30Converted.reduce((a, c) => a + (c.conversionValue ?? 0), 0);

  const activitySeries = buildDaySeries(14, analytics14);
  const signupSeries = buildDaySeries(14, signups14);

  const eventCounts = new Map<string, number>();
  for (const e of analytics14) eventCounts.set(e.type, (eventCounts.get(e.type) ?? 0) + 1);

  const staleBefore = new Date(now.getTime() - 7 * DAY_MS);
  const [
    searchRows,
    viewRows,
    clickRows,
    wishlistAdds,
    retailersTotal,
    retailersConnected,
    retailersError,
    staleOffers,
    lastSyncJob,
    lastSyncRetailer,
    searchesTotal,
    alertsTotal,
  ] = await Promise.all([
    prisma.analyticsEvent.count({ where: { createdAt: { gte: since30 }, type: "SEARCH" } }),
    prisma.analyticsEvent.count({ where: { createdAt: { gte: since30 }, type: "PRODUCT_VIEW" } }),
    prisma.analyticsEvent.count({ where: { createdAt: { gte: since30 }, type: "DEAL_CLICK" } }),
    prisma.analyticsEvent.count({ where: { createdAt: { gte: since30 }, type: "WISHLIST_ADD" } }),
    prisma.retailer.count({ where: { isDemo: false } }),
    prisma.retailer.count({ where: { isDemo: false, status: "CONNECTED", enabled: true } }),
    prisma.retailer.count({ where: { isDemo: false, status: "ERROR" } }),
    prisma.offer.count({ where: { isDemo: false, lastVerifiedAt: { lt: staleBefore } } }),
    prisma.syncJob.findFirst({ orderBy: { startedAt: "desc" } }),
    prisma.retailer.findFirst({ where: { lastSyncAt: { not: null } }, orderBy: { lastSyncAt: "desc" }, select: { lastSyncAt: true } }),
    prisma.searchHistory.count({ where: { createdAt: { gte: since30 } } }),
    prisma.priceAlert.count(),
  ]);

  const catalogHealth = {
    retailersTotal,
    retailersConnected,
    retailersError,
    staleOffers,
    lastSyncAt: lastSyncJob?.startedAt.toISOString() ?? lastSyncRetailer?.lastSyncAt?.toISOString() ?? null,
    lastSyncStatus: lastSyncJob?.status ?? null,
    lastSyncProvider: lastSyncJob?.provider ?? null,
    searches30: searchesTotal,
    alertsTotal,
  };

  return {
    metrics: {
      totalUsers: users.length,
      plusActive,
      freeUsers: Math.max(0, users.length - plusActive),
      mrrCents,
      revenue30Cents,
      revenueAllCents,
      products,
      offers,
      wishlistItems,
      alerts,
      clicks30: clicks30.length,
      conversionRate,
      conversionValue30,
      conversionsAll: clicksAll.filter((c) => c.converted).length,
      errorsUnresolved: errorCount,
    },
    funnel: { searches: searchRows, productViews: viewRows, dealClicks: clickRows, wishlistAdds },
    catalogHealth,
    eventCounts: [...eventCounts.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    activitySeries,
    signupSeries,
    recentPayments: recentPayments.map((p) => ({
      id: p.id,
      provider: p.provider,
      type: p.type,
      status: p.status,
      amount: p.amount,
      currency: p.currency,
      receivedAt: p.receivedAt.toISOString(),
      userEmail: p.user?.email ?? null,
    })),
    auditLogs: auditLogs.map((l) => ({
      id: l.id,
      action: l.action,
      targetType: l.targetType,
      targetId: l.targetId,
      meta: l.meta,
      createdAt: l.createdAt.toISOString(),
      actorName: l.actor?.displayName ?? "System",
    })),
    generatedAt: now.toISOString(),
  };
}

export async function getAdminUsers(search?: string) {
  const q = (search ?? "").trim().toLowerCase().slice(0, 80);
  const users = await prisma.user.findMany({
    include: {
      subscription: true,
      preferences: true,
      _count: { select: { wishlistItems: true, priceAlerts: true, sessions: true, searchHistory: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return users
    .filter((u) => !q || u.email.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q))
    .map((u) => {
      const ent = getEntitlements(u.subscription);
      return {
        id: u.id,
        email: u.email,
        username: u.username,
        displayName: u.displayName,
        role: u.role,
        emailVerified: Boolean(u.emailVerified),
        createdAt: u.createdAt.toISOString(),
        plan: ent.plan,
        subscriptionStatus: u.subscription?.status ?? "ACTIVE",
        cancelAtPeriodEnd: Boolean(u.subscription?.cancelAtPeriodEnd),
        provider: u.subscription?.provider ?? "none",
        wishlistCount: u._count.wishlistItems,
        alertCount: u._count.priceAlerts,
        sessionCount: u._count.sessions,
        searchCount: u._count.searchHistory,
        theme: u.preferences?.theme ?? "dark",
      };
    });
}

export async function getAdminCatalog() {
  const products = await prisma.product.findMany({
    include: {
      category: { include: { parent: true } },
      variants: { orderBy: { sortOrder: "asc" } },
      offers: { include: { retailer: true } },
      featuredDeal: true,
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });
  return products.map((p) => {
    const verified = p.offers.filter((o) => !o.isDemo && o.retailer.status === "CONNECTED" && o.retailer.enabled);
    const best = [...verified].sort((a, b) => a.price + (a.shippingCost ?? 0) - (b.price + (b.shippingCost ?? 0)))[0] ?? null;
    const highest = verified.length ? Math.max(...verified.map((o) => o.price)) : null;
    const maxDiscount = verified.reduce<number | null>((max, o) => {
      const d = discountPercent(o.price, o.originalPrice);
      return d != null && (max == null || d > max) ? d : max;
    }, null);
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      brand: p.brand,
      model: p.model ?? null,
      source: p.source,
      externalKey: p.externalKey ?? null,
      category: p.category.parent ? `${p.category.parent.name} › ${p.category.name}` : p.category.name,
      categorySlug: p.category.slug,
      imageUrl: p.imageUrl,
      isActive: p.isActive,
      isDemo: p.isDemo,
      featured: Boolean(p.featuredDeal?.active),
      featuredNote: p.featuredDeal?.note ?? null,
      createdAt: p.createdAt.toISOString(),
      variantCount: p.variants.length,
      offerCount: verified.length,
      hiddenOffers: p.offers.length - verified.length,
      lowestPrice: best ? best.price + (best.shippingCost ?? 0) : null,
      highestPrice: highest,
      maxDiscount,
      rating: p.rating,
      ratingSource: p.ratingSource ?? null,
      retailers: [...new Set(verified.map((o) => o.retailer.name))],
      offers: verified
        .map((o) => ({
          id: o.id,
          retailer: o.retailer.name,
          retailerSlug: o.retailer.slug,
          variant: p.variants.find((v) => v.id === o.variantId)?.name ?? "",
          price: o.price,
          originalPrice: o.originalPrice,
          shippingCost: o.shippingCost,
          condition: o.condition || "NEW",
          discount: discountPercent(o.price, o.originalPrice),
          availability: o.availability,
          isDemo: o.isDemo,
          destinationHost: o.destinationHost ?? null,
          hasDirectUrl: Boolean(o.url),
          lastVerifiedAt: o.lastVerifiedAt.toISOString(),
        }))
        .sort((a, b) => a.price + (a.shippingCost ?? 0) - (b.price + (b.shippingCost ?? 0))),
      features: safeParseArray(p.features),
    };
  });
}

/** Data-quality report used by the admin catalog tools. */
export async function getCatalogQualityReport() {
  const [products, offers, retailers] = await Promise.all([
    prisma.product.findMany({
      where: { isDemo: false },
      select: { id: true, slug: true, name: true, brand: true, isActive: true, source: true, updatedAt: true, _count: { select: { offers: true, variants: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.offer.findMany({
      where: { isDemo: false },
      select: { id: true, price: true, originalPrice: true, shippingCost: true, condition: true, availability: true, url: true, destinationHost: true, providerDealId: true, lastVerifiedAt: true, retailer: { select: { name: true, status: true, provider: true } }, product: { select: { name: true, slug: true } } },
    }),
    prisma.retailer.findMany({ where: { isDemo: false }, select: { id: true, slug: true, name: true, status: true, lastSyncAt: true, lastError: true, _count: { select: { offers: true } } } }),
  ]);
  const dayMs = 86_400_000;
  const now = Date.now();
  const byName = new Map<string, typeof products>();
  for (const p of products) {
    const key = `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}|${p.brand.toLowerCase().trim()}`;
    const list = byName.get(key) ?? [];
    list.push(p);
    byName.set(key, list);
  }
  const duplicateGroups = [...byName.values()]
    .filter((g) => g.length > 1)
    .map((g) => ({ key: `${g[0].brand} · ${g[0].name}`, products: g.map((p) => ({ id: p.id, slug: p.slug, name: p.name, brand: p.brand, offers: p._count.offers })) }));
  return {
    totals: { products: products.length, offers: offers.length, retailers: retailers.length },
    productsWithoutOffers: products.filter((p) => p._count.offers === 0).map((p) => ({ id: p.id, slug: p.slug, name: p.name, brand: p.brand, active: p.isActive })),
    offersWithoutOriginalPrice: offers.filter((o) => o.originalPrice == null).length,
    offersMissingDestination: offers.filter((o) => !o.url || !/^https:\/\//i.test(o.url)).map((o) => ({ id: o.id, product: o.product.name, retailer: o.retailer.name })),
    cheapSharkOffersMissingDealId: offers.filter((o) => o.retailer.provider === "cheapshark" && !o.providerDealId).length,
    staleOffers: offers.filter((o) => now - o.lastVerifiedAt.getTime() > 7 * dayMs).length,
    offersOutOfStock: offers.filter((o) => o.availability === "OUT_OF_STOCK").length,
    unknownAvailability: offers.filter((o) => o.availability === "UNKNOWN").length,
    retailersConnectedWithNoOffers: retailers.filter((r) => r.status === "CONNECTED" && r._count.offers === 0).map((r) => ({ id: r.id, slug: r.slug, name: r.name })),
    retailersInError: retailers.filter((r) => r.status === "ERROR").map((r) => ({ id: r.id, slug: r.slug, name: r.name, lastError: r.lastError, lastSyncAt: r.lastSyncAt?.toISOString() ?? null })),
    duplicateGroups,
  };
}

export async function getAdminAnalytics() {
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * DAY_MS);

  const [searchRows, events30, clicks, topViews, topSearchesRows] = await Promise.all([
    prisma.searchHistory.findMany({ where: { createdAt: { gte: since30 } }, select: { query: true, resultCount: true, createdAt: true } }),
    prisma.analyticsEvent.findMany({ where: { createdAt: { gte: since30 } }, select: { type: true, entityId: true, createdAt: true } }),
    prisma.affiliateClick.findMany({
      where: { createdAt: { gte: since30 } },
      include: {
        retailer: { select: { name: true, slug: true, color: true } },
        offer: { select: { price: true, isDemo: true, product: { select: { name: true, slug: true } } } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.analyticsEvent.groupBy({
      by: ["entityId"],
      where: { createdAt: { gte: since30 }, type: { in: ["PRODUCT_VIEW", "DEAL_CLICK", "WISHLIST_ADD"] }, entityType: "product" },
      _count: { _all: true },
      orderBy: { _count: { entityId: "desc" } },
      take: 10,
    }),
    prisma.searchHistory.findMany({ where: { createdAt: { gte: since30 } }, select: { query: true } }),
  ]);

  const searchMap = new Map<string, { query: string; count: number; zeroResults: number }>();
  for (const row of searchRows) {
    const q = row.query.trim().toLowerCase();
    if (!q) continue;
    const existing = searchMap.get(q) ?? { query: q, count: 0, zeroResults: 0 };
    existing.count++;
    if (row.resultCount === 0) existing.zeroResults++;
    searchMap.set(q, existing);
  }
  const topSearches = [...searchMap.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  const zeroSearchQueries = [...searchMap.values()].filter((s) => s.zeroResults > 0).sort((a, b) => b.zeroResults - a.zeroResults).slice(0, 8);

  const productSlugs = topViews.map((t) => t.entityId).filter((id): id is string => Boolean(id));
  const products = await prisma.product.findMany({ where: { slug: { in: productSlugs } }, select: { slug: true, name: true, brand: true } });
  const productBySlug = new Map(products.map((p) => [p.slug, p]));

  const eventSlices = new Map<string, number>();
  for (const e of events30) eventSlices.set(e.type, (eventSlices.get(e.type) ?? 0) + 1);

  const clickCount = clicks.length;
  const conversions = clicks.filter((c) => c.converted);
  const conversionValue = conversions.reduce((a, c) => a + (c.conversionValue ?? 0), 0);

  const byRetailer = new Map<string, { name: string; slug: string; color: string; clicks: number; conversions: number; value: number }>();
  for (const c of clicks) {
    const existing = byRetailer.get(c.retailer.slug) ?? { name: c.retailer.name, slug: c.retailer.slug, color: c.retailer.color, clicks: 0, conversions: 0, value: 0 };
    existing.clicks++;
    if (c.converted) {
      existing.conversions++;
      existing.value += c.conversionValue ?? 0;
    }
    byRetailer.set(c.retailer.slug, existing);
  }

  return {
    totalSearches: searchRows.length,
    topSearches,
    zeroSearchQueries,
    topProducts: topViews.map((t) => ({
      slug: t.entityId ?? "",
      name: t.entityId ? productBySlug.get(t.entityId)?.name ?? t.entityId : "Unknown",
      brand: t.entityId ? productBySlug.get(t.entityId)?.brand ?? "" : "",
      events: t._count._all,
    })),
    eventSlices: [...eventSlices.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    activitySeries: buildDaySeries(30, events30),
    searchSeries: buildDaySeries(30, searchRows),
    affiliate: {
      clicks: clickCount,
      conversions: conversions.length,
      conversionRate: clickCount > 0 ? Math.round((conversions.length / clickCount) * 1000) / 10 : 0,
      conversionValue,
      byRetailer: [...byRetailer.values()].sort((a, b) => b.clicks - a.clicks),
      recentClicks: clicks.slice(0, 12).map((c) => ({
        id: c.id,
        retailer: c.retailer.name,
        productName: c.offer.product.name,
        productSlug: c.offer.product.slug,
        price: c.offer.price,
        isDemo: c.offer.isDemo,
        converted: c.converted,
        conversionValue: c.conversionValue,
        subId: c.subId,
        createdAt: c.createdAt.toISOString(),
      })),
    },
    soonestUnused: topSearchesRows.length,
  };
}

export async function getAdminErrors() {
  const [errors, outbox] = await Promise.all([
    prisma.errorLog.findMany({ orderBy: [{ resolved: "asc" }, { createdAt: "desc" }], take: 60 }),
    prisma.emailOutbox.findMany({ orderBy: { createdAt: "desc" }, take: 12 }),
  ]);
  return {
    errors: errors.map((e) => ({
      id: e.id,
      level: e.level,
      message: e.message,
      context: e.context,
      path: e.path,
      resolved: e.resolved,
      createdAt: e.createdAt.toISOString(),
    })),
    outbox: outbox.map((o) => ({
      id: o.id,
      to: o.to,
      subject: o.subject,
      kind: o.kind,
      provider: o.provider,
      deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
      error: o.error,
      createdAt: o.createdAt.toISOString(),
    })),
    emailConfigured: Boolean(process.env.RESEND_API_KEY),
  };
}
