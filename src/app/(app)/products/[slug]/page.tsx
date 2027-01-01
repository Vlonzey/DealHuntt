import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getProductDetailBySlug, getRelatedByCategorySlug } from "@/lib/catalog";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { trackEvent } from "@/lib/analytics";
import { ProductDetail, type AlertLite } from "@/components/product/product-detail";
import { ProductGrid } from "@/components/product-card";
import { SectionHeading } from "@/components/ui/bits";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductDetailBySlug(slug);
  if (!product) return { title: "Product not found" };
  const prices = product.variants.flatMap((v) => v.offers.map((o) => o.price));
  const low = prices.length ? Math.min(...prices) : null;
  return {
    title: product.name,
    description: `${product.brand} ${product.name} — compare ${product.variants.reduce((a, v) => a + v.offers.length, 0)} offers${low != null ? ` from $${(low / 100).toFixed(2)}` : ""}.${product.isDemo ? " Demo catalog product with sample prices." : ""}`,
  };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const product = await getProductDetailBySlug(slug);
  if (!product) notFound();

  const user = await getCurrentUser();
  const ent = getEntitlements(user?.subscription);

  const [related, alertRows, trackerUsed] = await Promise.all([
    getRelatedByCategorySlug(slug, product.id, 4),
    user
      ? prisma.priceAlert.findMany({
          where: { userId: user.id, productId: product.id },
          select: { id: true, variantId: true, targetPrice: true, active: true, notifyOnAnyDrop: true },
        })
      : Promise.resolve([]),
    user ? prisma.priceAlert.count({ where: { userId: user.id } }) : Promise.resolve(0),
  ]);

  // Record the view for popularity + analytics (fire and forget; never blocks render).
  trackEvent({
    type: "PRODUCT_VIEW",
    userId: user?.id ?? null,
    entityType: "product",
    entityId: product.slug,
    metadata: { brand: product.brand, category: product.category.slug, isDemo: product.isDemo },
    path: `/products/${product.slug}`,
  }).catch(() => undefined);

  const requestedVariant = typeof sp.variant === "string" ? sp.variant : "";
  const initialVariantId = product.variants.some((v) => v.id === requestedVariant)
    ? requestedVariant
    : (product.variants[0]?.id ?? "");

  const initialAlerts: AlertLite[] = alertRows.map((a) => ({
    id: a.id,
    variantId: a.variantId,
    targetPrice: a.targetPrice,
    active: a.active,
    notifyOnAnyDrop: a.notifyOnAnyDrop,
  }));

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-faint">
        <Link href="/" className="hover:text-ink">
          Home
        </Link>
        <ChevronRight size={13} aria-hidden />
        <Link href="/categories" className="hover:text-ink">
          Categories
        </Link>
        <ChevronRight size={13} aria-hidden />
        <Link href={`/categories/${product.category.slug}`} className="hover:text-ink">
          {product.category.name}
        </Link>
        <ChevronRight size={13} aria-hidden />
        <span className="truncate text-muted">{product.name}</span>
      </nav>

      <ProductDetail
        product={product}
        initialVariantId={initialVariantId}
        initialAlerts={initialAlerts}
        viewer={{
          isLoggedIn: Boolean(user),
          isPlus: ent.isPlus,
          trackerUsed,
          trackerLimit: ent.limits.tracker,
          anyDropAlerts: ent.limits.anyDropAlerts,
        }}
      />

      {related.length > 0 && (
        <section className="mt-10">
          <SectionHeading
            eyebrow="Keep comparing"
            title={`More in ${product.category.name}`}
            description="Other demo products in the same category, ranked by sample discount."
            action={
              <Link href={`/categories/${product.category.slug}`} className="btn btn-secondary btn-sm">
                View category
              </Link>
            }
          />
          <ProductGrid items={related} />
        </section>
      )}
    </div>
  );
}
