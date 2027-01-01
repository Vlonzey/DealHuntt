import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { DealPromptError, runDealPrompt } from "../src/lib/deal-prompt";
import type { PromptFilters } from "../src/lib/deal-prompt-parser";
import { createCatalog, resetDb, type CatalogFixture } from "./helpers/fixtures";

const FREE_SUB = { plan: "FREE", status: "ACTIVE" } as const;
const PLUS_SUB = { plan: "PLUS", status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 7 * 86_400_000) } as const;

let fx: CatalogFixture;
let savedAiKey: string | undefined;

function assertBestOffer<T extends { bestOffer: unknown }>(
  item: T
): asserts item is T & { bestOffer: NonNullable<T["bestOffer"]> } {
  if (item.bestOffer == null) throw new Error("Expected a best offer");
}

beforeAll(() => {
  // These tests verify the built-in parser path with no AI provider configured.
  savedAiKey = process.env.AI_API_KEY;
  delete process.env.AI_API_KEY;
});

afterAll(async () => {
  if (savedAiKey !== undefined) process.env.AI_API_KEY = savedAiKey;
  await prisma.$disconnect();
});

beforeEach(async () => {
  await resetDb();
  fx = await createCatalog();
});

async function expectPromptError(promise: Promise<unknown>, code: string, status: number): Promise<DealPromptError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(DealPromptError);
    const promptError = err as DealPromptError;
    expect(promptError.code).toBe(code);
    expect(promptError.status).toBe(status);
    return promptError;
  }
  throw new Error(`Expected DealPromptError ${code}`);
}

function history(userCount: number) {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (let i = 0; i < userCount; i++) {
    out.push({ role: "user", content: `prompt ${i + 1}` });
    out.push({ role: "assistant", content: `reply ${i + 1}` });
  }
  return out;
}

