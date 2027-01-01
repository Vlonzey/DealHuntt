import { prisma } from "./prisma";
import { getEntitlements } from "./entitlements";
import { isAIConfigured, interpretWithAI } from "./ai";
import { logError } from "./errors";
import {
  parseDealPrompt,
  mergePromptFilters,
  type ParserContext,
  type PromptFilters,
} from "./deal-prompt-parser";
import { runProductSearch, type SearchFilters, type SearchResult } from "./search";

export class DealPromptError extends Error {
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

export async function loadParserContext(): Promise<ParserContext> {
  const [brands, categories, retailers, aliases] = await Promise.all([
    prisma.product.findMany({ where: { isActive: true, isDemo: false }, distinct: ["brand"], select: { brand: true } }),
    prisma.category.findMany({ orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } }),
    prisma.retailer.findMany({ where: { enabled: true, isDemo: false }, orderBy: { name: "asc" }, select: { slug: true, name: true } }),
    prisma.productAlias.findMany({ select: { alias: true, canonical: true } }),
  ]);
  return { brands: brands.map((b) => b.brand), categories, retailers, aliases };
}

export function describeFilters(filters: PromptFilters, ctx: ParserContext): string[] {
  const chips: string[] = [];
  if (filters.query) chips.push(`Keywords: ${filters.query}`);
  if (filters.category) {
    const c = ctx.categories.find((x) => x.slug === filters.category);
    chips.push(`Category: ${c?.name ?? filters.category}`);
  }
  if (filters.brands?.length) chips.push(`Brand: ${filters.brands.join(" or ")}`);
  if (filters.retailers?.length) {
    const names = filters.retailers.map((slug) => ctx.retailers.find((r) => r.slug === slug)?.name ?? slug);
    chips.push(`Retailer: ${names.join(" or ")}`);
  }
  if (filters.minPrice != null && filters.maxPrice != null) {
    chips.push(`Price: $${(filters.minPrice / 100).toFixed(2)}–$${(filters.maxPrice / 100).toFixed(2)}`);
  } else if (filters.maxPrice != null) {
    chips.push(`Budget: up to $${(filters.maxPrice / 100).toFixed(2)}`);
  } else if (filters.minPrice != null) {
    chips.push(`Price: from $${(filters.minPrice / 100).toFixed(2)}`);
  }
  if (filters.minDiscount != null) {
    chips.push(filters.minDiscount > 1 ? `Discount: ${filters.minDiscount}%+ off` : "Verified discount only");
  }
  if (filters.color) chips.push(`Color: ${filters.color}`);
  if (filters.material) chips.push(`Material: ${filters.material}`);
  if (filters.size) chips.push(`Size: ${filters.size}`);
  if (filters.condition) chips.push(`Condition: ${filters.condition === "REFURBISHED" ? "Refurbished" : filters.condition === "USED" ? "Used" : "New"}`);
  if (filters.features?.length) chips.push(`Features: ${filters.features.slice(0, 3).join(", ")}`);
  if (filters.specs?.length) chips.push(`Specs: ${filters.specs.slice(0, 3).join(", ")}`);
  if (filters.availability === "in_stock") chips.push("In stock only");
  if (filters.minRating != null) chips.push(`Rated ${filters.minRating}+`);
  if (filters.sort && filters.sort !== "relevance") {
    const labels: Record<string, string> = {
      price_asc: "Sort: Lowest price",
      discount: "Sort: Biggest discount",
      newest: "Sort: Newest",
      rating: "Sort: Highest rated",
      relevance: "Sort: Most relevant",
    };
    chips.push(labels[filters.sort] ?? "Sorted");
  }
  return chips;
}

