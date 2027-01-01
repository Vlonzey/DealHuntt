"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  BellRing,
  Check,
  ClipboardList,
  Crown,
  GitCompareArrows,
  Heart,
  Info,
  Lock,
  RefreshCw,
  Store,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { DetailOffer, ProductDetailData, PriceHistoryResult } from "@/lib/catalog";
import { AVAILABILITY_LABELS, HISTORY_RANGES } from "@/lib/constants";
import { cn, formatDate, formatDateTime, formatPrice, pluralize, timeAgo } from "@/lib/format";
import { apiFetch, errorMessage, ApiClientError } from "@/lib/client";
import { Stars, Spinner } from "@/components/ui/bits";
import { Modal } from "@/components/ui/modal";
import { PriceChart } from "@/components/price-chart";
import { useWishlist } from "@/components/providers/wishlist";
import { useCompare, useRecentlyViewed, useShoppingList } from "@/components/providers/shop-tools";
import { useToast } from "@/components/providers/toast";

export interface AlertLite {
  id: string;
  variantId: string;
  targetPrice: number;
  active: boolean;
  notifyOnAnyDrop: boolean;
}

export interface ProductViewer {
  isLoggedIn: boolean;
  isPlus: boolean;
  trackerUsed: number;
  trackerLimit: number;
  anyDropAlerts: boolean;
}

export function offerTotal(offer: { price: number; shippingCost: number | null }): number {
  return offer.price + (offer.shippingCost ?? 0);
}

/** Offers ranked by lowest comparable total cost (price + known mandatory shipping); out-of-stock last. */
export function rankOffers(offers: DetailOffer[]): DetailOffer[] {
  return [...offers].sort((a, b) => {
    const aOos = a.availability === "OUT_OF_STOCK" ? 1 : 0;
    const bOos = b.availability === "OUT_OF_STOCK" ? 1 : 0;
    return aOos - bOos || offerTotal(a) - offerTotal(b) || a.price - b.price || a.retailer.name.localeCompare(b.retailer.name);
  });
}

function availabilityClass(availability: string): string {
  if (availability === "IN_STOCK") return "badge-success";
  if (availability === "LOW_STOCK") return "badge-demo";
  if (availability === "OUT_OF_STOCK") return "badge-danger";
  return "badge-soft";
}

const LINK_NOTICES: Record<string, string> = {
  "url-unavailable": "An exact listing link for that offer isn't available yet, so we didn't send you to a retailer homepage. Pick another verified offer below.",
  unavailable: "That offer is no longer available. Here are the current verified offers.",
  "retailer-unavailable": "That retailer isn't connected right now. Here are the current verified offers.",
  "demo-unavailable": "That offer is no longer listed.",
  "not-found": "We couldn't find that offer. Here are the current verified offers.",
};

