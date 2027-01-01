"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  Pencil,
  Power,
  PowerOff,
  Search,
  ShieldAlert,
  Star,
  Store,
  X,
} from "lucide-react";
import { AVAILABILITY_LABELS } from "@/lib/constants";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDateTime, formatPrice } from "@/lib/format";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/bits";
import { useToast } from "@/components/providers/toast";

export interface AdminOfferRow {
  id: string;
  retailer: string;
  retailerSlug: string;
  variant: string;
  price: number;
  originalPrice: number | null;
  shippingCost: number | null;
  condition: string;
  discount: number | null;
  availability: string;
  isDemo: boolean;
  destinationHost: string | null;
  hasDirectUrl: boolean;
  lastVerifiedAt: string;
}

export interface AdminCatalogProduct {
  id: string;
  slug: string;
  name: string;
  brand: string;
  model: string | null;
  source: string;
  externalKey: string | null;
  category: string;
  categorySlug: string;
  imageUrl: string;
  isActive: boolean;
  isDemo: boolean;
  featured: boolean;
  featuredNote: string | null;
  createdAt: string;
  variantCount: number;
  offerCount: number;
  hiddenOffers: number;
  lowestPrice: number | null;
  highestPrice: number | null;
  maxDiscount: number | null;
  rating: number | null;
  ratingSource: string | null;
  retailers: string[];
  offers: AdminOfferRow[];
  features: string[];
}

type FilterId = "all" | "active" | "inactive" | "featured" | "attention";

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "inactive", label: "Inactive" },
  { id: "featured", label: "Featured" },
  { id: "attention", label: "No verified offers" },
];

function centsToInput(cents: number | null): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2);
}

function inputToCents(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[^0-9.]/g, "");
  if (!cleaned) return "invalid";
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return "invalid";
  return Math.round(num * 100);
}

