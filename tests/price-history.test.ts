import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { getPriceHistory, HistoryError } from "../src/lib/catalog";
import { createCatalog, createExtraProduct, resetDb, type CatalogFixture } from "./helpers/fixtures";

let fx: CatalogFixture;

beforeEach(async () => {
  await resetDb();
  fx = await createCatalog();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function expectHistoryError(promise: Promise<unknown>, code: string): Promise<HistoryError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(HistoryError);
    const historyError = err as HistoryError;
    expect(historyError.code).toBe(code);
    return historyError;
  }
  throw new Error(`Expected a HistoryError with code ${code}`);
}

describe("getPriceHistory — plan ranges", () => {
  it("lets Free users view 30 days of history for the selected variant", async () => {
    const productId = fx.headphones.product.id;
    const res = await getPriceHistory(productId, fx.headphones.black.id, 30, false);
    expect(res.rangeDays).toBe(30);
    expect(res.variantId).toBe(fx.headphones.black.id);
    // 10 days ago (13000) and today (12000) are inside the window; 100-day-old points are not.
    expect(res.points.map((p) => p.price)).toEqual([13000, 12000]);
    expect(res.points[0].date < res.points[1].date).toBe(true);
    expect(res.stats).toMatchObject({
      min: 12000,
      max: 13000,
      average: 12500,
      current: 12000,
      change: -1000,
      changePercent: -8,
      lowestEver: true,
    });
    expect(res.availableRanges).toEqual([7, 30, 90, 180, 365]);
    expect(res.allowedRanges).toEqual([7, 30]);
    expect(res.isSampleData).toBe(true);
    expect(res.earliestDate).toBeTruthy();
  });

  it("blocks 365-day history for Free users with UPGRADE_REQUIRED", async () => {
    const err = await expectHistoryError(
      getPriceHistory(fx.headphones.product.id, fx.headphones.black.id, 365, false),
      "UPGRADE_REQUIRED"
    );
    expect(err.message).toMatch(/PLUS/i);
    expect(err.availableRanges).toContain(365);
    expect(err.allowedRanges).toEqual([7, 30]);
  });

  it("lets Plus users view 365 days of history (points inside the 365-day window)", async () => {
    const res = await getPriceHistory(fx.headphones.product.id, fx.headphones.black.id, 365, true);
    // The 380-day-old point is outside the 365-day window and must not leak into the chart.
    expect(res.points.map((p) => p.price)).toEqual([14500, 14000, 13000, 12000]);
    expect(res.allowedRanges).toEqual([7, 30, 90, 180, 365]);
    expect(res.stats).toMatchObject({
      min: 12000,
      max: 14500,
      average: 13375,
      current: 12000,
      change: -2500,
      changePercent: -17,
      lowestEver: true,
    });
  });

  it("limits 90-day history to points inside 90 days", async () => {
    const res = await getPriceHistory(fx.headphones.product.id, fx.headphones.black.id, 90, true);
    expect(res.points.map((p) => p.price)).toEqual([13000, 12000]);
  });

  it("only exposes ranges that exist for the variant", async () => {
    const white = fx.headphones.white;
    const res = await getPriceHistory(fx.headphones.product.id, white.id, 30, false);
    expect(res.variantId).toBe(white.id);
    expect(res.points.map((p) => p.price)).toEqual([11000, 11000]);
    expect(res.availableRanges).toEqual([7, 30]);
    expect(res.allowedRanges).toEqual([7, 30]);

    const err = await expectHistoryError(getPriceHistory(fx.headphones.product.id, white.id, 90, true), "RANGE_UNAVAILABLE");
    expect(err.availableRanges).toEqual([7, 30]);
  });
});

describe("getPriceHistory — variant scoping and validation", () => {
  it("never mixes price points from another variant of the same product", async () => {
    const black = await getPriceHistory(fx.headphones.product.id, fx.headphones.black.id, 30, true);
    const white = await getPriceHistory(fx.headphones.product.id, fx.headphones.white.id, 30, true);
    expect(black.points.every((p) => p.price !== 11000)).toBe(true);
    expect(white.points.every((p) => p.price === 11000)).toBe(true);
    expect(black.points).toHaveLength(2);
    expect(white.points).toHaveLength(2);
  });

  it("rejects a variant that belongs to a different product", async () => {
    await expectHistoryError(getPriceHistory(fx.shoes.product.id, fx.headphones.black.id, 30, true), "NOT_FOUND");
  });

  it("rejects an unknown variant", async () => {
    await expectHistoryError(getPriceHistory(fx.headphones.product.id, "variant-does-not-exist", 30, true), "NOT_FOUND");
  });

  it("rejects unsupported ranges", async () => {
    const err = await expectHistoryError(getPriceHistory(fx.headphones.product.id, fx.headphones.black.id, 45, true), "RANGE_UNAVAILABLE");
    expect(err.availableRanges).toEqual([7, 30, 90, 180, 365]);
  });

  it("reports NO_HISTORY when a variant has no recorded points", async () => {
    const extra = await createExtraProduct(1);
    await expectHistoryError(getPriceHistory(extra.product.id, extra.variant.id, 30, true), "NO_HISTORY");
  });
});
