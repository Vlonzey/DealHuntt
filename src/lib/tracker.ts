import { prisma } from "./prisma";
import { getEntitlements } from "./entitlements";
import { discountPercent, formatPrice } from "./format";
import { PRODUCT_INCLUDE, serializeOfferCard, serializeProductCard, type OfferCard, type ProductCard } from "./search";
import { triggerAlertIfAlreadyMet, getLowestOfferForVariant } from "./alerts";
import { trackEvent } from "./analytics";
import type { CurrentUser } from "./auth";

export class TrackerError extends Error {
  code: string;
  status: number;
  extra: Record<string, unknown>;
  constructor(message: string, code: string, status = 400, extra: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export interface TrackerEntry {
  id: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantId: string;
  variantName: string;
  variantSku: string;
  targetPrice: number;
  active: boolean;
  notifyOnAnyDrop: boolean;
  createdAt: string;
  lastTriggeredAt: string | null;
  lastNotifiedPrice: number | null;
  lowestPrice: number | null;
  lowestRetailer: string | null;
  lowestOffer: OfferCard | null;
  targetMet: boolean;
  percentToTarget: number;
  amountAway: number;
  history: { date: string; price: number }[];
  productImage: string;
  productImageAlt: string;
  isDemo: boolean;
  card: ProductCard | null;
}

export interface TrackerData {
  entries: TrackerEntry[];
  limits: { tracker: number; anyDropAlerts: boolean; isPlus: boolean; plan: string };
  usage: { tracker: number };
}

const SPARK_DAYS = 30;

export async function getTrackerData(user: CurrentUser): Promise<TrackerData> {
  const ent = getEntitlements(user.subscription);
  const alerts = await prisma.priceAlert.findMany({
    where: { userId: user.id, product: { isActive: true, isDemo: false } },
    include: {
      product: {
        include: {
          ...PRODUCT_INCLUDE,
          offers: {
            where: { isDemo: false, retailer: { isDemo: false, enabled: true, status: "CONNECTED" } },
            include: { retailer: true },
          },
        },
      },
      variant: true,
    },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
  });
  const since = new Date(Date.now() - SPARK_DAYS * 86_400_000);
  const entries: TrackerEntry[] = [];

  for (const alert of alerts) {
    const offers = alert.product.offers.filter((o) => o.variantId === alert.variantId);
    const available = offers.filter((o) => o.availability !== "OUT_OF_STOCK");
    const pool = available.length ? available : offers;
    const best = [...pool].sort(
      (a, b) => a.price + (a.shippingCost ?? 0) - (b.price + (b.shippingCost ?? 0)) || a.price - b.price
    )[0] ?? null;
    const lowestPrice = best ? best.price + (best.shippingCost ?? 0) : null;

    const points = await prisma.pricePoint.findMany({
      where: { variantId: alert.variantId, recordedAt: { gte: since }, offer: { isDemo: false } },
      select: { price: true, recordedAt: true },
      orderBy: { recordedAt: "asc" },
    });
    const byDay = new Map<string, number>();
    for (const p of points) {
      const key = p.recordedAt.toISOString().slice(0, 10);
      const existing = byDay.get(key);
      if (existing == null || p.price < existing) byDay.set(key, p.price);
    }
    const history = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, price]) => ({ date, price }));

    const targetMet = lowestPrice != null && lowestPrice <= alert.targetPrice;
    const percentToTarget = lowestPrice && lowestPrice > 0 ? Math.min(100, Math.round((alert.targetPrice / lowestPrice) * 100)) : 0;

    entries.push({
      id: alert.id,
      productId: alert.productId,
      productSlug: alert.product.slug,
      productName: alert.product.name,
      variantId: alert.variantId,
      variantName: alert.variant.name,
      variantSku: alert.variant.sku,
      targetPrice: alert.targetPrice,
      active: alert.active,
      notifyOnAnyDrop: alert.notifyOnAnyDrop,
      createdAt: alert.createdAt.toISOString(),
      lastTriggeredAt: alert.lastTriggeredAt ? alert.lastTriggeredAt.toISOString() : null,
      lastNotifiedPrice: alert.lastNotifiedPrice,
      lowestPrice,
      lowestRetailer: best?.retailer.name ?? null,
      lowestOffer: best ? serializeOfferCard(best, alert.variant) : null,
      targetMet,
      percentToTarget,
      amountAway: lowestPrice != null ? Math.max(0, lowestPrice - alert.targetPrice) : 0,
      history,
      productImage: alert.product.imageUrl,
      productImageAlt: alert.product.imageAlt,
      isDemo: false,
      card: alert.product.isActive && !alert.product.isDemo ? serializeProductCard(alert.product) : null,
    });
  }

  return {
    entries,
    limits: { tracker: ent.limits.tracker, anyDropAlerts: ent.limits.anyDropAlerts, isPlus: ent.isPlus, plan: ent.plan },
    usage: { tracker: alerts.length },
  };
}

export function parsePriceInputToCents(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    // Whole dollars (or decimals) → cents.
    const cents = Math.round(value * 100);
    return cents > 0 ? cents : null;
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[^0-9.]/g, "");
    if (!cleaned) return null;
    const num = Number(cleaned);
    if (!Number.isFinite(num) || num <= 0) return null;
    return Math.round(num * 100);
  }
  return null;
}

