import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import {
  buildSearchableText,
  parseSearchParams,
  queryTokens,
  runProductSearch,
  safeParseArray,
  safeParseRecord,
} from "../src/lib/search";
import { createCatalog, resetDb, type CatalogFixture } from "./helpers/fixtures";

let fx: CatalogFixture;

beforeEach(async () => {
  await resetDb();
  fx = await createCatalog();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function search(query: string | Record<string, string> = {}) {
  const params = new URLSearchParams();
  if (typeof query === "string") {
    for (const [k, v] of new URLSearchParams(query)) params.set(k, v);
  } else {
    for (const [k, v] of Object.entries(query)) params.set(k, v);
  }
  return runProductSearch(parseSearchParams(params));
}

const slugs = (result: { items: { slug: string }[] }) => result.items.map((i) => i.slug);

function assertBestOffer<T extends { bestOffer: unknown }>(
  item: T
): asserts item is T & { bestOffer: NonNullable<T["bestOffer"]> } {
  if (item.bestOffer == null) throw new Error("Expected a best offer");
}

describe("runProductSearch — catalog listing", () => {
  it("lists only active products and boosts the featured deal first by default", async () => {
    const res = await search();
    expect(res.total).toBe(4);
    expect(slugs(res)).toEqual([
      "trailhead-daypack-20l",
      "aurel-quiet-wireless-headphones",
      "stride-daily-runner",
      "vault-court-sneaker",
    ]);
    expect(slugs(res)).not.toContain("retired-demo-product");
    expect(res.facets.brands).toEqual(["Aurel", "Stride", "Trailhead", "Vault"]);
    expect(res.facets.brands).not.toContain("Retired");
    expect(res.facets.retailers.map((r) => r.slug).sort()).toEqual(["amazon", "walmart"]);
  });

  it("serialises product cards with demo labelling and lowest offer across variants", async () => {
    const res = await search();
    const headphones = res.items.find((i) => i.slug === "aurel-quiet-wireless-headphones")!;
    expect(headphones.isDemo).toBe(true);
    assertBestOffer(headphones);
    expect(headphones.bestOffer.isDemo).toBe(true);
    expect(headphones.bestOffer.retailer.name).toBe("Amazon");
    expect(headphones.bestOffer.price).toBe(11000); // Arctic White at Amazon
    expect(headphones.bestOffer.discountPercent).toBe(27);
    expect(headphones.lowestPrice).toBe(11000);
    expect(headphones.highestPrice).toBe(12500);
    expect(headphones.offerCount).toBe(3);
    expect(headphones.variantCount).toBe(2);
    expect(headphones.maxDiscountPercent).toBe(27);

    const backpack = res.items.find((i) => i.slug === "trailhead-daypack-20l")!;
    assertBestOffer(backpack);
    expect(backpack.isFeatured).toBe(true);
    expect(backpack.bestOffer.price).toBe(4500);
    expect(backpack.bestOffer.discountPercent).toBeNull(); // no verified original price

    expect(res.items.every((i) => i.isDemo)).toBe(true);
  });

  it("falls back to out-of-stock offers when nothing is in stock", async () => {
    const res = await search();
    const oos = res.items.find((i) => i.slug === "vault-court-sneaker")!;
    assertBestOffer(oos);
    expect(oos.bestOffer.availability).toBe("OUT_OF_STOCK");
    expect(oos.lowestPrice).toBe(9900);
  });
});

describe("runProductSearch — keyword matching", () => {
  it("matches product names", async () => {
    expect(slugs(await search({ q: "headphones" }))).toEqual(["aurel-quiet-wireless-headphones"]);
    expect(slugs(await search({ q: "wireless headphones" }))).toEqual(["aurel-quiet-wireless-headphones"]);
    expect(slugs(await search({ q: "daypack" }))).toEqual(["trailhead-daypack-20l"]);
  });

  it("uses synonyms and category names (running shoes → runner)", async () => {
    expect(slugs(await search({ q: "running shoes" }))).toEqual(["stride-daily-runner"]);
    expect(slugs(await search({ q: "backpacks" }))).toEqual(["trailhead-daypack-20l"]);
  });

  it("requires every keyword token to match", async () => {
    const res = await search({ q: "wireless backpack" });
    expect(res.total).toBe(0);
  });

  it("returns an honest empty result with facets intact", async () => {
    const res = await search({ q: "zzzz-not-a-real-product" });
    expect(res.total).toBe(0);
    expect(res.items).toEqual([]);
    expect(res.totalPages).toBe(1);
    expect(res.page).toBe(1);
    expect(res.facets.categories.length).toBe(3);
    expect(res.facets.retailers.length).toBe(2);
  });

  it("extracts query tokens without stop words", () => {
    expect(queryTokens("Find me the best wireless headphones!")).toEqual(["wireless", "headphones"]);
    expect(queryTokens("the best deals on sale")).toEqual([]);
    // Raw tokenisation keeps numbers; the natural-language step in runProductSearch
    // strips price phrases and turns them into structured filters (tested below).
    expect(queryTokens("under $50")).toEqual(["50"]);
  });

  it("builds searchable text and parses stored JSON safely", () => {
    const text = buildSearchableText({
      name: "Quiet Headphones",
      brand: "Aurel",
      description: "Over-ear",
      features: ["Wireless"],
      specs: { Battery: "30 hours" },
      category: { name: "Technology", slug: "technology" },
    });
    expect(text).toContain("quiet headphones");
    expect(text).toContain("wireless");
    expect(text).toContain("30 hours");
    expect(safeParseArray('["a","b"]')).toEqual(["a", "b"]);
    expect(safeParseArray("not json")).toEqual([]);
    expect(safeParseRecord('{"a":"b"}')).toEqual({ a: "b" });
    expect(safeParseRecord(null)).toEqual({});
  });
});

describe("runProductSearch — sorting", () => {
  it("sorts by lowest price", async () => {
    const res = await search({ sort: "price_asc" });
    expect(slugs(res)).toEqual([
      "trailhead-daypack-20l",
      "stride-daily-runner",
      "vault-court-sneaker",
      "aurel-quiet-wireless-headphones",
    ]);
    const prices = res.items.map((i) => {
      assertBestOffer(i);
      return i.bestOffer.price;
    });
    expect(prices).toEqual([4500, 7000, 9900, 11000]);
  });

  it("sorts by biggest verified discount", async () => {
    const res = await search({ sort: "discount" });
    expect(slugs(res)).toEqual([
      "aurel-quiet-wireless-headphones",
      "stride-daily-runner",
      "vault-court-sneaker",
      "trailhead-daypack-20l",
    ]);
    expect(
      res.items.map((i) => {
        assertBestOffer(i);
        return i.bestOffer.discountPercent;
      })
    ).toEqual([27, 22, 18, null]);
  });

  it("sorts by rating", async () => {
    expect(slugs(await search({ sort: "rating" }))).toEqual([
      "trailhead-daypack-20l",
      "aurel-quiet-wireless-headphones",
      "stride-daily-runner",
      "vault-court-sneaker",
    ]);
  });

  it("sorts by newest", async () => {
    expect(slugs(await search({ sort: "newest" }))).toEqual([
      "vault-court-sneaker",
      "stride-daily-runner",
      "aurel-quiet-wireless-headphones",
      "trailhead-daypack-20l",
    ]);
  });
});

describe("runProductSearch — filters", () => {
  it("filters by category", async () => {
    const res = await search({ category: "footwear" });
    expect(slugs(res).sort()).toEqual(["stride-daily-runner", "vault-court-sneaker"]);
    expect((await search({ category: "does-not-exist" })).total).toBe(0);
  });

  it("filters by brand case-insensitively", async () => {
    expect(slugs(await search({ brand: "stride" }))).toEqual(["stride-daily-runner"]);
    expect(slugs(await search({ brand: "Aurel,Stride" })).sort()).toEqual([
      "aurel-quiet-wireless-headphones",
      "stride-daily-runner",
    ]);
    expect((await search({ brand: "Nobody" })).total).toBe(0);
  });

  it("filters by price range using the best offer price (dollars in URL → cents)", async () => {
    const mid = await search({ minPrice: "50", maxPrice: "100" });
    expect(slugs(mid).sort()).toEqual(["stride-daily-runner", "vault-court-sneaker"]);
    expect(mid.effectiveFilters.minPrice).toBe(5000);
    expect(mid.effectiveFilters.maxPrice).toBe(10000);

    expect(slugs(await search({ minPrice: "100" })).sort()).toEqual(["aurel-quiet-wireless-headphones"]);
    expect(slugs(await search({ maxPrice: "50" }))).toEqual(["trailhead-daypack-20l"]);
  });

  it("swaps reversed price bounds instead of returning nothing", async () => {
    const res = await search({ minPrice: "100", maxPrice: "50" });
    expect(res.effectiveFilters.minPrice).toBe(5000);
    expect(res.effectiveFilters.maxPrice).toBe(10000);
    expect(slugs(res).sort()).toEqual(["stride-daily-runner", "vault-court-sneaker"]);
  });

  it("filters by minimum discount", async () => {
    const any = await search({ minDiscount: "1" });
    expect(slugs(any).sort()).toEqual([
      "aurel-quiet-wireless-headphones",
      "stride-daily-runner",
      "vault-court-sneaker",
    ]);
    const twenty = await search({ minDiscount: "20" });
    expect(slugs(twenty).sort()).toEqual(["aurel-quiet-wireless-headphones", "stride-daily-runner"]);
    expect((await search({ minDiscount: "60" })).total).toBe(0);
  });

  it("filters in-stock only", async () => {
    const res = await search({ availability: "in_stock" });
    expect(res.total).toBe(3);
    expect(slugs(res)).not.toContain("vault-court-sneaker");

    const inStockFootwear = await search({ availability: "in_stock", category: "footwear" });
    expect(slugs(inStockFootwear)).toEqual(["stride-daily-runner"]);
  });

  it("filters by retailer and re-computes the best offer from that retailer only", async () => {
    const res = await search({ retailer: "walmart" });
    expect(slugs(res).sort()).toEqual(["aurel-quiet-wireless-headphones", "stride-daily-runner"]);
    const headphones = res.items.find((i) => i.slug === "aurel-quiet-wireless-headphones")!;
    assertBestOffer(headphones);
    expect(headphones.bestOffer.retailer.slug).toBe("walmart");
    expect(headphones.bestOffer.price).toBe(12500);
    expect(headphones.lowestPrice).toBe(12500);
    expect(headphones.offerCount).toBe(1);
    expect(headphones.maxDiscountPercent).toBe(17);

    const shoes = res.items.find((i) => i.slug === "stride-daily-runner")!;
    assertBestOffer(shoes);
    expect(shoes.bestOffer.retailer.slug).toBe("walmart");
    expect(shoes.bestOffer.price).toBe(7000);
    expect(shoes.offerCount).toBe(1);
  });

  it("filters by minimum rating", async () => {
    const res = await search({ minRating: "4.5" });
    expect(slugs(res)).toEqual(["trailhead-daypack-20l", "aurel-quiet-wireless-headphones"]);
  });

  it("combines keyword, category, price and stock filters", async () => {
    const res = await search({ q: "shoes", category: "footwear", maxPrice: "80", availability: "in_stock" });
    expect(slugs(res)).toEqual(["stride-daily-runner"]);
  });
});

describe("runProductSearch — natural-language queries", () => {
  it("turns 'headphones under $115' into real price and category filters", async () => {
    const res = await search({ q: "headphones under $115" });
    expect(res.effectiveFilters.q).toBe("headphones");
    expect(res.effectiveFilters.maxPrice).toBe(11500);
    expect(res.effectiveFilters.category).toBe("technology");
    expect(slugs(res)).toEqual(["aurel-quiet-wireless-headphones"]);
  });

  it("returns zero results (not fabricated ones) when the budget is too low", async () => {
    const res = await search({ q: "wireless headphones under $100" });
    expect(res.total).toBe(0);
    expect(res.items).toEqual([]);
    expect(res.effectiveFilters.maxPrice).toBe(10000);
  });

  it("respects an explicit URL maxPrice over the one inside the query", async () => {
    const res = await search({ q: "headphones under $115", maxPrice: "100" });
    expect(res.effectiveFilters.maxPrice).toBe(10000);
    expect(res.total).toBe(0);
  });

  it("handles a query that only contains a constraint", async () => {
    const res = await search({ q: "under $60" });
    expect(res.effectiveFilters.q).toBe("");
    expect(slugs(res)).toEqual(["trailhead-daypack-20l"]);
  });
});

describe("runProductSearch — pagination", () => {
  it("paginates and clamps out-of-range pages", async () => {
    const page1 = await search({ perPage: "2", page: "1" });
    expect(page1.total).toBe(4);
    expect(page1.totalPages).toBe(2);
    expect(page1.items).toHaveLength(2);

    const page2 = await search({ perPage: "2", page: "2" });
    expect(page2.items).toHaveLength(2);
    expect(slugs(page2)).not.toEqual(slugs(page1));

    const clamped = await search({ perPage: "2", page: "99" });
    expect(clamped.page).toBe(2);
    expect(slugs(clamped)).toEqual(slugs(page2));
  });

  it("caps perPage at 48", async () => {
    const res = await search({ perPage: "500" });
    expect(res.perPage).toBe(48);
  });

  it("keeps the catalog fixture consistent (demo offers)", async () => {
    const offers = await prisma.offer.count();
    expect(offers).toBe(8);
    expect(await prisma.offer.count({ where: { isDemo: true } })).toBe(offers);
    expect(fx.headphones.product.isDemo).toBe(true);
  });
});