export function ProductDetail({
  product,
  initialVariantId,
  viewer,
  initialAlerts,
  linkNotice,
}: {
  product: ProductDetailData;
  initialVariantId: string;
  viewer: ProductViewer;
  initialAlerts: AlertLite[];
  linkNotice?: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const wishlist = useWishlist();
  const compare = useCompare();
  const shoppingList = useShoppingList();
  const recentlyViewed = useRecentlyViewed();
  const [variantId, setVariantId] = useState(initialVariantId);
  const [alerts, setAlerts] = useState<AlertLite[]>(initialAlerts);
  const [modalOpen, setModalOpen] = useState(false);

  const variant = useMemo(
    () => product.variants.find((v) => v.id === variantId) ?? product.variants[0],
    [product.variants, variantId]
  );
  const sortedOffers = useMemo(() => rankOffers(variant?.offers ?? []), [variant]);
  const availableOffers = sortedOffers.filter((o) => o.availability !== "OUT_OF_STOCK");
  const best = availableOffers[0] ?? sortedOffers[0] ?? null;
  const currentAlert = alerts.find((a) => a.variantId === variant?.id) ?? null;
  const saved = wishlist.isSaved(product.id);
  const wishlistPending = wishlist.isPending(product.id);
  const compared = compare.isAdded(product.slug);
  const inList = shoppingList.has(product.id);
  const totalOffers = product.offerCount;

  // Record a local "recently viewed" entry on this device.
  const track = recentlyViewed.track;
  useEffect(() => {
    track({
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      imageUrl: product.imageUrl,
      price: product.topOffers[0]?.totalPrice ?? null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.slug]);

  const notice = linkNotice ? LINK_NOTICES[linkNotice] ?? "That link isn't available. Here are the current verified offers." : null;

  // Data-based deal-quality signal — only shown when genuine price history exists.
  const dealQuality = useMemo(() => {
    const recent = product.history.recent;
    const current = best?.totalPrice ?? null;
    if (current == null || recent.count < 2 || recent.avg == null) return null;
    if (recent.min != null && current <= recent.min) return { tone: "good" as const, label: "Lowest verified price in 90 days" };
    const diff = (recent.avg - current) / recent.avg;
    if (diff >= 0.05) return { tone: "good" as const, label: `${Math.round(diff * 100)}% below the 90-day average` };
    if (diff <= -0.05) return { tone: "warn" as const, label: `${Math.round(Math.abs(diff) * 100)}% above the 90-day average` };
    return { tone: "neutral" as const, label: "Around the 90-day average" };
  }, [best, product.history.recent]);

  function selectVariant(id: string) {
    if (id === variantId) return;
    setVariantId(id);
    const url = new URL(window.location.href);
    url.searchParams.set("variant", id);
    window.history.replaceState(null, "", url.toString());
  }

  function openAlertModal() {
    if (!viewer.isLoggedIn) {
      router.push(`/login?next=${encodeURIComponent(`/products/${product.slug}?variant=${variantId}`)}`);
      return;
    }
    setModalOpen(true);
  }

  function addToShoppingList() {
    shoppingList.add({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      imageUrl: product.imageUrl,
      price: best?.totalPrice ?? null,
      retailer: best?.retailer.name ?? null,
    });
  }

  return (
    <>
      {notice && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] px-4 py-3 text-sm leading-relaxed text-ink"
        >
          <Info size={16} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
          <span>{notice}</span>
        </div>
      )}

      {/* ── Top: image + summary ─────────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-[1.02fr_0.98fr] lg:items-start">
        <div className="card relative overflow-hidden p-2.5">
          <div className="relative aspect-[4/3] overflow-hidden rounded-[16px] bg-panel-2">
            <Image
              src={product.imageUrl}
              alt={product.imageAlt}
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
            <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
              {product.isFeatured && <span className="badge badge-accent shadow">Featured</span>}
              {product.model && <span className="badge badge-soft shadow">{product.model}</span>}
            </div>
            <button
              type="button"
              onClick={() => void wishlist.toggle(product.id, product.name)}
              disabled={wishlistPending}
              aria-pressed={saved}
              className={cn(
                "absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-md transition",
                saved ? "border-transparent bg-accent text-on-accent" : "border-white/20 bg-black/45 text-white hover:bg-black/65"
              )}
              aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
              title={saved ? "Saved to wishlist" : "Save to wishlist"}
            >
              {wishlistPending ? <Spinner size={16} /> : <Heart size={17} className={saved ? "fill-current" : ""} aria-hidden />}
            </button>
          </div>
          <p className="flex items-start gap-1.5 px-2 pb-1 pt-3 text-[0.72rem] leading-relaxed text-faint">
            <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
            Product image supplied by the retailer or official product API.
            {product.source ? ` Source: ${product.source}.` : ""}
          </p>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-faint">
            <Link href={`/categories/${product.category.departmentSlug}`} className="text-accent-text hover:underline">
              {product.category.departmentEmoji} {product.category.departmentName}
            </Link>
            <span aria-hidden>·</span>
            <Link href={`/categories/${product.category.slug}`} className="hover:text-ink">
              {product.category.name}
            </Link>
            <span aria-hidden>·</span>
            <span>{product.brand}</span>
            {product.material && (
              <>
                <span aria-hidden>·</span>
                <span>{product.material}</span>
              </>
            )}
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold leading-tight tracking-tight text-ink sm:text-[2rem]">{product.name}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {product.rating != null ? (
              <>
                <Stars rating={product.rating} reviewCount={product.reviewCount} />
                {product.ratingSource && <span className="text-[0.7rem] font-semibold text-faint">Rating source: {product.ratingSource}</span>}
              </>
            ) : (
              <span className="text-xs font-semibold text-faint">No retailer-sourced rating available</span>
            )}
            <span className="text-xs font-semibold text-faint">
              {pluralize(product.variants.length, "option")} · {pluralize(totalOffers, "verified offer")}
            </span>
          </div>

          {/* Variant selector */}
          {product.variants.length > 1 && (
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between">
                <span className="label !mb-0">Choose an option</span>
                <span className="text-xs text-faint">{variant?.name}</span>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Product options">
                {product.variants.map((v) => {
                  const vOffers = rankOffers(v.offers);
                  const inStock = vOffers.filter((o) => o.availability !== "OUT_OF_STOCK");
                  const low = inStock[0] ?? vOffers[0];
                  const active = v.id === variant?.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => selectVariant(v.id)}
                      aria-pressed={active}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-left transition",
                        active
                          ? "border-[color-mix(in_srgb,var(--accent)_65%,transparent)] bg-accent/10 shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_14%,transparent)]"
                          : "border-line bg-panel-2 hover:border-[var(--line-strong)]"
                      )}
                    >
                      <span className={cn("block text-sm font-bold", active ? "text-ink" : "text-muted")}>{v.name}</span>
                      <span className="mt-0.5 block text-[0.7rem] font-semibold text-faint">
                        {low ? formatPrice(offerTotal(low)) : "No offers"}
                        {v.offers.length === 0 ? " · unavailable" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Best offer summary */}
          {best && variant ? (
            <div className="card-flat mt-5 bg-panel-2 p-4 sm:p-5" id="price-alert">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[0.68rem] font-extrabold uppercase tracking-[0.14em] text-faint">
                    Lowest total for {variant.name}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-end gap-x-2.5 gap-y-1">
                    <span className="font-display text-[2.1rem] font-bold leading-none tracking-tight text-ink">{formatPrice(offerTotal(best))}</span>
                    {best.originalPrice && best.originalPrice > best.price && (
                      <span className="pb-0.5 text-sm font-semibold text-faint line-through">{formatPrice(best.originalPrice)}</span>
                    )}
                    {best.discountPercent != null && best.discountPercent > 0 && (
                      <span className="badge-discount mb-0.5">−{best.discountPercent}%</span>
                    )}
                  </div>
                  <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                    <Store size={14} className="text-faint" aria-hidden />
                    at <span className="font-bold text-ink">{best.retailer.name}</span>
                    <span className="badge badge-soft">{AVAILABILITY_LABELS[best.availability] ?? best.availability}</span>
                    <span className="badge badge-soft">{best.condition.toLowerCase()}</span>
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {formatPrice(best.price)}
                    {best.shippingCost != null
                      ? best.shippingCost === 0
                        ? " + free shipping"
                        : ` + ${formatPrice(best.shippingCost)} shipping`
                      : " · shipping not provided by retailer"}{" "}
                    · total {formatPrice(offerTotal(best))} · verified {timeAgo(best.lastVerifiedAt)}
                  </p>
                  {dealQuality && (
                    <p
                      className={cn(
                        "mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-bold",
                        dealQuality.tone === "good"
                          ? "bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-[var(--success)]"
                          : dealQuality.tone === "warn"
                            ? "bg-[var(--warn-bg)] text-[var(--warn-ink)]"
                            : "bg-panel-3 text-muted"
                      )}
                    >
                      <TrendingDown size={12} aria-hidden /> {dealQuality.label}
                    </p>
                  )}
                </div>
                {availableOffers.length > 1 && (
                  <span className="badge badge-accent">{pluralize(availableOffers.length, "in-stock offer")}</span>
                )}
              </div>

              {currentAlert && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-accent/10 px-3 py-2 text-xs font-semibold text-ink">
                  <BellRing size={14} className="text-accent-text" aria-hidden />
                  {currentAlert.active ? (
                    <>
                      Tracking this option · target {formatPrice(currentAlert.targetPrice)}
                      {currentAlert.targetPrice >= offerTotal(best) && <span className="badge badge-success">Target met</span>}
                      {currentAlert.notifyOnAnyDrop && <span className="badge badge-plus">Any drop</span>}
                    </>
                  ) : (
                    <>Alert paused · target {formatPrice(currentAlert.targetPrice)}</>
                  )}
                </div>
              )}

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {best.hasExactUrl ? (
                  <a
                    href={`/go/${best.id}`}
                    target="_blank"
                    rel="noopener noreferrer nofollow sponsored"
                    className="btn btn-primary btn-lg"
                  >
                    View offer at {best.retailer.name} <ArrowUpRight size={17} aria-hidden />
                  </a>
                ) : (
                  <span className="btn btn-secondary btn-lg cursor-not-allowed opacity-70" aria-disabled="true" title="No exact listing link available">
                    Exact listing link unavailable
                  </span>
                )}
                <button type="button" onClick={openAlertModal} className="btn btn-secondary btn-lg">
                  <BellRing size={16} aria-hidden />
                  {viewer.isLoggedIn ? (currentAlert ? "Edit price alert" : "Track price") : "Sign in to track price"}
                </button>
                <button
                  type="button"
                  onClick={() => void wishlist.toggle(product.id, product.name)}
                  disabled={wishlistPending}
                  className="btn btn-secondary"
                >
                  {wishlistPending ? <Spinner size={15} /> : <Heart size={15} className={saved ? "fill-current text-accent-text" : ""} aria-hidden />}
                  {saved ? "Saved to wishlist" : "Add to wishlist"}
                </button>
                <button type="button" onClick={() => compare.toggle(product.slug, product.name)} aria-pressed={compared} className={cn("btn", compared ? "btn-primary" : "btn-secondary")}>
                  {compared ? <Check size={15} aria-hidden /> : <GitCompareArrows size={15} aria-hidden />}
                  {compared ? "Added to compare" : "Add to compare"}
                </button>
                <button type="button" onClick={addToShoppingList} className="btn btn-secondary sm:col-span-2">
                  <ClipboardList size={15} aria-hidden /> {inList ? "Add another to shopping list" : "Add to shopping list"}
                </button>
              </div>
              <p className="mt-2 text-[0.68rem] leading-relaxed text-faint">
                Sponsored disclosure: DEAL HUNT may earn a commission when you buy through retailer links. Prices and totals never change because of it.
              </p>
            </div>
          ) : (
            <div className="card-flat mt-5 p-4 text-sm text-muted">No verified offers are listed for this option right now.</div>
          )}
        </div>
      </div>

      {/* ── Top verified offers (up to 5, ranked by total cost) ── */}
      <section className="card mt-6 overflow-hidden" aria-labelledby="top-offers-heading">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
          <div>
            <h2 id="top-offers-heading" className="font-display text-lg font-bold tracking-tight text-ink">
              Best verified offers
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Up to five offers ranked by lowest comparable total cost (price + known mandatory shipping). Exact options stay separate.
            </p>
          </div>
          <span className="badge badge-success">{pluralize(totalOffers, "verified offer")}</span>
        </div>
        <ul className="divide-y divide-line">
          {product.topOffers.map((offer, index) => (
            <li key={offer.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-panel-3 font-display text-xs font-extrabold text-muted" aria-hidden>
                  #{index + 1}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-ink">
                    {offer.retailer.name}
                    <span className="badge badge-soft">{offer.condition.toLowerCase()}</span>
                    <span className={cn("badge", availabilityClass(offer.availability))}>{AVAILABILITY_LABELS[offer.availability] ?? offer.availability}</span>
                    {index === 0 && offer.availability !== "OUT_OF_STOCK" && <span className="badge badge-accent">Best total</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {offer.variantName || "Standard option"}
                    {offer.variantSize ? ` · Size ${offer.variantSize}` : ""}
                    {offer.variantColor ? ` · ${offer.variantColor}` : ""} · verified {timeAgo(offer.lastVerifiedAt)}
                  </p>
                  <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
                    <span>{formatPrice(offer.price)}</span>
                    <span>
                      + {offer.shippingCost == null ? "shipping not listed" : offer.shippingCost === 0 ? "free shipping" : `${formatPrice(offer.shippingCost)} shipping`}
                    </span>
                    <strong className="text-ink">= {formatPrice(offerTotal(offer))} total</strong>
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                {offer.availability === "OUT_OF_STOCK" ? (
                  <span className="text-xs font-semibold text-faint">Out of stock</span>
                ) : offer.hasExactUrl ? (
                  <a
                    href={`/go/${offer.id}`}
                    target="_blank"
                    rel="noopener noreferrer nofollow sponsored"
                    className={cn("btn btn-sm", index === 0 ? "btn-primary" : "btn-secondary")}
                    aria-label={`View offer at ${offer.retailer.name} for ${offer.variantName}`}
                  >
                    View offer <ArrowUpRight size={14} aria-hidden />
                  </a>
                ) : (
                  <span className="text-xs font-semibold text-faint">No exact link yet</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    selectVariant(offer.variantId);
                    openAlertModal();
                  }}
                  className="btn btn-ghost btn-sm"
                >
                  <BellRing size={13} aria-hidden /> Track
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* ── Compare offers for selected variant ─────────────── */}
      <section className="card mt-6 overflow-hidden" aria-labelledby="compare-heading">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
          <div>
            <h2 id="compare-heading" className="font-display text-lg font-bold tracking-tight text-ink">
              Compare offers {variant ? <span className="text-muted">· {variant.name}</span> : null}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {variant ? `SKU ${variant.sku} · ` : ""}
              Sorted by total cost including known shipping. Comparison is scoped to the selected option.
            </p>
          </div>
        </div>

        {sortedOffers.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-muted">No retailer offers are listed for this option yet.</div>
        ) : (
          <div className="table-wrap">
            <table className="table-clean min-w-[860px]">
              <caption className="sr-only">
                Offer comparison for {product.name}, {variant?.name}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Retailer</th>
                  <th scope="col">Option &amp; condition</th>
                  <th scope="col">Price</th>
                  <th scope="col">Shipping</th>
                  <th scope="col">Total</th>
                  <th scope="col">Availability</th>
                  <th scope="col">Last verified</th>
                  <th scope="col" className="text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedOffers.map((offer) => {
                  const isBest = best?.id === offer.id;
                  return (
                    <tr key={offer.id} className={cn(isBest && "bg-[color-mix(in_srgb,var(--accent)_6%,transparent)]")}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          {offer.retailer.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={offer.retailer.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-lg border border-line bg-panel-3 object-contain p-0.5" />
                          ) : (
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line font-display text-xs font-bold"
                              style={{ backgroundColor: `color-mix(in srgb, ${offer.retailer.color} 16%, transparent)`, color: offer.retailer.color }}
                              aria-hidden
                            >
                              {offer.retailer.name.slice(0, 1)}
                            </span>
                          )}
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 font-bold text-ink">
                              <Link href={`/stores/${offer.retailer.slug}`} className="hover:underline">
                                {offer.retailer.name}
                              </Link>
                              {isBest && <span className="badge badge-accent">Best total</span>}
                            </div>
                            <div className="text-[0.7rem] text-faint">Verified {timeAgo(offer.lastVerifiedAt)}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="text-sm font-semibold text-ink">{offer.variantName || "Standard"}</div>
                        <div className="mt-0.5 flex flex-wrap gap-1 text-[0.7rem] text-faint">
                          <span>{offer.condition.toLowerCase()}</span>
                          {offer.variantSize && <span>· Size {offer.variantSize}</span>}
                          {offer.variantColor && <span>· {offer.variantColor}</span>}
                        </div>
                      </td>
                      <td>
                        <div className="font-display text-base font-bold text-ink">{formatPrice(offer.price)}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[0.7rem] text-faint">
                          {offer.originalPrice && offer.originalPrice > offer.price && (
                            <span className="line-through">{formatPrice(offer.originalPrice)}</span>
                          )}
                          {offer.discountPercent != null && offer.discountPercent > 0 && (
                            <span className="font-bold text-[var(--success)]">−{offer.discountPercent}%</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className="text-sm text-ink">
                          {offer.shippingCost == null ? "Not listed" : offer.shippingCost === 0 ? "Free" : formatPrice(offer.shippingCost)}
                        </span>
                      </td>
                      <td className="font-display text-base font-bold text-ink">{formatPrice(offerTotal(offer))}</td>
                      <td>
                        <span className={cn("badge", availabilityClass(offer.availability))}>
                          {AVAILABILITY_LABELS[offer.availability] ?? offer.availability}
                        </span>
                      </td>
                      <td className="whitespace-nowrap text-xs text-muted" title={formatDateTime(offer.lastVerifiedAt)}>
                        {formatDate(offer.lastVerifiedAt, { month: "short", day: "numeric", year: "numeric" })}
                      </td>
                      <td className="text-right">
                        {offer.availability === "OUT_OF_STOCK" ? (
                          <span className="text-xs font-semibold text-faint">Unavailable</span>
                        ) : offer.hasExactUrl ? (
                          <a
                            href={`/go/${offer.id}`}
                            target="_blank"
                            rel="noopener noreferrer nofollow sponsored"
                            className={cn("btn btn-sm", isBest ? "btn-primary" : "btn-secondary")}
                            aria-label={`View offer at ${offer.retailer.name}`}
                          >
                            View offer <ArrowUpRight size={14} aria-hidden />
                          </a>
                        ) : (
                          <span className="text-xs font-semibold text-faint">Exact link unavailable</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-line px-4 py-3 text-[0.72rem] leading-relaxed text-faint sm:px-5">
          Offer buttons open the exact listing through DEAL HUNT&apos;s validated redirect, which records the click for affiliate attribution. If a retailer
          doesn&apos;t provide an exact product URL, DEAL HUNT explains this instead of sending you to a homepage. Some links are affiliate links.
        </p>
      </section>

      {/* ── Price history ────────────────────────────────────── */}
      {variant && (
        <PriceHistoryCard
          slug={product.slug}
          variantId={variant.id}
          variantName={variant.name}
          isPlus={viewer.isPlus}
          variantOffers={sortedOffers}
          totalHistoryPoints={product.history.pointCount}
        />
      )}

      {/* ── Details ──────────────────────────────────────────── */}
      <section className="card mt-6 p-5 sm:p-6">
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-ink">About this product</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{product.description}</p>
            {product.features.length > 0 && (
              <>
                <h3 className="mt-5 text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-faint">Highlights</h3>
                <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {product.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-ink">
                      <Check size={15} className="mt-0.5 shrink-0 text-accent-text" aria-hidden /> {f}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div>
            <h3 className="text-[0.7rem] font-extrabold uppercase tracking-[0.14em] text-faint">Specifications</h3>
            <dl className="mt-2 divide-y divide-[var(--line)] text-sm">
              {Object.entries(product.specs).map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-4 py-2">
                  <dt className="text-muted">{k}</dt>
                  <dd className="max-w-[60%] text-right font-semibold text-ink">{v}</dd>
                </div>
              ))}
              <div className="flex items-start justify-between gap-4 py-2">
                <dt className="text-muted">Brand</dt>
                <dd className="font-semibold text-ink">{product.brand}</dd>
              </div>
              {product.model && (
                <div className="flex items-start justify-between gap-4 py-2">
                  <dt className="text-muted">Model</dt>
                  <dd className="font-semibold text-ink">{product.model}</dd>
                </div>
              )}
              <div className="flex items-start justify-between gap-4 py-2">
                <dt className="text-muted">Selected option</dt>
                <dd className="font-semibold text-ink">{variant?.name ?? "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2">
                <dt className="text-muted">Last updated</dt>
                <dd className="font-semibold text-ink">{formatDateTime(product.history.latest ?? product.createdAt)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <AlertModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        variantId={variant?.id ?? ""}
        variantName={variant?.name ?? ""}
        productName={product.name}
        lowestPrice={best ? offerTotal(best) : null}
        existing={currentAlert}
        viewer={viewer}
        onSaved={(alert) => {
          setAlerts((prev) => {
            const rest = prev.filter((a) => a.variantId !== alert.variantId);
            return [...rest, alert];
          });
          router.refresh();
        }}
        onDeleted={(id) => {
          setAlerts((prev) => prev.filter((a) => a.id !== id));
          router.refresh();
        }}
      />

      {!viewer.isLoggedIn && (
        <div className="mt-6 flex flex-col items-start justify-between gap-3 rounded-2xl border border-line bg-panel-2 p-4 sm:flex-row sm:items-center">
          <p className="text-sm text-muted">
            <span className="font-bold text-ink">Want to sync this or track the price?</span> A free account includes 8 wishlist saves, 3 price alerts and
            30 days of price history.
          </p>
          <div className="flex shrink-0 gap-2">
            <Link href={`/login?next=${encodeURIComponent(`/products/${product.slug}`)}`} className="btn btn-secondary btn-sm">
              Sign in
            </Link>
            <Link href="/signup" className="btn btn-primary btn-sm">
              Join free
            </Link>
          </div>
        </div>
      )}
    </>
  );
}

/* ── Price history card ─────────────────────────────────────── */

function PriceHistoryCard({
  slug,
  variantId,
  variantName,
  isPlus,
  variantOffers,
  totalHistoryPoints,
}: {
  slug: string;
  variantId: string;
  variantName: string;
  isPlus: boolean;
  variantOffers: DetailOffer[];
  totalHistoryPoints: number;
}) {
  const [range, setRange] = useState<number>(30);
  const [data, setData] = useState<PriceHistoryResult | null>(null);
  const [error, setError] = useState<{ code?: string; message: string; availableRanges?: number[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [knownAvailable, setKnownAvailable] = useState<number[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(slug)}/history?variantId=${encodeURIComponent(variantId)}&range=${range}`);
      const json = (await res.json().catch(() => ({}))) as Partial<PriceHistoryResult> & {
        error?: string;
        code?: string;
        availableRanges?: number[];
      };
      if (!res.ok) {
        if (Array.isArray(json.availableRanges)) setKnownAvailable(json.availableRanges);
        setData(null);
        setError({ code: json.code, message: json.error || "Price history is unavailable right now.", availableRanges: json.availableRanges });
        return;
      }
      const result = json as PriceHistoryResult;
      setData(result);
      setKnownAvailable(result.availableRanges);
    } catch {
      setData(null);
      setError({ code: "NETWORK", message: "Couldn't load price history. Check your connection and try again." });
    } finally {
      setLoading(false);
    }
  }, [slug, variantId, range]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  useEffect(() => {
    setRange(30);
    setKnownAvailable(null);
  }, [variantId]);

  const upgradeLocked = error?.code === "UPGRADE_REQUIRED";

  const retailerRows = useMemo(() => {
    const map = new Map<string, { name: string; slug: string; min: number; max: number; bestTotal: number; offers: number }>();
    for (const o of variantOffers) {
      if (o.availability === "OUT_OF_STOCK") continue;
      const total = offerTotal(o);
      const row = map.get(o.retailer.slug);
      if (!row) map.set(o.retailer.slug, { name: o.retailer.name, slug: o.retailer.slug, min: o.price, max: o.price, bestTotal: total, offers: 1 });
      else {
        row.min = Math.min(row.min, o.price);
        row.max = Math.max(row.max, o.price);
        row.bestTotal = Math.min(row.bestTotal, total);
        row.offers += 1;
      }
    }
    return [...map.values()].sort((a, b) => a.bestTotal - b.bestTotal);
  }, [variantOffers]);

  return (
    <section className="card mt-6 p-5 sm:p-6" aria-labelledby="history-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="history-heading" className="flex flex-wrap items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
            Price history <span className="text-muted">· {variantName}</span>
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
            Lowest verified daily price for this option, built only from recorded price points. Free accounts can view up to 30 days; DEAL HUNT PLUS unlocks
            up to 12 months. Longer ranges appear only when enough genuine history has been recorded.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="History range">
          {HISTORY_RANGES.map((r) => {
            const lockedByPlan = !isPlus && r > 30;
            const notAvailable = knownAvailable != null && !knownAvailable.includes(r);
            const active = range === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                disabled={loading && active}
                aria-pressed={active}
                title={lockedByPlan ? "DEAL HUNT PLUS feature" : notAvailable ? "Not enough recorded history for this range yet" : undefined}
                className={cn("chip", active && "chip-accent", notAvailable && !lockedByPlan && "opacity-45", lockedByPlan && "border-dashed")}
              >
                {lockedByPlan && <Lock size={11} aria-hidden />}
                {r === 365 ? "1y" : r === 180 ? "6m" : `${r}d`}
                {lockedByPlan && <Crown size={11} className="text-[var(--warning)]" aria-hidden />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5">
        {loading && (
          <div className="space-y-3" role="status" aria-label="Loading price history">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-[74px] rounded-2xl" />
              ))}
            </div>
            <div className="skeleton h-[220px] rounded-2xl" />
          </div>
        )}

        {!loading && upgradeLocked && (
          <div className="flex flex-col items-start gap-4 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--warning)_18%,transparent)] text-[var(--warning)]">
                <Crown size={18} aria-hidden />
              </span>
              <div>
                <p className="font-display text-base font-bold text-ink">Unlock up to 12 months of price history</p>
                <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
                  {error?.message || "Longer history ranges are a DEAL HUNT PLUS feature."} Free accounts keep the 30-day view.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button type="button" onClick={() => setRange(30)} className="btn btn-secondary btn-sm">
                30-day view
              </button>
              <Link href="/subscription" className="btn btn-primary btn-sm">
                <Crown size={14} aria-hidden /> Go Plus · $15/mo
              </Link>
            </div>
          </div>
        )}

        {!loading && !upgradeLocked && error && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-5 py-8 text-center">
            <AlertCircle size={22} className="text-faint" aria-hidden />
            <p className="mt-2 font-display text-base font-bold text-ink">
              {error.code === "NO_HISTORY"
                ? "No recorded price history yet"
                : error.code === "RANGE_UNAVAILABLE"
                  ? "Not enough recorded history for this range yet"
                  : "Price history couldn't load"}
            </p>
            <p className="mt-1 max-w-md text-sm text-muted">{error.message}</p>
            {error.availableRanges && error.availableRanges.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {error.availableRanges.map((r) => (
                  <button key={r} type="button" onClick={() => setRange(r)} className="btn btn-secondary btn-sm">
                    {r === 365 ? "1 year" : r === 180 ? "6 months" : `${r} days`}
                  </button>
                ))}
              </div>
            )}
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-secondary btn-sm mt-4">
              <RefreshCw size={14} aria-hidden /> Try again
            </button>
          </div>
        )}

        {!loading && !error && data && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Lowest in range" value={formatPrice(data.stats.min)} />
              <Stat label="Highest in range" value={formatPrice(data.stats.max)} />
              <Stat label="Average" value={formatPrice(data.stats.average)} />
              <div className="inset px-3.5 py-3">
                <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.13em] text-faint">Change over {data.rangeDays}d</p>
                <p className={cn("mt-1 inline-flex items-center gap-1 font-display text-xl font-bold tracking-tight", data.stats.change <= 0 ? "text-[var(--success)]" : "text-[var(--warning)]")}>
                  {data.stats.change <= 0 ? <TrendingDown size={17} aria-hidden /> : <TrendingUp size={17} aria-hidden />}
                  {data.stats.change === 0 ? "No change" : `${data.stats.change > 0 ? "+" : "−"}${formatPrice(Math.abs(data.stats.change))}`}
                  {data.stats.change !== 0 && <span className="text-xs font-bold">({Math.abs(data.stats.changePercent)}%)</span>}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-line bg-panel-2 p-3 sm:p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-xs font-bold text-muted">
                  {data.rangeDays === 365 ? "Last 12 months" : data.rangeDays === 180 ? "Last 6 months" : `Last ${data.rangeDays} days`} ·{" "}
                  {pluralize(data.points.length, "daily price point")}
                </span>
                {data.stats.lowestEver ? (
                  <span className="badge badge-success">Lowest recorded price</span>
                ) : (
                  <span className="badge badge-soft">
                    Current {formatPrice(data.stats.current)} · low {formatPrice(data.stats.min)} in range
                  </span>
                )}
              </div>
              <PriceChart points={data.points} label={`${variantName} price history`} />
              <p className="sr-only">
                Price history summary: from {formatPrice(data.points[0]?.price ?? data.stats.current)} on {formatDate(data.points[0]?.date ?? data.earliestDate)} to{" "}
                {formatPrice(data.stats.current)} now. Lowest {formatPrice(data.stats.min)}, highest {formatPrice(data.stats.max)}, average{" "}
                {formatPrice(data.stats.average)}.
              </p>
            </div>

            <p className="mt-3 text-[0.72rem] leading-relaxed text-faint">
              Recorded from connected retailer feeds. Earliest recorded point for this product: {formatDate(data.earliestDate)} ({pluralize(totalHistoryPoints, "recorded point")}).
              Range options fill in automatically as more history is recorded.
            </p>
          </>
        )}

        {/* Retailer price comparison (current verified offers) */}
        {retailerRows.length > 0 && (
          <div className="mt-5 rounded-2xl border border-line bg-panel-2 p-4">
            <h3 className="font-display text-sm font-bold text-ink">Retailer comparison · {variantName}</h3>
            <p className="mt-0.5 text-[0.72rem] text-muted">Current verified offers grouped by retailer, ranked by lowest total cost.</p>
            <div className="table-wrap mt-2">
              <table className="table-clean">
                <caption className="sr-only">Retailer price comparison for {variantName}</caption>
                <thead>
                  <tr>
                    <th scope="col">Retailer</th>
                    <th scope="col" className="text-right">Lowest price</th>
                    <th scope="col" className="text-right">Lowest total</th>
                    <th scope="col" className="text-right">Offers</th>
                  </tr>
                </thead>
                <tbody>
                  {retailerRows.map((r) => (
                    <tr key={r.slug}>
                      <td>
                        <Link href={`/stores/${r.slug}`} className="font-semibold text-ink hover:underline">
                          {r.name}
                        </Link>
                      </td>
                      <td className="text-right">{formatPrice(r.min)}</td>
                      <td className="text-right font-semibold text-ink">{formatPrice(r.bestTotal)}</td>
                      <td className="text-right">{r.offers}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="inset px-3.5 py-3">
      <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.13em] text-faint">{label}</p>
      <p className="mt-1 font-display text-xl font-bold tracking-tight text-ink">{value}</p>
    </div>
  );
}

/* ── Price alert modal ──────────────────────────────────────── */

function AlertModal({
  open,
  onClose,
  variantId,
  variantName,
  productName,
  lowestPrice,
  existing,
  viewer,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  variantId: string;
  variantName: string;
  productName: string;
  lowestPrice: number | null;
  existing: AlertLite | null;
  viewer: ProductViewer;
  onSaved: (alert: AlertLite) => void;
  onDeleted: (id: string) => void;
}) {
  const { toast } = useToast();
  const [priceInput, setPriceInput] = useState("");
  const [anyDrop, setAnyDrop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setPriceInput(existing ? (existing.targetPrice / 100).toFixed(2) : lowestPrice ? Math.max(1, Math.round((lowestPrice * 0.9) / 100)).toFixed(2) : "");
    setAnyDrop(existing?.notifyOnAnyDrop ?? false);
  }, [open, existing, lowestPrice]);

  const parsedCents = useMemo(() => {
    const cleaned = priceInput.replace(/[^0-9.]/g, "");
    if (!cleaned) return null;
    const num = Number(cleaned);
    if (!Number.isFinite(num) || num <= 0) return null;
    return Math.round(num * 100);
  }, [priceInput]);
  const alreadyMet = parsedCents != null && lowestPrice != null && parsedCents >= lowestPrice;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (parsedCents == null || parsedCents < 100) {
      setFormError("Enter a target price of at least $1.00.");
      return;
    }
    if (anyDrop && !viewer.anyDropAlerts) {
      setFormError("Any-drop alerts are a DEAL HUNT PLUS feature. Turn the option off or upgrade to Plus.");
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const res = await apiFetch<{ alertId: string; created: boolean; alreadyMet: boolean; message: string }>("/api/tracker", {
        json: { variantId, targetPriceCents: parsedCents, notifyOnAnyDrop: anyDrop },
      });
      toast(res.message, res.alreadyMet ? "info" : "success");
      onSaved({ id: res.alertId, variantId, targetPrice: parsedCents, active: true, notifyOnAnyDrop: anyDrop });
      onClose();
    } catch (err) {
      const msg = errorMessage(err, "Couldn't save that price alert.");
      setFormError(msg);
      if (err instanceof ApiClientError && err.code === "TRACKER_LIMIT") {
        toast(msg, "error");
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!existing) return;
    setDeleting(true);
    setFormError(null);
    try {
      await apiFetch(`/api/tracker/${existing.id}`, { method: "DELETE" });
      toast("Price alert removed.", "success");
      onDeleted(existing.id);
      onClose();
    } catch (err) {
      setFormError(errorMessage(err, "Couldn't remove that alert."));
    } finally {
      setDeleting(false);
    }
  }

  const atLimit = !existing && viewer.trackerUsed >= viewer.trackerLimit;

  return (
    <Modal open={open} onClose={onClose} title={existing ? "Edit price alert" : "Set a price alert"} description={`${productName} · ${variantName}`} size="sm">
      <form onSubmit={save} className="space-y-4">
        <div className="inset flex items-center justify-between gap-3 px-3.5 py-3 text-sm">
          <span className="text-muted">Lowest verified total now</span>
          <span className="font-display text-base font-bold text-ink">{lowestPrice != null ? formatPrice(lowestPrice) : "—"}</span>
        </div>

        <div>
          <label htmlFor="target-price" className="label">
            Target price (USD)
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-faint">$</span>
            <input
              id="target-price"
              type="number"
              inputMode="decimal"
              min={1}
              step="0.01"
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value)}
              className="input pl-7"
              placeholder="e.g. 119.00"
              autoFocus
              required
            />
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            We&apos;ll notify you when the lowest verified total for this option reaches your target or below.{" "}
            {alreadyMet && <span className="font-bold text-accent-text">That target is already met by the current price — you&apos;ll get a notification right away.</span>}
          </p>
        </div>

        <div className={cn("rounded-xl border border-line bg-panel-2 p-3", !viewer.anyDropAlerts && "opacity-90")}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                Also alert me on any price drop
                {!viewer.anyDropAlerts && (
                  <span className="badge badge-plus">
                    <Crown size={10} aria-hidden /> Plus
                  </span>
                )}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {viewer.anyDropAlerts
                  ? "You'll get a notification every time the lowest verified total for this option falls below its last notified price."
                  : "Free alerts notify you when your target is reached. Any-drop alerts are available on DEAL HUNT PLUS."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={anyDrop}
              aria-label="Notify on any price drop"
              disabled={!viewer.anyDropAlerts}
              onClick={() => setAnyDrop((v) => !v)}
              className="switch mt-0.5 shrink-0"
            />
          </div>
          {!viewer.anyDropAlerts && (
            <Link href="/subscription" className="link mt-2 inline-flex items-center gap-1 text-xs" onClick={onClose}>
              <Crown size={12} aria-hidden /> Unlock any-drop alerts with Plus
            </Link>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-[0.72rem] text-faint">
          <span>
            {viewer.trackerUsed} of {viewer.trackerLimit} price alerts used on your plan
          </span>
          {atLimit && (
            <Link href="/subscription" className="link" onClick={onClose}>
              Raise limit
            </Link>
          )}
        </div>

        {formError && (
          <p role="alert" className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
            {formError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="submit" disabled={busy} className="btn btn-primary flex-1">
            {busy ? <Spinner size={15} /> : <BellRing size={15} aria-hidden />}
            {existing ? "Save changes" : "Set alert"}
          </button>
          {existing && (
            <button type="button" onClick={remove} disabled={deleting} className="btn btn-ghost text-[var(--danger)]">
              {deleting ? <Spinner size={15} /> : <Trash2 size={15} aria-hidden />} Remove
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
