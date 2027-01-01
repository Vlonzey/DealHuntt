import { prisma } from "./prisma";
import { getEntitlements } from "./entitlements";
import type { CurrentUser } from "./auth";
import { discountPercent } from "./format";
import {
  PRODUCT_INCLUDE,
  safeParseArray,
  serializeProductCard,
  type ProductCard,
  type ProductWithRelations,
} from "./search";

const DAY_MS = 86_400_000;

export interface CategoryOverview {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  icon: string;
  emoji: string;
  color: string;
  imageUrl: string | null;
  productCount: number;
  offerCount: number;
  bestDiscount: number | null;
  subcategories: { slug: string; name: string; productCount: number }[];
  brands: string[];
}

export interface RecentDrop {
  card: ProductCard;
  dropAmount: number;
  dropPercent: number;
  windowDays: number;
}

export interface HomeData {
  heroDeal: ProductCard | null;
  stats: { products: number; retailers: number; offers: number; categories: number };
  trendingSearches: { query: string; count: number }[];
  featured: ProductCard[];
  biggestDiscounts: ProductCard[];
  recentlyReduced: RecentDrop[];
  popular: ProductCard[];
  recommended: ProductCard[];
  recommendedPersonalized: boolean;
  recentlyAdded: ProductCard[];
  categories: CategoryOverview[];
}

function toCard(product: ProductWithRelations): ProductCard | null {
  return serializeProductCard(product);
}

