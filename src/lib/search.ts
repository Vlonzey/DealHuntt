import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { discountPercent } from "./format";
import { parseDealPrompt } from "./deal-prompt-parser";
import type { SortOption } from "./constants";
import { BUILTIN_ALIASES, QUERY_SYNONYMS } from "./builtin-aliases";
import { normalizeSearchText, buildProductSearchText } from "./product-index";
import { DEPARTMENT_ALIASES } from "../../prisma/data/taxonomy";

export interface SearchFilters {
  q: string;
  category: string;
  brands: string[];
  retailers: string[];
  minPrice: number | null; // cents (compared against total price incl. known mandatory shipping)
  maxPrice: number | null; // cents
  minDiscount: number | null; // percent
  availability: "" | "in_stock";
  minRating: number | null;
  conditions: string[]; // NEW | REFURBISHED | USED
  sizes: string[];
  colors: string[];
  sort: SortOption;
  page: number;
  perPage: number;
}

export interface OfferCard {
  id: string;
  variantId: string;
  variantName: string;
  variantColor: string | null;
  variantSize: string | null;
  condition: string;
  price: number;
  originalPrice: number | null;
  discountPercent: number | null;
  shippingCost: number | null;
  /** Price + known mandatory shipping (fallback price when shipping is unknown). */
  totalPrice: number;
  /** Alias kept for older consumers. */
  estimatedTotal: number;
  availability: string;
  lastVerifiedAt: string;
  isDemo: boolean;
  retailer: { slug: string; name: string; color: string; logoUrl: string | null };
}

export interface ProductCard {
  id: string;
  slug: string;
  name: string;
  brand: string;
  model: string | null;
  category: { slug: string; name: string; departmentSlug: string; departmentName: string; departmentEmoji: string };
  imageUrl: string;
  imageAlt: string;
  rating: number | null;
  reviewCount: number | null;
  ratingSource: string | null;
  isDemo: boolean;
  isFeatured: boolean;
  createdAt: string;
  source: string;
  /** Up to three verified specification pairs for quick scanning. */
  specs: [string, string][];
  bestOffer: OfferCard | null;
  /** Up to five best verified offers for this product, ranked by comparable total cost. */
  topOffers: OfferCard[];
  offerCount: number;
  variantCount: number;
  lowestPrice: number | null;
  highestPrice: number | null;
  maxDiscountPercent: number | null;
}

export const PRODUCT_INCLUDE = {
  category: { include: { parent: true } },
  variants: { orderBy: { sortOrder: "asc" } },
  offers: {
    where: { isDemo: false, retailer: { isDemo: false, enabled: true } },
    include: { retailer: true },
  },
  featuredDeal: true,
} satisfies Prisma.ProductInclude;

export type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;

const VALID_SORTS: SortOption[] = ["relevance", "price_asc", "discount", "newest", "rating"];
const MAX_TOP_OFFERS = 5;

function first(value: string | string[] | undefined | null): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function parseMoneyToCents(value: string, allowDecimal = true): number | null {
  if (!value) return null;
  const raw = value.replace(/[^0-9.]/g, "");
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  // URL filters are entered in dollars.
  const clamped = Math.min(num, 100_000);
  return Math.round((allowDecimal ? clamped : Math.round(clamped)) * 100);
}

/** Parse URL search params (Next.js page props or URLSearchParams) into filters. */
export function parseSearchParams(
  input: URLSearchParams | Record<string, string | string[] | undefined>
): SearchFilters {
  const get = (key: string): string => {
    if (input instanceof URLSearchParams) return input.get(key) ?? "";
    return first(input[key]);
  };
  const list = (key: string, maxLength = 30): string[] =>
    get(key)
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => v.slice(0, maxLength))
      .slice(0, 24);
  const sortRaw = get("sort") as SortOption;
  const pageRaw = parseInt(get("page") || "1", 10);
  const perPageRaw = parseInt(get("perPage") || "12", 10);
  const minDiscountRaw = parseFloat(get("minDiscount") || "");
  const minRatingRaw = parseFloat(get("minRating") || "");
  return {
    q: get("q").slice(0, 140),
    category: get("category").trim(),
    brands: list("brand"),
    retailers: list("retailer"),
    minPrice: parseMoneyToCents(get("minPrice")),
    maxPrice: parseMoneyToCents(get("maxPrice")),
    minDiscount: Number.isFinite(minDiscountRaw) && minDiscountRaw > 0 ? Math.min(99, Math.round(minDiscountRaw)) : null,
    availability: get("availability") === "in_stock" ? "in_stock" : "",
    minRating: Number.isFinite(minRatingRaw) && minRatingRaw > 0 ? Math.min(5, minRatingRaw) : null,
    conditions: list("condition").map((c) => c.toUpperCase()).filter((c) => ["NEW", "REFURBISHED", "USED"].includes(c)),
    sizes: list("size"),
    colors: list("color"),
    sort: VALID_SORTS.includes(sortRaw) ? sortRaw : "relevance",
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1,
    perPage: Number.isFinite(perPageRaw) && perPageRaw > 0 ? Math.min(48, Math.floor(perPageRaw)) : 12,
  };
}

