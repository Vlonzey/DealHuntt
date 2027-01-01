import { describe, expect, it } from "vitest";
import {
  mergePromptFilters,
  parseDealPrompt,
  promptFiltersToSearchParams,
  type ParserContext,
  type PromptFilters,
} from "../src/lib/deal-prompt-parser";

const ctx: ParserContext = {
  brands: ["Aurel", "Stride", "Nike", "New Balance"],
  categories: [
    { slug: "technology", name: "Technology" },
    { slug: "footwear", name: "Footwear" },
    { slug: "accessories", name: "Accessories" },
    { slug: "fashion", name: "Fashion" },
    { slug: "gaming", name: "Gaming" },
    { slug: "sports", name: "Sports" },
    { slug: "home", name: "Home" },
    { slug: "essentials", name: "Essentials" },
  ],
  retailers: [
    { slug: "amazon", name: "Amazon" },
    { slug: "walmart", name: "Walmart" },
    { slug: "target", name: "Target" },
    { slug: "nike", name: "Nike" },
    { slug: "bestbuy", name: "Best Buy" },
  ],
};

describe("parseDealPrompt — price constraints", () => {
  it("extracts a budget, category, feature and keywords", () => {
    const { filters, understood } = parseDealPrompt("wireless headphones under $100", ctx);
    expect(filters.maxPrice).toBe(10000);
    expect(filters.minPrice).toBeUndefined();
    expect(filters.category).toBe("technology");
    expect(filters.features).toEqual(expect.arrayContaining(["wireless"]));
    expect(filters.query).toContain("headphones");
    expect(filters.query).not.toContain("under");
    expect(filters.query).not.toContain("100");
    expect(understood).toContain("Budget up to $100.00");
  });

  it("extracts a between range", () => {
    const { filters, understood } = parseDealPrompt("running shoes between $50 and $120", ctx);
    expect(filters.minPrice).toBe(5000);
    expect(filters.maxPrice).toBe(12000);
    expect(filters.category).toBe("footwear");
    expect(understood).toContain("Price between $50.00 and $120.00");
  });

  it("extracts a dash range", () => {
    const { filters } = parseDealPrompt("backpack $30-$60", ctx);
    expect(filters.minPrice).toBe(3000);
    expect(filters.maxPrice).toBe(6000);
    expect(filters.category).toBe("accessories");
    expect(filters.query).toContain("backpack");
  });

  it("extracts minimum prices and decimals", () => {
    const { filters } = parseDealPrompt("headphones over $199.99", ctx);
    expect(filters.minPrice).toBe(19999);
    expect(filters.maxPrice).toBeUndefined();
  });

  it("does not treat a percentage as a price", () => {
    const { filters } = parseDealPrompt("30% off running shoes", ctx);
    expect(filters.minDiscount).toBe(30);
    expect(filters.minPrice).toBeUndefined();
    expect(filters.maxPrice).toBeUndefined();
  });
});

describe("parseDealPrompt — discounts", () => {
  it("understands explicit percentages", () => {
    const { filters, understood } = parseDealPrompt("20% off wireless headphones", ctx);
    expect(filters.minDiscount).toBe(20);
    expect(understood).toContain("At least 20% off");
    expect(filters.query).toBe("wireless headphones");
  });

  it("turns 'on sale' into a verified-discount requirement", () => {
    const { filters } = parseDealPrompt("running shoes on sale", ctx);
    expect(filters.minDiscount).toBe(1);
    expect(filters.query).toBe("running shoes");
  });
});