async function getAllCards(): Promise<{ raw: ProductWithRelations[]; cards: ProductCard[] }> {
  const raw = await prisma.product.findMany({
    where: { isActive: true, isDemo: false },
    include: PRODUCT_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  const cards: ProductCard[] = [];
  for (const p of raw) {
    const c = toCard(p);
    if (c) cards.push(c);
  }
  return { raw, cards };
}

export async function getCategoriesOverview(): Promise<CategoryOverview[]> {
  const categories = await prisma.category.findMany({
    where: { isDepartment: true },
    orderBy: { sortOrder: "asc" },
    include: {
      products: {
        where: { isActive: true, isDemo: false },
        select: {
          id: true,
          brand: true,
          offers: {
            where: { isDemo: false, retailer: { isDemo: false, enabled: true } },
            select: { price: true, originalPrice: true },
          },
        },
      },
      children: {
        orderBy: { sortOrder: "asc" },
        include: {
          products: {
            where: { isActive: true, isDemo: false },
            select: {
              id: true,
              brand: true,
              offers: {
                where: { isDemo: false, retailer: { isDemo: false, enabled: true } },
                select: { price: true, originalPrice: true },
              },
            },
          },
        },
      },
    },
  });
  return categories.map((c) => {
    let offerCount = 0;
    let bestDiscount: number | null = null;
    const allProducts = [...c.products, ...c.children.flatMap((child) => child.products)];
    const brands = new Set<string>();
    for (const p of allProducts) {
      if (p.offers.length > 0) brands.add(p.brand);
      offerCount += p.offers.length;
      for (const o of p.offers) {
        const d = discountPercent(o.price, o.originalPrice);
        if (d != null && (bestDiscount == null || d > bestDiscount)) bestDiscount = d;
      }
    }
    return {
      slug: c.slug,
      name: c.name,
      tagline: c.tagline,
      description: c.description,
      icon: c.icon,
      emoji: c.emoji,
      color: c.color,
      imageUrl: c.imageUrl,
      productCount: allProducts.filter((p) => p.offers.length > 0).length,
      offerCount,
      bestDiscount,
      subcategories: c.children.map((child) => ({
        slug: child.slug,
        name: child.name,
        productCount: child.products.filter((p) => p.offers.length > 0).length,
      })),
      brands: [...brands].sort((a, b) => a.localeCompare(b)).slice(0, 8),
    };
  });
}

export async function getTrendingSearches(limit = 6): Promise<{ query: string; count: number }[]> {
  const since = new Date(Date.now() - 30 * DAY_MS);
  const rows = await prisma.searchHistory.findMany({
    where: { createdAt: { gte: since } },
    select: { query: true },
  });
  const counts = new Map<string, number>();
  for (const row of rows) {
    const q = row.query.trim().toLowerCase();
    if (!q) continue;
    counts.set(q, (counts.get(q) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([query, count]) => ({ query, count }))
    .sort((a, b) => b.count - a.count || a.query.localeCompare(b.query))
    .slice(0, limit);
}

export async function getRecentlyReduced(limit = 4): Promise<RecentDrop[]> {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const since = new Date(today.getTime() - 30 * DAY_MS);
  const points = await prisma.pricePoint.findMany({
    where: {
      recordedAt: { gte: since },
      offer: { isDemo: false, product: { isActive: true, isDemo: false } },
    },
    select: { offerId: true, price: true, recordedAt: true, productId: true },
    orderBy: { recordedAt: "asc" },
  });
  if (points.length === 0) return [];

  type Series = { first: number; last: number; lastDate: Date; productId: string };
  const series = new Map<string, Series>();
  for (const p of points) {
    const existing = series.get(p.offerId);
    if (!existing) {
      series.set(p.offerId, { first: p.price, last: p.price, lastDate: p.recordedAt, productId: p.productId });
    } else {
      existing.last = p.price;
      existing.lastDate = p.recordedAt;
    }
  }

  // Also fetch each offer's earlier price just before the window for context.
  const drops: { productId: string; amount: number; percent: number }[] = [];
  const seen = new Set<string>();
  const candidates = [...series.values()]
    .filter((s) => s.first > s.last && s.lastDate.getTime() >= today.getTime() - 3 * DAY_MS)
    .sort((a, b) => b.first - b.last - (a.first - a.last));

  for (const s of candidates) {
    if (seen.has(s.productId)) continue;
    seen.add(s.productId);
    drops.push({
      productId: s.productId,
      amount: s.first - s.last,
      percent: s.first > 0 ? Math.round(((s.first - s.last) / s.first) * 100) : 0,
    });
    if (drops.length >= limit) break;
  }
  if (drops.length === 0) return [];

  const products = await prisma.product.findMany({
    where: { id: { in: drops.map((d) => d.productId) }, isActive: true, isDemo: false },
    include: PRODUCT_INCLUDE,
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  const results: RecentDrop[] = [];
  for (const d of drops) {
    const p = byId.get(d.productId);
    if (!p) continue;
    const card = toCard(p);
    if (card) results.push({ card, dropAmount: d.amount, dropPercent: d.percent, windowDays: 30 });
  }
  return results.slice(0, limit);
}

export async function getPopularProducts(limit = 4): Promise<ProductCard[]> {
  const since = new Date(Date.now() - 30 * DAY_MS);
  const events = await prisma.analyticsEvent.findMany({
    where: {
      createdAt: { gte: since },
      entityType: "product",
      type: { in: ["PRODUCT_VIEW", "DEAL_CLICK", "WISHLIST_ADD"] },
    },
    select: { type: true, entityId: true },
  });
  if (events.length === 0) return [];
  const weights: Record<string, number> = { PRODUCT_VIEW: 1, DEAL_CLICK: 2, WISHLIST_ADD: 3 };
  const score = new Map<string, number>();
  for (const e of events) {
    if (!e.entityId) continue;
    score.set(e.entityId, (score.get(e.entityId) ?? 0) + (weights[e.type] ?? 1));
  }
  const top = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit + 2);
  if (top.length === 0) return [];
  // entityId stores the product slug.
  const products = await prisma.product.findMany({
    where: { slug: { in: top.map(([slug]) => slug) }, isActive: true, isDemo: false },
    include: PRODUCT_INCLUDE,
  });
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const cards: ProductCard[] = [];
  for (const [slug] of top) {
    const p = bySlug.get(slug);
    if (!p) continue;
    const card = toCard(p);
    if (card) cards.push(card);
    if (cards.length >= limit) break;
  }
  return cards;
}

export async function getRecommended(user: CurrentUser | null): Promise<{ items: ProductCard[]; personalized: boolean }> {
  const { cards, raw } = await getAllCards();
  const ent = getEntitlements(user?.subscription);
  const prefs = user?.preferences;

  const generic = () => {
    const sorted = [...cards].sort((a, b) => {
      const feat = Number(b.isFeatured) - Number(a.isFeatured);
      if (feat !== 0) return feat;
      const rating = (b.rating ?? 0) - (a.rating ?? 0);
      if (Math.abs(rating) > 0.05) return rating;
      return (b.bestOffer?.discountPercent ?? 0) - (a.bestOffer?.discountPercent ?? 0);
    });
    return sorted.slice(0, 4);
  };

  if (!user || !ent.isPlus || !prefs || !prefs.personalization) {
    return { items: generic(), personalized: false };
  }

  const prefCategories = safeParseArray(prefs.preferredCategories);
  const prefBrands = safeParseArray(prefs.preferredBrands);
  const prefRetailers = safeParseArray(prefs.preferredRetailers);

  const [wishlist, events] = await Promise.all([
    prisma.wishlistItem.findMany({
      where: { userId: user.id },
      include: { product: { select: { categoryId: true, brand: true, slug: true } } },
    }),
    prisma.analyticsEvent.findMany({
      where: {
        userId: user.id,
        createdAt: { gte: new Date(Date.now() - 30 * DAY_MS) },
        type: { in: ["PRODUCT_VIEW", "WISHLIST_ADD", "DEAL_CLICK"] },
        entityType: "product",
      },
      select: { entityId: true, type: true },
    }),
  ]);

  const rawById = new Map(raw.map((p) => [p.id, p]));
  const rawBySlug = new Map(raw.map((p) => [p.slug, p]));
  const wishlistProductIds = new Set(wishlist.map((w) => w.productId));
  const wishlistSlugs = new Set(wishlist.map((w) => w.product.slug));
  const wishlistCategoryWeight = new Map<string, number>();
  for (const w of wishlist) {
    wishlistCategoryWeight.set(w.product.categoryId, (wishlistCategoryWeight.get(w.product.categoryId) ?? 0) + 1);
  }
  const viewCategoryWeight = new Map<string, number>();
  const viewedSlugs = new Set<string>();
  for (const e of events) {
    if (!e.entityId) continue;
    const p = rawBySlug.get(e.entityId);
    if (!p) continue;
    viewedSlugs.add(e.entityId);
    viewCategoryWeight.set(p.categoryId, (viewCategoryWeight.get(p.categoryId) ?? 0) + (e.type === "PRODUCT_VIEW" ? 0.5 : 1));
  }

  const hasSignals = prefCategories.length + prefBrands.length + prefRetailers.length + wishlist.length + viewedSlugs.size > 0;
  if (!hasSignals) return { items: generic(), personalized: false };

  const scored = cards
    .map((card) => {
      const p = rawById.get(card.id);
      if (!p) return { card, score: 0, wishlisted: false };
      let score = 0;
      const deptSlug = p.category.parent?.slug ?? p.category.slug;
      if (prefCategories.includes(p.category.slug) || prefCategories.includes(deptSlug)) score += 5;
      if (prefBrands.some((b) => b.toLowerCase() === p.brand.toLowerCase())) score += 6;
      if (prefRetailers.length && p.offers.some((o) => prefRetailers.includes(o.retailer.slug))) score += 2;
      score += Math.min(3, (wishlistCategoryWeight.get(p.categoryId) ?? 0) * 1.5);
      score += Math.min(3, viewCategoryWeight.get(p.categoryId) ?? 0);
      if (p.featuredDeal?.active) score += 0.5;
      score += (card.bestOffer?.discountPercent ?? 0) / 40;
      const wishlisted = wishlistProductIds.has(p.id) || wishlistSlugs.has(p.slug);
      const pricedOut = prefs.maxPrice != null && (card.bestOffer?.price ?? 0) > prefs.maxPrice;
      if (pricedOut) score -= 2.5;
      return { card, score, wishlisted };
    })
    .sort((a, b) => b.score - a.score);

  const fresh = scored.filter((s) => !s.wishlisted).map((s) => s.card);
  const fallback = scored.map((s) => s.card);
  const items = [...fresh, ...fallback].filter((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i).slice(0, 4);
  return { items: items.length >= 4 ? items : generic(), personalized: items.length > 0 };
}

export async function getHomeData(user: CurrentUser | null): Promise<HomeData> {
  const [{ cards }, categories, trendingSearches, recentlyReduced, popular, recommended, productCount, retailerCount, offerCount] =
    await Promise.all([
      getAllCards(),
      getCategoriesOverview(),
      getTrendingSearches(6),
      getRecentlyReduced(4),
      getPopularProducts(4),
      getRecommended(user),
      prisma.product.count({ where: { isActive: true, isDemo: false } }),
      prisma.retailer.count({ where: { enabled: true, isDemo: false, status: "CONNECTED" } }),
      prisma.offer.count({ where: { isDemo: false, retailer: { isDemo: false, enabled: true, status: "CONNECTED" } } }),
    ]);

  const featuredFlagged = cards.filter((c) => c.isFeatured);
  const topByDiscount = [...cards].sort(
    (a, b) => (b.bestOffer?.discountPercent ?? 0) - (a.bestOffer?.discountPercent ?? 0)
  );
  const featured = [...featuredFlagged];
  for (const c of topByDiscount) {
    if (featured.length >= 6) break;
    if (!featured.some((f) => f.id === c.id)) featured.push(c);
  }
  const heroDeal =
    [...featuredFlagged, ...topByDiscount].sort(
      (a, b) => (b.bestOffer?.discountPercent ?? 0) - (a.bestOffer?.discountPercent ?? 0)
    )[0] ?? null;

  const biggestDiscounts = topByDiscount.filter((c) => (c.bestOffer?.discountPercent ?? 0) > 0).slice(0, 4);
  const recentlyAdded = [...cards].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 4);

  return {
    heroDeal,
    stats: { products: productCount, retailers: retailerCount, offers: offerCount, categories: categories.length },
    trendingSearches,
    featured: featured.slice(0, 6),
    biggestDiscounts,
    recentlyReduced,
    popular,
    recommended: recommended.items,
    recommendedPersonalized: recommended.personalized,
    recentlyAdded,
    categories,
  };
}
