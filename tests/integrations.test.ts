import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import {
  adapterEnvStatus,
  DemoFeedAdapter,
  feedOfferSchema,
  feedSchema,
  getAdapter,
  LicensedFeedAdapter,
  listAdapterSlugs,
  registerAdapter,
  syncAllRetailers,
  syncRetailer,
  testRetailerConnection,
} from "../src/lib/integrations";
import { createCatalog, createUser, resetDb, type CatalogFixture } from "./helpers/fixtures";

const GENERATED_AT = "2026-12-31T12:00:00.000Z";
const ENV_KEYS = ["WALMART_FEED_URL", "WALMART_FEED_TOKEN"] as const;
const savedEnv: Record<string, string | undefined> = {};

function validWalmartFeed() {
  return {
    retailer: "walmart",
    generatedAt: GENERATED_AT,
    offers: [
      // Existing Walmart offer for Midnight Black headphones → updated.
      {
        sku: "T-HP-BLK",
        price: 9900,
        originalPrice: 15000,
        shippingCost: 0,
        availability: "IN_STOCK",
        url: "https://www.walmart.com/ip/LIVE-HP-BLK",
        affiliateUrl: "https://affiliates.example/click/hp-blk",
      },
      // Existing Walmart offer for the running shoes → updated.
      { sku: "T-RS-BLU", price: 6500, originalPrice: null, url: "https://www.walmart.com/ip/LIVE-RS-BLU" },
      // No Walmart offer yet for the backpack → created.
      { sku: "T-BP-SLT", price: 4200, originalPrice: 5000, shippingCost: 0, availability: "LOW_STOCK", url: "https://www.walmart.com/ip/LIVE-BP-SLT" },
      // Unknown SKU → skipped.
      { sku: "NOT-IN-CATALOG", price: 1000, url: "https://www.walmart.com/ip/UNKNOWN" },
      // Duplicate SKU in the same feed → skipped.
      { sku: "T-HP-BLK", price: 100, url: "https://www.walmart.com/ip/DUPLICATE" },
      // Non-HTTPS URL → skipped.
      { sku: "T-VC-WHT", price: 5000, url: "http://insecure.example/item" },
    ],
  };
}

let server: Server;
let baseUrl = "";
let lastAuthHeader: string | undefined;

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

function handle(req: IncomingMessage, res: ServerResponse) {
  lastAuthHeader = req.headers.authorization;
  const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  switch (pathname) {
    case "/valid/walmart":
      return sendJson(res, 200, validWalmartFeed());
    case "/invalid-json/walmart":
      res.statusCode = 200;
      res.setHeader("content-type", "application/json");
      return res.end("this is { not valid json");
    case "/bad-schema/walmart":
      return sendJson(res, 200, { retailer: "walmart", offers: [{ sku: "T-HP-BLK", price: "free" }] });
    case "/server-error/walmart":
      res.statusCode = 500;
      return res.end("upstream exploded");
    case "/wrong-retailer/walmart":
      return sendJson(res, 200, { retailer: "amazon", offers: [] });
    case "/empty/walmart":
      return sendJson(res, 200, { retailer: "walmart", offers: [] });
    default:
      res.statusCode = 404;
      return res.end("not found");
  }
}

