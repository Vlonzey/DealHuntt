import { describe, expect, it } from "vitest";
import { getEntitlements, planLabel, subscriptionStatusLabel } from "../src/lib/entitlements";
import { ACCENTS, LIMITS, PLUS_PRICE_CENTS, PLUS_PRICE_LABEL } from "../src/lib/constants";

const future = () => new Date(Date.now() + 7 * 86_400_000);
const past = () => new Date(Date.now() - 86_400_000);

describe("getEntitlements", () => {
  it("treats a missing subscription as FREE", () => {
    for (const sub of [null, undefined]) {
      const ent = getEntitlements(sub);
      expect(ent.plan).toBe("FREE");
      expect(ent.isPlus).toBe(false);
      expect(ent.limits).toEqual(LIMITS.FREE);
    }
  });

  it("grants PLUS for active and trialing subscriptions within the period", () => {
    const active = getEntitlements({ plan: "PLUS", status: "ACTIVE", currentPeriodEnd: future() });
    expect(active.plan).toBe("PLUS");
    expect(active.isPlus).toBe(true);
    expect(active.limits).toEqual(LIMITS.PLUS);
    expect(active.activeUntilPeriodEnd).toBe(false);

    const trialing = getEntitlements({ plan: "PLUS", status: "TRIALING", currentPeriodEnd: future() });
    expect(trialing.isPlus).toBe(true);
  });

  it("keeps access until period end when canceled", () => {
    const ent = getEntitlements({ plan: "PLUS", status: "ACTIVE", cancelAtPeriodEnd: true, currentPeriodEnd: future() });
    expect(ent.isPlus).toBe(true);
    expect(ent.activeUntilPeriodEnd).toBe(true);
    expect(ent.endDate).toBeInstanceOf(Date);
  });

  it("drops to FREE once a canceled subscription passes its period end", () => {
    const ent = getEntitlements({ plan: "PLUS", status: "ACTIVE", cancelAtPeriodEnd: true, currentPeriodEnd: past() });
    expect(ent.isPlus).toBe(false);
    expect(ent.limits).toEqual(LIMITS.FREE);
  });

  it.each(["PAST_DUE", "CANCELED", "INCOMPLETE", "UNPAID", "PAUSED"])("does not grant PLUS for status %s", (status) => {
    const ent = getEntitlements({ plan: "PLUS", status, currentPeriodEnd: future() });
    expect(ent.isPlus).toBe(false);
    expect(ent.plan).toBe("FREE");
  });

  it("never grants PLUS when the plan is FREE even if the status looks active", () => {
    expect(getEntitlements({ plan: "FREE", status: "ACTIVE", currentPeriodEnd: future() }).isPlus).toBe(false);
  });
});

describe("plan limits and pricing constants", () => {
  it("prices DEAL HUNT PLUS at $15.00 per month", () => {
    expect(PLUS_PRICE_CENTS).toBe(1500);
    expect(PLUS_PRICE_LABEL).toBe("$15.00");
  });

  it("keeps the Free plan genuinely useful but bounded", () => {
    expect(LIMITS.FREE).toMatchObject({
      wishlist: 8,
      collections: 1,
      tracker: 3,
      historyDays: 30,
      dealPromptMessages: 3,
      savedPrompts: 0,
      notes: false,
      anyDropAlerts: false,
    });
    expect(LIMITS.PLUS.wishlist).toBeGreaterThanOrEqual(1000);
    expect(LIMITS.PLUS.collections).toBeGreaterThan(LIMITS.FREE.collections);
    expect(LIMITS.PLUS.tracker).toBeGreaterThan(LIMITS.FREE.tracker);
    expect(LIMITS.PLUS.historyDays).toBe(365);
    expect(LIMITS.PLUS.dealPromptMessages).toBe(50);
    expect(LIMITS.PLUS.savedPrompts).toBeGreaterThan(0);
    expect(LIMITS.PLUS.notes).toBe(true);
    expect(LIMITS.PLUS.anyDropAlerts).toBe(true);
  });

  it("advertises exactly two Free accents and three Plus accents", () => {
    expect(ACCENTS.filter((a) => !a.plusOnly).map((a) => a.id)).toEqual(["green", "blue"]);
    expect(ACCENTS.filter((a) => a.plusOnly).map((a) => a.id)).toEqual(["violet", "amber", "rose"]);
  });

  it("formats plan and subscription status labels", () => {
    expect(planLabel("PLUS")).toBe("DEAL HUNT PLUS");
    expect(planLabel("FREE")).toBe("Free");
    expect(subscriptionStatusLabel("ACTIVE", true, "PLUS")).toBe("Cancels at period end");
    expect(subscriptionStatusLabel("ACTIVE", false, "PLUS")).toBe("Active");
    expect(subscriptionStatusLabel("PAST_DUE")).toBe("Payment past due");
  });
});
