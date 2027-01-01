/** Shared normalisation + denormalised search-text indexing for products. */

export function normalizeSearchText(value: string): string {
  return ` ${value
    .toLowerCase()
    .replace(/[\u2019']/g, "")
    .replace(/t[\s-]?shirts?/g, "tshirt")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

export function stripHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function truncateText(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export function buildProductSearchText(product: {
  name: string;
  brand: string;
  model?: string | null;
  description: string;
  material?: string | null;
  features: string[];
  specs: Record<string, string>;
  category?: { name: string; slug: string; parentName?: string | null } | null;
  variants?: { name: string; color?: string | null; size?: string | null; sku?: string }[];
  offers?: { retailer?: { name: string } | null; condition?: string | null }[];
  extraTerms?: string[];
}): string {
  const parts = [
    product.name,
    product.brand,
    product.model ?? "",
    product.category?.name ?? "",
    product.category?.slug ?? "",
    product.category?.parentName ?? "",
    product.description,
    product.material ?? "",
    ...product.features,
    ...Object.entries(product.specs).flatMap(([k, v]) => [k, v]),
    ...(product.variants ?? []).flatMap((v) => [v.name, v.color ?? "", v.size ?? "", v.sku ?? ""]),
    ...(product.offers ?? []).flatMap((o) => [o.retailer?.name ?? "", o.condition ?? ""]),
    ...(product.extraTerms ?? []),
  ];
  return normalizeSearchText(parts.join(" ")).trim();
}
