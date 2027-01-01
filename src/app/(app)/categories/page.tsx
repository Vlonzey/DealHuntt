import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, LayoutGrid } from "lucide-react";
import { getCategoriesOverview } from "@/lib/home";
import { CategoryIcon } from "@/components/category-icon";
import { pluralize } from "@/lib/format";

export const metadata: Metadata = {
  title: "Categories",
  description: "Browse every category in the DEAL HUNT demo catalog.",
};

export default async function CategoriesPage() {
  const categories = await getCategoriesOverview();

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">
          <LayoutGrid size={13} aria-hidden /> Categories
        </p>
        <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Browse every category</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          {categories.length} categories, {pluralize(categories.reduce((a, c) => a + c.productCount, 0), "product")} and{" "}
          {pluralize(categories.reduce((a, c) => a + c.offerCount, 0), "offer")} in the demo catalog. Pick a category to compare
          sample prices side by side.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {categories.map((c) => (
          <Link key={c.slug} href={`/categories/${c.slug}`} className="card card-hover group overflow-hidden">
            <div className="relative aspect-[16/8] overflow-hidden bg-panel-2">
              {c.imageUrl && (
                <Image
                  src={c.imageUrl}
                  alt={`${c.name} category`}
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
                  className="object-cover opacity-80 transition duration-500 group-hover:scale-[1.04] group-hover:opacity-100"
                />
              )}
              <span className="absolute inset-0 bg-gradient-to-t from-[var(--panel)] via-[var(--panel)]/30 to-transparent" />
              <span
                className="absolute left-4 top-4 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-black/45 backdrop-blur-md"
                style={{ color: c.color }}
              >
                <CategoryIcon name={c.icon} size={21} />
              </span>
              {c.bestDiscount != null && c.bestDiscount > 0 && (
                <span className="badge-discount absolute right-4 top-4">Up to −{c.bestDiscount}% sample</span>
              )}
            </div>
            <div className="p-4 pt-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight text-ink">{c.name}</h2>
                <ArrowRight size={16} className="text-faint transition group-hover:translate-x-1 group-hover:text-accent-text" aria-hidden />
              </div>
              <p className="mt-1 text-sm leading-relaxed text-muted">{c.description}</p>
              <p className="mt-3 text-xs font-bold text-faint">
                {pluralize(c.productCount, "product")} · {pluralize(c.offerCount, "offer")} · {c.tagline}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
