import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentUserMock } = vi.hoisted(() => ({ getCurrentUserMock: vi.fn() }));

// admin.ts only needs getCurrentUser from the auth module (which otherwise reads
// Next.js request cookies). Mocking it lets us exercise the server-side guards.
vi.mock("../src/lib/auth", () => ({
  getCurrentUser: (...args: unknown[]) => getCurrentUserMock(...args),
}));

import { prisma } from "../src/lib/prisma";
import {
  AdminAuthError,
  getAdminAnalytics,
  getAdminCatalog,
  getAdminErrors,
  getAdminOverview,
  getAdminUsers,
  logAdminAudit,
  requireAdmin,
} from "../src/lib/admin";
import { createCatalog, createExtraProduct, createUser, resetDb, type CatalogFixture } from "./helpers/fixtures";

let fx: CatalogFixture;

beforeEach(async () => {
  getCurrentUserMock.mockReset();
  await resetDb();
  fx = await createCatalog();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("requireAdmin — server-side admin gate", () => {
  it("rejects anonymous callers with 401", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    await expect(requireAdmin()).rejects.toMatchObject({ status: 401 });
    try {
      await requireAdmin();
    } catch (err) {
      expect(err).toBeInstanceOf(AdminAuthError);
      expect((err as AdminAuthError).message).toMatch(/sign in/i);
    }
  });

  it("rejects signed-in non-admin users with 403", async () => {
    const shopper = await createUser({ plan: "PLUS" });
    getCurrentUserMock.mockResolvedValue(shopper);
    await expect(requireAdmin()).rejects.toMatchObject({ status: 403 });
    try {
      await requireAdmin();
    } catch (err) {
      expect(err).toBeInstanceOf(AdminAuthError);
      expect((err as AdminAuthError).status).toBe(403);
    }
  });

  it("returns the admin user for administrators", async () => {
    const admin = await createUser({ role: "ADMIN", plan: "PLUS" });
    getCurrentUserMock.mockResolvedValue(admin);
    await expect(requireAdmin()).resolves.toBe(admin);
    expect(getCurrentUserMock).toHaveBeenCalled();
  });
});

describe("logAdminAudit", () => {
  it("records an audit row with actor and JSON metadata", async () => {
    const admin = await createUser({ role: "ADMIN" });
    await logAdminAudit({ actorId: admin.id, action: "product.update", targetType: "product", targetId: fx.backpack.product.id, meta: { featured: true } });
    const rows = await prisma.adminAuditLog.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: admin.id, action: "product.update", targetType: "product", targetId: fx.backpack.product.id });
    expect(JSON.parse(rows[0].meta)).toEqual({ featured: true });
  });
});

