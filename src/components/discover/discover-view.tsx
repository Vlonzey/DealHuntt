"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import type { SearchFilters, SearchResult } from "@/lib/search";
import { SORT_OPTIONS, type SortOption } from "@/lib/constants";
import { cn, formatPrice, pluralize } from "@/lib/format";
import { ProductGrid } from "@/components/product-card";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/ui/bits";

function toQueryString(filters: SearchFilters): string {
  const p = new URLSearchParams();
  if (filters.q) p.set("q", filters.q);
  if (filters.category) p.set("category", filters.category);
  if (filters.brands.length) p.set("brand", filters.brands.join(","));
  if (filters.retailers.length) p.set("retailer", filters.retailers.join(","));
  if (filters.minPrice != null) p.set("minPrice", String(Math.round(filters.minPrice / 100)));
  if (filters.maxPrice != null) p.set("maxPrice", String(Math.round(filters.maxPrice / 100)));
  if (filters.minDiscount != null) p.set("minDiscount", String(filters.minDiscount));
  if (filters.availability) p.set("availability", filters.availability);
  if (filters.minRating != null) p.set("minRating", String(filters.minRating));
  if (filters.sort !== "relevance") p.set("sort", filters.sort);
  if (filters.page > 1) p.set("page", String(filters.page));
  return p.toString();
}

const DISCOUNT_STEPS = [
  { value: 1, label: "Any discount" },
  { value: 20, label: "20%+ off" },
  { value: 30, label: "30%+ off" },
  { value: 40, label: "40%+ off" },
  { value: 50, label: "50%+ off" },
];

const RATING_STEPS = [
  { value: 0, label: "Any rating" },
  { value: 3, label: "3.0+" },
  { value: 4, label: "4.0+" },
  { value: 4.5, label: "4.5+" },
];

type Patch = Partial<SearchFilters>;