export function searchFiltersToParams(filters: Partial<SearchFilters>): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.category) params.set("category", filters.category);
  if (filters.brands?.length) params.set("brand", filters.brands.join(","));
  if (filters.retailers?.length) params.set("retailer", filters.retailers.join(","));
  if (filters.minPrice != null) params.set("minPrice", String(Math.round(filters.minPrice / 100)));
  if (filters.maxPrice != null) params.set("maxPrice", String(Math.round(filters.maxPrice / 100)));
  if (filters.minDiscount != null) params.set("minDiscount", String(filters.minDiscount));
  if (filters.availability) params.set("availability", filters.availability);
  if (filters.minRating != null) params.set("minRating", String(filters.minRating));
  if (filters.conditions?.length) params.set("condition", filters.conditions.join(","));
  if (filters.sizes?.length) params.set("size", filters.sizes.join(","));
  if (filters.colors?.length) params.set("color", filters.colors.join(","));
  if (filters.sort && filters.sort !== "relevance") params.set("sort", filters.sort);
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  return params;
}

// ── Keyword engine ───────────────────────────────────────────

const SEARCH_STOP = new Set([
  "a", "an", "the", "for", "with", "and", "or", "of", "to", "in", "on", "at", "from", "by", "is", "are",
  "me", "my", "i", "find", "show", "some", "good", "best", "please", "under", "below", "over", "above",
  "sale", "deals", "deal", "cheap", "cheapest", "lowest", "price", "prices", "buy", "get",
]);

export function queryTokens(query: string): string[] {
  const normalized = normalizeSearchText(query);
  return normalized
    .split(" ")
    .filter((t) => t.length > 0 && !SEARCH_STOP.has(t))
    .slice(0, 16);
}

function stemForms(token: string): string[] {
  const out = [token];
  if (token.endsWith("ies") && token.length > 4) out.push(`${token.slice(0, -3)}y`);
  if (token.endsWith("es") && token.length > 3) out.push(token.slice(0, -2));
  if (token.endsWith("s") && token.length > 2) out.push(token.slice(0, -1));
  if (token.endsWith("ing") && token.length > 4) out.push(token.slice(0, -3), `${token.slice(0, -3)}e`);
  if (token.endsWith("ed") && token.length > 4) out.push(token.slice(0, -2));
  return [...new Set(out)];
}

function expandToken(token: string): string[] {
  const forms = stemForms(token);
  const extra: string[] = [];
  for (const f of forms) {
    if (QUERY_SYNONYMS[f]) extra.push(...QUERY_SYNONYMS[f]);
  }
  return [...new Set([...forms, ...extra])];
}

/** Tokens that describe a multi-word alias canonical form (e.g. kyries → kyrie, basketball, shoes). */
function aliasExpansion(token: string, aliasMap: Map<string, string[]>): string[] {
  const hit = aliasMap.get(token);
  if (!hit) return [];
  return hit.flatMap((canonical) => queryTokens(canonical));
}

function levenshteinAtMost(a: string, b: string, max: number): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

function fuzzyThreshold(token: string): number {
  if (token.length >= 8) return 2;
  if (token.length >= 5) return 1;
  return 0;
}

function containsWordMatch(haystackWords: string[], needle: string): boolean {
  if (needle.length < 3) return false;
  for (const word of haystackWords) {
    if (word === needle) return true;
    if (needle.length >= 4 && word.startsWith(needle)) return true;
    if (word.length >= 4 && needle.startsWith(word) && word.length >= needle.length - 2) return true;
    const max = fuzzyThreshold(needle);
    if (max > 0 && Math.abs(word.length - needle.length) <= max) {
      if (levenshteinAtMost(word, needle, max)) return true;
    }
  }
  return false;
}

export function buildSearchableText(product: {
  name: string;
  brand: string;
  model?: string | null;
  description: string;
  material?: string | null;
  features: string[];
  specs: Record<string, string>;
  category?: { name: string; slug: string; parentName?: string | null } | null;
  variants?: { name: string; color?: string | null; size?: string | null }[];
  offers?: { retailer?: { name: string } | null }[];
  extraTerms?: string[];
}): string {
  return ` ${buildProductSearchText(product)} `;
}

