import { z } from "zod";
import type { ParserContext, PromptFilters } from "./deal-prompt-parser";

export function isAIConfigured(): boolean {
  return Boolean(process.env.AI_API_KEY);
}

const aiResponseSchema = z.object({
  intent: z.enum(["refine", "new_search"]).catch("new_search"),
  query: z.string().max(140).catch(""),
  category: z.string().nullable().optional(),
  brands: z.array(z.string()).max(10).optional().default([]),
  retailers: z.array(z.string()).max(10).optional().default([]),
  minPrice: z.number().nonnegative().nullable().optional(),
  maxPrice: z.number().nonnegative().nullable().optional(),
  minDiscount: z.number().min(0).max(99).nullable().optional(),
  color: z.string().nullable().optional(),
  material: z.string().nullable().optional(),
  size: z.string().nullable().optional(),
  features: z.array(z.string()).max(8).optional().default([]),
  specs: z.array(z.string()).max(8).optional().default([]),
  availability: z.string().nullable().optional(),
  minRating: z.number().min(0).max(5).nullable().optional(),
  sort: z.enum(["relevance", "price_asc", "discount", "newest", "rating"]).catch("relevance"),
});

export type AIResult = {
  intent: "refine" | "new_search";
  filters: PromptFilters;
};

function extractJson(content: string): unknown {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = (fenced ? fenced[1] : content).trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("AI response did not contain JSON");
  return JSON.parse(raw.slice(start, end + 1));
}

/**
 * Ask an OpenAI-compatible chat completions endpoint to turn the prompt into
 * structured filters. Only filters come back from the model — products always
 * come from the DEAL HUNT database.
 */
export async function interpretWithAI(input: {
  text: string;
  previousFilters?: PromptFilters | null;
  history: { role: "user" | "assistant"; content: string }[];
  ctx: ParserContext;
}): Promise<AIResult> {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) throw new Error("AI provider is not configured");
  const baseUrl = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.AI_MODEL || "gpt-4o-mini";

  const system = [
    "You convert shopping requests into JSON filters for DEAL HUNT, a price-comparison catalog.",
    "You NEVER invent products, prices, discounts or availability. You only output filters; results are fetched separately from the database.",
    "Return ONLY a JSON object with these keys:",
    '{"intent":"new_search"|"refine","query":string,"category":string|null,"brands":string[],"retailers":string[],"minPrice":number|null,"maxPrice":number|null,"minDiscount":number|null,"color":string|null,"material":string|null,"size":string|null,"features":string[],"specs":string[],"availability":"in_stock"|null,"minRating":number|null,"sort":"relevance"|"price_asc"|"discount"|"newest"|"rating"}',
    "minPrice and maxPrice are in whole US dollars. minDiscount is a percent (use 1 for any verified discount, 25 for at least 25% off).",
    "query = product keywords only: no brand names, no retailer names, no budget words, no filler. For a refinement like 'only Nike and Adidas' or 'sort by lowest price', keep the previous query and constraints, change only what the user asked.",
    "Set intent to 'refine' when the user is adjusting the previous search; set 'new_search' when they describe a different product.",
    `Categories: ${input.ctx.categories.map((c) => `${c.slug} (${c.name})`).join(", ")}.`,
    `Brands: ${input.ctx.brands.join(", ")}.`,
    `Retailers: ${input.ctx.retailers.map((r) => `${r.slug} (${r.name})`).join(", ")}.`,
    "Use only categories, brands and retailer slugs from these lists. Omit a field (or use null/empty) when the user did not specify it.",
  ].join("\n");

  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [{ role: "system", content: system }];
  if (input.previousFilters) {
    messages.push({ role: "user", content: `Previous filters: ${JSON.stringify(input.previousFilters)}` });
    messages.push({ role: "assistant", content: "Understood." });
  }
  for (const m of input.history.slice(-6)) {
    messages.push({ role: m.role, content: m.content.slice(0, 1000) });
  }
  messages.push({ role: "user", content: input.text });

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 500,
      response_format: { type: "json_object" },
      messages,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new Error(`AI provider responded with ${res.status}`);
  }
  const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error("AI provider returned an empty response");
  const parsed = aiResponseSchema.parse(extractJson(content));

  // Validate against catalog context so the model can't invent brands/categories.
  const category = parsed.category && input.ctx.categories.some((c) => c.slug === parsed.category) ? parsed.category : undefined;
  const brands = parsed.brands
    .map((b) => input.ctx.brands.find((known) => known.toLowerCase() === b.toLowerCase()))
    .filter((b): b is string => Boolean(b));
  const retailers = parsed.retailers
    .map((r) => {
      const found = input.ctx.retailers.find((known) => known.slug === r.toLowerCase() || known.name.toLowerCase() === r.toLowerCase());
      return found?.slug;
    })
    .filter((r): r is string => Boolean(r));

  const filters: PromptFilters = { query: parsed.query.replace(/\s+/g, " ").trim().slice(0, 140) };
  if (category) filters.category = category;
  if (brands.length) filters.brands = [...new Set(brands)];
  if (retailers.length) filters.retailers = [...new Set(retailers)];
  if (parsed.minPrice != null) filters.minPrice = Math.round(parsed.minPrice * 100);
  if (parsed.maxPrice != null) filters.maxPrice = Math.round(parsed.maxPrice * 100);
  if (parsed.minPrice != null && parsed.maxPrice != null && filters.minPrice! > filters.maxPrice!) {
    [filters.minPrice, filters.maxPrice] = [filters.maxPrice, filters.minPrice];
  }
  if (parsed.minDiscount != null && parsed.minDiscount > 0) filters.minDiscount = Math.round(parsed.minDiscount);
  if (parsed.color) filters.color = parsed.color;
  if (parsed.material) filters.material = parsed.material;
  if (parsed.size) filters.size = parsed.size;
  if (parsed.features?.length) filters.features = parsed.features;
  if (parsed.specs?.length) filters.specs = parsed.specs;
  if (parsed.availability === "in_stock") filters.availability = "in_stock";
  if (parsed.minRating != null && parsed.minRating > 0) filters.minRating = parsed.minRating;
  if (parsed.sort) filters.sort = parsed.sort;

  return { intent: parsed.intent, filters };
}