describe("getAdminOverview", () => {
  it("computes metrics, revenue, funnel, conversion and series from real rows", async () => {
    const admin = await createUser({ role: "ADMIN", displayName: "Avery Admin" });
    const plusUser = await createUser({ plan: "PLUS", displayName: "Plus Shopper" });
    await createUser({ plan: "FREE", displayName: "Free Shopper" });
    await prisma.paymentEvent.create({
      data: {
        provider: "stripe",
        providerEventId: "evt_admin_invoice_paid",
        type: "invoice.paid",
        status: "PROCESSED",
        amount: 1500,
        currency: "USD",
        payload: "{}",
        userId: plusUser.id,
        processedAt: new Date(),
      },
    });

    await prisma.analyticsEvent.createMany({
      data: [
        { type: "SEARCH", createdAt: new Date() },
        { type: "SEARCH", createdAt: new Date() },
        { type: "PRODUCT_VIEW", entityType: "product", entityId: fx.headphones.product.id, createdAt: new Date() },
        { type: "DEAL_CLICK", entityType: "product", entityId: fx.headphones.product.id, createdAt: new Date() },
        { type: "WISHLIST_ADD", entityType: "product", entityId: fx.backpack.product.id, createdAt: new Date() },
      ],
    });
    await prisma.affiliateClick.createMany({
      data: [
        {
          offerId: fx.headphones.blackAmazonOffer.id,
          retailerId: fx.retailers.amazon.id,
          destinationUrl: "https://www.amazon.com/dp/DEMO-HP-BLK",
          subId: "sub_admin_1",
          converted: true,
          conversionValue: 500,
          conversionCurrency: "USD",
          convertedAt: new Date(),
        },
        {
          offerId: fx.headphones.blackWalmartOffer.id,
          retailerId: fx.retailers.walmart.id,
          destinationUrl: "https://www.walmart.com/ip/DEMO-HP-BLK",
          subId: "sub_admin_2",
          converted: false,
        },
      ],
    });
    await prisma.errorLog.create({ data: { level: "error", message: "Something broke", path: "/api/test" } });
    await prisma.errorLog.create({ data: { level: "warn", message: "Already handled", resolved: true } });
    await logAdminAudit({ actorId: admin.id, action: "offer.update", targetType: "offer", targetId: fx.backpack.amazonOffer.id });

    const overview = await getAdminOverview();

    expect(overview.metrics).toMatchObject({
      totalUsers: 3,
      plusActive: 1,
      freeUsers: 2,
      mrrCents: 1500,
      revenue30Cents: 1500,
      revenueAllCents: 1500,
      products: 4,
      offers: 8,
      wishlistItems: 0,
      alerts: 0,
      clicks30: 2,
      conversionRate: 50,
      conversionValue30: 500,
      conversionsAll: 1,
      errorsUnresolved: 1,
    });
    expect(overview.funnel).toEqual({ searches: 2, productViews: 1, dealClicks: 1, wishlistAdds: 1 });
    expect(overview.eventCounts[0]).toEqual({ type: "SEARCH", count: 2 });
    expect(overview.activitySeries).toHaveLength(14);
    expect(overview.signupSeries).toHaveLength(14);
    expect(overview.signupSeries[overview.signupSeries.length - 1].value).toBe(3);
    expect(overview.recentPayments).toHaveLength(1);
    expect(overview.recentPayments[0]).toMatchObject({ provider: "stripe", type: "invoice.paid", amount: 1500, userEmail: plusUser.email });
    expect(overview.auditLogs[0]).toMatchObject({ action: "offer.update", actorName: "Avery Admin" });
    expect(Date.parse(overview.generatedAt)).not.toBeNaN();
  });

  it("handles an empty database without dividing by zero", async () => {
    await resetDb();
    const overview = await getAdminOverview();
    expect(overview.metrics).toMatchObject({ totalUsers: 0, plusActive: 0, mrrCents: 0, conversionRate: 0, clicks30: 0 });
    expect(overview.recentPayments).toEqual([]);
    expect(overview.auditLogs).toEqual([]);
  });
});

describe("getAdminUsers", () => {
  it("returns plan, usage counts and supports search filtering", async () => {
    const admin = await createUser({ role: "ADMIN", displayName: "Avery Admin", email: "avery@test.example", username: "avery_admin" });
    const plusUser = await createUser({ plan: "PLUS", displayName: "Plus Person", email: "plus@test.example", username: "plus_person" });
    await createUser({ plan: "FREE", displayName: "Sam Shopper", email: "sam@test.example", username: "sam_shops" });
    await prisma.wishlistItem.create({ data: { userId: plusUser.id, productId: fx.backpack.product.id } });
    await prisma.priceAlert.create({ data: { userId: plusUser.id, productId: fx.headphones.product.id, variantId: fx.headphones.black.id, targetPrice: 9000 } });
    await prisma.searchHistory.create({ data: { userId: plusUser.id, query: "headphones", resultCount: 1 } });

    const all = await getAdminUsers();
    expect(all).toHaveLength(3);
    const plus = all.find((u) => u.id === plusUser.id)!;
    expect(plus).toMatchObject({
      email: "plus@test.example",
      username: "plus_person",
      role: "USER",
      emailVerified: true,
      plan: "PLUS",
      subscriptionStatus: "ACTIVE",
      cancelAtPeriodEnd: false,
      provider: "none",
      wishlistCount: 1,
      alertCount: 1,
      searchCount: 1,
    });
    const free = all.find((u) => u.username === "sam_shops")!;
    expect(free).toMatchObject({ plan: "FREE", role: "USER", wishlistCount: 0 });

    const searched = await getAdminUsers("SAM");
    expect(searched.map((u) => u.username)).toEqual(["sam_shops"]);
    expect((await getAdminUsers("avery")).map((u) => u.role)).toEqual(["ADMIN"]);
    expect(await getAdminUsers("no-such-user")).toEqual([]);
    expect(admin.role).toBe("ADMIN");
  });

  it("reflects a canceled-at-period-end subscription from entitlements", async () => {
    const user = await createUser({ plan: "PLUS", currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) });
    await prisma.subscription.update({ where: { userId: user.id }, data: { cancelAtPeriodEnd: true } });
    const row = (await getAdminUsers(user.email))[0];
    expect(row).toMatchObject({ plan: "PLUS", cancelAtPeriodEnd: true, subscriptionStatus: "ACTIVE" });
  });
});