describe("parseDealPrompt — brands, retailers and categories", () => {
  it("detects a known brand", () => {
    const { filters } = parseDealPrompt("nike running shoes", ctx);
    expect(filters.brands).toEqual(["Nike"]);
    expect(filters.category).toBe("footwear");
    expect(filters.query).toBe("running shoes");
  });

  it("treats a brand retailer mentioned with 'at' as the retailer, not the brand", () => {
    const { filters } = parseDealPrompt("running shoes at Nike", ctx);
    expect(filters.brands).toBeUndefined();
    expect(filters.retailers).toEqual(["nike"]);
    expect(filters.category).toBe("footwear");
  });

  it("detects a regular retailer", () => {
    const { filters } = parseDealPrompt("wireless headphones from Amazon", ctx);
    expect(filters.retailers).toEqual(["amazon"]);
    expect(filters.query).toBe("wireless headphones");
  });

  it("detects Target the retailer", () => {
    const { filters } = parseDealPrompt("backpack at Target", ctx);
    expect(filters.retailers).toEqual(["target"]);
  });

  it("does not mistake 'target price' for the Target retailer", () => {
    const { filters } = parseDealPrompt("headphones target price under $100", ctx);
    expect(filters.retailers).toBeUndefined();
    expect(filters.maxPrice).toBe(10000);
    expect(filters.query).toContain("headphones");
  });

  it("infers a category from the product noun", () => {
    expect(parseDealPrompt("wireless headphones", ctx).filters.category).toBe("technology");
    expect(parseDealPrompt("running shoes", ctx).filters.category).toBe("footwear");
    expect(parseDealPrompt("leather backpack", ctx).filters.category).toBe("accessories");
    expect(parseDealPrompt("basketball shoes", ctx).filters.category).toBe("sports");
    expect(parseDealPrompt("144hz monitor", ctx).filters.category).toBe("gaming");
  });
});

describe("parseDealPrompt — attributes", () => {
  it("prefers the most specific color", () => {
    const { filters, understood } = parseDealPrompt("matte black running shoes", ctx);
    expect(filters.color).toBe("matte black");
    expect(filters.colors).toEqual(["matte black"]);
    expect(understood).toContain("Color: matte black");
  });

  it("extracts material and size", () => {
    const { filters, understood } = parseDealPrompt("cotton t-shirt size l", ctx);
    expect(filters.material).toBe("cotton");
    expect(filters.size).toBe("l");
    expect(filters.category).toBe("fashion");
    expect(understood).toContain("Size: L");
  });

  it("extracts specs like 4K and 144Hz", () => {
    const { filters } = parseDealPrompt("4k monitor 144hz", ctx);
    expect(filters.specs).toEqual(expect.arrayContaining(["4K", "144Hz"]));
  });

  it("extracts in-stock and rating requirements", () => {
    const { filters, understood } = parseDealPrompt("wireless headphones in stock rated 4.5 stars", ctx);
    expect(filters.availability).toBe("in_stock");
    expect(filters.minRating).toBe(4.5);
    expect(understood).toContain("In stock only");
    expect(understood).toContain("Rated 4.5+ stars");
    expect(filters.query).toBe("wireless headphones");
  });

  it("maps 'highly rated' to 4.5+ stars", () => {
    expect(parseDealPrompt("highly rated running shoes", ctx).filters.minRating).toBe(4.5);
  });
});

describe("parseDealPrompt — sorting", () => {
  it.each([
    ["running shoes lowest price", "price_asc"],
    ["running shoes cheapest first", "price_asc"],
    ["cheap running shoes", "price_asc"],
    ["headphones biggest discount", "discount"],
    ["headphones sort by discount", "discount"],
    ["sort by highest rated headphones", "rating"],
    ["newest headphones", "newest"],
    ["most relevant headphones", "relevance"],
  ] as const)("%s → %s", (text, sort) => {
    const { filters } = parseDealPrompt(text, ctx);
    expect(filters.sort).toBe(sort);
    expect(filters.query.split(" ")).not.toContain("sort");
  });

  it("does not turn a 'biggest discount' sort request into a minimum-discount filter", () => {
    expect(parseDealPrompt("headphones biggest discount", ctx).filters.minDiscount).toBeUndefined();
    expect(parseDealPrompt("headphones sort by discount", ctx).filters.minDiscount).toBeUndefined();
    expect(parseDealPrompt("headphones sort by discount", ctx).filters.query).toBe("headphones");
  });

  it("still keeps an explicit percentage alongside a discount sort", () => {
    const { filters } = parseDealPrompt("30% off headphones sorted by discount", ctx);
    expect(filters.minDiscount).toBe(30);
    expect(filters.sort).toBe("discount");
    expect(filters.query).toBe("headphones");
  });
});