function overlayAiRefinement(previous: PromptFilters, next: PromptFilters): PromptFilters {
  const merged: PromptFilters = {
    query: next.query || previous.query,
    category: next.category ?? previous.category,
    brands: next.brands?.length ? next.brands : previous.brands,
    retailers: next.retailers?.length ? next.retailers : previous.retailers,
    maxPrice: next.maxPrice ?? previous.maxPrice,
    minPrice: next.minPrice ?? previous.minPrice,
    minDiscount: next.minDiscount ?? previous.minDiscount,
    availability: next.availability ?? previous.availability,
    minRating: next.minRating ?? previous.minRating,
    sort: next.sort && next.sort !== "relevance" ? next.sort : previous.sort,
    color: next.color ?? previous.color,
    colors: next.colors ?? previous.colors,
    material: next.material ?? previous.material,
    size: next.size ?? previous.size,
    sizes: next.sizes?.length ? next.sizes : previous.sizes,
    condition: next.condition ?? previous.condition,
    features: next.features?.length ? next.features : previous.features,
    specs: next.specs?.length ? next.specs : previous.specs,
  };
  if (next.query && previous.query && next.query !== previous.query && next.intent !== "refine") {
    merged.query = next.query;
  }
  return merged;
}

export function promptFiltersToSearchFilters(filters: PromptFilters): SearchFilters {
  return {
    q: filters.query,
    category: filters.category ?? "",
    brands: filters.brands ?? [],
    retailers: filters.retailers ?? [],
    minPrice: filters.minPrice ?? null,
    maxPrice: filters.maxPrice ?? null,
    minDiscount: filters.minDiscount ?? null,
    availability: filters.availability === "in_stock" ? "in_stock" : "",
    minRating: filters.minRating ?? null,
    conditions: filters.condition ? [filters.condition] : [],
    sizes: filters.sizes?.length ? filters.sizes : filters.size ? [filters.size] : [],
    colors: filters.colors?.length ? filters.colors : filters.color ? [filters.color] : [],
    sort: filters.sort ?? "relevance",
    page: 1,
    perPage: 12,
  };
}

export interface PromptComparison {
  items: {
    slug: string;
    name: string;
    brand: string;
    category: string;
    bestPrice: number | null;
    bestTotal: number | null;
    retailer: string | null;
    condition: string | null;
    discountPercent: number | null;
    rating: number | null;
    specs: Record<string, string>;
    topOffers: { retailer: string; price: number; totalPrice: number; condition: string; availability: string }[];
  }[];
  priceDifference: number | null;
  summary: string;
}

export interface DealPromptResponse {
  filters: PromptFilters;
  understood: string[];
  engine: "ai" | "smart-parser";
  aiConfigured: boolean;
  intent: "new_search" | "refine" | "compare";
  reply: string;
  results: SearchResult;
  comparison?: PromptComparison;
  messagesRemaining: number;
  limits: { messages: number; isPlus: boolean; canSavePrompts: boolean };
}

function cleanFiltersForStorage(filters: PromptFilters): PromptFilters {
  const out: PromptFilters = { ...filters };
  delete out.colors;
  delete out.intent;
  return out;
}

