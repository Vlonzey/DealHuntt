"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, BellRing, Check, ChevronDown, GitCompareArrows, Heart, Store } from "lucide-react";
import type { OfferCard, ProductCard as ProductCardData } from "@/lib/search";
import { AVAILABILITY_LABELS } from "@/lib/constants";
import { cn, formatPrice, pluralize, timeAgo } from "@/lib/format";
import { Stars, Spinner } from "./ui/bits";
import { useWishlist } from "./providers/wishlist";
import { useCompare } from "./providers/shop-tools";

function OfferRow({ offer, href, compact = false }: { offer: OfferCard; href: string; compact?: boolean }) {
  const total = offer.totalPrice;
  const hasShipping = offer.shippingCost != null;
  const savings = offer.originalPrice && offer.originalPrice > offer.price ? offer.originalPrice - offer.price : null;
  return (
    <li className={cn("rounded-xl border border-line bg-panel px-2.5 py-2", compact && "py-1.5")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1 text-[0.76rem] font-bold text-ink">
            <Store size={11} className="shrink-0 text-faint" aria-hidden />
            <span className="truncate">{offer.retailer.name}</span>
            {offer.condition !== "NEW" && <span className="badge badge-soft !px-1.5 !py-0 text-[0.6rem]">{offer.condition.toLowerCase()}</span>}
            {offer.availability === "OUT_OF_STOCK" && <span className="badge badge-danger !px-1.5 !py-0 text-[0.6rem]">out of stock</span>}
          </p>
          <p className="mt-0.5 truncate text-[0.68rem] text-muted" title={offer.variantName}>
            {offer.variantName || "Standard"}
            {offer.variantSize ? ` · Size ${offer.variantSize}` : ""}
            {offer.variantColor ? ` · ${offer.variantColor}` : ""}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-sm font-bold leading-none tracking-tight text-ink">{formatPrice(total)}</p>
          <p className="mt-0.5 text-[0.62rem] font-semibold text-faint">
            {hasShipping
              ? offer.shippingCost === 0
                ? "free shipping"
                : `${formatPrice(offer.price)} + ${formatPrice(offer.shippingCost!)} ship`
              : `${formatPrice(offer.price)} · shipping n/a`}
          </p>
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="truncate text-[0.64rem] font-semibold text-faint" title={offer.lastVerifiedAt}>
          {AVAILABILITY_LABELS[offer.availability] ?? offer.availability} · verified {timeAgo(offer.lastVerifiedAt)}
          {savings ? ` · save ${formatPrice(savings)}` : ""}
        </span>
        <a
          href={`/go/${offer.id}`}
          target="_blank"
          rel="noopener noreferrer nofollow sponsored"
          className="inline-flex shrink-0 items-center gap-0.5 text-[0.68rem] font-extrabold text-accent-text hover:underline"
          aria-label={`View offer at ${offer.retailer.name} for ${offer.variantName || "standard option"}`}
        >
          View offer <ArrowUpRight size={11} aria-hidden />
        </a>
      </div>
      <span className="sr-only">
        Product link: <Link href={href}>{href}</Link>
      </span>
    </li>
  );
}

export function ProductCard({
  card,
  priority = false,
  className,
}: {
  card: ProductCardData;
  priority?: boolean;
  className?: string;
}) {
  const { isSaved, isPending, toggle } = useWishlist();
  const compare = useCompare();
  const [expanded, setExpanded] = useState(false);
  const saved = isSaved(card.id);
  const pending = isPending(card.id);
  const compared = compare.isAdded(card.slug);
  const offers = card.topOffers.length > 0 ? card.topOffers : card.bestOffer ? [card.bestOffer] : [];
  const best = offers[0] ?? null;
  const visibleOffers = expanded ? offers : offers.slice(0, 2);
  const href = `/products/${card.slug}`;
  const discount = card.maxDiscountPercent;
  const specs = card.specs ?? [];

  return (
    <article className={cn("card card-hover group relative flex h-full flex-col overflow-hidden", className)}>
      <div className="relative aspect-[4/3] overflow-hidden bg-panel-2">
        <Link href={href} className="absolute inset-0 block" aria-label={card.name} tabIndex={-1}>
          <Image
            src={card.imageUrl}
            alt={card.imageAlt}
            fill
            priority={priority}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition duration-500 group-hover:scale-[1.04]"
          />
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />
        </Link>

        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          {discount != null && discount > 0 && (
            <span className="badge-discount" title="Verified discount against the retailer's listed original price">
              −{discount}%
            </span>
          )}
          {card.isFeatured && <span className="badge badge-accent">Featured</span>}
          {card.ratingSource && (
            <span className="badge badge-soft !bg-black/55 !text-white" title={`Rating source: ${card.ratingSource}`}>
              {card.ratingSource}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => void toggle(card.id, card.name)}
          disabled={pending}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${card.name} from wishlist` : `Save ${card.name} to wishlist`}
          title={saved ? "Saved — click to remove" : "Save to wishlist"}
          className={cn(
            "absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition",
            saved
              ? "border-transparent bg-accent text-on-accent shadow-[0_8px_18px_-8px_rgba(var(--accent-rgb),0.9)]"
              : "border-white/20 bg-black/40 text-white hover:bg-black/60"
          )}
        >
          {pending ? <Spinner size={15} /> : <Heart size={16} className={saved ? "fill-current" : ""} aria-hidden />}
        </button>
      </div>

      <div className="product-card-body flex flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 text-[0.68rem] font-extrabold uppercase tracking-[0.12em] text-faint">
          <span className="truncate text-accent-text">
            {card.brand}
            {card.model ? ` · ${card.model}` : ""}
          </span>
          <span className="truncate">
            {card.category.departmentEmoji} {card.category.name}
          </span>
        </div>

        <h3 className="mt-1.5 font-display text-[0.98rem] font-bold leading-snug tracking-tight text-ink">
          <Link href={href} className="line-clamp-2 transition hover:text-accent-text">
            {card.name}
          </Link>
        </h3>

        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {card.rating != null ? (
            <Stars rating={card.rating} reviewCount={card.reviewCount} />
          ) : (
            <span className="text-[0.68rem] font-semibold text-faint">No verified rating yet</span>
          )}
          {card.ratingSource && <span className="text-[0.64rem] text-faint">via {card.ratingSource}</span>}
        </div>

        {specs.length > 0 && (
          <dl className="mt-2 flex flex-wrap gap-1.5">
            {specs.slice(0, 2).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-line bg-panel-2 px-2 py-0.5 text-[0.64rem] text-muted">
                <dt className="inline font-bold text-ink">{k}:</dt> <dd className="inline">{v}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-auto pt-3">
          {best ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                {card.offerCount > 1 && <span className="text-[0.7rem] font-bold uppercase tracking-wide text-faint">Best total</span>}
                <span className="font-display text-xl font-bold tracking-tight text-ink">{formatPrice(best.totalPrice)}</span>
                {best.originalPrice && best.originalPrice > best.price && (
                  <span className="text-xs font-semibold text-faint line-through">{formatPrice(best.originalPrice)}</span>
                )}
                <span className="text-[0.68rem] font-semibold text-faint">
                  {pluralize(card.offerCount, "verified offer")} · {card.variantCount} option{card.variantCount === 1 ? "" : "s"}
                </span>
              </div>

              <ul className="mt-2 space-y-1.5" aria-label={`Best verified offers for ${card.name}`}>
                {visibleOffers.map((offer) => (
                  <OfferRow key={offer.id} offer={offer} href={href} compact={visibleOffers.length > 2} />
                ))}
              </ul>

              {(offers.length > 2 || card.offerCount > offers.length) && (
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  {offers.length > 2 ? (
                    <button
                      type="button"
                      onClick={() => setExpanded((v) => !v)}
                      aria-expanded={expanded}
                      className="inline-flex items-center gap-1 text-[0.7rem] font-bold text-accent-text hover:underline"
                    >
                      <ChevronDown size={13} className={cn("transition", expanded && "rotate-180")} aria-hidden />
                      {expanded ? "Show fewer offers" : `Show top ${offers.length} offers`}
                    </button>
                  ) : (
                    <span />
                  )}
                  {card.offerCount > offers.length && (
                    <Link href={href} className="text-[0.7rem] font-bold text-muted hover:text-ink">
                      All {card.offerCount} offers →
                    </Link>
                  )}
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
                <button
                  type="button"
                  onClick={() => compare.toggle(card.slug, card.name)}
                  aria-pressed={compared}
                  className={cn("btn btn-sm", compared ? "btn-primary" : "btn-secondary")}
                >
                  {compared ? <Check size={13} aria-hidden /> : <GitCompareArrows size={13} aria-hidden />}
                  {compared ? "Comparing" : "Compare"}
                </button>
                <Link href={`${href}#price-alert`} className="btn btn-secondary btn-sm">
                  <BellRing size={13} aria-hidden /> Track price
                </Link>
                <Link href={href} className="ml-auto text-xs font-extrabold text-accent-text transition group-hover:translate-x-0.5">
                  Details →
                </Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">No verified offers are listed right now.</p>
          )}
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({
  items,
  className,
  priorityCount = 0,
  columns = "three",
}: {
  items: ProductCardData[];
  className?: string;
  priorityCount?: number;
  columns?: "three" | "four";
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-4 sm:grid-cols-2",
        columns === "three" ? "xl:grid-cols-3" : "xl:grid-cols-4",
        className
      )}
    >
      {items.map((card, i) => (
        <ProductCard key={card.id} card={card} priority={i < priorityCount} />
      ))}
    </div>
  );
}