export function AdminCatalogView({ products: initialProducts }: { products: AdminCatalogProduct[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [products, setProducts] = useState(initialProducts);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  // Offers modal
  const [offersFor, setOffersFor] = useState<AdminCatalogProduct | null>(null);
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null);
  const [form, setForm] = useState({ price: "", originalPrice: "", shipping: "", availability: "IN_STOCK" });
  const [offerError, setOfferError] = useState<string | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);

  // Feature modal
  const [featureFor, setFeatureFor] = useState<AdminCatalogProduct | null>(null);
  const [featureNote, setFeatureNote] = useState("");
  const [featureBusy, setFeatureBusy] = useState(false);

  // Toggle active confirm
  const [toggleTarget, setToggleTarget] = useState<AdminCatalogProduct | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);

  useEffect(() => {
    setProducts(initialProducts);
  }, [initialProducts]);

  const counts = useMemo(() => {
    return {
      all: products.length,
      active: products.filter((p) => p.isActive).length,
      inactive: products.filter((p) => !p.isActive).length,
      featured: products.filter((p) => p.featured).length,
      attention: products.filter((p) => p.offerCount === 0).length,
    };
  }, [products]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (filter === "active" && !p.isActive) return false;
      if (filter === "inactive" && p.isActive) return false;
      if (filter === "featured" && !p.featured) return false;
      if (filter === "attention" && p.offerCount > 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.retailers.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [products, query, filter]);

  // ── Product-level actions ────────────────────────────────────
  async function setActive(product: AdminCatalogProduct, isActive: boolean) {
    setToggleBusy(true);
    setRowBusy(product.id);
    try {
      await apiFetch(`/api/admin/products/${encodeURIComponent(product.id)}`, { method: "PATCH", json: { isActive } });
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, isActive, featured: isActive ? p.featured : false } : p)));
      toast(isActive ? `${product.name} is active in the catalog again.` : `${product.name} was deactivated and hidden from shoppers.`, "success");
      setToggleTarget(null);
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't update that product."), "error");
    } finally {
      setToggleBusy(false);
      setRowBusy(null);
    }
  }

  function openFeature(product: AdminCatalogProduct) {
    setFeatureFor(product);
    setFeatureNote(product.featuredNote ?? "");
  }

  async function saveFeature(featured: boolean) {
    if (!featureFor) return;
    setFeatureBusy(true);
    setRowBusy(featureFor.id);
    try {
      await apiFetch(`/api/admin/products/${encodeURIComponent(featureFor.id)}`, {
        method: "PATCH",
        json: { featured, featuredNote: featureNote.trim() || null },
      });
      const id = featureFor.id;
      const note = featureNote.trim() || null;
      setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, featured, featuredNote: note } : p)));
      toast(featured ? `${featureFor.name} is now a Featured Deal.` : `${featureFor.name} was removed from Featured Deals.`, "success");
      setFeatureFor(null);
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't update the featured status."), "error");
    } finally {
      setFeatureBusy(false);
      setRowBusy(null);
    }
  }

  // ── Offer actions ────────────────────────────────────────────
  function startEditOffer(offer: AdminOfferRow) {
    setEditingOfferId(offer.id);
    setOfferError(null);
    setForm({
      price: centsToInput(offer.price),
      originalPrice: centsToInput(offer.originalPrice),
      shipping: "",
      availability: offer.availability,
    });
    // Shipping is not in the catalog payload; leave blank so it isn't changed unless entered.
  }

  async function saveOffer(offer: AdminOfferRow) {
    if (!offersFor) return;
    setOfferError(null);
    const price = inputToCents(form.price);
    if (price === "invalid" || price == null || price < 1) {
      setOfferError("Enter a current price of at least $0.01.");
      return;
    }
    const original = inputToCents(form.originalPrice);
    if (original === "invalid") {
      setOfferError("Enter the original price as a number, or leave it blank.");
      return;
    }
    if (original != null && original <= price) {
      setOfferError("Original price must be higher than the current price (or leave it blank).");
      return;
    }
    const shipping = inputToCents(form.shipping);
    if (shipping === "invalid") {
      setOfferError("Enter shipping as a number, or leave it blank to leave it unchanged.");
      return;
    }
    setOfferBusy(true);
    try {
      const payload: Record<string, unknown> = {
        priceCents: price,
        originalPriceCents: original,
        availability: form.availability,
      };
      if (shipping != null) payload.shippingCostCents = shipping;
      await apiFetch(`/api/admin/offers/${encodeURIComponent(offer.id)}`, { method: "PATCH", json: payload });

      // Update local view immediately; server refresh follows.
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== offersFor.id) return p;
          const offers = p.offers.map((o) =>
            o.id === offer.id
              ? {
                  ...o,
                  price,
                  originalPrice: original,
                  availability: form.availability,
                  discount: original && original > price ? Math.round(((original - price) / original) * 100) : null,
                  lastVerifiedAt: new Date().toISOString(),
                }
              : o
          );
          const prices = offers.map((o) => o.price);
          return {
            ...p,
            offers,
            lowestPrice: prices.length ? Math.min(...prices) : null,
            highestPrice: prices.length ? Math.max(...prices) : null,
          };
        })
      );
      setOffersFor((prev) => {
        if (!prev) return prev;
        const offers = prev.offers.map((o) =>
          o.id === offer.id
            ? {
                ...o,
                price,
                originalPrice: original,
                availability: form.availability,
                discount: original && original > price ? Math.round(((original - price) / original) * 100) : null,
                lastVerifiedAt: new Date().toISOString(),
              }
            : o
        );
        return { ...prev, offers: offers.sort((a, b) => a.price - b.price) };
      });
      toast(
        `Offer updated at ${formatPrice(price)}.${price !== offer.price ? " A new price-history point was recorded." : ""} Price alerts are re-evaluated on the next sync or when a target is edited.`,
        "success"
      );
      setEditingOfferId(null);
      router.refresh();
    } catch (err) {
      setOfferError(errorMessage(err, "Couldn't update that offer."));
    } finally {
      setOfferBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="card-flat flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter catalog">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cn("chip", filter === f.id && "chip-accent")}
            >
              {f.label} <span className="opacity-70">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-[320px]">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products, brands, retailers…"
            aria-label="Search catalog"
            className="input h-10 pl-9 text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-faint hover:text-ink"
              aria-label="Clear catalog search"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      <p className="text-xs text-muted">
        Showing {visible.length} of {products.length} products from connected sources. Deactivated products are hidden from Discover, Categories, search and product
        pages. Manual offer edits should only mirror a price verified on the retailer&apos;s own listing.
      </p>

      {visible.length === 0 ? (
        <div className="card px-5 py-10 text-center">
          <p className="font-display text-lg font-bold text-ink">No products match</p>
          <p className="mt-1 text-sm text-muted">Try a different search or filter.</p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
            className="btn btn-secondary btn-sm mt-4"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((p) => {
            const busy = rowBusy === p.id;
            return (
              <li key={p.id} className={cn("card p-3.5 sm:p-4", !p.isActive && "opacity-80")}>
                <div className="flex flex-col gap-4 lg:flex-row">
                  <div className="relative h-24 w-full shrink-0 overflow-hidden rounded-xl bg-panel-2 sm:h-24 sm:w-32">
                    <Image src={p.imageUrl} alt={p.name} fill sizes="128px" className={cn("object-cover", !p.isActive && "grayscale")} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {p.isActive ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={10} aria-hidden /> Active
                        </span>
                      ) : (
                        <span className="badge badge-danger">
                          <EyeOff size={10} aria-hidden /> Inactive
                        </span>
                      )}
                      {p.featured && (
                        <span className="badge badge-accent">
                          <Crown size={10} aria-hidden /> Featured
                        </span>
                      )}
                      <span className="badge badge-soft">{p.category}</span>
                      <span className="badge badge-soft">source: {p.source}</span>
                      {p.offerCount === 0 && <span className="badge badge-demo">No verified offers</span>}
                    </div>
                    <h2 className="mt-1.5 font-display text-base font-bold leading-snug tracking-tight text-ink">
                      {p.name}
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-muted">
                      <span className="text-accent-text">{p.brand}</span>
                      {p.model ? ` · ${p.model}` : ""} · {p.variantCount} variant{p.variantCount === 1 ? "" : "s"} · {p.offerCount} verified offer
                      {p.offerCount === 1 ? "" : "s"}
                      {p.hiddenOffers > 0 && ` · ${p.hiddenOffers} hidden (disconnected retailer)`}
                      {p.rating != null && (
                        <span className="ml-2 inline-flex items-center gap-1 text-faint">
                          <Star size={11} className="fill-[var(--warning)] text-[var(--warning)]" aria-hidden /> {p.rating.toFixed(1)}
                        </span>
                      )}
                    </p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      <span>
                        Lowest{" "}
                        <strong className="font-display text-sm text-ink">{p.lowestPrice != null ? formatPrice(p.lowestPrice) : "—"}</strong>
                      </span>
                      <span>
                        Highest <strong className="text-ink">{p.highestPrice != null ? formatPrice(p.highestPrice) : "—"}</strong>
                      </span>
                      {p.maxDiscount != null && p.maxDiscount > 0 && (
                        <span className="badge badge-accent">Best −{p.maxDiscount}%</span>
                      )}
                    </p>
                    {p.featured && p.featuredNote && (
                      <p className="mt-1.5 text-xs text-muted">
                        <span className="font-bold text-ink">Featured note:</span> {p.featuredNote}
                      </p>
                    )}
                    <p className="mt-1 flex flex-wrap items-center gap-1 text-[0.7rem] text-faint">
                      <Store size={11} aria-hidden /> {p.retailers.join(" · ")}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-start gap-2 lg:w-[230px] lg:flex-col">
                    <button
                      type="button"
                      onClick={() => {
                        setOffersFor(p);
                        setEditingOfferId(null);
                        setOfferError(null);
                      }}
                      disabled={busy}
                      className="btn btn-primary btn-sm w-full justify-start"
                    >
                      <Pencil size={13} aria-hidden /> Edit offers ({p.offerCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => openFeature(p)}
                      disabled={busy || (!p.isActive && !p.featured)}
                      className="btn btn-secondary btn-sm w-full justify-start"
                      title={!p.isActive ? "Inactive products can't be featured" : undefined}
                    >
                      <Crown size={13} className={p.featured ? "text-[var(--warning)]" : ""} aria-hidden />
                      {p.featured ? "Edit featured" : "Feature deal"}
                    </button>
                    <button
                      type="button"
                      onClick={() => (p.isActive ? setToggleTarget(p) : void setActive(p, true))}
                      disabled={busy}
                      className={cn("btn btn-sm w-full justify-start", p.isActive ? "btn-ghost text-faint hover:text-[var(--danger)]" : "btn-secondary")}
                    >
                      {busy ? <Spinner size={13} /> : p.isActive ? <PowerOff size={13} aria-hidden /> : <Power size={13} aria-hidden />}
                      {p.isActive ? "Deactivate" : "Reactivate"}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Offers modal */}
      <Modal
        open={Boolean(offersFor)}
        onClose={() => {
          if (!offerBusy) {
            setOffersFor(null);
            setEditingOfferId(null);
            setOfferError(null);
          }
        }}
        title={offersFor ? `Offers · ${offersFor.name}` : "Offers"}
        description="Edit prices, original (list) prices and availability. Saving a new price records a price-history point and an audit log entry."
        size="lg"
      >
        {offersFor && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                {offersFor.offerCount} verified offer{offersFor.offerCount === 1 ? "" : "s"}
                {offersFor.hiddenOffers > 0 ? ` · ${offersFor.hiddenOffers} hidden from shoppers` : ""}
              </span>
            </div>
            <ul className="space-y-2">
              {offersFor.offers.map((o) => {
                const editing = editingOfferId === o.id;
                return (
                  <li key={o.id} className={cn("rounded-2xl border p-3", editing ? "border-[color-mix(in_srgb,var(--accent)_40%,var(--line))] bg-panel-2" : "border-line bg-panel-2/50")}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-ink">
                          {o.retailer}
                          <span className={cn("badge", o.availability === "OUT_OF_STOCK" ? "badge-danger" : o.availability === "IN_STOCK" ? "badge-success" : "badge-soft")}>
                            {AVAILABILITY_LABELS[o.availability] ?? o.availability}
                          </span>
                          <span className="badge badge-soft">{o.condition.toLowerCase()}</span>
                          {o.hasDirectUrl ? <span className="badge badge-success">Exact URL</span> : <span className="badge badge-demo">No destination URL</span>}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {o.variant || "Variant"}
                          {o.shippingCost != null ? ` · shipping ${formatPrice(o.shippingCost)}` : " · shipping unknown"} · Verified {formatDateTime(o.lastVerifiedAt)}
                          {o.destinationHost ? ` · ${o.destinationHost}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          <p className="font-display text-base font-bold leading-tight tracking-tight text-ink">{formatPrice(o.price)}</p>
                          {o.originalPrice != null && o.originalPrice > o.price && (
                            <p className="text-[0.7rem] text-faint">
                              was {formatPrice(o.originalPrice)}
                              {o.discount != null ? ` · −${o.discount}%` : ""}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => (editing ? setEditingOfferId(null) : startEditOffer(o))}
                          disabled={offerBusy}
                          className="btn btn-secondary btn-sm"
                        >
                          <Pencil size={13} aria-hidden /> {editing ? "Close" : "Edit"}
                        </button>
                      </div>
                    </div>

                    {editing && (
                      <div className="mt-3 space-y-3 border-t border-line pt-3">
                        <div className="grid gap-3 sm:grid-cols-4">
                          <div>
                            <label htmlFor={`offer-price-${o.id}`} className="label">
                              Current price (USD)
                            </label>
                            <input
                              id={`offer-price-${o.id}`}
                              type="number"
                              inputMode="decimal"
                              min={0.01}
                              step="0.01"
                              value={form.price}
                              onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                              className="input"
                              autoFocus
                            />
                          </div>
                          <div>
                            <label htmlFor={`offer-original-${o.id}`} className="label">
                              Original price
                            </label>
                            <input
                              id={`offer-original-${o.id}`}
                              type="number"
                              inputMode="decimal"
                              min={0.01}
                              step="0.01"
                              value={form.originalPrice}
                              onChange={(e) => setForm((f) => ({ ...f, originalPrice: e.target.value }))}
                              placeholder="None"
                              className="input"
                            />
                          </div>
                          <div>
                            <label htmlFor={`offer-shipping-${o.id}`} className="label">
                              Shipping (blank = unchanged)
                            </label>
                            <input
                              id={`offer-shipping-${o.id}`}
                              type="number"
                              inputMode="decimal"
                              min={0}
                              step="0.01"
                              value={form.shipping}
                              onChange={(e) => setForm((f) => ({ ...f, shipping: e.target.value }))}
                              placeholder="Leave blank"
                              className="input"
                            />
                          </div>
                          <div>
                            <label htmlFor={`offer-availability-${o.id}`} className="label">
                              Availability
                            </label>
                            <select
                              id={`offer-availability-${o.id}`}
                              value={form.availability}
                              onChange={(e) => setForm((f) => ({ ...f, availability: e.target.value }))}
                              className="input"
                            >
                              {Object.entries(AVAILABILITY_LABELS).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <p className="flex items-start gap-2 rounded-xl border border-dashed border-[var(--warn-line)] bg-[var(--warn-bg)] px-3 py-2 text-[0.72rem] leading-relaxed text-[var(--warn-ink)]">
                          <ShieldAlert size={13} className="mt-0.5 shrink-0" aria-hidden />
                          This is a verified offer from a connected retailer. Make sure any new price reflects the retailer&apos;s actual current listing. Original price must
                          stay above the current price. Existing target alerts will be re-checked on the next price sync or alert edit.
                        </p>
                        {offerError && (
                          <p role="alert" className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
                            {offerError}
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-2">
                          <button type="button" onClick={() => setEditingOfferId(null)} disabled={offerBusy} className="btn btn-ghost btn-sm">
                            Cancel
                          </button>
                          <button type="button" onClick={() => void saveOffer(o)} disabled={offerBusy} className="btn btn-primary btn-sm">
                            {offerBusy ? <Spinner size={13} /> : <CheckCircle2 size={14} aria-hidden />} Save offer
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Modal>

      {/* Feature modal */}
      <Modal
        open={Boolean(featureFor)}
        onClose={() => {
          if (!featureBusy) setFeatureFor(null);
        }}
        title={featureFor?.featured ? "Edit featured deal" : "Feature this deal"}
        description="Featured products are prioritised on Home in the Featured Deals section and get a small relevance boost."
        size="sm"
      >
        {featureFor && (
          <div className="space-y-4">
            <div className="inset px-3.5 py-3 text-sm">
              <p className="font-bold text-ink">{featureFor.name}</p>
              <p className="mt-0.5 text-xs text-muted">
                Verified product ·{" "}
                {featureFor.lowestPrice != null ? `from ${formatPrice(featureFor.lowestPrice)} (incl. known shipping)` : "no current verified offers"}
              </p>
            </div>
            <div>
              <label htmlFor="feature-note" className="label">
                Internal note <span className="font-medium normal-case tracking-normal text-faint">(optional, admin-only)</span>
              </label>
              <input
                id="feature-note"
                value={featureNote}
                onChange={(e) => setFeatureNote(e.target.value)}
                maxLength={120}
                placeholder="e.g. Seasonal pick — check price before email"
                className="input"
              />
              <p className="mt-1 text-right text-[0.7rem] text-faint">{featureNote.length}/120</p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {featureFor.featured && (
                <button type="button" onClick={() => void saveFeature(false)} disabled={featureBusy} className="btn btn-danger btn-sm mr-auto">
                  {featureBusy ? <Spinner size={13} /> : <X size={14} aria-hidden />} Remove featured
                </button>
              )}
              <button type="button" onClick={() => setFeatureFor(null)} disabled={featureBusy} className="btn btn-ghost">
                Cancel
              </button>
              <button type="button" onClick={() => void saveFeature(true)} disabled={featureBusy} className="btn btn-primary">
                {featureBusy ? <Spinner size={15} /> : <Eye size={15} aria-hidden />} {featureFor.featured ? "Save note" : "Feature deal"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Deactivate confirm */}
      <Modal
        open={Boolean(toggleTarget)}
        onClose={() => {
          if (!toggleBusy) setToggleTarget(null);
        }}
        title="Deactivate this product?"
        size="sm"
      >
        <p className="text-sm leading-relaxed text-muted">
          <strong className="text-ink">{toggleTarget?.name}</strong> will be hidden from Discover, Categories, search and its product page. Wishlist
          saves and price alerts are kept, but alerts and clicks can&apos;t act on an inactive product until it&apos;s reactivated.
          {toggleTarget?.featured && " It will also be removed from Featured Deals."}
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setToggleTarget(null)} disabled={toggleBusy} className="btn btn-ghost">
            Keep active
          </button>
          <button
            type="button"
            onClick={() => toggleTarget && void setActive(toggleTarget, false)}
            disabled={toggleBusy}
            className="btn btn-danger"
          >
            {toggleBusy ? <Spinner size={15} /> : <PowerOff size={15} aria-hidden />} Deactivate product
          </button>
        </div>
      </Modal>

      <p className="flex items-start gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-xs leading-relaxed text-faint">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
        Catalog edits update the database immediately for all shoppers. Deactivating a featured product is blocked until you remove its featured
        status — use “Edit featured” first. All changes are recorded in the admin audit log.
      </p>
    </div>
  );
}
