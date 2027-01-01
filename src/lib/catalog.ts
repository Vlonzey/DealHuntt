import { prisma } from "./prisma";
import { discountPercent } from "./format";
import { HISTORY_RANGES } from "./constants";
import {
  PRODUCT_INCLUDE,
  safeParseArray,
  safeParseRecord,
  serializeProductCard,
  type ProductCard,
  type ProductWithRelations,
  type OfferCard,
} from "./search";

export interface DetailOffer extends OfferCard {
  retailer: { slug: string; name: string; color: string; logoUrl: string | null; website: string };
  /** Whether this offer has an exact, validated destination URL. */
  hasExactUrl: boolean;
}

export interface ProductVariantDetail {
  id: string;
  name: string;
  color: string | null;
  size: string | null;
  sku: string;
  offers: DetailOffer[];
}

export interface ProductDetailData {
  id: string;
  slug: string;
  name: string;
  brand: string;
  model: string | null;
  category: { slug: string; name: string; departmentSlug: string; departmentName: string; departmentEmoji: string };
  description: string;
  features: string[];
  specs: Record<string, string>;
  material: string | null;
  rating: number | null;
  reviewCount: number | null;
  ratingSource: string | null;
  imageUrl: string;
  imageAlt: string;
  isDemo: boolean;
  isFeatured: boolean;
  source: string;
  createdAt: string;
  variants: ProductVariantDetail[];
  /** All verified offers ranked by comparable total cost (price + known mandatory shipping). */
  topOffers: DetailOffer[];
  offerCount: number;
  /** Genuine price-history availability: earliest and latest recorded snapshot for this product. */
  history: {
    earliest: string | null;
    latest: string | null;
    pointCount: number;
    /** Verified price statistics from the last 90 days of recorded points (null when none). */
    recent: { avg: number | null; min: number | null; max: number | null; count: number };
  };
}

export type DetailOfferSource = ProductWithRelations["offers"][number] & {
  variant?: { name: string; color: string | null; size: string | null } | null;
};

export function serializeDetailOffer(offer: DetailOfferSource): DetailOffer {
  const totalPrice = offer.price + (offer.shippingCost ?? 0);
  return {
    id: offer.id,
    variantId: offer.variantId,
    variantName: offer.variant?.name ?? "",
    variantColor: offer.variant?.color ?? null,
    variantSize: offer.variant?.size ?? null,
    condition: offer.condition || "NEW",
    price: offer.price,
    originalPrice: offer.originalPrice,
    discountPercent: discountPercent(offer.price, offer.originalPrice),
    shippingCost: offer.shippingCost,
    totalPrice,
    estimatedTotal: totalPrice,
    availability: offer.availability,
    lastVerifiedAt: offer.lastVerifiedAt.toISOString(),
    isDemo: offer.isDemo,
    hasExactUrl: Boolean(offer.url && /^https:\/\//i.test(offer.url) && (offer.providerDealId || offer.destinationHost)),
    retailer: {
      slug: offer.retailer.slug,
      name: offer.retailer.name,
      color: offer.retailer.color,
      logoUrl: offer.retailer.logoUrl ?? null,
      website: offer.retailer.website,
    },
  };
}

function compareDetailOffers(a: DetailOffer, b: DetailOffer): number {
  const aOos = a.availability === "OUT_OF_STOCK" ? 1 : 0;
  const bOos = b.availability === "OUT_OF_STOCK" ? 1 : 0;
  return aOos - bOos || a.totalPrice - b.totalPrice || a.price - b.price || a.retailer.name.localeCompare(b.retailer.name);
}

export async function getProductDetailBySlug(slug: string): Promise<ProductDetailData | null> {
  const product = await prisma.product.findUnique({
    where: { slug },
    include: {
      ...PRODUCT_INCLUDE,
      offers: {
        where: { isDemo: false, retailer: { isDemo: false, enabled: true, status: "CONNECTED" } },
        include: { retailer: true, variant: true },
      },
    },
  });
  if (!product || !product.isActive || product.isDemo) return null;
  const allOffers = product.offers
    .filter((offer) => offer.retailer.status === "CONNECTED")
    .map((offer) => serializeDetailOffer(offer))
    .sort(compareDetailOffers);
  if (allOffers.length === 0) return null;
  const variantIds = product.variants.map((v) => v.id);
  const since90 = new Date(Date.now() - 90 * 86_400_000);
  const [earliest, latest, pointCount, recentAgg] = await Promise.all([
    prisma.pricePoint.findFirst({ where: { variantId: { in: variantIds }, offer: { isDemo: false } }, orderBy: { recordedAt: "asc" }, select: { recordedAt: true } }),
    prisma.pricePoint.findFirst({ where: { variantId: { in: variantIds }, offer: { isDemo: false } }, orderBy: { recordedAt: "desc" }, select: { recordedAt: true } }),
    prisma.pricePoint.count({ where: { variantId: { in: variantIds }, offer: { isDemo: false } } }),
    prisma.pricePoint.aggregate({
      where: { variantId: { in: variantIds }, recordedAt: { gte: since90 }, offer: { isDemo: false } },
      _avg: { price: true },
      _min: { price: true },
      _max: { price: true },
      _count: { _all: true },
    }),
  ]);
  const parent = product.category.parent;
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    model: product.model ?? null,
    category: {
      slug: product.category.slug,
      name: product.category.name,
      departmentSlug: parent?.slug ?? product.category.slug,
      departmentName: parent?.name ?? product.category.name,
      departmentEmoji: parent?.emoji || product.category.emoji || "",
    },
    description: product.description,
    features: safeParseArray(product.features),
    specs: safeParseRecord(product.specs),
    material: product.material,
    rating: product.rating,
    reviewCount: product.reviewCount,
    ratingSource: product.ratingSource ?? null,
    imageUrl: product.imageUrl,
    imageAlt: product.imageAlt,
    isDemo: product.isDemo,
    isFeatured: Boolean(product.featuredDeal?.active),
    source: product.source,
    createdAt: product.createdAt.toISOString(),
    variants: product.variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      color: variant.color,
      size: variant.size,
      sku: variant.sku,
      offers: allOffers
        .filter((offer) => offer.variantId === variant.id)
        .sort(compareDetailOffers),
    })),
    topOffers: allOffers.slice(0, 5),
    offerCount: allOffers.length,
    history: {
      earliest: earliest?.recordedAt.toISOString() ?? null,
      latest: latest?.recordedAt.toISOString() ?? null,
      pointCount,
      recent: {
        avg: recentAgg._avg.price != null ? Math.round(recentAgg._avg.price) : null,
        min: recentAgg._min.price ?? null,
        max: recentAgg._max.price ?? null,
        count: recentAgg._count._all,
      },
    },
  };
}