describe("runDealPrompt — smart parser over real database matches", () => {
  it("understands a budget prompt and returns labelled demo matches from the database", async () => {
    const res = await runDealPrompt({ message: "wireless headphones under $115", subscription: FREE_SUB });
    expect(res.engine).toBe("smart-parser");
    expect(res.aiConfigured).toBe(false);
    expect(res.intent).toBe("new_search");
    expect(res.filters).toMatchObject({
      query: "wireless headphones",
      category: "technology",
      maxPrice: 11500,
      features: ["wireless"],
    });
    // Transient parser-only fields are not exposed/stored.
    expect(res.filters.colors).toBeUndefined();
    expect(res.filters.intent).toBeUndefined();

    expect(res.results.total).toBe(1);
    expect(res.results.items.map((i) => i.slug)).toEqual(["aurel-quiet-wireless-headphones"]);
    const headphones = res.results.items[0];
    expect(headphones.isDemo).toBe(true);
    assertBestOffer(headphones);
    expect(headphones.bestOffer.isDemo).toBe(true);

    expect(res.understood).toEqual(
      expect.arrayContaining(["Keywords: wireless headphones", "Category: Technology", "Budget: up to $115.00", "Features: wireless"])
    );
    expect(res.reply).toContain("I found 1 matching product");
    expect(res.reply).toMatch(/sample data from the demo catalog/i);
    expect(res.messagesRemaining).toBe(2);
    expect(res.limits).toEqual({ messages: 3, isPlus: false, canSavePrompts: false });
  });

  it("returns an honest zero-result reply instead of inventing products or discounts", async () => {
    const res = await runDealPrompt({ message: "wireless headphones under $50", subscription: FREE_SUB });
    expect(res.filters.maxPrice).toBe(5000);
    expect(res.results.total).toBe(0);
    expect(res.results.items).toEqual([]);
    expect(res.reply).toMatch(/I couldn't find a match in the catalog/i);
    expect(res.reply).toContain("$50.00");
    expect(res.reply).not.toMatch(/sample data from the demo catalog/i);
    // The prompt still counts against the conversation allowance.
    expect(res.messagesRemaining).toBe(2);
  });

  it("does not match products outside the catalog (no fabricated results)", async () => {
    const res = await runDealPrompt({ message: "gaming laptop under $500", subscription: FREE_SUB });
    expect(res.results.total).toBe(0);
    expect(res.results.items).toEqual([]);
    expect(res.reply).toMatch(/couldn't find a match/i);
  });

  it("applies real price caps across variants (headphones under $112 matches the $110 variant)", async () => {
    const res = await runDealPrompt({ message: "wireless headphones under $112", subscription: FREE_SUB });
    expect(res.results.total).toBe(1);
    const headphones = res.results.items[0];
    assertBestOffer(headphones);
    expect(headphones.bestOffer.price).toBe(11000);
    expect(headphones.bestOffer.id).toBe(fx.headphones.whiteAmazonOffer.id);
    expect(headphones.bestOffer.retailer.slug).toBe("amazon");
  });

  it("never returns inactive products", async () => {
    const res = await runDealPrompt({ message: "retired demo headphones", subscription: FREE_SUB });
    expect(res.results.items.map((i) => i.slug)).not.toContain("retired-demo-product");
  });
});

describe("runDealPrompt — conversation refinement", () => {
  const previous: PromptFilters = {
    query: "wireless headphones",
    category: "technology",
    maxPrice: 13000,
    features: ["wireless"],
    sort: "relevance",
  };

  it("refines the budget while keeping the original query and constraints", async () => {
    const res = await runDealPrompt({ message: "under $115", previousFilters: previous, subscription: FREE_SUB });
    expect(res.intent).toBe("refine");
    expect(res.filters).toMatchObject({ query: "wireless headphones", category: "technology", maxPrice: 11500 });
    expect(res.results.total).toBe(1);
    expect(res.results.items[0].slug).toBe("aurel-quiet-wireless-headphones");
  });

  it("re-sorts an existing search without dropping constraints", async () => {
    const res = await runDealPrompt({ message: "sort by lowest price", previousFilters: previous, subscription: FREE_SUB });
    expect(res.intent).toBe("refine");
    expect(res.filters.sort).toBe("price_asc");
    expect(res.filters.query).toBe("wireless headphones");
    expect(res.filters.maxPrice).toBe(13000);
    expect(res.understood).toContain("Sort: Lowest price");
    expect(res.results.total).toBe(1);
  });

  it("starts a new search when the user asks for a different product", async () => {
    const res = await runDealPrompt({ message: "running shoes", previousFilters: previous, subscription: FREE_SUB });
    expect(res.intent).toBe("new_search");
    expect(res.filters.query).toBe("running shoes");
    expect(res.filters.category).toBe("footwear");
    expect(res.filters.maxPrice).toBeUndefined();
    expect(res.results.items.map((i) => i.slug)).toEqual(["stride-daily-runner"]);
  });

  it("removes parser-only fields before returning filters for storage", async () => {
    const res = await runDealPrompt({ message: "blue running shoes", subscription: FREE_SUB });
    expect(res.filters.color).toBe("blue");
    expect(res.filters.colors).toBeUndefined();
    expect(res.filters.intent).toBeUndefined();
    // Colour words stay in the keyword query so they constrain the search.
    expect(res.filters.query).toBe("blue running shoes");
    expect(res.results.total).toBe(1);
    expect(res.results.items[0].slug).toBe("stride-daily-runner");
  });

  it("is honest when a colour exists but no catalog product matches it", async () => {
    const res = await runDealPrompt({ message: "matte black running shoes", subscription: FREE_SUB });
    expect(res.filters.color).toBe("matte black");
    expect(res.filters.query).toContain("matte black");
    expect(res.results.total).toBe(0);
    expect(res.reply).toMatch(/couldn't find a match/i);
  });
});

describe("runDealPrompt — validation and plan limits", () => {
  it("rejects empty and over-long prompts", async () => {
    const empty = await expectPromptError(runDealPrompt({ message: "   ", subscription: FREE_SUB }), "EMPTY_PROMPT", 422);
    expect(empty.message).toMatch(/Type what you're looking for/i);
    await expectPromptError(runDealPrompt({ message: "a".repeat(401), subscription: FREE_SUB }), "PROMPT_TOO_LONG", 422);
    expect(await prisma.promptConversation.count()).toBe(0);
  });

  it("stops Free users at 3 prompts per conversation", async () => {
    const twoUsed = await runDealPrompt({ message: "wireless headphones", history: history(2), subscription: FREE_SUB });
    expect(twoUsed.messagesRemaining).toBe(0);

    const blocked = await expectPromptError(
      runDealPrompt({ message: "under $115", history: history(3), subscription: FREE_SUB }),
      "PROMPT_LIMIT",
      403
    );
    expect(blocked.extra).toEqual({ limit: 3, isPlus: false });
    expect(blocked.message).toMatch(/PLUS/);
  });

  it("uses the persisted prompt counter so limits hold even when stored history is trimmed", async () => {
    // A conversation with 10 prior prompts only stores the last 12 messages.
    const freeBlocked = await expectPromptError(
      runDealPrompt({ message: "under $115", history: history(3), priorMessages: 10, subscription: FREE_SUB }),
      "PROMPT_LIMIT",
      403
    );
    expect(freeBlocked.extra).toEqual({ limit: 3, isPlus: false });

    const freeFromCounter = await expectPromptError(
      runDealPrompt({ message: "under $115", priorMessages: 3, subscription: FREE_SUB }),
      "PROMPT_LIMIT",
      403
    );
    expect(freeFromCounter.extra).toEqual({ limit: 3, isPlus: false });
  });

  it("lets PLUS run up to 50 prompts per conversation and reports saved-prompt access", async () => {
    const allowed = await runDealPrompt({ message: "wireless headphones under $115", history: history(3), priorMessages: 3, subscription: PLUS_SUB });
    expect(allowed.engine).toBe("smart-parser");
    expect(allowed.aiConfigured).toBe(false);
    expect(allowed.limits).toEqual({ messages: 50, isPlus: true, canSavePrompts: true });
    expect(allowed.messagesRemaining).toBe(46);
    expect(allowed.results.total).toBe(1);

    const last = await runDealPrompt({ message: "wireless headphones", priorMessages: 49, subscription: PLUS_SUB });
    expect(last.messagesRemaining).toBe(0);

    const blocked = await expectPromptError(
      runDealPrompt({ message: "wireless headphones", priorMessages: 50, subscription: PLUS_SUB }),
      "PROMPT_LIMIT",
      403
    );
    expect(blocked.extra).toEqual({ limit: 50, isPlus: true });
    expect(blocked.message).toMatch(/limit of 50 prompts/i);
  });

  it("treats a canceled Plus subscription past its period end as Free", async () => {
    const expired = {
      plan: "PLUS",
      status: "ACTIVE",
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(Date.now() - 86_400_000),
    };
    const res = await runDealPrompt({ message: "wireless headphones", subscription: expired });
    expect(res.limits).toEqual({ messages: 3, isPlus: false, canSavePrompts: false });
    expect(res.messagesRemaining).toBe(2);
  });
});