export async function createOrUpdateAlert(
  user: CurrentUser,
  input: { variantId: string; targetPrice: number; notifyOnAnyDrop?: boolean; productSlug?: string }
): Promise<{ alertId: string; created: boolean; alreadyMet: boolean; message: string }> {
  const ent = getEntitlements(user.subscription);
  if (!Number.isInteger(input.targetPrice) || input.targetPrice < 100 || input.targetPrice > 9_999_900) {
    throw new TrackerError("Enter a target price between $1.00 and $99,999.00.", "VALIDATION_ERROR", 422);
  }
  if (input.notifyOnAnyDrop && !ent.limits.anyDropAlerts) {
    throw new TrackerError("Any-drop alerts are a DEAL HUNT PLUS feature. Free accounts get alerts when their target price is reached.", "UPGRADE_REQUIRED", 403, { isPlus: false });
  }

  const variant = await prisma.productVariant.findUnique({
    where: { id: input.variantId },
    include: { product: { select: { id: true, isActive: true, slug: true, name: true, isDemo: true } } },
  });
  if (!variant || !variant.product.isActive || variant.product.isDemo) throw new TrackerError("That product option could not be found.", "VARIANT_NOT_FOUND", 404);

  const existing = await prisma.priceAlert.findUnique({
    where: { userId_variantId: { userId: user.id, variantId: variant.id } },
  });

  let alertId: string;
  let created = false;
  if (existing) {
    const updated = await prisma.priceAlert.update({
      where: { id: existing.id },
      data: {
        targetPrice: input.targetPrice,
        active: true,
        notifyOnAnyDrop: input.notifyOnAnyDrop ? true : existing.notifyOnAnyDrop && ent.limits.anyDropAlerts,
      },
    });
    alertId = updated.id;
  } else {
    const count = await prisma.priceAlert.count({ where: { userId: user.id } });
    if (count >= ent.limits.tracker) {
      throw new TrackerError(
        `Free accounts can track up to ${ent.limits.tracker} products. Upgrade to DEAL HUNT PLUS to track up to ${100} products.`,
        "TRACKER_LIMIT",
        403,
        { limit: ent.limits.tracker, isPlus: ent.isPlus }
      );
    }
    const newAlert = await prisma.priceAlert.create({
      data: {
        userId: user.id,
        productId: variant.product.id,
        variantId: variant.id,
        targetPrice: input.targetPrice,
        notifyOnAnyDrop: Boolean(input.notifyOnAnyDrop),
        active: true,
      },
    });
    alertId = newAlert.id;
    created = true;
  }

  const alreadyMet = await triggerAlertIfAlreadyMet(alertId);
  await trackEvent({
    type: "PRICE_ALERT_SET",
    userId: user.id,
    entityType: "product",
    entityId: variant.product.slug,
    metadata: { variantId: variant.id, targetPrice: input.targetPrice, targetMet: alreadyMet, created },
    path: `/products/${variant.product.slug}`,
  });

  const lowest = await getLowestOfferForVariant(variant.id);
  const priceNote = lowest ? ` The lowest current listed price is ${formatPrice(lowest.price)} at ${lowest.retailer.name}.` : "";
  const message = alreadyMet
    ? `Target set at ${formatPrice(input.targetPrice)}. That target is already met — we sent a notification to your inbox.${priceNote}`
    : `Alert set. We'll notify you when a verified offer drops to ${formatPrice(input.targetPrice)} or below.${priceNote}`;
  return { alertId, created, alreadyMet, message };
}

export async function updateAlert(
  user: CurrentUser,
  alertId: string,
  input: { targetPrice?: number; active?: boolean; notifyOnAnyDrop?: boolean }
): Promise<{ id: string }> {
  const ent = getEntitlements(user.subscription);
  const alert = await prisma.priceAlert.findFirst({ where: { id: alertId, userId: user.id } });
  if (!alert) throw new TrackerError("That price alert could not be found.", "NOT_FOUND", 404);
  const data: { targetPrice?: number; active?: boolean; notifyOnAnyDrop?: boolean } = {};
  if (input.targetPrice !== undefined) {
    if (!Number.isInteger(input.targetPrice) || input.targetPrice < 100 || input.targetPrice > 9_999_900) {
      throw new TrackerError("Enter a target price between $1.00 and $99,999.00.", "VALIDATION_ERROR", 422);
    }
    data.targetPrice = input.targetPrice;
  }
  if (input.notifyOnAnyDrop !== undefined) {
    if (input.notifyOnAnyDrop && !ent.limits.anyDropAlerts) {
      throw new TrackerError("Any-drop alerts are a DEAL HUNT PLUS feature.", "UPGRADE_REQUIRED", 403, { isPlus: false });
    }
    data.notifyOnAnyDrop = input.notifyOnAnyDrop;
  }
  if (input.active !== undefined) data.active = input.active;
  const updated = await prisma.priceAlert.update({ where: { id: alert.id }, data });
  if (input.targetPrice !== undefined && updated.active) {
    await triggerAlertIfAlreadyMet(updated.id);
  }
  return { id: updated.id };
}

export async function deleteAlert(user: CurrentUser, alertId: string): Promise<{ id: string }> {
  const alert = await prisma.priceAlert.findFirst({ where: { id: alertId, userId: user.id }, select: { id: true } });
  if (!alert) throw new TrackerError("That price alert could not be found.", "NOT_FOUND", 404);
  await prisma.priceAlert.delete({ where: { id: alert.id } });
  return { id: alert.id };
}

export async function countAlerts(userId: string): Promise<number> {
  return prisma.priceAlert.count({ where: { userId } });
}