// ── Price history ────────────────────────────────────────────

export type HistoryErrorCode = "NOT_FOUND" | "NO_HISTORY" | "RANGE_UNAVAILABLE" | "UPGRADE_REQUIRED";

export class HistoryError extends Error {
  code: HistoryErrorCode;
  availableRanges: number[] = [];
  allowedRanges: number[] = [];
  constructor(code: HistoryErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface HistoryPoint {
  date: string;
  price: number;
}

export interface PriceHistoryResult {
  rangeDays: number;
  variantId: string;
  points: HistoryPoint[];
  stats: {
    min: number;
    max: number;
    average: number;
    current: number;
    change: number;
    changePercent: number;
    lowestEver: boolean;
  };
  /** Ranges that exist in the database for this variant. */
  availableRanges: number[];
  /** Ranges the current plan can view (available AND allowed). */
  allowedRanges: number[];
  earliestDate: string | null;
  isSampleData: boolean;
}

const DAY_MS = 86_400_000;

function utcDayStart(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export async function getPriceHistory(
  productId: string,
  variantId: string,
  requestedRange: number,
  isPlus: boolean
): Promise<PriceHistoryResult> {
  const variant = await prisma.productVariant.findFirst({
    where: { id: variantId, productId },
    select: { id: true },
  });
  if (!variant) throw new HistoryError("NOT_FOUND", "That product option could not be found.");

  const [earliest, latest, offerCount] = await Promise.all([
    prisma.pricePoint.findFirst({ where: { variantId, offer: { isDemo: false } }, orderBy: { recordedAt: "asc" }, select: { recordedAt: true } }),
    prisma.pricePoint.findFirst({ where: { variantId, offer: { isDemo: false } }, orderBy: { recordedAt: "desc" }, select: { recordedAt: true } }),
    prisma.offer.count({ where: { variantId, isDemo: false, retailer: { isDemo: false, enabled: true } } }),
  ]);
  const now = new Date();
  const today = utcDayStart(now);
  const earliestDate = earliest?.recordedAt ?? null;
  const spanDays = earliestDate ? Math.floor((today.getTime() - utcDayStart(earliestDate).getTime()) / DAY_MS) : 0;
  const availableRanges: number[] = HISTORY_RANGES.filter((r) => earliestDate != null && spanDays >= r - 2);
  const planAllowed = HISTORY_RANGES.filter((r) => (isPlus ? true : r <= 30));
  const allowedRanges = planAllowed.filter((r) => availableRanges.includes(r));

  if (!earliestDate || latest == null || offerCount === 0) {
    throw new HistoryError("NO_HISTORY", "Price history isn't available for this option yet.");
  }

  const range = HISTORY_RANGES.find((r) => r === requestedRange);
  if (!range) {
    const err = new HistoryError("RANGE_UNAVAILABLE", "That history range isn't supported.");
    err.availableRanges = availableRanges;
    err.allowedRanges = allowedRanges;
    throw err;
  }

  const cutoff = new Date(today.getTime() - (range - 1) * DAY_MS);
  const pointsRaw = await prisma.pricePoint.findMany({
    where: { variantId, recordedAt: { gte: cutoff }, offer: { isDemo: false } },
    orderBy: { recordedAt: "asc" },
    select: { recordedAt: true, price: true, source: true },
  });

  // Lowest verified offer per day.
  const byDay = new Map<string, number>();
  for (const p of pointsRaw) {
    const key = p.recordedAt.toISOString().slice(0, 10);
    const existing = byDay.get(key);
    if (existing == null || p.price < existing) byDay.set(key, p.price);
  }
  const points: HistoryPoint[] = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, price]) => ({ date, price }));

