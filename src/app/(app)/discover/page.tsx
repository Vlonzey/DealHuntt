import type { Metadata } from "next";
import { parseSearchParams, runProductSearch } from "@/lib/search";
import { DiscoverView } from "@/components/discover/discover-view";

export const metadata: Metadata = {
  title: "Discover",
  description: "Search and filter demo products by category, brand, retailer, price and discount.",
};

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const filters = parseSearchParams(sp);
  const result = await runProductSearch(filters);
  return <DiscoverView result={result} />;
}
