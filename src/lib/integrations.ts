import { z } from "zod";
import { prisma } from "./prisma";
import { logError } from "./errors";
import { evaluateVariantAlerts } from "./alerts";
import { safeParseArray } from "./search";
import {
  BUILTIN_PROVIDERS,
  isBuiltinProvider,
  syncCatalogProvider,
  TARGET_RETAILERS,
  type BuiltinProvider,
} from "./catalog-sync";

/**
 * Retailer integration platform.
 *
 * DEAL HUNT only shows offers from sources it is authorised to read:
 *   - Built-in public provider APIs (CheapShark for PC game stores, Apple
 *     Marketing Tools / iTunes Search API for Apple Books, Music and the App Store).
 *   - A licensed JSON feed for physical-goods retailers, configured with:
 *       <RETAILER>_FEED_URL   HTTPS endpoint returning the feed JSON
 *       <RETAILER>_FEED_TOKEN Bearer token (required for non-local hosts)
 *
 * Feed JSON schema (offers keyed by DEAL HUNT variant SKU):
 * {
 *   "retailer": "amazon",
 *   "generatedAt": "2026-01-01T12:00:00Z",
 *   "offers": [
 *     {
 *       "sku": "AU-ANC-BLK",
 *       "price": 8999,                 // integer cents, required
 *       "originalPrice": 12999,        // integer cents or null
 *       "shippingCost": 0,             // integer cents, null = unknown
 *       "availability": "IN_STOCK",    // IN_STOCK | LOW_STOCK | OUT_OF_STOCK | UNKNOWN
 *       "condition": "NEW",            // NEW | REFURBISHED | USED
 *       "url": "https://retailer.example/product",       // required https URL
 *       "affiliateUrl": "https://affiliate.example/..."  // optional https URL
 *     }
 *   ]
 * }
 *
 * A retailer is marked CONNECTED only after a sync actually writes verified
 * offers. Nothing here ever invents prices.
 */

export const AVAILABILITY_VALUES = ["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK", "UNKNOWN"] as const;
export const CONDITION_VALUES = ["NEW", "REFURBISHED", "USED"] as const;

export const feedOfferSchema = z.object({
  sku: z.string().trim().min(1).max(80),
  price: z.number().int().min(1).max(50_000_000),
  originalPrice: z.number().int().min(1).max(50_000_000).nullable().optional(),
  shippingCost: z.number().int().min(0).max(1_000_000).nullable().optional(),
  availability: z.enum(AVAILABILITY_VALUES).optional(),
  condition: z.enum(CONDITION_VALUES).optional(),
  url: z.string().url().max(2000),
  affiliateUrl: z.string().url().max(2000).nullable().optional(),
});

export const feedSchema = z.object({
  retailer: z.string().trim().min(1).max(60).optional(),
  generatedAt: z.string().datetime().optional(),
  offers: z.array(feedOfferSchema).max(20_000),
});

export type FeedOffer = z.infer<typeof feedOfferSchema>;
export type RetailerFeed = z.infer<typeof feedSchema>;

export type IntegrationStatus = "NOT_CONFIGURED" | "CONNECTED" | "ERROR";

export interface AdapterContext {
  slug: string;
  env: Record<string, string | undefined>;
}

export interface FeedAdapter {
  readonly slug: string;
  readonly kind: "builtin-provider" | "licensed-feed";
  readonly integrationType: string;
  readonly requiredEnv: string[];
  readonly provider?: BuiltinProvider;
  isConfigured(ctx: AdapterContext): boolean;
  /** Fetch and validate offers. Throws on network / validation errors. */
  fetchOffers?(ctx: AdapterContext): Promise<RetailerFeed>;
}

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function envKey(slug: string, suffix: "FEED_URL" | "FEED_TOKEN"): string {
  return `${slug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_${suffix}`;
}

/**
 * Generic adapter for an authorized, licensed JSON offer feed.
 * Works for any retailer; adding a new retailer only needs a registry entry.
 */
