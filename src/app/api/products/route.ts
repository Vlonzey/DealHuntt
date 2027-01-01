import { prisma } from "@/lib/prisma";
import { apiError, apiOk } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { parseSearchParams, runProductSearch, searchFiltersToParams } from "@/lib/search";
import { checkRateLimit, clientKey } from "@/lib/rate-limit";
import { trackEvent } from "@/lib/analytics";
import { logError } from "@/lib/errors";

export async function GET(req: Request) {
  const limit = checkRateLimit(`search:${clientKey(req)}`, 90, 60_000);
  if (!limit.allowed) return apiError("You're searching quickly. Please wait a moment and try again.", 429, "RATE_LIMITED");

  const url = new URL(req.url);
  const filters = parseSearchParams(url.searchParams);
  try {
    const result = await runProductSearch(filters);
    const shouldRecord = url.searchParams.get("record") === "1" && (filters.q.trim().length > 0 || url.searchParams.has("category"));
    if (shouldRecord) {
      const user = await getCurrentUser();
      if (user && user.preferences && user.preferences.saveSearchHistory === false) {
        // User opted out of search history.
      } else if (filters.q.trim().length > 0) {
        const query = filters.q.trim().slice(0, 140);
        const savedFilters: Record<string, string> = {};
        const p = searchFiltersToParams({ ...filters, q: "", page: 1 });
        p.forEach((v, k) => {
          savedFilters[k] = v;
        });
        await prisma.searchHistory
          .create({
            data: {
              userId: user?.id ?? null,
              query,
              filters: JSON.stringify(savedFilters),
              resultCount: result.total,
            },
          })
          .catch(() => undefined);
        await trackEvent({
          type: "SEARCH",
          userId: user?.id ?? null,
          entityType: "query",
          entityId: query,
          metadata: { resultCount: result.total, filters: savedFilters },
          path: "/discover",
        });
      }
    }
    return apiOk(
      {
        items: result.items,
        total: result.total,
        page: result.page,
        perPage: result.perPage,
        totalPages: result.totalPages,
        facets: result.facets,
        effectiveFilters: {
          q: result.effectiveFilters.q,
          minPrice: result.effectiveFilters.minPrice,
          maxPrice: result.effectiveFilters.maxPrice,
          minDiscount: result.effectiveFilters.minDiscount,
        },
      },
      200,
      { "Cache-Control": "no-store" }
    );
  } catch (err) {
    await logError({ message: "Product search failed", context: String(err), path: "/api/products" });
    return apiError("Search is unavailable right now. Please try again.", 500, "SEARCH_FAILED");
  }
}
