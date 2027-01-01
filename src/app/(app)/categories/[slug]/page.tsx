import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, SlidersHorizontal } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { parseSearchParams, runProductSearch } from "@/lib/search";
import { SORT_OPTIONS, type SortOption } from "@/lib/constants";
import { cn, pluralize } from "@/lib/format";
import { ProductGrid } from "@/components/product-card";
import { CategoryIcon } from "@/components/category-icon";
import { EmptyState } from "@/components/empty-state";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const category = await prisma.category.findUnique({ where: { slug }, select: { name: true, description: true } });
  if (!category) return { title: "Category not found" };
  return { title: category.name, description: category.description };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const category = await prisma.category.findUnique({ where: { slug } });
  if (!category) notFound();

  const rawSort = typeof sp.sort === "string" ? sp.sort : "discount";
  const sort: SortOption = SORT_OPTIONS.some((o) => o.value === rawSort) ? (rawSort as SortOption) : "discount";
  const base = parseSearchParams({ category: slug, sort, perPage: "24" });
  const result = await runProductSearch(base);

  return (
    <div className="space-y-6">
      <Link href="/categories" className="inline-flex items-center gap-1.5 text-xs font-bold text-muted transition hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> All categories
      </Link>

      <section className="card relative overflow-hidden">
        <div className="absolute inset-0">
          {category.imageUrl && (
            <Image src={category.imageUrl} alt="" fill sizes="100vw" className="object-cover opacity-25" priority />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[var(--panel)] via-[var(--panel)]/85 to-[var(--panel)]/40" />
        </div>
        <div className="relative flex flex-col gap-5 p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10"
              style={{ backgroundColor: `color-mix(in srgb, ${category.color} 18%, transparent)`, color: category.color }}
            >
              <CategoryIcon name={category.icon} size={22} />
            </span>
            <h1 className="display-lg mt-4 text-3xl text-ink sm:text-4xl">{category.name}</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">{category.description}</p>
            <p className="mt-3 text-xs font-bold text-faint">
              {pluralize(result.total, "product")} in this category · Demo catalog with sample prices
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href={`/discover?category=${category.slug}`} className="btn btn-primary">
              <SlidersHorizontal size={15} aria-hidden /> Refine in Discover
            </Link>
            <Link href="/deal-prompt" className="btn btn-secondary">
              Ask Deal Prompt
            </Link>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-faint">Sort:</span>
        {SORT_OPTIONS.map((o) => (
          <Link
            key={o.value}
            href={`/categories/${category.slug}?sort=${o.value}`}
            className={cn("chip", sort === o.value && "chip-accent")}
            scroll={false}
          >
            {o.label}
          </Link>
        ))}
      </div>

      {result.items.length === 0 ? (
        <EmptyState
          kind="search"
          title="Nothing here yet"
          description="This category doesn't have any active products with offers right now. Browse the full catalog instead."
          action={
            <Link href="/discover" className="btn btn-primary">
              Browse all products <ArrowRight size={15} aria-hidden />
            </Link>
          }
        />
      ) : (
        <ProductGrid items={result.items} priorityCount={4} />
      )}
    </div>
  );
}
