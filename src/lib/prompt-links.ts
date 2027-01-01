/**
 * Helpers that translate stored prompt / search filters into `/discover` URLs.
 * Shared by Deal Prompt result cards and saved prompts on the Profile page.
 */

function toPositiveDollars(cents: unknown): string | null {
  if (typeof cents !== "number" || !Number.isFinite(cents) || cents < 0) return null;
  return String(Math.round(cents / 100));
}

function strArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

/** Build a Discover URL from Deal Prompt style filters (prices stored in cents). */
export function buildDiscoverUrlFromPromptFilters(raw: unknown): string {
  const f = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const p = new URLSearchParams();
  if (typeof f.query === "string" && f.query.trim()) p.set("q", f.query.trim());
  if (typeof f.category === "string" && f.category) p.set("category", f.category);
  const brands = strArray(f.brands);
  if (brands.length) p.set("brand", brands.join(","));
  const retailers = strArray(f.retailers);
  if (retailers.length) p.set("retailer", retailers.join(","));
  const min = toPositiveDollars(f.minPrice);
  const max = toPositiveDollars(f.maxPrice);
  if (min && min !== "0") p.set("minPrice", min);
  if (max) p.set("maxPrice", max);
  if (typeof f.minDiscount === "number" && f.minDiscount > 0) p.set("minDiscount", String(Math.round(f.minDiscount)));
  if (f.availability === "in_stock") p.set("availability", "in_stock");
  if (typeof f.minRating === "number" && f.minRating > 0) p.set("minRating", String(f.minRating));
  if (typeof f.sort === "string" && f.sort && f.sort !== "relevance") p.set("sort", f.sort);
  const qs = p.toString();
  return qs ? `/discover?${qs}` : "/discover";
}

/**
 * Build a Discover URL from a saved record. Handles both Deal Prompt filters
 * (cents, `query` key) and saved Discover searches (dollar strings, `q` key).
 */
export function buildDiscoverUrlFromSavedFilters(raw: Record<string, unknown>): string {
  if ("query" in raw || "brands" in raw || "retailers" in raw) {
    return buildDiscoverUrlFromPromptFilters(raw);
  }
  const p = new URLSearchParams();
  const direct: [string, string][] = [
    ["q", "q"],
    ["category", "category"],
    ["brand", "brand"],
    ["retailer", "retailer"],
    ["minPrice", "minPrice"],
    ["maxPrice", "maxPrice"],
    ["minDiscount", "minDiscount"],
    ["availability", "availability"],
    ["minRating", "minRating"],
    ["sort", "sort"],
  ];
  for (const [key, param] of direct) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) p.set(param, value.trim());
    else if (typeof value === "number" && Number.isFinite(value)) p.set(param, String(value));
  }
  const qs = p.toString();
  return qs ? `/discover?${qs}` : "/discover";
}
