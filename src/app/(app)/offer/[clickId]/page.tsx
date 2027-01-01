import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Info, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatPrice, discountPercent } from "@/lib/format";
import { validateDestination } from "@/lib/outbound";

export const metadata: Metadata = {
  title: "Offer reference",
  robots: { index: false, follow: false },
};

/**
 * Reference page for a recorded outbound click. `/go/[offerId]` performs the
 * actual redirect; this page explains the click record and points back to the
 * product comparison. It never sends shoppers to a retailer homepage.
 */
export default async function OfferReferencePage({ params }: { params: Promise<{ clickId: string }> }) {
  const { clickId } = await params;
  const click = await prisma.affiliateClick.findUnique({
    where: { id: clickId },
    include: {
      retailer: true,
      offer: {
        include: {
          product: { select: { slug: true, name: true, brand: true, imageUrl: true, imageAlt: true, isDemo: true, isActive: true } },
          variant: { select: { name: true } },
        },
      },
    },
  });
  if (!click || !click.offer || click.offer.isDemo || click.offer.product.isDemo || !click.offer.product.isActive) notFound();

  const { offer, retailer } = click;
  const discount = discountPercent(offer.price, offer.originalPrice);
  const destination = validateDestination(click.destinationUrl);
  const backHref = `/products/${offer.product.slug}?variant=${offer.variantId}`;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line bg-panel-2 px-5 py-3 text-xs font-extrabold uppercase tracking-[0.14em] text-muted">
          <Info size={15} aria-hidden /> Offer reference
        </div>

        <div className="p-5 sm:p-7">
          <h1 className="display-lg text-2xl text-ink sm:text-3xl">This visit was recorded.</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            DEAL HUNT recorded your click on this offer and sent you to the retailer&apos;s exact listing. Prices on the retailer&apos;s site are set by
            the retailer and can change at any time — the figures below are the last values verified from the retailer feed.
          </p>

          <div className="inset mt-5 flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
            <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-xl bg-panel sm:w-40">
              <Image src={offer.product.imageUrl} alt={offer.product.imageAlt} fill sizes="(max-width: 640px) 100vw, 160px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[0.68rem] font-extrabold uppercase tracking-[0.13em] text-faint">
                {offer.product.brand} · {offer.variant.name}
              </p>
              <h2 className="mt-1 font-display text-lg font-bold leading-snug text-ink">{offer.product.name}</h2>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <span className="font-display text-2xl font-bold text-ink">{formatPrice(offer.price)}</span>
                {offer.originalPrice && offer.originalPrice > offer.price && (
                  <span className="pb-1 text-xs font-semibold text-faint line-through">{formatPrice(offer.originalPrice)}</span>
                )}
                {discount != null && <span className="badge-discount mb-1">−{discount}%</span>}
              </div>
              <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted">
                <Store size={14} className="text-faint" aria-hidden /> Listed at{" "}
                <Link href={`/stores/${retailer.slug}`} className="font-bold text-ink hover:underline">
                  {retailer.name}
                </Link>
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-2xl border border-dashed border-line bg-panel-2 px-4 py-3 text-xs leading-relaxed text-muted">
            <p className="flex items-start gap-2">
              <Info size={14} className="mt-0.5 shrink-0 text-faint" aria-hidden />
              <span>
                {destination.ok ? (
                  <>
                    The destination for this click was validated as an exact listing on{" "}
                    <strong className="text-ink">{destination.url.hostname}</strong>. DEAL HUNT may earn a commission when you buy through some
                    retailer links; it never changes the price you see.
                  </>
                ) : (
                  <>
                    The recorded destination did not pass DEAL HUNT&apos;s outbound link validation, so it is not linked from this page. Use the
                    product comparison to open a currently verified offer.
                  </>
                )}
              </span>
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Link href={backHref} className="btn btn-primary btn-lg flex-1">
              <ArrowLeft size={16} aria-hidden /> Back to comparison
            </Link>
            {destination.ok && (
              <a
                href={click.destinationUrl}
                target="_blank"
                rel="noopener noreferrer nofollow sponsored"
                className="btn btn-secondary btn-lg"
              >
                Reopen listing <ExternalLink size={15} aria-hidden />
              </a>
            )}
          </div>
        </div>

        <div className="border-t border-line px-5 py-3 text-[0.72rem] text-faint">
          Reference: <span className="font-mono">{click.subId}</span> · Recorded {click.createdAt.toISOString().slice(0, 10)}
        </div>
      </div>

      <p className="mt-5 text-center text-xs text-muted">
        Looking for something else?{" "}
        <Link href="/discover" className="link">
          Browse verified offers
        </Link>{" "}
        or{" "}
        <Link href="/deal-prompt" className="link">
          ask Deal Prompt
        </Link>
        .
      </p>
    </div>
  );
}