beforeAll(async () => {
  server = createServer(handle);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

let fx: CatalogFixture;

beforeEach(async () => {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  lastAuthHeader = undefined;
  await resetDb();
  fx = await createCatalog();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

describe("feed schema validation", () => {
  it("accepts a valid nested feed", () => {
    const parsed = feedSchema.safeParse(validWalmartFeed());
    expect(parsed.success).toBe(true);
  });

  it("accepts optional fields being omitted or null", () => {
    const offer = { sku: "ABC", price: 1500, url: "https://example.com/p", originalPrice: null, shippingCost: null, affiliateUrl: null };
    expect(feedOfferSchema.safeParse(offer).success).toBe(true);
    expect(feedSchema.safeParse({ offers: [offer] }).success).toBe(true); // retailer + generatedAt optional
    expect(feedOfferSchema.safeParse({ ...offer, availability: "OUT_OF_STOCK" }).success).toBe(true);
  });

  it.each([
    ["missing offers", { retailer: "walmart" }],
    ["offers not an array", { offers: "none" }],
    ["missing sku", { offers: [{ price: 100, url: "https://example.com" }] }],
    ["empty sku", { offers: [{ sku: "", price: 100, url: "https://example.com" }] }],
    ["non-integer price", { offers: [{ sku: "A", price: 12.5, url: "https://example.com" }] }],
    ["string price", { offers: [{ sku: "A", price: "12", url: "https://example.com" }] }],
    ["zero price", { offers: [{ sku: "A", price: 0, url: "https://example.com" }] }],
    ["negative price", { offers: [{ sku: "A", price: -100, url: "https://example.com" }] }],
    ["invalid availability", { offers: [{ sku: "A", price: 100, url: "https://example.com", availability: "MAYBE" }] }],
    ["invalid offer url", { offers: [{ sku: "A", price: 100, url: "not-a-url" }] }],
    ["negative shipping", { offers: [{ sku: "A", price: 100, url: "https://example.com", shippingCost: -1 }] }],
    ["invalid generatedAt", { generatedAt: "yesterday", offers: [] }],
  ])("rejects %s", (_label, payload) => {
    expect(feedSchema.safeParse(payload).success).toBe(false);
  });
});

describe("LicensedFeedAdapter configuration", () => {
  const adapter = new LicensedFeedAdapter("walmart");
  const ctx = (env: Record<string, string | undefined>) => ({ slug: "walmart", env });

  it("requires HTTPS and a bearer token for remote feeds", () => {
    expect(adapter.requiredEnv).toEqual(["WALMART_FEED_URL", "WALMART_FEED_TOKEN"]);
    expect(adapter.isConfigured(ctx({}))).toBe(false);
    expect(adapter.isConfigured(ctx({ WALMART_FEED_URL: "not a url" }))).toBe(false);
    expect(adapter.isConfigured(ctx({ WALMART_FEED_URL: "http://feeds.example.com/walmart.json", WALMART_FEED_TOKEN: "t" }))).toBe(false);
    expect(adapter.isConfigured(ctx({ WALMART_FEED_URL: "https://feeds.example.com/walmart.json" }))).toBe(false);
    expect(adapter.isConfigured(ctx({ WALMART_FEED_URL: "https://feeds.example.com/walmart.json", WALMART_FEED_TOKEN: "t" }))).toBe(true);
    expect(adapter.isConfigured(ctx({ WALMART_FEED_URL: "https://feeds.example.com/walmart.json", WALMART_FEED_TOKEN: "   " }))).toBe(false);
  });

  it("allows plain HTTP only on local hosts (local feed development)", () => {
    expect(adapter.isConfigured(ctx({ WALMART_FEED_URL: "http://127.0.0.1:4000/feed" }))).toBe(true);
    expect(adapter.isConfigured(ctx({ WALMART_FEED_URL: "http://localhost:4000/feed" }))).toBe(true);
    expect(adapter.isConfigured(ctx({ WALMART_FEED_URL: "http://10.0.0.5/feed" }))).toBe(false);
  });

  it("explains missing configuration in adapterEnvStatus", () => {
    expect(adapterEnvStatus("walmart")).toEqual({
      configured: false,
      missing: ["WALMART_FEED_URL", "WALMART_FEED_TOKEN"],
      requiredEnv: ["WALMART_FEED_URL", "WALMART_FEED_TOKEN"],
    });
    expect(adapterEnvStatus("not-a-retailer")).toEqual({ configured: false, missing: [], requiredEnv: [] });
  });

  it("throws clear errors before making a request when configuration is invalid", async () => {
    await expect(adapter.fetchOffers(ctx({}))).rejects.toThrow(/WALMART_FEED_URL is not set/);
    await expect(adapter.fetchOffers(ctx({ WALMART_FEED_URL: "http://remote.example/feed", WALMART_FEED_TOKEN: "t" }))).rejects.toThrow(/must use HTTPS/);
    await expect(adapter.fetchOffers(ctx({ WALMART_FEED_URL: "https://remote.example/feed" }))).rejects.toThrow(/WALMART_FEED_TOKEN is required/);
  });

  it("keeps the demo adapter free of any live source", async () => {
    const demo = new DemoFeedAdapter("amazon");
    expect(demo.kind).toBe("demo");
    expect(demo.isConfigured()).toBe(false);
    expect(await demo.fetchOffers()).toEqual({ retailer: "amazon", offers: [] });
  });

  it("registers adapters for all supported retailers and supports adding new ones", () => {
    expect(listAdapterSlugs()).toEqual([
      "amazon", "walmart", "target", "nike", "adidas", "bestbuy", "dicks", "ebay", "newbalance", "footlocker", "underarmour",
    ]);
    expect(getAdapter("walmart")).toBeInstanceOf(LicensedFeedAdapter);
    expect(getAdapter("unknown-retailer")).toBeNull();
    const custom = new DemoFeedAdapter("vitest-custom");
    registerAdapter(custom);
    expect(getAdapter("vitest-custom")).toBe(custom);
  });
});

describe("syncRetailer — demo catalog stays untouched when no feed is configured", () => {
  it("reports DEMO and leaves every offer as demo data", async () => {
    const before = await prisma.offer.findMany({ orderBy: { id: "asc" }, select: { id: true, price: true, isDemo: true } });
    const result = await syncRetailer(fx.retailers.walmart.id);
    expect(result).toMatchObject({ retailer: "walmart", status: "DEMO", processed: 0, created: 0, updated: 0, skipped: 0, pricePoints: 0, alertsTriggered: 0 });
    expect(result.message).toContain("WALMART_FEED_URL");
    expect(result.message).toMatch(/Demo catalog is unchanged/i);

    const after = await prisma.offer.findMany({ orderBy: { id: "asc" }, select: { id: true, price: true, isDemo: true } });
    expect(after).toEqual(before);
    const retailer = await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } });
    expect(retailer.status).toBe("DEMO");
    expect(retailer.lastSyncAt).not.toBeNull();
    expect(retailer.lastError).toBeNull();
    expect(retailer.requiredEnv).toBe(JSON.stringify(["WALMART_FEED_URL", "WALMART_FEED_TOKEN"]));
  });

  it("reports NOT_CONFIGURED for a non-demo retailer without a feed", async () => {
    await prisma.retailer.update({ where: { id: fx.retailers.walmart.id }, data: { isDemo: false, status: "NOT_CONFIGURED" } });
    const result = await syncRetailer(fx.retailers.walmart.id);
    expect(result.status).toBe("NOT_CONFIGURED");
    const retailer = await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } });
    expect(retailer.status).toBe("NOT_CONFIGURED");
  });

  it("reports the missing variable when only part of the feed config is set", async () => {
    process.env.WALMART_FEED_URL = "https://feeds.example.com/walmart.json";
    const result = await syncRetailer(fx.retailers.walmart.id);
    expect(result.status).toBe("DEMO");
    expect(result.message).toContain("WALMART_FEED_TOKEN");
    const retailer = await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } });
    expect(retailer.lastError).toBeNull();
  });

  it("flags an invalid feed configuration without touching demo offers", async () => {
    process.env.WALMART_FEED_URL = "http://remote.example/feed";
    process.env.WALMART_FEED_TOKEN = "t";
    const result = await syncRetailer(fx.retailers.walmart.id);
    expect(result.status).toBe("DEMO");
    expect(result.message).toMatch(/invalid/i);
    const retailer = await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } });
    expect(retailer.status).toBe("DEMO");
    expect(retailer.lastError).toMatch(/invalid/i);
    expect(await prisma.offer.count({ where: { isDemo: true } })).toBe(8);
  });

  it("handles a missing retailer gracefully", async () => {
    const result = await syncRetailer("retailer-does-not-exist");
    expect(result).toMatchObject({ retailer: "", status: "ERROR", message: "Retailer not found." });
  });

  it("reports unconfigured connection tests honestly", async () => {
    expect(await testRetailerConnection("walmart")).toEqual({
      ok: false,
      message: "Not configured. Demo catalog is in use until a licensed feed is connected.",
    });
    expect(await testRetailerConnection("not-a-retailer")).toEqual({ ok: false, message: "No adapter registered." });
  });
});