function scoreAgainstTokens(
  searchable: string,
  name: string,
  brand: string,
  categoryName: string,
  query: string,
  aliasMap: Map<string, string[]>
): { matchedAll: boolean; score: number } {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return { matchedAll: true, score: 0 };
  const lowerName = normalizeSearchText(name);
  const lowerBrand = normalizeSearchText(brand);
  const lowerCategory = normalizeSearchText(categoryName);
  const words = searchable.split(" ").filter(Boolean);
  let score = 0;
  for (const token of tokens) {
    const variants = [...new Set([...expandToken(token), ...aliasExpansion(token, aliasMap)])];
    let best = 0;
    for (const v of variants) {
      if (lowerName.includes(v)) best = Math.max(best, 6);
      else if (lowerBrand.includes(v)) best = Math.max(best, 6);
      else if (lowerCategory.includes(v)) best = Math.max(best, 4);
      else if (searchable.includes(v)) best = Math.max(best, 2);
      else if (containsWordMatch(words, v)) best = Math.max(best, 3);
    }
    if (best === 0) return { matchedAll: false, score: 0 };
    score += best;
  }
  const phrase = normalizeSearchText(query).trim();
  if (phrase && lowerName.includes(phrase)) score += 8;
  else if (phrase && searchable.includes(phrase)) score += 3;
  return { matchedAll: true, score };
}

/** Comparable total cost: price + known mandatory shipping. Unknown shipping counts as 0. */
export function comparableTotal(offer: { price: number; shippingCost: number | null }): number {
  return offer.price + (offer.shippingCost ?? 0);
}

function compareOffers(a: OfferCard, b: OfferCard): number {
  return a.totalPrice - b.totalPrice || a.price - b.price || a.retailer.name.localeCompare(b.retailer.name);
}

type OfferWithRetailer = Prisma.OfferGetPayload<{ include: { retailer: true } }>;

export function serializeOfferCard(
  offer: OfferWithRetailer,
  variant?: { id: string; name: string; color?: string | null; size?: string | null } | null
): OfferCard {
  const total = comparableTotal(offer);
  return {
    id: offer.id,
    variantId: variant?.id ?? offer.variantId,
    variantName: variant?.name ?? "",
    variantColor: variant?.color ?? null,
    variantSize: variant?.size ?? null,
    condition: offer.condition || "NEW",
    price: offer.price,
    originalPrice: offer.originalPrice,
    discountPercent: discountPercent(offer.price, offer.originalPrice),
    shippingCost: offer.shippingCost,
    totalPrice: total,
    estimatedTotal: total,
    availability: offer.availability,
    lastVerifiedAt: offer.lastVerifiedAt.toISOString(),
    isDemo: offer.isDemo,
    retailer: {
      slug: offer.retailer.slug,
      name: offer.retailer.name,
      color: offer.retailer.color,
      logoUrl: offer.retailer.logoUrl ?? null,
    },
  };
}