function safeJsonRecord(value: string | null | undefined): Record<string, string> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function runDealPrompt(input: {
  message: string;
  previousFilters?: PromptFilters | null;
  history?: { role: "user" | "assistant"; content: string }[];
  /** Total prompts already sent in this conversation (persisted counter). */
  priorMessages?: number;
  subscription: { plan: string; status: string; currentPeriodEnd?: Date | null; cancelAtPeriodEnd?: boolean } | null | undefined;
}): Promise<DealPromptResponse> {
  const message = input.message.trim();
  if (!message) throw new DealPromptError("Type what you're looking for first.", "EMPTY_PROMPT", 422);
  if (message.length > 400) throw new DealPromptError("Keep prompts under 400 characters.", "PROMPT_TOO_LONG", 422);

  const ent = getEntitlements(input.subscription);
  // Only the most recent turns are sent to the AI, but the plan limit counts every
  // prompt already sent in the conversation (the stored history is capped).
  const history = (input.history ?? []).filter((h) => (h.role === "user" || h.role === "assistant") && typeof h.content === "string").slice(-8);
  const recentUserMessages = history.filter((h) => h.role === "user").length;
  const priorUserMessages = Math.max(recentUserMessages, Math.max(0, Math.floor(input.priorMessages ?? 0)));
  const maxMessages = ent.limits.dealPromptMessages;
  if (priorUserMessages >= maxMessages) {
    throw new DealPromptError(
      ent.isPlus
        ? `This conversation has reached its limit of ${maxMessages} prompts. Start a new conversation to keep hunting.`
        : `Free conversations include up to ${maxMessages} prompts. Start a new conversation, or upgrade to DEAL HUNT PLUS for up to 50 prompts per conversation and saved prompts.`,
      "PROMPT_LIMIT",
      403,
      { limit: maxMessages, isPlus: ent.isPlus }
    );
  }

  const ctx = await loadParserContext();
  const previous = input.previousFilters ?? null;
  const aiConfigured = isAIConfigured();
  let filters: PromptFilters | null = null;
  let engine: DealPromptResponse["engine"] = "smart-parser";
  let intent: "new_search" | "refine" | "compare" = previous ? "refine" : "new_search";

  // "Compare the first two" / "compare the top 3" operates on the current result set.
  const compareMatch = message.match(/^(?:compare|versus|vs\.?)\b.*?\b(two|2|three|3|four|4|them)\b/i);
  if (compareMatch && previous) {
    const countRaw = (compareMatch[1] ?? "two").toLowerCase();
    const wanted = countRaw === "three" || countRaw === "3" ? 3 : countRaw === "four" || countRaw === "4" ? 4 : 2;
    const storedPrevious = input.previousFilters ?? previous;
    const comparisonSearch = await runProductSearch({ ...promptFiltersToSearchFilters(storedPrevious), perPage: 12, page: 1 });
    const candidates = comparisonSearch.items.slice(0, wanted);
    if (candidates.length < 2) {
      return {
        filters: cleanFiltersForStorage(storedPrevious),
        understood: [],
        engine: "smart-parser",
        aiConfigured,
        intent: "compare",
        reply: `There ${candidates.length === 1 ? "is only 1 matching product" : "are no matching products"} from your current search to compare. Try widening the search first.`,
        results: comparisonSearch,
        messagesRemaining: Math.max(0, maxMessages - priorUserMessages - 1),
        limits: { messages: maxMessages, isPlus: ent.isPlus, canSavePrompts: ent.isPlus },
      };
    }
    const items = await Promise.all(
      candidates.map(async (card) => {
        const product = await prisma.product.findUnique({
          where: { id: card.id },
          select: { specs: true, rating: true },
        });
        return {
          slug: card.slug,
          name: card.name,
          brand: card.brand,
          category: card.category.name,
          bestPrice: card.bestOffer?.price ?? null,
          bestTotal: card.bestOffer?.totalPrice ?? null,
          retailer: card.bestOffer?.retailer.name ?? null,
          condition: card.bestOffer?.condition ?? null,
          discountPercent: card.bestOffer?.discountPercent ?? null,
          rating: card.rating,
          specs: safeJsonRecord(product?.specs),
          topOffers: card.topOffers.map((o) => ({ retailer: o.retailer.name, price: o.price, totalPrice: o.totalPrice, condition: o.condition, availability: o.availability })),
        };
      })
    );
    const totals = items.map((i) => i.bestTotal).filter((v): v is number => v != null);
    const priceDifference = totals.length >= 2 ? Math.max(...totals) - Math.min(...totals) : null;
    const lines = items.map((i) => `${i.name}: ${i.bestTotal != null ? `$${(i.bestTotal / 100).toFixed(2)}` : "no verified price"}${i.retailer ? ` at ${i.retailer}` : ""}${i.condition ? ` (${i.condition.toLowerCase()})` : ""}`);
    const summary = `Comparing the first ${items.length} matches — ${lines.join("; ")}.${priceDifference != null ? ` Price difference: $${(priceDifference / 100).toFixed(2)}.` : ""} All figures are the lowest verified comparable totals from connected retailers.`;
    return {
      filters: cleanFiltersForStorage(storedPrevious),
      understood: ["Compared the top matches from your current search"],
      engine: "smart-parser",
      aiConfigured,
      intent: "compare",
      reply: summary,
      results: comparisonSearch,
      comparison: { items, priceDifference, summary },
      messagesRemaining: Math.max(0, maxMessages - priorUserMessages - 1),
      limits: { messages: maxMessages, isPlus: ent.isPlus, canSavePrompts: ent.isPlus },
    };
  }

  if (ent.isPlus && aiConfigured) {
    try {
      const ai = await interpretWithAI({ text: message, previousFilters: previous, history, ctx });
      if (ai.intent === "new_search" || !previous) {
        filters = ai.filters;
        intent = previous && ai.intent === "new_search" ? "new_search" : previous ? "refine" : "new_search";
      } else {
        filters = overlayAiRefinement(previous, ai.filters);
        intent = "refine";
      }
      engine = "ai";
    } catch (err) {
      await logError({ message: "Deal Prompt AI interpretation failed; using built-in parser", context: String(err), level: "warn" });
      filters = null;
    }
  }

  if (!filters) {
    const parsed = parseDealPrompt(message, ctx);
    if (previous) {
      const merged = mergePromptFilters(previous, parsed.filters, message);
      const incomingHasQuery = Boolean(parsed.filters.query);
      const prevTokens = new Set(previous.query.toLowerCase().split(/\s+/).filter(Boolean));
      const overlap = parsed.filters.query
        .toLowerCase()
        .split(/\s+/)
        .some((t) => prevTokens.has(t) || prevTokens.has(t.replace(/s$/, "")));
      intent = incomingHasQuery && !overlap && merged.query === parsed.filters.query && !/^(only|just|sort|also|and|under|below|over|make it)/i.test(message)
        ? "new_search"
        : "refine";
      filters = merged;
    } else {
      filters = parsed.filters;
      intent = "new_search";
    }
  }

  // Never allow falsy/NaN prices through.
  if (filters.maxPrice != null && !Number.isFinite(filters.maxPrice)) filters.maxPrice = null;
  if (filters.minPrice != null && !Number.isFinite(filters.minPrice)) filters.minPrice = null;
  filters = cleanFiltersForStorage(filters);

  const results = await runProductSearch(promptFiltersToSearchFilters(filters));
  const understood = describeFilters(filters, ctx);
  const count = results.total;
  // Include up to three interpreted chips (keywords, category, budget…) so a
  // zero-result reply explains which constraints were actually applied.
  const phrase = understood.length ? ` for ${understood.slice(0, 3).join(" · ")}` : "";
  const top = results.items[0];
  const bestLine =
    top && top.bestOffer
      ? ` Best verified price: ${top.name} at $${(top.bestOffer.price / 100).toFixed(2)} from ${top.bestOffer.retailer.name}${top.bestOffer.shippingCost ? ` (total $${(top.bestOffer.totalPrice / 100).toFixed(2)} with shipping)` : ""}.`
      : "";
  const zeroLine = results.zeroResults?.explanation ? ` ${results.zeroResults.explanation}` : " Try raising the budget or removing a filter — or ask for something else.";
  const reply =
    count === 0
      ? `I couldn't find a match in the catalog${phrase}.${zeroLine}`.trim()
      : `I found ${count} matching ${count === 1 ? "product" : "products"}${phrase}.${bestLine} Prices and availability come from connected retailers; check the last-verified time on each offer.`.trim();

  return {
    filters,
    understood,
    engine,
    aiConfigured,
    intent,
    reply,
    results,
    messagesRemaining: Math.max(0, maxMessages - priorUserMessages - 1),
    limits: { messages: maxMessages, isPlus: ent.isPlus, canSavePrompts: ent.isPlus },
  };
}