describe("syncRetailer — licensed feed sync", () => {
  it("imports offers, updates prices, records history and triggers real alerts", async () => {
    process.env.WALMART_FEED_URL = `${baseUrl}/valid/walmart`;
    const watcher = await createUser({ plan: "FREE" });
    await prisma.priceAlert.create({
      data: { userId: watcher.id, productId: fx.headphones.product.id, variantId: fx.headphones.black.id, targetPrice: 10000 },
    });

    const result = await syncRetailer(fx.retailers.walmart.id);
    expect(result).toMatchObject({
      retailer: "walmart",
      status: "CONNECTED",
      processed: 6,
      created: 1,
      updated: 2,
      skipped: 3,
      pricePoints: 3,
      alertsTriggered: 1,
    });
    expect(result.message).toBe("Synced 3 live offers (1 new, 2 updated, 3 skipped).");

    // Updated existing offer: now live data, new price.
    const hpOffer = await prisma.offer.findFirstOrThrow({
      where: { variantId: fx.headphones.black.id, retailerId: fx.retailers.walmart.id },
    });
    expect(hpOffer).toMatchObject({
      price: 9900,
      originalPrice: 15000,
      shippingCost: 0,
      availability: "IN_STOCK",
      url: "https://www.walmart.com/ip/LIVE-HP-BLK",
      affiliateUrl: "https://affiliates.example/click/hp-blk",
      isDemo: false,
    });
    expect(hpOffer.lastVerifiedAt.getTime()).toBeGreaterThan(Date.now() - 60_000);

    // Updated existing offer with nullable fields cleared.
    const shoesOffer = await prisma.offer.findFirstOrThrow({
      where: { variantId: fx.shoes.blue.id, retailerId: fx.retailers.walmart.id },
    });
    expect(shoesOffer).toMatchObject({ price: 6500, originalPrice: null, shippingCost: null, availability: "UNKNOWN", isDemo: false });

    // Created new offer for a variant that had none at this retailer.
    const packOffer = await prisma.offer.findFirstOrThrow({
      where: { variantId: fx.backpack.variant.id, retailerId: fx.retailers.walmart.id },
    });
    expect(packOffer).toMatchObject({ productId: fx.backpack.product.id, price: 4200, originalPrice: 5000, availability: "LOW_STOCK", isDemo: false });

    // The out-of-stock product was skipped (non-HTTPS URL) — no offer created for it.
    expect(
      await prisma.offer.count({ where: { variantId: fx.outOfStock.variant.id, retailerId: fx.retailers.walmart.id } })
    ).toBe(0);

    // Other retailers' offers are untouched and still labelled demo.
    const amazonOffer = await prisma.offer.findUniqueOrThrow({ where: { id: fx.headphones.blackAmazonOffer.id } });
    expect(amazonOffer).toMatchObject({ price: 12000, isDemo: true });

    // Feed-sourced price points were recorded for each synced variant.
    const feedPoints = await prisma.pricePoint.findMany({ where: { source: "FEED" }, orderBy: { price: "asc" } });
    expect(feedPoints.map((p) => p.price)).toEqual([4200, 6500, 9900]);
    expect(feedPoints.every((p) => p.variantId && p.offerId)).toBe(true);

    // Retailer connection metadata.
    const retailer = await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } });
    expect(retailer.status).toBe("CONNECTED");
    expect(retailer.lastError).toBeNull();
    expect(retailer.feedFreshnessAt).toEqual(new Date(GENERATED_AT));
    expect(retailer.lastSyncAt).not.toBeNull();

    // The real price drop (125.00 → 99.00) triggered the watcher's 100.00 target.
    const notes = await prisma.notification.findMany({ where: { userId: watcher.id } });
    expect(notes).toHaveLength(1);
    expect(notes[0].type).toBe("TARGET_REACHED");
    expect(notes[0].body).toContain("$99.00");
    expect(notes[0].body).toMatch(/Sample catalog price/i);
  });

  it("is idempotent for unchanged prices within 20 hours (no duplicate price points or alerts)", async () => {
    process.env.WALMART_FEED_URL = `${baseUrl}/valid/walmart`;
    const first = await syncRetailer(fx.retailers.walmart.id);
    expect(first.pricePoints).toBe(3);
    expect(first.alertsTriggered).toBe(0);

    const second = await syncRetailer(fx.retailers.walmart.id);
    expect(second).toMatchObject({ status: "CONNECTED", processed: 6, created: 0, updated: 3, skipped: 3, pricePoints: 0, alertsTriggered: 0 });
    expect(await prisma.pricePoint.count({ where: { source: "FEED" } })).toBe(3);
    expect(await prisma.offer.count()).toBe(9); // 8 seeded demo offers + 1 new Walmart backpack offer
  });

  it("sends the bearer token when configured and survives an empty feed", async () => {
    process.env.WALMART_FEED_URL = `${baseUrl}/empty/walmart`;
    process.env.WALMART_FEED_TOKEN = "secret-token";
    const result = await syncRetailer(fx.retailers.walmart.id);
    expect(lastAuthHeader).toBe("Bearer secret-token");
    expect(result).toMatchObject({ status: "CONNECTED", processed: 0, created: 0, updated: 0, pricePoints: 0 });
    expect(await prisma.offer.count()).toBe(8);
    expect((await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } })).status).toBe("CONNECTED");
  });

  it("marks the retailer ERROR and logs failures for each failure mode", async () => {
    const cases: [string, RegExp][] = [
      ["invalid-json", /valid JSON/],
      ["bad-schema", /failed validation/],
      ["server-error", /HTTP 500/],
      ["wrong-retailer", /Feed is for "amazon" but adapter is "walmart"/],
    ];
    for (const [path, pattern] of cases) {
      process.env.WALMART_FEED_URL = `${baseUrl}/${path}/walmart`;
      const result = await syncRetailer(fx.retailers.walmart.id);
      expect(result.status).toBe("ERROR");
      expect(result.message).toMatch(pattern);
      expect(result.message).toMatch(/^Sync failed: /);
      expect(result.processed).toBe(0);

      const retailer = await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } });
      expect(retailer.status).toBe("ERROR");
      expect(retailer.lastError).toMatch(pattern);

      // Demo offers remain intact after a failed sync.
      expect(await prisma.offer.count({ where: { isDemo: true } })).toBe(8);
    }
    const errors = await prisma.errorLog.findMany({ where: { message: "Retailer sync failed (walmart)" } });
    expect(errors).toHaveLength(cases.length);
    expect(errors.every((e) => e.path === "/api/admin/integrations" && e.context)).toBe(true);
  });

  it("returns to CONNECTED after recovering from an error and drops to NOT_CONFIGURED when the feed is removed", async () => {
    process.env.WALMART_FEED_URL = `${baseUrl}/server-error/walmart`;
    expect((await syncRetailer(fx.retailers.walmart.id)).status).toBe("ERROR");

    process.env.WALMART_FEED_URL = `${baseUrl}/valid/walmart`;
    const recovered = await syncRetailer(fx.retailers.walmart.id);
    expect(recovered.status).toBe("CONNECTED");
    const connected = await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } });
    expect(connected.lastError).toBeNull();

    delete process.env.WALMART_FEED_URL;
    const unconfigured = await syncRetailer(fx.retailers.walmart.id);
    expect(unconfigured.status).toBe("NOT_CONFIGURED");
    const row = await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } });
    expect(row.status).toBe("NOT_CONFIGURED");
    // Live offers that were imported are not deleted or turned back into demo data.
    expect(await prisma.offer.count({ where: { isDemo: false } })).toBe(3);
  });

  it("keeps syncing other retailers when one is not configured (syncAllRetailers)", async () => {
    process.env.WALMART_FEED_URL = `${baseUrl}/valid/walmart`;
    const results = await syncAllRetailers();
    expect(results).toHaveLength(2);
    const walmart = results.find((r) => r.retailer === "walmart")!;
    const amazon = results.find((r) => r.retailer === "amazon")!;
    expect(walmart.status).toBe("CONNECTED");
    expect(amazon.status).toBe("DEMO");
    expect(amazon.message).toContain("AMAZON_FEED_URL");
  });

  it("connection tests validate the feed without writing offers", async () => {
    process.env.WALMART_FEED_URL = `${baseUrl}/valid/walmart`;
    const ok = await testRetailerConnection("walmart");
    expect(ok).toEqual({ ok: true, message: "Feed is reachable and valid (6 offers).", offerCount: 6 });

    process.env.WALMART_FEED_URL = `${baseUrl}/invalid-json/walmart`;
    const bad = await testRetailerConnection("walmart");
    expect(bad.ok).toBe(false);
    expect(bad.message).toMatch(/Connection test failed: .*valid JSON/);

    const warnings = await prisma.errorLog.findMany({ where: { path: "/api/admin/integrations/test" } });
    expect(warnings).toHaveLength(1);
    expect(warnings[0].level).toBe("warn");

    // No offers or price points were changed by connection tests.
    expect(await prisma.offer.count({ where: { isDemo: false } })).toBe(0);
    expect(await prisma.pricePoint.count({ where: { source: "FEED" } })).toBe(0);
    expect((await prisma.retailer.findUniqueOrThrow({ where: { id: fx.retailers.walmart.id } })).status).toBe("DEMO");
  });
});