function variantMatches(
  variant: { name: string; color?: string | null; size?: string | null },
  filters: { sizes?: string[]; colors?: string[] }
): boolean {
  if (filters.sizes?.length) {
    const sizeHit = filters.sizes.some((raw) => {
      const want = raw.toLowerCase().replace(/^us\s*/i, "").trim();
      const actual = (variant.size ?? "").toLowerCase().replace(/^us\s*/i, "").trim();
      if (actual && (actual === want || actual.split(/\s+/).includes(want) || actual === `${want}.0`)) return true;
      const name = variant.name.toLowerCase();
      return new RegExp(`(^|[^a-z0-9])${want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(name);
    });
    if (!sizeHit) return false;
  }
  if (filters.colors?.length) {
    const colorHit = filters.colors.some((raw) => {
      const want = raw.toLowerCase().trim();
      return (variant.color ?? "").toLowerCase().includes(want) || variant.name.toLowerCase().includes(want);
    });
    if (!colorHit) return false;
  }
  return true;
}

export interface SerializeOptions {
  retailerSlugs?: string[];
  inStockOnly?: boolean;
  conditions?: string[];
  sizes?: string[];
  colors?: string[];
}

export function serializeProductCard(product: ProductWithRelations, options?: SerializeOptions): ProductCard | null {
  const variantById = new Map(product.variants.map((v) => [v.id, v]));
  let offers = product.offers;
  if (options?.retailerSlugs?.length) {
    const set = new Set(options.retailerSlugs);
    offers = offers.filter((o) => set.has(o.retailer.slug));
  }
  if (options?.conditions?.length) {
    const set = new Set(options.conditions.map((c) => c.toUpperCase()));
    offers = offers.filter((o) => set.has((o.condition || "NEW").toUpperCase()));
  }
  // Variant attributes only constrain offers when the product actually records
  // that attribute on its variants. Otherwise the words stay regular keywords.
  const hasSizeData = product.variants.some((v) => Boolean(v.size));
  const hasColorData = product.variants.some((v) => Boolean(v.color));
  // A requested size can never be satisfied by a product with no size variants.
  if (options?.sizes?.length && !hasSizeData) return null;
  const sizeFilter = hasSizeData ? options?.sizes : undefined;
  const colorFilter = hasColorData ? options?.colors : undefined;
  if (sizeFilter?.length || colorFilter?.length) {
    offers = offers.filter((o) => {
      const v = variantById.get(o.variantId);
      return v ? variantMatches(v, { sizes: sizeFilter, colors: colorFilter }) : false;
    });
  }
  if (options?.inStockOnly) offers = offers.filter((o) => o.availability !== "OUT_OF_STOCK");
  if (offers.length === 0) return null;

  const serialized = offers.map((o) => serializeOfferCard(o, variantById.get(o.variantId)));
  const ranked = [...serialized].sort((a, b) => {
    const aOos = a.availability === "OUT_OF_STOCK" ? 1 : 0;
    const bOos = b.availability === "OUT_OF_STOCK" ? 1 : 0;
    return aOos - bOos || compareOffers(a, b);
  });
  const topOffers = ranked.slice(0, MAX_TOP_OFFERS);
  const best = topOffers[0];
  if (!best) return null;

  const availablePrices = serialized.filter((o) => o.availability !== "OUT_OF_STOCK").map((o) => o.price);
  const pool = availablePrices.length > 0 ? availablePrices : serialized.map((o) => o.price);
  const discounts = serialized.map((o) => o.discountPercent).filter((d): d is number => d != null);
  const specRecord = safeParseRecord(product.specs);
  const specPairs = Object.entries(specRecord)
    .filter(([k]) => !/price source/i.test(k))
    .slice(0, 3) as [string, string][];
  const parent = product.category.parent;
  const departmentSlug = parent?.slug ?? product.category.slug;
  const departmentName = parent?.name ?? product.category.name;
  const departmentEmoji = parent?.emoji || product.category.emoji || "";

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    model: product.model ?? null,
    category: {
      slug: product.category.slug,
      name: product.category.name,
      departmentSlug,
      departmentName,
      departmentEmoji,
    },
    imageUrl: product.imageUrl,
    imageAlt: product.imageAlt,
    rating: product.rating,
    reviewCount: product.reviewCount,
    ratingSource: product.ratingSource ?? null,
    isDemo: product.isDemo,
    isFeatured: Boolean(product.featuredDeal?.active),
    createdAt: product.createdAt.toISOString(),
    source: product.source,
    specs: specPairs,
    bestOffer: best,
    topOffers,
    offerCount: serialized.length,
    variantCount: product.variants.length,
    lowestPrice: Math.min(...pool),
    highestPrice: Math.max(...pool),
    maxDiscountPercent: discounts.length ? Math.max(...discounts) : null,
  };
}

export interface SearchResult {
  items: ProductCard[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  effectiveFilters: SearchFilters & { effectiveMaxPrice?: number | null; effectiveMinPrice?: number | null };
  facets: {
    brands: string[];
    retailers: { slug: string; name: string }[];
    categories: { slug: string; name: string; emoji?: string }[];
    conditions: string[];
    sizes: string[];
    colors: string[];
  };
  /** Number of matching products per facet option (within the current query/category scope). */
  facetCounts: {
    brands: Record<string, number>;
    retailers: Record<string, number>;
    categories: Record<string, number>;
    conditions: Record<string, number>;
    sizes: Record<string, number>;
    colors: Record<string, number>;
  };
  /** Present when the search returned no exact matches. */
  zeroResults?: {
    explanation: string;
    suggestions: string[];
  };
  /** Closest alternatives when there are no exact matches. Never exact matches; always labelled as such in the UI. */
  alternatives: ProductCard[];
}

interface CategoryLite {
  slug: string;
  name: string;
  emoji: string;
  isDepartment: boolean;
  parentId: string | null;
}

interface ZeroContext {
  filters: SearchFilters;
  category: CategoryLite | null;
  connectedDepartments: Set<string>;
  categories: CategoryLite[];
}

function buildZeroExplanation(ctx: ZeroContext): { explanation: string; suggestions: string[] } {
  const { filters, category, connectedDepartments, categories } = ctx;
  const suggestions: string[] = [];
  const reasons: string[] = [];
  const what = filters.q ? `“${filters.q}”` : "these filters";

  if (filters.category) {
    const label = category?.name ?? filters.category;
    if (!connectedDepartments.has(filters.category)) {
      reasons.push(
        `No retailer feed is connected for ${label} yet, so DEAL HUNT cannot verify live prices in that department. Connected sources currently cover ${[...connectedDepartments]
          .map((slug) => categories.find((c) => c.slug === slug)?.name ?? slug)
          .slice(0, 5)
          .join(", ")}.`
      );
    } else {
      reasons.push(`None of the connected retailers currently list an exact match for ${what} in ${label}.`);
    }
  } else {
    reasons.push(`No connected retailer currently lists a product matching ${what} with all of your filters.`);
  }
  if (filters.maxPrice != null) reasons.push(`Your maximum budget is ${formatMoney(filters.maxPrice)}.`);
  if (filters.minPrice != null) reasons.push(`Your minimum price is ${formatMoney(filters.minPrice)}.`);
  if (filters.conditions.length) reasons.push(`Condition filter: ${filters.conditions.join(", ").toLowerCase()}.`);
  if (filters.sizes.length) reasons.push(`Size filter: ${filters.sizes.join(", ")}.`);
  if (filters.colors.length) reasons.push(`Color filter: ${filters.colors.join(", ")}.`);
  if (filters.brands.length) reasons.push(`Brand filter: ${filters.brands.join(", ")}.`);
  if (filters.retailers.length) reasons.push(`Retailer filter: ${filters.retailers.join(", ")}.`);
  if (filters.minDiscount != null) reasons.push(`Minimum discount: ${filters.minDiscount}%.`);
  reasons.push("DEAL HUNT never invents offers, so nothing is shown rather than an unverified result.");

  for (const c of categories) {
    if (!c.isDepartment) {
      const tokens = queryTokens(filters.q);
      if (tokens.length && c.name.toLowerCase().split(/\s+/).some((w) => tokens.includes(w.replace(/[^a-z0-9]/g, "")))) {
        suggestions.push(`Browse ${c.name}`);
      }
    }
  }
  for (const slug of connectedDepartments) {
    const d = categories.find((c) => c.slug === slug);
    if (d && suggestions.length < 4) suggestions.push(`Browse ${d.name}`);
  }
  return { explanation: reasons.join(" "), suggestions: [...new Set(suggestions)].slice(0, 4) };
}

function formatMoney(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export async function runProductSearch(rawFilters: SearchFilters): Promise<SearchResult> {
  const filters: SearchFilters = {
    ...rawFilters,
    brands: [...rawFilters.brands],
    retailers: [...rawFilters.retailers],
    conditions: [...(rawFilters.conditions ?? [])],
    sizes: [...(rawFilters.sizes ?? [])],
    colors: [...(rawFilters.colors ?? [])],
  };
  if (filters.minPrice != null && filters.maxPrice != null && filters.minPrice > filters.maxPrice) {
    [filters.minPrice, filters.maxPrice] = [filters.maxPrice, filters.minPrice];
  }

  const [products, allCategories, allRetailers, aliases, connectedRetailers] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, isDemo: false },
      include: PRODUCT_INCLUDE,
      orderBy: { createdAt: "desc" },
    }),
    prisma.category.findMany({ orderBy: { sortOrder: "asc" }, select: { slug: true, name: true, emoji: true, isDepartment: true, parentId: true } }),
    prisma.retailer.findMany({ where: { enabled: true, isDemo: false }, orderBy: { name: "asc" }, select: { slug: true, name: true } }),
    prisma.productAlias.findMany({ select: { alias: true, canonical: true } }),
    prisma.retailer.findMany({ where: { enabled: true, isDemo: false, status: "CONNECTED" }, select: { categories: true } }),
  ]);

  const aliasMap = new Map<string, string[]>();
  for (const a of BUILTIN_ALIASES) {
    const key = normalizeSearchText(a.alias).trim();
    if (!key) continue;
    const existing = aliasMap.get(key) ?? [];
    existing.push(a.canonical);
    aliasMap.set(key, existing);
  }
  for (const a of aliases) {
    const key = normalizeSearchText(a.alias).trim();
    if (!key) continue;
    const existing = aliasMap.get(key) ?? [];
    existing.push(a.canonical);
    aliasMap.set(key, existing);
  }

  // If the query itself contains natural-language constraints ("hoodies under $40"),
  // convert those into real filters instead of searching for the words "under $40".
  let q = filters.q.trim();
  let autoCategory: string | undefined;
  let autoBrands: string[] | undefined;
  const parsedForQuery = q
    ? parseDealPrompt(q, {
        brands: [...new Set(products.map((p) => p.brand))],
        categories: allCategories.map((c) => ({ slug: c.slug, name: c.name })),
        retailers: allRetailers,
      })
    : null;
  if (parsedForQuery) {
    const f = parsedForQuery.filters;
    const hasConstraint =
      f.maxPrice != null ||
      f.minPrice != null ||
      f.minDiscount != null ||
      Boolean(f.category) ||
      (f.brands?.length ?? 0) > 0 ||
      Boolean(f.condition) ||
      (f.sizes?.length ?? 0) > 0 ||
      (f.colors?.length ?? 0) > 0;
    if (hasConstraint) {
      const cleaned = (f.query || "").trim();
      // Only replace the keyword query when the parser removed constraint phrases or rewrote aliases.
      if (cleaned !== q.trim()) q = cleaned;
      if (filters.maxPrice == null && f.maxPrice != null) filters.maxPrice = f.maxPrice;
      if (filters.minPrice == null && f.minPrice != null) filters.minPrice = f.minPrice;
      if (filters.minDiscount == null && f.minDiscount != null) filters.minDiscount = f.minDiscount;
      if (!filters.category && f.category) autoCategory = f.category;
      if (filters.brands.length === 0 && f.brands?.length) autoBrands = f.brands;
      if (filters.conditions.length === 0 && f.condition) filters.conditions = [String(f.condition).toUpperCase()];
      if (filters.sizes.length === 0 && f.sizes?.length) filters.sizes = [...f.sizes];
      if (filters.colors.length === 0 && f.colors?.length) filters.colors = [...f.colors];
    }
  }
  if (!filters.category && autoCategory) filters.category = autoCategory;
  if (filters.brands.length === 0 && autoBrands?.length) filters.brands = autoBrands;
  filters.q = q;
  if (filters.category) {
    const known = allCategories.some((c) => c.slug === filters.category);
    if (!known && DEPARTMENT_ALIASES[filters.category]) filters.category = DEPARTMENT_ALIASES[filters.category];
  }

  const departments = allCategories.filter((c) => c.isDepartment);
  const facetCategories = (departments.length > 0 ? departments : allCategories.filter((c) => !c.parentId)).map((c) => ({
    slug: c.slug,
    name: c.name,
    emoji: c.emoji,
  }));
  const connectedDepartments = new Set<string>();
  for (const r of connectedRetailers) {
    const cats = safeParseArray(r.categories);
    for (const c of cats) connectedDepartments.add(c);
  }
  // Real catalog data in a department also implies a working source for it.
  for (const p of products) {
    connectedDepartments.add(p.category.parent?.slug ?? p.category.slug);
  }

  const brandSet = new Set(filters.brands.map((b) => b.toLowerCase()));
  const scored: { product: ProductWithRelations; card: ProductCard; score: number; discount: number }[] = [];
  const cardsByProduct: { product: ProductWithRelations; card: ProductCard; searchable: string }[] = [];
  const facetCounts: SearchResult["facetCounts"] = { brands: {}, retailers: {}, categories: {}, conditions: {}, sizes: {}, colors: {} };
  let productWithOffers = 0;

  for (const product of products) {
    const features = safeParseArray(product.features);
    const specs = safeParseRecord(product.specs);
    const departmentSlug = product.category.parent?.slug ?? product.category.slug;
    const cardAny = serializeProductCard(product);
    if (!cardAny) continue;
    productWithOffers++;
    const searchable = product.searchText
      ? ` ${normalizeSearchText(product.searchText).trim()} `
      : buildSearchableText({ ...product, features, specs, category: { name: product.category.name, slug: product.category.slug, parentName: product.category.parent?.name } });
    cardsByProduct.push({ product, card: cardAny, searchable });

    if (filters.category && product.category.slug !== filters.category && departmentSlug !== filters.category) continue;
    if (filters.q) {
      const scope = scoreAgainstTokens(searchable, product.name, product.brand, `${product.category.name} ${product.category.parent?.name ?? ""}`, filters.q, aliasMap);
      if (scope.matchedAll) {
        facetCounts.brands[product.brand] = (facetCounts.brands[product.brand] ?? 0) + 1;
        facetCounts.categories[departmentSlug] = (facetCounts.categories[departmentSlug] ?? 0) + 1;
        const seenRetailers = new Set<string>();
        const seenConditions = new Set<string>();
        const seenSizes = new Set<string>();
        const seenColors = new Set<string>();
        for (const o of product.offers) {
          if (!seenRetailers.has(o.retailer.slug)) {
            seenRetailers.add(o.retailer.slug);
            facetCounts.retailers[o.retailer.slug] = (facetCounts.retailers[o.retailer.slug] ?? 0) + 1;
          }
          const cond = (o.condition || "NEW").toUpperCase();
          if (!seenConditions.has(cond)) {
            seenConditions.add(cond);
            facetCounts.conditions[cond] = (facetCounts.conditions[cond] ?? 0) + 1;
          }
        }
        for (const v of product.variants) {
          if (v.size && !seenSizes.has(v.size)) {
            seenSizes.add(v.size);
            facetCounts.sizes[v.size] = (facetCounts.sizes[v.size] ?? 0) + 1;
          }
          if (v.color && !seenColors.has(v.color)) {
            seenColors.add(v.color);
            facetCounts.colors[v.color] = (facetCounts.colors[v.color] ?? 0) + 1;
          }
        }
      }
    } else {
      facetCounts.brands[product.brand] = (facetCounts.brands[product.brand] ?? 0) + 1;
      facetCounts.categories[departmentSlug] = (facetCounts.categories[departmentSlug] ?? 0) + 1;
      const seenRetailers = new Set<string>();
      const seenConditions = new Set<string>();
      const seenSizes = new Set<string>();
      const seenColors = new Set<string>();
      for (const o of product.offers) {
        if (!seenRetailers.has(o.retailer.slug)) {
          seenRetailers.add(o.retailer.slug);
          facetCounts.retailers[o.retailer.slug] = (facetCounts.retailers[o.retailer.slug] ?? 0) + 1;
        }
        const cond = (o.condition || "NEW").toUpperCase();
        if (!seenConditions.has(cond)) {
          seenConditions.add(cond);
          facetCounts.conditions[cond] = (facetCounts.conditions[cond] ?? 0) + 1;
        }
      }
      for (const v of product.variants) {
        if (v.size && !seenSizes.has(v.size)) {
          seenSizes.add(v.size);
          facetCounts.sizes[v.size] = (facetCounts.sizes[v.size] ?? 0) + 1;
        }
        if (v.color && !seenColors.has(v.color)) {
          seenColors.add(v.color);
          facetCounts.colors[v.color] = (facetCounts.colors[v.color] ?? 0) + 1;
        }
      }
    }
    if (brandSet.size > 0 && !brandSet.has(product.brand.toLowerCase())) continue;
    if (filters.minRating != null && (product.rating ?? 0) < filters.minRating) continue;

    let keywordScore = 0;
    if (filters.q) {
      const result = scoreAgainstTokens(searchable, product.name, product.brand, `${product.category.name} ${product.category.parent?.name ?? ""}`, filters.q, aliasMap);
      if (!result.matchedAll) continue;
      keywordScore = result.score;
    }

    const card = serializeProductCard(product, {
      retailerSlugs: filters.retailers.length ? filters.retailers : undefined,
      inStockOnly: filters.availability === "in_stock",
      conditions: filters.conditions.length ? filters.conditions : undefined,
      sizes: filters.sizes.length ? filters.sizes : undefined,
      colors: filters.colors.length ? filters.colors : undefined,
    });
    if (!card || !card.bestOffer) continue;

    const total = card.bestOffer.totalPrice;
    if (filters.minPrice != null && total < filters.minPrice) continue;
    if (filters.maxPrice != null && total > filters.maxPrice) continue;

    const disc = card.bestOffer.discountPercent ?? 0;
    if (filters.minDiscount != null) {
      if (filters.minDiscount <= 1) {
        if (disc < 1) continue;
      } else if (disc < filters.minDiscount) continue;
    }

    scored.push({ product, card, score: keywordScore, discount: disc });
  }

  // Sort
  const featuredBoost = (p: ProductWithRelations) => (p.featuredDeal?.active ? 1 : 0);
  scored.sort((a, b) => {
    switch (filters.sort) {
      case "price_asc":
        return (
          (a.card.bestOffer?.totalPrice ?? Number.MAX_SAFE_INTEGER) - (b.card.bestOffer?.totalPrice ?? Number.MAX_SAFE_INTEGER) ||
          (a.card.bestOffer?.price ?? Number.MAX_SAFE_INTEGER) - (b.card.bestOffer?.price ?? Number.MAX_SAFE_INTEGER)
        );
      case "discount":
        return b.discount - a.discount || featuredBoost(b.product) - featuredBoost(a.product);
      case "newest":
        return b.product.createdAt.getTime() - a.product.createdAt.getTime();
      case "rating":
        return (b.product.rating ?? 0) - (a.product.rating ?? 0) || (b.product.reviewCount ?? 0) - (a.product.reviewCount ?? 0);
      case "relevance":
      default: {
        if (filters.q) {
          if (b.score !== a.score) return b.score - a.score;
        } else if (featuredBoost(b.product) !== featuredBoost(a.product)) {
          return featuredBoost(b.product) - featuredBoost(a.product);
        }
        return (b.product.rating ?? 0) - (a.product.rating ?? 0) || b.discount - a.discount;
      }
    }
  });

  const total = scored.length;
  const totalPages = Math.max(1, Math.ceil(total / filters.perPage));
  const page = Math.min(filters.page, totalPages);
  const items = scored.slice((page - 1) * filters.perPage, page * filters.perPage).map((s) => s.card);

  const result: SearchResult = {
    items,
    total,
    page,
    perPage: filters.perPage,
    totalPages,
    effectiveFilters: filters,
    facets: {
      brands: [...new Set(cardsByProduct.map((c) => c.product.brand))].sort((a, b) => a.localeCompare(b)),
      retailers: allRetailers,
      categories: facetCategories,
      conditions: [...new Set(products.flatMap((p) => p.offers.map((o) => o.condition || "NEW")))].sort(),
      sizes: [...new Set(products.flatMap((p) => p.variants.map((v) => v.size).filter((s): s is string => Boolean(s))))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      colors: [...new Set(products.flatMap((p) => p.variants.map((v) => v.color).filter((s): s is string => Boolean(s))))].sort(),
    },
    facetCounts,
    alternatives: [],
  };

  if (total === 0) {
    const tokens = filters.q ? queryTokens(filters.q) : [];
    const alternatives: { card: ProductCard; score: number; distance: number }[] = [];
    for (const entry of cardsByProduct) {
      let score = 0;
      if (tokens.length > 0) {
        const words = entry.searchable.split(" ").filter(Boolean);
        for (const token of tokens) {
          const variants = [...new Set([...expandToken(token), ...aliasExpansion(token, aliasMap)])];
          const hit = variants.some((v) => entry.searchable.includes(v) || containsWordMatch(words, v));
          if (hit) score += 1;
        }
        if (score === 0) continue;
        // Products that do not match the category are weaker alternatives.
        if (filters.category) {
          const dept = entry.product.category.parent?.slug ?? entry.product.category.slug;
          if (entry.product.category.slug !== filters.category && dept !== filters.category) score -= 0.5;
        }
      } else {
        // No keywords: consider products that were excluded only by price/filters.
        const totalPrice = entry.card.bestOffer?.totalPrice ?? 0;
        const distance =
          filters.maxPrice != null && totalPrice > filters.maxPrice
            ? totalPrice - filters.maxPrice
            : filters.minPrice != null && totalPrice < filters.minPrice
              ? filters.minPrice - totalPrice
              : Number.MAX_SAFE_INTEGER;
        if (distance === 0) {
          const dept = entry.product.category.parent?.slug ?? entry.product.category.slug;
          if (filters.category && entry.product.category.slug !== filters.category && dept !== filters.category) continue;
          if (brandSet.size && !brandSet.has(entry.product.brand.toLowerCase())) continue;
          if (filters.retailers.length && !entry.card.topOffers.some((o) => filters.retailers.includes(o.retailer.slug))) {
            // cardAny includes all retailers; still show as a near alternative.
          }
          score = 1;
        } else if (distance !== Number.MAX_SAFE_INTEGER) {
          score = 0.5;
        } else {
          continue;
        }
        alternatives.push({ card: entry.card, score, distance });
        continue;
      }
      // Prefer in-stock cards as alternatives.
      const card = serializeProductCard(entry.product, { inStockOnly: true }) ?? entry.card;
      const totalPrice = card.bestOffer?.totalPrice ?? 0;
      const distance =
        filters.maxPrice != null && totalPrice > filters.maxPrice
          ? totalPrice - filters.maxPrice
          : filters.minPrice != null && totalPrice < filters.minPrice
            ? filters.minPrice - totalPrice
            : 0;
      alternatives.push({ card, score, distance });
    }
    result.alternatives = alternatives
      .sort((a, b) => b.score - a.score || a.distance - b.distance || (b.card.bestOffer?.discountPercent ?? 0) - (a.card.bestOffer?.discountPercent ?? 0))
      .slice(0, 4)
      .map((a) => a.card);

    const categoryInfo = filters.category ? allCategories.find((c) => c.slug === filters.category) ?? null : null;
    result.zeroResults = buildZeroExplanation({
      filters,
      category: categoryInfo,
      connectedDepartments,
      categories: allCategories,
    });
    void productWithOffers;
  }

  return result;
}

export function safeParseArray(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function safeParseRecord(value: string | null | undefined): Record<string, string> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