export function DiscoverView({ result }: { result: SearchResult }) {
  const router = useRouter();
  const filters = result.effectiveFilters;
  const [pending, setPending] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [minInput, setMinInput] = useState(filters.minPrice != null ? String(Math.round(filters.minPrice / 100)) : "");
  const [maxInput, setMaxInput] = useState(filters.maxPrice != null ? String(Math.round(filters.maxPrice / 100)) : "");
  const recorded = useRef<Set<string>>(new Set());

  useEffect(() => {
    setMinInput(filters.minPrice != null ? String(Math.round(filters.minPrice / 100)) : "");
    setMaxInput(filters.maxPrice != null ? String(Math.round(filters.maxPrice / 100)) : "");
  }, [filters.minPrice, filters.maxPrice]);

  // Record searches that actually ran, so Home can show real trending searches.
  useEffect(() => {
    const q = filters.q.trim();
    if (!q) return;
    const key = q.toLowerCase();
    if (recorded.current.has(key)) return;
    recorded.current.add(key);
    const filterMap: Record<string, string> = {};
    if (filters.category) filterMap.category = filters.category;
    if (filters.brands.length) filterMap.brand = filters.brands.join(",");
    if (filters.retailers.length) filterMap.retailer = filters.retailers.join(",");
    if (filters.minPrice != null) filterMap.minPrice = String(Math.round(filters.minPrice / 100));
    if (filters.maxPrice != null) filterMap.maxPrice = String(Math.round(filters.maxPrice / 100));
    fetch("/api/search-history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q, filters: filterMap, resultCount: result.total }),
    }).catch(() => undefined);
  }, [filters, result.total]);

  useEffect(() => {
    setPending(false);
  }, [result]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  function apply(patch: Patch, options: { keepPage?: boolean; scroll?: boolean } = {}) {
    const merged: SearchFilters = { ...filters, ...patch };
    if (!options.keepPage && patch.page === undefined) merged.page = 1;
    setPending(true);
    window.setTimeout(() => setPending(false), 4000);
    const qs = toQueryString(merged);
    router.push(qs ? `/discover?${qs}` : "/discover", { scroll: false });
    if (options.scroll !== false) {
      window.setTimeout(() => document.getElementById("discover-results")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }

  function toggleIn(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  function applyPrice(e: React.FormEvent) {
    e.preventDefault();
    const min = minInput.trim() === "" ? null : Math.max(0, Math.round(Number(minInput) * 100));
    const max = maxInput.trim() === "" ? null : Math.max(0, Math.round(Number(maxInput) * 100));
    apply({
      minPrice: min != null && Number.isFinite(min) ? min : null,
      maxPrice: max != null && Number.isFinite(max) ? max : null,
    });
  }

  function clearAll() {
    apply({
      category: "",
      brands: [],
      retailers: [],
      minPrice: null,
      maxPrice: null,
      minDiscount: null,
      availability: "",
      minRating: null,
      sort: "relevance",
      page: 1,
    });
  }

  const activeChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (filters.category) {
      const cat = result.facets.categories.find((c) => c.slug === filters.category);
      chips.push({ key: "category", label: cat?.name ?? filters.category, onRemove: () => apply({ category: "" }) });
    }
    filters.brands.forEach((b) => chips.push({ key: `b-${b}`, label: b, onRemove: () => apply({ brands: filters.brands.filter((x) => x !== b) }) }));
    filters.retailers.forEach((r) => {
      const ret = result.facets.retailers.find((x) => x.slug === r);
      chips.push({ key: `r-${r}`, label: ret?.name ?? r, onRemove: () => apply({ retailers: filters.retailers.filter((x) => x !== r) }) });
    });
    if (filters.minPrice != null || filters.maxPrice != null) {
      const label =
        filters.minPrice != null && filters.maxPrice != null
          ? `${formatPrice(filters.minPrice)} – ${formatPrice(filters.maxPrice)}`
          : filters.maxPrice != null
            ? `Under ${formatPrice(filters.maxPrice)}`
            : `Over ${formatPrice(filters.minPrice)}`;
      chips.push({ key: "price", label, onRemove: () => apply({ minPrice: null, maxPrice: null }) });
    }
    if (filters.minDiscount != null) {
      chips.push({
        key: "discount",
        label: filters.minDiscount > 1 ? `${filters.minDiscount}%+ off` : "Any discount",
        onRemove: () => apply({ minDiscount: null }),
      });
    }
    if (filters.availability === "in_stock") chips.push({ key: "stock", label: "In stock only", onRemove: () => apply({ availability: "" }) });
    if (filters.minRating != null) chips.push({ key: "rating", label: `${filters.minRating}+ stars`, onRemove: () => apply({ minRating: null }) });
    return chips;
  }, [filters, result.facets]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasAnyFilter =
    activeChips.length > 0 || filters.category !== "" || filters.sort !== "relevance" || filters.page > 1;

  const filterPanel = (
    <div className="space-y-5">
      {/* Category */}
      <div>
        <h3 className="mb-2 text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-faint">Category</h3>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => apply({ category: "" })} className={cn("chip", !filters.category && "chip-accent")}>
            All
          </button>
          {result.facets.categories.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => apply({ category: filters.category === c.slug ? "" : c.slug })}
              className={cn("chip", filters.category === c.slug && "chip-accent")}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {/* Price */}
      <form onSubmit={applyPrice}>
        <h3 className="mb-2 text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-faint">Price (USD)</h3>
        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={minInput}
            onChange={(e) => setMinInput(e.target.value)}
            placeholder="Min"
            aria-label="Minimum price in dollars"
            className="input h-10 text-sm"
          />
          <span className="text-faint">–</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={maxInput}
            onChange={(e) => setMaxInput(e.target.value)}
            placeholder="Max"
            aria-label="Maximum price in dollars"
            className="input h-10 text-sm"
          />
        </div>
        <button type="submit" className="btn btn-secondary btn-sm mt-2 w-full">
          Apply price range
        </button>
      </form>

      {/* Discount */}
      <div>
        <h3 className="mb-2 text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-faint">Discount</h3>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => apply({ minDiscount: null })} className={cn("chip", filters.minDiscount == null && "chip-accent")}>
            Any
          </button>
          {DISCOUNT_STEPS.map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => apply({ minDiscount: filters.minDiscount === d.value ? null : d.value })}
              className={cn("chip", filters.minDiscount === d.value && "chip-accent")}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Rating + stock */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
        <div>
          <label htmlFor="min-rating" className="mb-2 block text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-faint">
            Rating
          </label>
          <select
            id="min-rating"
            className="input h-10 text-sm"
            value={filters.minRating ?? 0}
            onChange={(e) => apply({ minRating: Number(e.target.value) > 0 ? Number(e.target.value) : null })}
          >
            {RATING_STEPS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <label className="flex cursor-pointer items-center gap-2.5 self-end rounded-xl border border-line bg-panel-2 px-3 py-2.5 text-sm font-semibold text-ink lg:self-auto">
          <input
            type="checkbox"
            className="check"
            checked={filters.availability === "in_stock"}
            onChange={(e) => apply({ availability: e.target.checked ? "in_stock" : "" })}
          />
          In-stock offers only
        </label>
      </div>

      {/* Brands */}
      <div>
        <h3 className="mb-2 text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-faint">Brand</h3>
        <div className="scrollbar-none max-h-48 space-y-1 overflow-y-auto pr-1">
          {result.facets.brands.map((b) => (
            <label key={b} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-sm text-ink transition hover:bg-panel-2">
              <input
                type="checkbox"
                className="check"
                checked={filters.brands.includes(b)}
                onChange={() => apply({ brands: toggleIn(filters.brands, b) })}
              />
              <span className="truncate">{b}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Retailers */}
      <div>
        <h3 className="mb-2 text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-faint">Retailer</h3>
        <div className="space-y-1">
          {result.facets.retailers.map((r) => (
            <label key={r.slug} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-sm text-ink transition hover:bg-panel-2">
              <input
                type="checkbox"
                className="check"
                checked={filters.retailers.includes(r.slug)}
                onChange={() => apply({ retailers: toggleIn(filters.retailers, r.slug) })}
              />
              <span className="truncate">{r.name}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-[0.7rem] leading-relaxed text-faint">Offers are shown from the retailers you select. Product prices reflect the lowest matching offer.</p>
      </div>

      {hasAnyFilter && (
        <button type="button" onClick={clearAll} className="btn btn-ghost btn-sm w-full">
          <RotateCcw size={14} aria-hidden /> Clear all filters
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <Sparkles size={13} aria-hidden /> {filters.q ? "Search results" : "Browse the catalog"}
          </p>
          <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">
            {filters.q ? (
              <>
                Results for <span className="text-accent-text">“{filters.q}”</span>
              </>
            ) : (
              "Discover products"
            )}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {result.total > 0 ? (
              <>
                {pluralize(result.total, "product")} found · showing {result.items.length} · <span className="font-semibold text-[var(--warn-ink)]">demo catalog, sample prices</span>
              </>
            ) : (
              "No products matched these filters."
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-secondary h-10 lg:hidden" onClick={() => setMobileOpen(true)}>
            <SlidersHorizontal size={16} aria-hidden /> Filters
            {activeChips.length > 0 && <span className="badge badge-accent">{activeChips.length}</span>}
          </button>
          <div className="relative">
            <ArrowUpDown size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
            <select
              aria-label="Sort results"
              className="input h-10 w-[190px] text-sm"
              style={{ paddingLeft: "2.2rem" }}
              value={filters.sort}
              onChange={(e) => apply({ sort: e.target.value as SortOption })}
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Active chips */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-faint">Active:</span>
          {activeChips.map((chip) => (
            <button key={chip.key} type="button" onClick={chip.onRemove} className="chip chip-accent" aria-label={`Remove filter ${chip.label}`}>
              {chip.label} <X size={13} aria-hidden />
            </button>
          ))}
          <button type="button" onClick={clearAll} className="text-xs font-bold text-muted underline underline-offset-4 hover:text-ink">
            Clear all
          </button>
        </div>
      )}

      <div id="discover-results" className="grid scroll-mt-24 gap-5 lg:grid-cols-[264px_minmax(0,1fr)]">
        {/* Sidebar filters */}
        <aside className="card-flat hidden h-fit p-4 lg:sticky lg:top-[84px] lg:block">{filterPanel}</aside>

        {/* Results */}
        <div className="min-w-0">
          {pending && (
            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-muted" role="status">
              <Spinner size={14} /> Updating results…
            </div>
          )}

          {result.items.length === 0 ? (
            <EmptyState
              kind="search"
              title="No matches in the demo catalog"
              description="Try removing a filter, widening your price range, or searching for a broader term like “shoes” or “headphones”."
              action={
                <>
                  {hasAnyFilter && (
                    <button type="button" onClick={clearAll} className="btn btn-primary">
                      <RotateCcw size={15} aria-hidden /> Clear filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      apply({ category: "", brands: [], retailers: [], minPrice: null, maxPrice: null, minDiscount: null, availability: "", minRating: null, sort: "relevance" })
                    }
                    className="btn btn-secondary"
                  >
                    <Search size={15} aria-hidden /> Reset and browse all
                  </button>
                </>
              }
            />
          ) : (
            <>
              <ProductGrid items={result.items} priorityCount={4} />

              {result.totalPages > 1 && (
                <nav aria-label="Pagination" className="mt-7 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={result.page <= 1}
                    onClick={() => apply({ page: result.page - 1 }, { keepPage: true })}
                    className="btn btn-secondary btn-sm"
                  >
                    <ChevronLeft size={15} aria-hidden /> Previous
                  </button>
                  {Array.from({ length: result.totalPages }, (_, i) => i + 1).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => apply({ page: p }, { keepPage: true })}
                      aria-current={p === result.page ? "page" : undefined}
                      className={cn("btn btn-sm h-9 w-9 px-0", p === result.page ? "btn-primary" : "btn-secondary")}
                    >
                      {p}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={result.page >= result.totalPages}
                    onClick={() => apply({ page: result.page + 1 }, { keepPage: true })}
                    className="btn btn-secondary btn-sm"
                  >
                    Next <ChevronRight size={15} aria-hidden />
                  </button>
                </nav>
              )}
            </>
          )}

          <p className="mt-8 rounded-2xl border border-dashed border-line px-4 py-3 text-xs leading-relaxed text-faint">
            <Star size={12} className="mr-1 inline text-[var(--warning)]" aria-hidden />
            Ratings, review counts, discounts and prices in this catalog are sample demo data. DEAL HUNT does not display live retailer
            offers until a licensed feed is connected.
          </p>
        </div>
      </div>

      {/* Mobile filters sheet */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <button type="button" className="absolute inset-0 bg-black/65 backdrop-blur-sm" aria-label="Close filters" onClick={() => setMobileOpen(false)} />
          <div className="animate-slide-up absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-3xl border-t border-line-strong bg-panel shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-display text-lg font-bold text-ink">Filters</h2>
              <button type="button" onClick={() => setMobileOpen(false)} className="btn btn-ghost btn-icon btn-sm" aria-label="Close filters">
                <X size={18} />
              </button>
            </div>
            <div className="scrollbar-none flex-1 overflow-y-auto px-5 py-4">{filterPanel}</div>
            <div className="border-t border-line px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button type="button" onClick={() => setMobileOpen(false)} className="btn btn-primary w-full">
                Show {pluralize(result.total, "result")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