describe("parseDealPrompt — empty and filler input", () => {
  it("returns an empty query for filler-only prompts", () => {
    const { filters, understood } = parseDealPrompt("show me something", ctx);
    expect(filters.query).toBe("");
    expect(filters.maxPrice).toBeUndefined();
    expect(understood).toEqual([]);
  });
});

describe("mergePromptFilters", () => {
  const previous: PromptFilters = {
    query: "wireless headphones",
    category: "technology",
    maxPrice: 13000,
    features: ["wireless"],
    sort: "relevance",
  };

  it("refines the budget but keeps previous constraints", () => {
    const incoming = parseDealPrompt("under $115", ctx).filters;
    const merged = mergePromptFilters(previous, incoming, "under $115");
    expect(merged.maxPrice).toBe(11500);
    expect(merged.query).toBe("wireless headphones");
    expect(merged.category).toBe("technology");
    expect(merged.features).toEqual(["wireless"]);
  });

  it("changes only the sort when the follow-up is a sort command", () => {
    const incoming = parseDealPrompt("sort by price", ctx).filters;
    const merged = mergePromptFilters(previous, incoming, "sort by price");
    expect(merged.sort).toBe("price_asc");
    expect(merged.query).toBe("wireless headphones");
    expect(merged.maxPrice).toBe(13000);
  });

  it("replaces brands for 'only <brand>' but keeps the query", () => {
    const incoming = parseDealPrompt("only nike", ctx).filters;
    expect(incoming.brands).toEqual(["Nike"]);
    const merged = mergePromptFilters(previous, incoming, "only nike");
    expect(merged.brands).toEqual(["Nike"]);
    expect(merged.query).toBe("wireless headphones");
    expect(merged.maxPrice).toBe(13000);
  });

  it("appends short keyword refinements and unions features", () => {
    const incoming = parseDealPrompt("with bluetooth", ctx).filters;
    const merged = mergePromptFilters(previous, incoming, "with bluetooth");
    expect(merged.query).toBe("wireless headphones bluetooth");
    expect(merged.features).toEqual(expect.arrayContaining(["wireless", "bluetooth"]));
  });

  it("starts a fresh search when the user describes a different product", () => {
    const incoming = parseDealPrompt("running shoes", ctx).filters;
    const merged = mergePromptFilters(previous, incoming, "running shoes");
    expect(merged.query).toBe("running shoes");
    expect(merged.category).toBe("footwear");
    expect(merged.maxPrice).toBeUndefined();
    expect(merged.brands).toBeUndefined();
  });
});

describe("promptFiltersToSearchParams", () => {
  it("serialises filters to discover URL params", () => {
    const params = promptFiltersToSearchParams({
      query: "wireless headphones",
      category: "technology",
      brands: ["Aurel", "Stride"],
      retailers: ["amazon"],
      minPrice: 5000,
      maxPrice: 11500,
      minDiscount: 20,
      availability: "in_stock",
      minRating: 4,
      sort: "price_asc",
    });
    expect(params.get("q")).toBe("wireless headphones");
    expect(params.get("category")).toBe("technology");
    expect(params.get("brand")).toBe("Aurel,Stride");
    expect(params.get("retailer")).toBe("amazon");
    expect(params.get("minPrice")).toBe("50");
    expect(params.get("maxPrice")).toBe("115");
    expect(params.get("minDiscount")).toBe("20");
    expect(params.get("availability")).toBe("in_stock");
    expect(params.get("minRating")).toBe("4");
    expect(params.get("sort")).toBe("price_asc");
  });

  it("omits empty fields", () => {
    const params = promptFiltersToSearchParams({ query: "", sort: "relevance" });
    expect([...params.keys()]).toEqual(["sort"]);
  });
});
