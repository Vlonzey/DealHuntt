import { describe, expect, it } from "vitest";
import { csrfFailure } from "../src/lib/api";
import { generateToken, hashPassword, hashToken, safeNextPath, verifyPassword } from "../src/lib/auth";
import { parseSearchParams } from "../src/lib/search";
import { parsePriceInputToCents } from "../src/lib/tracker";
import { discountPercent, formatPrice, sanitizeText } from "../src/lib/format";

function request(method: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost:3000/api/test", { method, headers });
}

describe("csrfFailure (same-origin guard for mutating requests)", () => {
  it("allows same-origin mutations", () => {
    const req = request("POST", { origin: "http://localhost:3000", host: "localhost:3000" });
    expect(csrfFailure(req)).toBeNull();
  });

  it("blocks a foreign Origin", async () => {
    const req = request("POST", { origin: "https://evil.example", host: "localhost:3000" });
    const res = csrfFailure(req);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(403);
    const body = await res!.json();
    expect(body.code).toBe("CSRF_BLOCKED");
  });

  it("blocks malformed Origin headers", () => {
    const req = request("DELETE", { origin: "not a url", host: "localhost:3000" });
    expect(csrfFailure(req)?.status).toBe(403);
  });

  it("allows requests without an Origin header (server-to-server / curl)", () => {
    expect(csrfFailure(request("PATCH", { host: "localhost:3000" }))).toBeNull();
  });

  it("ignores safe methods", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      expect(csrfFailure(request(method, { origin: "https://evil.example", host: "localhost:3000" }))).toBeNull();
    }
  });

  it("uses x-forwarded-host when present (reverse proxy)", () => {
    const ok = request("POST", { origin: "https://dealhunt.example", host: "internal:3000", "x-forwarded-host": "dealhunt.example" });
    expect(csrfFailure(ok)).toBeNull();
    const bad = request("POST", { origin: "https://evil.example", host: "internal:3000", "x-forwarded-host": "dealhunt.example" });
    expect(csrfFailure(bad)?.status).toBe(403);
  });
});

describe("safeNextPath", () => {
  it("keeps internal paths, including query strings", () => {
    expect(safeNextPath("/wishlist")).toBe("/wishlist");
    expect(safeNextPath("/products/foo?variant=abc")).toBe("/products/foo?variant=abc");
  });

  it.each([null, undefined, "", "https://evil.example", "//evil.example", "/\\evil.example", "wishlist"])(
    "rejects %s",
    (value) => {
      expect(safeNextPath(value, "/")).toBe("/");
    }
  );
});

describe("parseSearchParams", () => {
  it("parses filters and converts dollars to cents", () => {
    const filters = parseSearchParams(
      new URLSearchParams(
        "q=headphones&category=technology&brand=Aurel,Stride&retailer=amazon&minPrice=50&maxPrice=120.5&minDiscount=15&availability=in_stock&minRating=4.2&sort=price_asc&page=2&perPage=24"
      )
    );
    expect(filters).toEqual({
      q: "headphones",
      category: "technology",
      brands: ["Aurel", "Stride"],
      retailers: ["amazon"],
      minPrice: 5000,
      maxPrice: 12050,
      minDiscount: 15,
      availability: "in_stock",
      minRating: 4.2,
      sort: "price_asc",
      page: 2,
      perPage: 24,
    });
  });

  it("falls back to safe defaults for invalid values", () => {
    const filters = parseSearchParams(new URLSearchParams("sort=made_up&page=-4&perPage=9999&minPrice=abc&minDiscount=banana&availability=maybe"));
    expect(filters.sort).toBe("relevance");
    expect(filters.page).toBe(1);
    expect(filters.perPage).toBe(48);
    expect(filters.minPrice).toBeNull();
    expect(filters.minDiscount).toBeNull();
    expect(filters.availability).toBe("");
  });

  it("caps comma lists and discount/rating ranges", () => {
    const brands = Array.from({ length: 30 }, (_, i) => `Brand${i}`).join(",");
    const filters = parseSearchParams(new URLSearchParams(`brand=${brands}&minDiscount=250&minRating=9`));
    expect(filters.brands).toHaveLength(24);
    expect(filters.minDiscount).toBe(99);
    expect(filters.minRating).toBe(5);
  });

  it("accepts Next.js page searchParams objects", () => {
    const filters = parseSearchParams({ q: "shoes", brand: "Aurel,Stride", sort: "discount", page: "3" });
    expect(filters.q).toBe("shoes");
    expect(filters.brands).toEqual(["Aurel", "Stride"]);
    expect(filters.sort).toBe("discount");
    expect(filters.page).toBe(3);
  });
});

describe("password and token helpers", () => {
  it("hashes and verifies passwords with bcrypt", async () => {
    const hash = await hashPassword("Correct-Horse-42");
    expect(hash).not.toContain("Correct-Horse-42");
    expect(hash.startsWith("$2")).toBe(true);
    expect(await verifyPassword("Correct-Horse-42", hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
    expect(await verifyPassword("Correct-Horse-42", "not-a-hash")).toBe(false);
  });

  it("generates opaque tokens and stores them only as SHA-256 hashes", () => {
    const token = generateToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(generateToken()).not.toBe(token);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toContain(token);
  });
});

describe("formatting and input helpers", () => {
  it("computes discount percentages only from a valid original price", () => {
    expect(discountPercent(7500, 10000)).toBe(25);
    expect(discountPercent(10000, 10000)).toBeNull();
    expect(discountPercent(12000, 10000)).toBeNull();
    expect(discountPercent(5000, null)).toBeNull();
    expect(discountPercent(5000, 0)).toBeNull();
  });

  it("formats integer cents as USD", () => {
    expect(formatPrice(1500)).toBe("$15.00");
    expect(formatPrice(123456)).toBe("$1,234.56");
    expect(formatPrice(null)).toBe("—");
  });

  it("parses user price input into cents", () => {
    expect(parsePriceInputToCents(79.99)).toBe(7999);
    expect(parsePriceInputToCents("$1,299.50")).toBe(129950);
    expect(parsePriceInputToCents("0")).toBeNull();
    expect(parsePriceInputToCents(-5)).toBeNull();
    expect(parsePriceInputToCents("abc")).toBeNull();
    expect(parsePriceInputToCents(null)).toBeNull();
  });

  it("sanitises and truncates text", () => {
    expect(sanitizeText("  hello   world  ", 20)).toBe("hello world");
    expect(sanitizeText("abcdefghij", 4)).toBe("abcd");
  });
});