describe("getAdminCatalog", () => {
  it("lists active and inactive products with offer, variant and demo breakdowns", async () => {
    await createExtraProduct(1);
    const catalog = await getAdminCatalog();
    expect(catalog).toHaveLength(6);

    const headphones = catalog.find((p) => p.slug === "aurel-quiet-wireless-headphones")!;
    expect(headphones).toMatchObject({
      brand: "Aurel",
      category: "Technology",
      isActive: true,
      isDemo: true,
      featured: false,
      variantCount: 2,
      offerCount: 3,
      demoOffers: 3,
      liveOffers: 0,
      lowestPrice: 11000,
      highestPrice: 12500,
      maxDiscount: 27,
      rating: 4.6,
    });
    expect(headphones.retailers.sort()).toEqual(["Amazon", "Walmart"]);
    expect(headphones.offers.map((o) => o.price)).toEqual([11000, 12000, 12500]);
    expect(headphones.offers[0]).toMatchObject({ retailer: "Amazon", variant: "Arctic White", discount: 27, availability: "IN_STOCK", isDemo: true });
    expect(headphones.features).toEqual(["Wireless", "Noise cancelling", "Bluetooth 5.3"]);

    const pack = catalog.find((p) => p.slug === "trailhead-daypack-20l")!;
    expect(pack).toMatchObject({ featured: true, featuredNote: "Editor pick", maxDiscount: null, liveOffers: 0 });
    expect(pack.offers[0].discount).toBeNull();

    const inactive = catalog.find((p) => p.slug === "retired-demo-product")!;
    expect(inactive.isActive).toBe(false);

    // Inactive products are sorted last.
    expect(catalog[catalog.length - 1].isActive).toBe(false);
  });

  it("reports live vs demo offers per product after a live feed is present", async () => {
    await prisma.offer.update({ where: { id: fx.backpack.amazonOffer.id }, data: { isDemo: false } });
    const pack = (await getAdminCatalog()).find((p) => p.slug === "trailhead-daypack-20l")!;
    expect(pack).toMatchObject({ offerCount: 1, demoOffers: 0, liveOffers: 1, isDemo: true });
  });
});