export class LicensedFeedAdapter implements FeedAdapter {
  readonly kind = "licensed-feed" as const;
  readonly integrationType = "licensed-feed";
  readonly requiredEnv: string[];
  constructor(public readonly slug: string) {
    this.requiredEnv = [envKey(slug, "FEED_URL"), envKey(slug, "FEED_TOKEN")];
  }
  private url(ctx: AdapterContext): string | null {
    return ctx.env[envKey(this.slug, "FEED_URL")]?.trim() || null;
  }
  private token(ctx: AdapterContext): string | null {
    return ctx.env[envKey(this.slug, "FEED_TOKEN")]?.trim() || null;
  }
  isConfigured(ctx: AdapterContext): boolean {
    const url = this.url(ctx);
    if (!url) return false;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalHostname(parsed.hostname))) {
        throw new Error("Feed URL must use HTTPS");
      }
      if (!isLocalHostname(parsed.hostname) && !this.token(ctx)) return false;
      return true;
    } catch {
      return false;
    }
  }
  async fetchOffers(ctx: AdapterContext): Promise<RetailerFeed> {
    const rawUrl = this.url(ctx);
    if (!rawUrl) throw new Error(`${envKey(this.slug, "FEED_URL")} is not set`);
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      throw new Error("Feed URL is not a valid URL");
    }
    if (parsedUrl.protocol !== "https:" && !(parsedUrl.protocol === "http:" && isLocalHostname(parsedUrl.hostname))) {
      throw new Error("Feed URL must use HTTPS");
    }
    const token = this.token(ctx);
    if (!isLocalHostname(parsedUrl.hostname) && !token) {
      throw new Error(`${envKey(this.slug, "FEED_TOKEN")} is required for remote feeds`);
    }
    const res = await fetch(parsedUrl, {
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Feed responded with HTTP ${res.status}`);
    const text = await res.text();
    if (text.length > 8_000_000) throw new Error("Feed response is too large");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("Feed did not return valid JSON");
    }
    const parsed = feedSchema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(`Feed failed validation${issue ? `: ${issue.path.join(".") || "root"} ${issue.message}` : ""}`);
    }
    if (parsed.data.retailer && parsed.data.retailer.toLowerCase() !== this.slug) {
      throw new Error(`Feed is for "${parsed.data.retailer}" but adapter is "${this.slug}"`);
    }
    return parsed.data;
  }
}

/** Built-in public-API provider adapter (sync is handled by catalog-sync). */
export class BuiltinProviderAdapter implements FeedAdapter {
  readonly kind = "builtin-provider" as const;
  readonly integrationType: string;
  readonly requiredEnv: string[] = [];
  constructor(
    public readonly slug: string,
    public readonly provider: BuiltinProvider,
    public readonly integrationLabel: string
  ) {
    this.integrationType = integrationLabel;
  }
  isConfigured(): boolean {
    return true;
  }
}

const registry: Record<string, FeedAdapter> = {};
for (const slug of TARGET_RETAILERS.map((r) => r.slug)) {
  registry[slug] = new LicensedFeedAdapter(slug);
}
for (const p of BUILTIN_PROVIDERS) {
  for (const slug of p.retailerSlugs) {
    const integrationType = p.provider === "cheapshark" ? "cheapshark-api" : "apple-search-api";
    registry[slug] = new BuiltinProviderAdapter(slug, p.provider, integrationType);
  }
}

export function registerAdapter(adapter: FeedAdapter): void {
  registry[adapter.slug] = adapter;
}

export function getAdapter(slug: string): FeedAdapter | null {
  return registry[slug] ?? null;
}

export function listAdapterSlugs(): string[] {
  return Object.keys(registry);
}

function envSnapshot(): Record<string, string | undefined> {
  return process.env;
}

export function adapterEnvStatus(slug: string): { configured: boolean; missing: string[]; requiredEnv: string[] } {
  const adapter = getAdapter(slug);
  if (!adapter) return { configured: false, missing: [], requiredEnv: [] };
  const env = envSnapshot();
  const missing: string[] = [];
  const configured = adapter.isConfigured({ slug, env });
  if (!configured) {
    for (const key of adapter.requiredEnv) {
      if (!env[key]) missing.push(key);
    }
    if (missing.length === 0) {
      // A value is present but rejected (bad URL / missing token for remote host).
      missing.push(...adapter.requiredEnv);
    }
  }
  return { configured, missing, requiredEnv: adapter.requiredEnv };
}

export interface SyncResult {
  retailer: string;
  status: IntegrationStatus;
  message: string;
  processed: number;
  created: number;
  updated: number;
  skipped: number;
  pricePoints: number;
  alertsTriggered: number;
}

function emptyResult(slug: string): SyncResult {
  return {
    retailer: slug,
    status: "NOT_CONFIGURED",
    message: "",
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    pricePoints: 0,
    alertsTriggered: 0,
  };
}

function safeHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Sync one retailer. Built-in providers sync the whole provider catalog once
 * (the provider supplies prices for every store it covers). Licensed-feed
 * retailers fetch and validate their configured feed. Unconfigured retailers
 * report NOT_CONFIGURED and never alter catalog data.
 */
export async function syncRetailer(retailerId: string, options: { limit?: number } = {}): Promise<SyncResult> {
  const retailer = await prisma.retailer.findUnique({ where: { id: retailerId } });
  if (!retailer) {
    return { ...emptyResult(""), status: "ERROR", message: "Retailer not found." };
  }
  const base = emptyResult(retailer.slug);

  if (isBuiltinProvider(retailer.provider)) {
    const res = await syncCatalogProvider(retailer.provider, { limit: options.limit });
    return {
      ...base,
      status: res.status === "SUCCESS" ? "CONNECTED" : "ERROR",
      message: res.message,
      processed: res.processed,
      created: res.created,
      updated: res.updated,
      skipped: res.skipped,
      pricePoints: res.pricePoints,
      alertsTriggered: res.alertsTriggered,
    };
  }

  const adapter = getAdapter(retailer.slug);
  if (!adapter) {
    await prisma.retailer.update({
      where: { id: retailer.id },
      data: { status: "NOT_CONFIGURED", lastError: "No adapter registered for this retailer." },
    });
    return { ...base, status: "NOT_CONFIGURED", message: "No adapter is registered for this retailer yet." };
  }

  const env = envSnapshot();
  const ctx: AdapterContext = { slug: retailer.slug, env };
  if (!adapter.isConfigured(ctx)) {
    const missing = adapter.requiredEnv.filter((k) => !env[k]);
    const message = missing.length
      ? `Not configured. Set ${missing.join(" and ")} to connect a licensed feed.`
      : `Not configured. ${adapter.requiredEnv.join(" / ")} is set but invalid (HTTPS feed URL + bearer token required for remote hosts).`;
    await prisma.retailer.update({
      where: { id: retailer.id },
      data: {
        status: "NOT_CONFIGURED",
        lastSyncAt: new Date(),
        lastError: missing.length ? null : "Feed configuration is invalid.",
        integrationType: adapter.integrationType,
        requiredEnv: JSON.stringify(adapter.requiredEnv),
      },
    });
    if (retailer.status === "CONNECTED" || retailer.status === "ERROR") {
      await logError({ message: `Retailer ${retailer.slug} is no longer configured`, context: message, path: "/api/admin/integrations", level: "warn" });
    }
    return { ...base, status: "NOT_CONFIGURED", message };
  }

  if (!adapter.fetchOffers) {
    return { ...base, status: "ERROR", message: "This adapter does not support direct sync." };
  }

  try {
    const feed = await adapter.fetchOffers(ctx);
    const variants = await prisma.productVariant.findMany({ select: { id: true, sku: true, productId: true } });
    const variantBySku = new Map(variants.map((v) => [v.sku, v]));
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let pricePoints = 0;
    let alertsTriggered = 0;
    const now = new Date();
    const seen = new Set<string>();

    for (const item of feed.offers) {
      const variant = variantBySku.get(item.sku);
      if (!variant || seen.has(item.sku)) {
        skipped++;
        continue;
      }
      seen.add(item.sku);
      const url = safeHttpsUrl(item.url);
      if (!url) {
        skipped++;
        continue;
      }
      const affiliateUrl = safeHttpsUrl(item.affiliateUrl);
      const originalPrice = item.originalPrice != null && item.originalPrice > item.price ? item.originalPrice : null;
      const shippingCost = item.shippingCost === undefined ? null : item.shippingCost;
      const availability = item.availability ?? "UNKNOWN";
      const condition = item.condition ?? "NEW";

      const existing = await prisma.offer.findUnique({
        where: { variantId_retailerId: { variantId: variant.id, retailerId: retailer.id } },
      });
      let offerId: string;
      if (existing) {
        offerId = existing.id;
        await prisma.offer.update({
          where: { id: existing.id },
          data: {
            price: item.price,
            originalPrice,
            shippingCost,
            availability,
            condition,
            url,
            affiliateUrl,
            destinationHost: new URL(affiliateUrl ?? url).hostname,
            isDemo: false,
            lastVerifiedAt: now,
          },
        });
        updated++;
      } else {
        const newOffer = await prisma.offer.create({
          data: {
            productId: variant.productId,
            variantId: variant.id,
            retailerId: retailer.id,
            price: item.price,
            originalPrice,
            shippingCost,
            availability,
            condition,
            url,
            affiliateUrl,
            destinationHost: new URL(affiliateUrl ?? url).hostname,
            isDemo: false,
            lastVerifiedAt: now,
          },
        });
        offerId = newOffer.id;
        created++;
      }

      const previousLowest = existing ? existing.price + (existing.shippingCost ?? 0) : null;
      const wasOutOfStock = existing ? existing.availability === "OUT_OF_STOCK" && availability !== "OUT_OF_STOCK" : false;
      const distinctPrice = await prisma.pricePoint.findFirst({
        where: { variantId: variant.id, source: "FEED", offerId },
        orderBy: { recordedAt: "desc" },
      });
      if (!distinctPrice || distinctPrice.price !== item.price || now.getTime() - distinctPrice.recordedAt.getTime() > 20 * 3_600_000) {
        await prisma.pricePoint.create({
          data: { offerId, productId: variant.productId, variantId: variant.id, price: item.price, recordedAt: now, source: "FEED" },
        });
        pricePoints++;
      }

      const res = await evaluateVariantAlerts(variant.id, {
        previousLowest,
        triggerWishlist: true,
        restocked: wasOutOfStock,
      });
      alertsTriggered += res.targetReached + res.priceDrops + res.wishlistUpdates + res.restockAlerts;
    }

    const written = created + updated;
    if (written === 0) {
      const message =
        feed.offers.length === 0
          ? "The feed returned zero offers; retailer stays disconnected."
          : `None of the ${feed.offers.length} feed offers matched a known product variant SKU; retailer stays disconnected.`;
      await prisma.retailer.update({
        where: { id: retailer.id },
        data: { status: "ERROR", integrationType: adapter.integrationType, requiredEnv: JSON.stringify(adapter.requiredEnv), lastSyncAt: now, lastError: message },
      });
      return { ...base, status: "ERROR", message, processed: feed.offers.length, skipped };
    }

    const freshness = feed.generatedAt ? new Date(feed.generatedAt) : now;
    await prisma.retailer.update({
      where: { id: retailer.id },
      data: {
        status: "CONNECTED",
        integrationType: adapter.integrationType,
        requiredEnv: JSON.stringify(adapter.requiredEnv),
        lastSyncAt: now,
        lastError: null,
        feedFreshnessAt: freshness,
        enabled: true,
        isDemo: false,
      },
    });
    return {
      ...base,
      status: "CONNECTED",
      message: `Synced ${written} verified offers (${created} new, ${updated} updated, ${skipped} skipped).`,
      processed: feed.offers.length,
      created,
      updated,
      skipped,
      pricePoints,
      alertsTriggered,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.retailer.update({
      where: { id: retailer.id },
      data: { status: "ERROR", lastSyncAt: new Date(), lastError: message.slice(0, 400) },
    });
    await logError({ message: `Retailer sync failed (${retailer.slug})`, context: message, path: "/api/admin/integrations" });
    return { ...base, status: "ERROR", message: `Sync failed: ${message}` };
  }
}

/** Sync every built-in provider once, then every configured licensed-feed retailer. */
export async function syncAllRetailers(options: { limit?: number } = {}): Promise<SyncResult[]> {
  const results: SyncResult[] = [];
  for (const p of BUILTIN_PROVIDERS) {
    const res = await syncCatalogProvider(p.provider, { limit: options.limit });
    for (const slug of p.retailerSlugs) {
      results.push({
        ...emptyResult(slug),
        status: res.status === "SUCCESS" ? "CONNECTED" : "ERROR",
        message: res.message,
        processed: res.processed,
        created: res.created,
        updated: res.updated,
        skipped: res.skipped,
        pricePoints: res.pricePoints,
        alertsTriggered: res.alertsTriggered,
      });
    }
  }
  const licensed = await prisma.retailer.findMany({
    where: { enabled: true, provider: "licensed-feed", isDemo: false },
    orderBy: { name: "asc" },
  });
  for (const r of licensed) {
    const adapter = getAdapter(r.slug);
    if (adapter?.kind === "licensed-feed" && adapter.isConfigured({ slug: r.slug, env: envSnapshot() })) {
      results.push(await syncRetailer(r.id, { limit: options.limit }));
    }
  }
  return results;
}

/** A connection test that does not write offers: fetches + validates the configured feed. */
export async function testRetailerConnection(slug: string): Promise<{ ok: boolean; message: string; offerCount?: number }> {
  const adapter = getAdapter(slug);
  if (!adapter) return { ok: false, message: "No adapter registered for this retailer." };
  if (adapter.kind === "builtin-provider") {
    const retailer = await prisma.retailer.findUnique({ where: { slug }, select: { status: true, lastSyncAt: true } });
    if (!retailer) return { ok: false, message: "Retailer not found." };
    if (retailer.status === "CONNECTED") {
      return { ok: true, message: `Provider API is reachable. Last successful sync: ${retailer.lastSyncAt ? retailer.lastSyncAt.toISOString() : "unknown"}.` };
    }
    return { ok: false, message: `Provider has not completed a successful sync yet (status: ${retailer.status}).` };
  }
  const ctx: AdapterContext = { slug, env: envSnapshot() };
  if (!adapter.isConfigured(ctx)) {
    return { ok: false, message: `Not configured. Set ${adapter.requiredEnv.join(" and ")} to connect a licensed feed.` };
  }
  try {
    const feed = await adapter.fetchOffers!(ctx);
    return { ok: true, message: `Feed is reachable and valid (${feed.offers.length} offers).`, offerCount: feed.offers.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logError({ message: `Retailer connection test failed (${slug})`, context: message, path: "/api/admin/integrations/test", level: "warn" });
    return { ok: false, message: `Connection test failed: ${message}` };
  }
}

export interface IntegrationRow {
  id: string;
  slug: string;
  name: string;
  color: string;
  website: string;
  logoUrl: string | null;
  description: string | null;
  status: IntegrationStatus;
  integrationType: string;
  provider: string;
  kind: "builtin-provider" | "licensed-feed";
  capabilities: string[];
  requiredEnv: string[];
  missingEnv: string[];
  liveConfigured: boolean;
  enabled: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  feedFreshnessAt: string | null;
  offerCount: number;
  productCount: number;
  clickCount: number;
  conversionValue: number;
  disclosure: string;
  directProductUrls: boolean;
  categories: string[];
  health: "healthy" | "stale" | "error" | "not_configured";
  freshnessHours: number | null;
}

const STALE_HOURS = 48;

export async function getIntegrationsOverview(): Promise<IntegrationRow[]> {
  const [retailers, offerCounts, productCounts, clicks] = await Promise.all([
    prisma.retailer.findMany({ where: { isDemo: false }, orderBy: [{ status: "asc" }, { name: "asc" }] }),
    prisma.offer.groupBy({ by: ["retailerId"], where: { isDemo: false }, _count: { _all: true } }),
    prisma.offer.groupBy({ by: ["retailerId"], where: { isDemo: false }, _count: { productId: true } }),
    prisma.affiliateClick.groupBy({ by: ["retailerId"], _count: { _all: true }, _sum: { conversionValue: true } }),
  ]);
  const offerMap = new Map(offerCounts.map((c) => [c.retailerId, c._count._all]));
  const productMap = new Map(productCounts.map((c) => [c.retailerId, c._count.productId]));
  const clickMap = new Map(clicks.map((c) => [c.retailerId, { clicks: c._count._all, value: c._sum.conversionValue ?? 0 }]));
  const env = envSnapshot();
  const now = Date.now();

  return retailers.map((r) => {
    const capabilities = safeParseArray(r.capabilities);
    const requiredEnv = safeParseArray(r.requiredEnv);
    const categories = safeParseArray(r.categories);
    const adapter = getAdapter(r.slug);
    const kind = adapter?.kind ?? (isBuiltinProvider(r.provider) ? "builtin-provider" : "licensed-feed");
    const liveConfigured = adapter
      ? adapter.isConfigured({ slug: r.slug, env })
      : requiredEnv.length === 0;
    const missingEnv = requiredEnv.filter((k) => !env[k]);
    const clickStats = clickMap.get(r.id) ?? { clicks: 0, value: 0 };
    const freshnessAt = r.feedFreshnessAt ?? r.lastSyncAt;
    const freshnessHours = freshnessAt ? Math.max(0, Math.round((now - freshnessAt.getTime()) / 3_600_000)) : null;
    let health: IntegrationRow["health"];
    if (r.status === "ERROR") health = "error";
    else if (r.status !== "CONNECTED") health = "not_configured";
    else if (freshnessHours != null && freshnessHours > STALE_HOURS) health = "stale";
    else health = "healthy";

    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      color: r.color,
      website: r.website,
      logoUrl: r.logoUrl ?? null,
      description: r.description ?? null,
      status: r.status as IntegrationStatus,
      integrationType: r.integrationType,
      provider: r.provider,
      kind,
      capabilities,
      requiredEnv,
      missingEnv,
      liveConfigured,
      enabled: r.enabled,
      lastSyncAt: r.lastSyncAt ? r.lastSyncAt.toISOString() : null,
      lastError: r.lastError,
      feedFreshnessAt: r.feedFreshnessAt ? r.feedFreshnessAt.toISOString() : null,
      offerCount: offerMap.get(r.id) ?? 0,
      productCount: productMap.get(r.id) ?? 0,
      clickCount: clickStats.clicks,
      conversionValue: clickStats.value,
      disclosure: r.disclosure,
      directProductUrls: r.directProductUrls,
      categories,
      health,
      freshnessHours,
    };
  });
}

/** Recent catalog sync jobs with provider info for the admin dashboard. */
export async function getRecentSyncJobs(limit = 12) {
  const jobs = await prisma.syncJob.findMany({ orderBy: { startedAt: "desc" }, take: limit });
  return jobs.map((j) => ({
    id: j.id,
    provider: j.provider,
    providerLabel: BUILTIN_PROVIDERS.find((p) => p.provider === j.provider)?.label ?? j.provider,
    status: j.status,
    processed: j.processed,
    createdCount: j.createdCount,
    updatedCount: j.updatedCount,
    skipped: j.skipped,
    pricePoints: j.pricePoints,
    alertsTriggered: j.alertsTriggered,
    message: j.message,
    startedAt: j.startedAt.toISOString(),
    finishedAt: j.finishedAt ? j.finishedAt.toISOString() : null,
  }));
}

export const BUILTIN_PROVIDER_LIST = BUILTIN_PROVIDERS;