  if (points.length === 0) {
    const err = new HistoryError("NO_HISTORY", `No price history exists for the last ${range} days.`);
    err.availableRanges = availableRanges;
    err.allowedRanges = allowedRanges;
    throw err;
  }

  if (!availableRanges.includes(range)) {
    const err = new HistoryError("RANGE_UNAVAILABLE", `There isn't enough recorded history for a ${range}-day view yet.`);
    err.availableRanges = availableRanges;
    err.allowedRanges = allowedRanges;
    throw err;
  }
  if (!allowedRanges.includes(range)) {
    const err = new HistoryError("UPGRADE_REQUIRED", `Viewing ${range}-day price history is a DEAL HUNT PLUS feature. Free accounts can view up to 30 days.`);
    err.availableRanges = availableRanges;
    err.allowedRanges = allowedRanges;
    throw err;
  }

  const prices = points.map((p) => p.price);
  const first = prices[0];
  const current = prices[prices.length - 1];
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const average = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
  const allTimeMin = await prisma.pricePoint.aggregate({ where: { variantId, offer: { isDemo: false } }, _min: { price: true } });

  return {
    rangeDays: range,
    variantId,
    points,
    stats: {
      min,
      max,
      average,
      current,
      change: current - first,
      changePercent: first > 0 ? Math.round(((current - first) / first) * 100) : 0,
      lowestEver: allTimeMin._min.price != null && current <= allTimeMin._min.price,
    },
    availableRanges,
    allowedRanges,
    earliestDate: earliestDate.toISOString(),
    isSampleData: false,
  };
}

// ── Related products ─────────────────────────────────────────

export async function getRelatedProducts(categoryId: string, excludeProductId: string, limit = 4): Promise<ProductCard[]> {
  const products = await prisma.product.findMany({
    where: { isActive: true, isDemo: false, categoryId, id: { not: excludeProductId } },
    include: PRODUCT_INCLUDE,
    orderBy: [{ createdAt: "desc" }],
    take: limit + 2,
  });
  return products
    .map((p) => serializeProductCard(p))
    .filter((c): c is ProductCard => c != null)
    .sort((a, b) => (b.bestOffer?.discountPercent ?? 0) - (a.bestOffer?.discountPercent ?? 0))
    .slice(0, limit);
}

export async function getProductIdBySlug(slug: string): Promise<{ id: string } | null> {
  return prisma.product.findUnique({ where: { slug }, select: { id: true } });
}

/** Products with the same category/brand to power variant-safe recommendations on the detail page. */
export async function getRelatedByCategorySlug(slug: string, excludeProductId: string, limit = 4): Promise<ProductCard[]> {
  const product = await prisma.product.findUnique({ where: { slug }, select: { categoryId: true } });
  if (!product) return [];
  return getRelatedProducts(product.categoryId, excludeProductId, limit);
}