describe("getAdminAnalytics", () => {
  it("aggregates searches, zero-result queries, product events and affiliate clicks", async () => {
    const user = await createUser({ plan: "FREE" });
    const recent = new Date();
    await prisma.searchHistory.createMany({
      data: [
        { userId: user.id, query: "wireless headphones", resultCount: 1, createdAt: recent },
        { userId: user.id, query: "Wireless Headphones", resultCount: 2, createdAt: recent },
        { userId: user.id, query: "hoverboard", resultCount: 0, createdAt: recent },
        { query: "old search", resultCount: 0, createdAt: new Date(Date.now() - 45 * 86_400_000) },
      ],
    });
    await prisma.analyticsEvent.createMany({
      data: [
        { type: "PRODUCT_VIEW", entityType: "product", entityId: "aurel-quiet-wireless-headphones", createdAt: recent },
        { type: "PRODUCT_VIEW", entityType: "product", entityId: "aurel-quiet-wireless-headphones", createdAt: recent },
        { type: "DEAL_CLICK", entityType: "product", entityId: "aurel-quiet-wireless-headphones", createdAt: recent },
        { type: "WISHLIST_ADD", entityType: "product", entityId: "stride-daily-runner", createdAt: recent },
      ],
    });
    await prisma.affiliateClick.createMany({
      data: [
        {
          offerId: fx.headphones.blackAmazonOffer.id,
          retailerId: fx.retailers.amazon.id,
          userId: user.id,
          destinationUrl: "https://www.amazon.com/dp/DEMO-HP-BLK",
          subId: "sub_analytics_1",
          converted: true,
          conversionValue: 1200,
          conversionCurrency: "USD",
          convertedAt: recent,
          createdAt: recent,
        },
        {
          offerId: fx.headphones.blackWalmartOffer.id,
          retailerId: fx.retailers.walmart.id,
          userId: user.id,
          destinationUrl: "https://www.walmart.com/ip/DEMO-HP-BLK",
          subId: "sub_analytics_2",
          converted: false,
          createdAt: recent,
        },
        {
          offerId: fx.headphones.blackWalmartOffer.id,
          retailerId: fx.retailers.walmart.id,
          destinationUrl: "https://www.walmart.com/ip/DEMO-HP-BLK",
          subId: "sub_analytics_old",
          converted: true,
          conversionValue: 999,
          createdAt: new Date(Date.now() - 45 * 86_400_000),
        },
      ],
    });

    const analytics = await getAdminAnalytics();
    expect(analytics.totalSearches).toBe(3);
    expect(analytics.topSearches[0]).toEqual({ query: "wireless headphones", count: 2, zeroResults: 0 });
    expect(analytics.zeroSearchQueries).toEqual([{ query: "hoverboard", count: 1, zeroResults: 1 }]);
    expect(analytics.topSearches.map((s) => s.query)).not.toContain("old search");

    expect(analytics.topProducts[0]).toEqual({
      slug: "aurel-quiet-wireless-headphones",
      name: "Aurel Quiet Wireless Headphones",
      brand: "Aurel",
      events: 3,
    });
    expect(analytics.eventSlices[0]).toEqual({ type: "PRODUCT_VIEW", count: 2 });

    expect(analytics.affiliate).toMatchObject({ clicks: 2, conversions: 1, conversionRate: 50, conversionValue: 1200 });
    expect(analytics.affiliate.byRetailer.map((r) => r.slug)).toEqual(["walmart", "amazon"]);
    expect(analytics.affiliate.recentClicks).toHaveLength(2);
    expect(analytics.affiliate.recentClicks.some((c) => c.subId === "sub_analytics_1" && c.isDemo && c.converted && c.productName === "Aurel Quiet Wireless Headphones")).toBe(true);
    expect(analytics.activitySeries).toHaveLength(30);
    expect(analytics.searchSeries).toHaveLength(30);
  });
});

describe("getAdminErrors", () => {
  it("lists unresolved errors first, the email outbox and configuration state", async () => {
    const savedKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      await prisma.errorLog.create({ data: { level: "error", message: "Unresolved error", path: "/api/a", context: "stack" } });
      await prisma.errorLog.create({ data: { level: "warn", message: "Resolved error", resolved: true } });
      await prisma.emailOutbox.create({
        data: { to: "user@test.example", subject: "Verify your email", kind: "VERIFY_EMAIL", text: "Verify: https://example.test/verify", provider: "outbox", deliveredAt: new Date() },
      });

      const data = await getAdminErrors();
      expect(data.errors).toHaveLength(2);
      expect(data.errors[0]).toMatchObject({ message: "Unresolved error", resolved: false, level: "error", path: "/api/a" });
      expect(data.errors[1].resolved).toBe(true);
      expect(data.outbox).toHaveLength(1);
      expect(data.outbox[0]).toMatchObject({ to: "user@test.example", subject: "Verify your email", kind: "VERIFY_EMAIL", provider: "outbox" });
      expect(data.outbox[0].deliveredAt).toBeTruthy();
      expect(data.emailConfigured).toBe(false);

      process.env.RESEND_API_KEY = "re_test_key";
      expect((await getAdminErrors()).emailConfigured).toBe(true);
    } finally {
      if (savedKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = savedKey;
    }
  });
});
