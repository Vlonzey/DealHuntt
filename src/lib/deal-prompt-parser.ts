/**
 * Deterministic natural-language shopping parser used by Deal Prompt.
 * It never invents products; it only converts a sentence into structured
 * filters that are then executed against the real product database.
 */

import { BUILTIN_ALIASES } from "./builtin-aliases";

export type PromptSort = "relevance" | "price_asc" | "discount" | "newest" | "rating";
export type PromptCondition = "NEW" | "REFURBISHED" | "USED";

export interface PromptFilters {
  query: string;
  category?: string;
  brands?: string[];
  retailers?: string[];
  color?: string;
  colors?: string[];
  size?: string;
  sizes?: string[];
  material?: string;
  features?: string[];
  specs?: string[];
  condition?: PromptCondition;
  maxPrice?: number | null; // cents
  minPrice?: number | null; // cents
  minDiscount?: number | null; // percent (1 = any verified discount)
  availability?: "in_stock" | null;
  minRating?: number | null;
  sort?: PromptSort;
  /** Set only by the optional AI interpreter; stripped before storage. */
  intent?: "new_search" | "refine";
}

export interface ParserContext {
  brands: string[];
  categories: { slug: string; name: string }[];
  retailers: { slug: string; name: string }[];
  /** Optional admin-managed aliases loaded from the database. */
  aliases?: { alias: string; canonical: string }[];
}

export interface ParsedPrompt {
  filters: PromptFilters;
  /** Human-readable notes describing what was understood. */
  understood: string[];
}

const COLORS = [
  "matte black", "core black", "midnight black", "arctic white", "warm white", "slate grey", "slate gray",
  "black", "white", "red", "blue", "navy", "green", "olive", "grey", "gray", "charcoal", "brown", "cognac",
  "tortoise", "pink", "purple", "yellow", "beige", "cream", "silver", "gold", "sage", "slate", "graphite",
  "sandstone", "volt", "ochre", "oat", "terracotta", "orange", "teal", "clear",
];

const MATERIALS = [
  "combed cotton", "cotton", "leather", "suede", "mesh", "polyester", "fleece", "wool", "canvas", "denim",
  "linen", "nylon", "stainless steel", "stoneware", "silicone", "aluminum", "aluminium", "ceramic", "rubber",
  "foam", "acetate", "waxed canvas", "vegan leather",
];

const FEATURES = [
  "noise cancelling", "noise canceling", "noise cancellation", "noise-cancelling", "wireless", "bluetooth",
  "waterproof", "water-resistant", "water resistant", "water-repellent", "insulated", "mechanical",
  "hot-swappable", "hot swappable", "rechargeable", "low-latency", "low latency", "polarized", "dimmable",
  "leakproof", "leak-proof", "cushioned", "breathable", "lightweight", "light-weight", "traction", "high-grip",
  "grip", "fast charge", "usb-c", "wireless charging", "adjustable", "foldable", "portable", "packable",
  "laptop sleeve", "rfid", "uv400", "spf", "memory foam", "vacuum insulated", "gasket", "hall-effect",
  "hall effect", "remappable", "multi-directional", "anti-slip", "water-resistant base", "quick charge",
];

const SPEC_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "4K", regex: /\b4k\b/i },
  { label: "240Hz", regex: /\b240\s*hz\b/i },
  { label: "144Hz", regex: /\b144\s*hz\b/i },
  { label: "165Hz", regex: /\b165\s*hz\b/i },
  { label: "QHD", regex: /\b(qhd|1440p)\b/i },
  { label: "SPF 50", regex: /\bspf\s*50\b/i },
  { label: "32oz", regex: /\b32\s*oz\b/i },
  { label: "27 inch", regex: /\b27\s*(?:inch|in|"|”)\b/i },
  { label: "30L", regex: /\b30\s*l\b/i },
  { label: "Bluetooth", regex: /\bbluetooth\b/i },
  { label: "USB-C", regex: /\busb[- ]?c\b/i },
  { label: "Wireless", regex: /\bwireless\b/i },
];

const CATEGORY_RULES: { slug: string; regex: RegExp }[] = [
  { slug: "gaming", regex: /\b(gaming|gamer|gamepad|controller|controllers|console|consoles|playstation|ps[1-5]|xbox|nintendo|switch|steam deck|240\s*hz|144\s*hz|165\s*hz|esports?|video games?|pc games?|computer games?|steam key|gpu|graphics card|rtx|geforce)\b/i },
  { slug: "sports", regex: /\b(basketball|sports?|gym|training|workout|football|soccer|baseball|volleyball|tennis|boxing|mma|yoga|fitness|court|hoops?|athletic)\b/i },
  { slug: "footwear", regex: /\b(shoes?|sneakers?|footwear|boots?|runners?|trainers?|kicks|slides|sandals)\b/i },
  { slug: "fashion", regex: /\b(t-?shirts?|tees?|hoodies?|hoodie|jackets?|clothing|clothes|apparel|fashion|sweatshirts?|fleece|bomber|outfit|wardrobe|tops?|jeans?|pants?|shorts?|dress(?:es)?|socks?)\b/i },
  { slug: "home", regex: /\b(lamp|lamps|lighting|pendant|mugs?|coffee mug|kitchen|home|decor|furniture|bedroom|living room|candle|mattress(?:es)?|beds?|desks?|chairs?|led lights?|posters?|appliances?)\b/i },
  { slug: "accessories", regex: /\b(backpacks?|bags?|sunglasses|shades|eyewear|wallets?|belts?|hats?|caps?|luggage|totes?)\b/i },
  { slug: "essentials", regex: /\b(bottles?|sunscreen|sunblock|skincare|spf|essentials?|toiletries|umbrella|snacks?|chips?|candy|chocolate|drinks?|soda|groceries|grocery|takis|household supplies|cleaning supplies)\b/i },
  { slug: "technology", regex: /\b(tech|technology|headphones?|headsets?|earbuds?|monitors?|keyboards?|mouse|mice|laptops?|tablets?|smartphones?|phones?|tvs?|televisions?|cameras?|speakers?|chargers?|cables?|webcams?|routers?|smartwatch(es)?|ssd|hard drives?|printers?|smart home)\b/i },
  { slug: "books", regex: /\b(books?|e-?books?|audiobooks?|novels?|textbooks?|paperbacks?|hardcovers?|kindle)\b/i },
  { slug: "music", regex: /\b(albums?|vinyl|records?|cds?|instruments?|guitars?|keyboards? music|microphones?|audio gear|headphones? studio)\b/i },
  { slug: "toys", regex: /\b(toys?|action figures?|board games?|puzzles?|building sets?|lego|dolls?|remote control|collectibles?|hobby kits?|models?)\b/i },
  { slug: "pets", regex: /\b(pets?|dog|dogs|cat|cats|puppy|kitten|pet food|dog food|cat food|litter|aquarium|leash|collars?)\b/i },
  { slug: "automotive", regex: /\b(car|cars|automotive|vehicle|tires?|wheels?|motorcycle|motor oil|car care|dash ?cam|car charger|car accessories?)\b/i },
  { slug: "travel", regex: /\b(travel|carry-?on|suitcases?|packing cubes?|passport holder|travel adapter|road trip)\b/i },
  { slug: "personal-care", regex: /\b(personal care|beauty|makeup|cosmetics|grooming|hair ?care|shampoo|conditioner|deodorant|toothpaste|oral care|fragrance|perfume|cologne|lotion|moisturi[sz]er|razor|shaving)\b/i },
  { slug: "tools", regex: /\b(tools?|hardware|drill|drills?|hammer|wrench|screwdriver|saw|toolbox|power tools?|hand tools?|lawn ?mower|plumbing|electrical supplies?)\b/i },
  { slug: "arts-crafts", regex: /\b(arts?|crafts?|craft supplies?|drawing|sketch(?:ing)?|painting|paint|brushes|canvas|yarn|knitting|sewing|origami|modeling clay|colored pencils?)\b/i },
  { slug: "baby-kids", regex: /\b(baby|babies|infant|toddler|newborn|diapers?|strollers?|car seats?|nursery|feeding bottles?|kids'? clothing|onesies?)\b/i },
  { slug: "outdoor", regex: /\b(outdoor|camping|tents?|hiking|backpacking|sleeping bags?|fishing|camping stove|lanterns?|coolers?|survival gear|cycling|bikes?|kayaks?)\b/i },
];

/** Optional subcategory refinement, applied only when that subcategory exists in the taxonomy. */
const SUBCATEGORY_RULES: { parent: string; slug: string; regex: RegExp }[] = [
  { parent: "gaming", slug: "games", regex: /\b(video games?|pc games?|steam games?|games?)\b/i },
  { parent: "gaming", slug: "controllers", regex: /\b(controllers?|gamepads?|dualsense)\b/i },
  { parent: "gaming", slug: "consoles", regex: /\b(consoles?|playstation\s*[1-5]?|ps[1-5]|xbox|nintendo switch)\b/i },
  { parent: "gaming", slug: "monitors", regex: /\b(monitors?|gaming monitor)\b/i },
  { parent: "gaming", slug: "keyboards", regex: /\b(keyboards?|mechanical keyboard)\b/i },
  { parent: "gaming", slug: "mice", regex: /\b(mouse|mice|gaming mouse)\b/i },
  { parent: "gaming", slug: "headsets", regex: /\b(gaming headset|headsets?)\b/i },
  { parent: "gaming", slug: "gpus", regex: /\b(gpu|gpus|graphics cards?|rtx|geforce)\b/i },
  { parent: "gaming", slug: "gaming-pcs", regex: /\b(gaming pc|gaming desktop)\b/i },
  { parent: "gaming", slug: "gaming-laptops", regex: /\b(gaming laptop)\b/i },
  { parent: "technology", slug: "headphones", regex: /\b(headphones?|earbuds?|earphones?)\b/i },
  { parent: "technology", slug: "laptops", regex: /\b(laptops?|notebooks?)\b/i },
  { parent: "technology", slug: "tablets", regex: /\b(tablets?|ipads?)\b/i },
  { parent: "technology", slug: "smartphones", regex: /\b(smartphones?|phones?|iphones?)\b/i },
  { parent: "technology", slug: "monitors", regex: /\b(monitors?|displays?)\b/i },
  { parent: "technology", slug: "tvs", regex: /\b(tvs?|televisions?)\b/i },
  { parent: "technology", slug: "speakers", regex: /\b(speakers?|soundbars?)\b/i },
  { parent: "technology", slug: "smartwatches", regex: /\b(smartwatch(?:es)?|apple watch)\b/i },
  { parent: "technology", slug: "cameras", regex: /\b(cameras?|webcams?)\b/i },
  { parent: "technology", slug: "storage", regex: /\b(ssd|hard drives?|memory cards?|flash drives?|storage)\b/i },
  { parent: "technology", slug: "smart-home", regex: /\b(smart home|smart bulbs?|smart plugs?)\b/i },
  { parent: "footwear", slug: "basketball-shoes", regex: /\b(basketball shoes?|hoops? shoes?)\b/i },
  { parent: "footwear", slug: "running-shoes", regex: /\b(running shoes?|runners?|running sneakers?)\b/i },
  { parent: "footwear", slug: "lifestyle-sneakers", regex: /\b(sneakers?|lifestyle shoes?)\b/i },
  { parent: "footwear", slug: "boots", regex: /\b(boots?)\b/i },
  { parent: "footwear", slug: "slides-sandals", regex: /\b(slides?|sandals?)\b/i },
  { parent: "fashion", slug: "hoodies-sweatshirts", regex: /\b(hoodies?|sweatshirts?|fleece)\b/i },
  { parent: "fashion", slug: "shirts", regex: /\b(t-?shirts?|tees?|shirts?|tops?)\b/i },
  { parent: "fashion", slug: "jackets", regex: /\b(jackets?|bomber|coats?)\b/i },
  { parent: "fashion", slug: "jeans", regex: /\b(jeans?)\b/i },
  { parent: "fashion", slug: "pants", regex: /\b(pants?|trousers?)\b/i },
  { parent: "fashion", slug: "shorts", regex: /\b(shorts?)\b/i },
  { parent: "fashion", slug: "hats", regex: /\b(hats?|caps?)\b/i },
  { parent: "sports", slug: "basketball", regex: /\b(basketball|hoops?)\b/i },
  { parent: "sports", slug: "football", regex: /\b(football)\b/i },
  { parent: "sports", slug: "soccer", regex: /\b(soccer)\b/i },
  { parent: "sports", slug: "boxing", regex: /\b(boxing|mma)\b/i },
  { parent: "sports", slug: "fitness", regex: /\b(gym|fitness|workout|yoga)\b/i },
  { parent: "essentials", slug: "snacks", regex: /\b(snacks?|chips?|candy|chocolate)\b/i },
  { parent: "essentials", slug: "drinks", regex: /\b(drinks?|soda|water)\b/i },
  { parent: "books", slug: "audiobooks", regex: /\b(audiobooks?)\b/i },
  { parent: "books", slug: "textbooks", regex: /\b(textbooks?)\b/i },
  { parent: "books", slug: "ebooks", regex: /\b(e-?books?|kindle|books?|novels?)\b/i },
  { parent: "music", slug: "albums", regex: /\b(albums?|vinyl|records?|cds?)\b/i },
  { parent: "music", slug: "instruments", regex: /\b(instruments?|guitars?|pianos?)\b/i },
  { parent: "music", slug: "music-headphones", regex: /\b(headphones?|headsets?)\b/i },
  { parent: "home", slug: "lighting", regex: /\b(lamp|lamps|lighting|pendant)\b/i },
  { parent: "home", slug: "led-lights", regex: /\b(led lights?|led strips?)\b/i },
  { parent: "home", slug: "mattresses", regex: /\b(mattress(?:es)?)\b/i },
  { parent: "home", slug: "kitchen", regex: /\b(kitchen|mugs?|coffee mug|cookware)\b/i },
  { parent: "home", slug: "furniture", regex: /\b(furniture|desks?|chairs?|beds?)\b/i },
  { parent: "toys", slug: "board-games", regex: /\b(board games?)\b/i },
  { parent: "toys", slug: "action-figures", regex: /\b(action figures?|collectibles?)\b/i },
  { parent: "toys", slug: "building-sets", regex: /\b(building sets?|lego)\b/i },
  { parent: "pets", slug: "pet-food", regex: /\b(pet food|dog food|cat food)\b/i },
  { parent: "pets", slug: "dog-supplies", regex: /\b(dogs?|puppy|leash)\b/i },
  { parent: "pets", slug: "cat-supplies", regex: /\b(cats?|kitten|litter)\b/i },
  { parent: "travel", slug: "travel-luggage", regex: /\b(luggage|suitcases?|carry-?on)\b/i },
  { parent: "travel", slug: "travel-backpacks", regex: /\b(travel backpacks?|travel bags?)\b/i },
  { parent: "personal-care", slug: "skincare", regex: /\b(skincare|moisturi[sz]er|lotion|cleanser|sunscreen)\b/i },
  { parent: "personal-care", slug: "haircare", regex: /\b(shampoo|conditioner|hair ?care)\b/i },
  { parent: "personal-care", slug: "grooming", regex: /\b(grooming|razor|shaving|beard)\b/i },
  { parent: "personal-care", slug: "oral-care", regex: /\b(toothpaste|toothbrush|oral care)\b/i },
  { parent: "tools", slug: "power-tools", regex: /\b(drills?|power tools?|saws?|sanders?)\b/i },
  { parent: "tools", slug: "hand-tools", regex: /\b(hammers?|wrenches?|screwdrivers?|hand tools?)\b/i },
  { parent: "arts-crafts", slug: "painting", regex: /\b(paint(?:ing)?|brushes|canvas|watercolors?)\b/i },
  { parent: "arts-crafts", slug: "drawing", regex: /\b(drawing|sketch(?:ing)?|colored pencils?|pens?)\b/i },
  { parent: "arts-crafts", slug: "knitting-sewing", regex: /\b(yarn|knitting|sewing|crochet)\b/i },
  { parent: "baby-kids", slug: "diapers", regex: /\b(diapers?|nappies)\b/i },
  { parent: "baby-kids", slug: "strollers", regex: /\b(strollers?|pushchairs?)\b/i },
  { parent: "baby-kids", slug: "car-seats", regex: /\b(car seats?)\b/i },
  { parent: "outdoor", slug: "camping", regex: /\b(camping|tents?|sleeping bags?|camping stove)\b/i },
  { parent: "outdoor", slug: "hiking", regex: /\b(hiking|trail gear|backpacking)\b/i },
  { parent: "outdoor", slug: "fishing", regex: /\b(fishing|rods? and reels?)\b/i },
  { parent: "outdoor", slug: "cycling", regex: /\b(cycling|bikes?|bicycle)\b/i },
];

const STOP_WORDS = new Set([
  "find", "me", "show", "i", "im", "i'm", "want", "wanna", "need", "looking", "for", "a", "an", "the", "some",
  "please", "can", "could", "you", "my", "products", "product", "items", "item", "stuff", "things", "thing",
  "that", "are", "is", "with", "good", "great", "currently", "now", "available", "on", "sale", "discounted",
  "discount", "discounts", "deals", "deal", "only", "just", "from", "at", "in", "and", "or", "to", "of",
  "under", "below", "over", "above", "less", "than", "more", "between", "max", "maximum", "min", "minimum",
  "budget", "price", "prices", "priced", "sorted", "sort", "by", "lowest", "cheapest", "cheap", "highest",
  "biggest", "newest", "recently", "added", "relevant", "around", "about", "up", "within", "top", "rated",
  "rating", "stars", "star", "would", "like", "prefer", "size", "color", "colour", "made", "material",
  "featuring", "features", "specs", "dollars", "usd", "bucks", "or", "also", "too", "really", "very", "ones",
  "one", "get", "buy", "purchase", "shopping", "shop", "list", "give", "see", "all", "any", "dont", "don't",
  "want", "wants", "options", "option", "pair", "pairs", "something", "anything", "well", "highly", "quality",
  "best", "great", "nice", "cool", "new", "latest", "store", "website", "retailer", "brand",
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripMatch(text: string, match: RegExpMatchArray | RegExpExecArray): string {
  const idx = match.index ?? 0;
  return `${text.slice(0, idx)} ${text.slice(idx + match[0].length)}`;
}

function toCents(value: string): number {
  return Math.round(parseFloat(value) * 100);
}

function findWholeWord(text: string, word: string): { index: number; length: number } | null {
  const re = new RegExp(`(^|[^a-z0-9])(${escapeRegex(word.toLowerCase())})(?=$|[^a-z0-9])`, "i");
  const m = re.exec(text);
  if (!m) return null;
  const prefixLen = m[1]?.length ?? 0;
  return { index: (m.index ?? 0) + prefixLen, length: m[2].length };
}

/** Rewrite known nicknames, shorthand and aliases to their canonical shopping terms. */
function applyAliases(text: string, ctx: ParserContext): { text: string; rewritten: string[] } {
  const aliases = [...BUILTIN_ALIASES, ...(ctx.aliases ?? []).map((a) => ({ alias: a.alias, canonical: a.canonical, kind: "SYNONYM" as const, categorySlug: undefined }))]
    .filter((a) => a.alias.trim() && a.alias.trim().toLowerCase() !== a.canonical.trim().toLowerCase())
    .sort((a, b) => b.alias.length - a.alias.length);
  let out = ` ${text.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim()} `;
  const rewritten: string[] = [];
  for (const a of aliases) {
    const alias = a.alias.toLowerCase();
    const pattern = alias.includes(" ")
      ? new RegExp(`(^|[^a-z0-9])${escapeRegex(alias).replace(/\\ /g, "\\s+")}(?=$|[^a-z0-9])`, "g")
      : new RegExp(`(^|[^a-z0-9])${escapeRegex(alias)}(?=$|[^a-z0-9])`, "g");
    if (pattern.test(out)) {
      out = out.replace(pattern, (_m, prefix: string) => `${prefix}${a.canonical}`);
      rewritten.push(a.canonical);
    }
  }
  return { text: out, rewritten };
}

/** Extract structured filters from a natural-language prompt. */
export function parseDealPrompt(input: string, ctx: ParserContext): ParsedPrompt {
  const rewritten = applyAliases(input, ctx);
  let text = rewritten.text;
  const filters: PromptFilters = { query: "" };
  const understood: string[] = [];
  if (rewritten.rewritten.length) {
    understood.push(`Interpreted as: ${[...new Set(rewritten.rewritten)].slice(0, 2).join(" / ")}`);
  }

  // ── Price range ────────────────────────────────────────────
  let rangeMatch = text.match(/between\s+\$?\s*(\d+(?:\.\d{1,2})?)\s+and\s+\$?\s*(\d+(?:\.\d{1,2})?)/i);
  if (!rangeMatch) rangeMatch = text.match(/\$\s*(\d+(?:\.\d{1,2})?)\s*(?:-|–|to)\s*\$?\s*(\d+(?:\.\d{1,2})?)/i);
  if (rangeMatch) {
    const a = toCents(rangeMatch[1]);
    const b = toCents(rangeMatch[2]);
    filters.minPrice = Math.min(a, b);
    filters.maxPrice = Math.max(a, b);
    text = stripMatch(text, rangeMatch);
  } else {
    const maxMatch = text.match(
      /(?:under|below|less than|max(?:imum)?(?:\s+(?:of|budget|price))?|up to|within|budget(?:\s+of|\s+is)?|no more than|not more than|<=?)\s*\$?\s*(\d+(?:\.\d{1,2})?)/i
    );
    if (maxMatch) {
      filters.maxPrice = toCents(maxMatch[1]);
      text = stripMatch(text, maxMatch);
    }
    const minMatch = text.match(
      /(?:over|above|more than|at least|min(?:imum)?(?:\s+(?:of|price))?|>=?)\s*\$?\s*(\d+(?:\.\d{1,2})?)(?!\s*%)/i
    );
    if (minMatch) {
      filters.minPrice = toCents(minMatch[1]);
      text = stripMatch(text, minMatch);
    }
  }

  // ── Discount requirement ───────────────────────────────────
  // "biggest discount" / "sort by discount" is a sort request, not a minimum-discount filter.
  const discountSortRequested = /\b(sort(?:ed)?\s+by\s+(?:(?:the\s+)?(?:highest|biggest)\s+)?discount|(?:highest|biggest)\s+discount(?:s)?(?:\s+first)?|best\s+discounts?)\b/i.test(text);
  const pctMatch = text.match(/(\d{1,2})\s*%\s*(?:off|or more|discount)?/i);
  if (pctMatch) {
    const pct = Math.min(99, Math.max(1, parseInt(pctMatch[1], 10)));
    filters.minDiscount = pct;
    text = stripMatch(text, pctMatch);
  } else if (!discountSortRequested && /\b(on sale|discounted|discounts?|deals?|sale|markdown|clearance)\b/i.test(text)) {
    filters.minDiscount = 1;
  }
  if (!discountSortRequested && /\b(on sale|discounted|discounts?|deals?|sale|markdown|clearance|currently)\b/i.test(text)) {
    text = text.replace(/\b(on sale|discounted|discounts?|deals?|sale|markdown|clearance|currently)\b/gi, " ");
  }
  if (filters.maxPrice !== undefined || filters.minPrice !== undefined) {
    const money: string[] = [];
    if (filters.minPrice != null) money.push(`$${(filters.minPrice / 100).toFixed(2)}`);
    if (filters.maxPrice != null) money.push(`$${(filters.maxPrice / 100).toFixed(2)}`);
    understood.push(filters.minPrice != null && filters.maxPrice != null ? `Price between ${money[0]} and ${money[1]}` : filters.maxPrice != null ? `Budget up to ${money[0]}` : `Price from ${money[0]}`);
  }
  if (filters.minDiscount != null) {
    understood.push(filters.minDiscount > 1 ? `At least ${filters.minDiscount}% off` : "Verified discount only");
  }

  // ── Brands (known brands from catalog) ─────────────────────
  const brandsFound: string[] = [];
  const sortedBrands = [...ctx.brands].sort((a, b) => b.length - a.length);
  for (const brand of sortedBrands) {
    const hit = findWholeWord(text, brand);
    if (!hit) continue;
    const before = text.slice(Math.max(0, hit.index - 12), hit.index);
    const after = text.slice(hit.index + hit.length, hit.index + hit.length + 12);
    const isRetailerContext = /\b(at|on|from)\s+$/i.test(before) || /^\s*(store|website|retailer)/i.test(after);
    if (isRetailerContext) continue;
    brandsFound.push(brand);
    text = `${text.slice(0, hit.index)} ${text.slice(hit.index + hit.length)}`;
  }
  if (brandsFound.length) {
    filters.brands = brandsFound;
    understood.push(`Brand: ${brandsFound.join(" or ")}`);
  }

  // ── Retailers ──────────────────────────────────────────────
  const retailersFound: string[] = [];
  const sortedRetailers = [...ctx.retailers].sort((a, b) => b.name.length - a.name.length);
  const brandRetailerSlugs = new Set(["nike", "adidas", "newbalance", "underarmour"]);
  for (const retailer of sortedRetailers) {
    if (brandRetailerSlugs.has(retailer.slug)) {
      const re = new RegExp(`\\b(?:at|on|from|sold\\s+(?:at|by))\\s+${escapeRegex(retailer.name)}(?:'s)?\\b`, "i");
      const m = text.match(re);
      if (m) {
        retailersFound.push(retailer.slug);
        text = stripMatch(text, m);
      }
    } else {
      const hit = findWholeWord(text, retailer.name);
      if (hit) {
        // Do not confuse Target the retailer with "target price" / "my target budget".
        const before = text.slice(Math.max(0, hit.index - 12), hit.index);
        const after = text.slice(hit.index + hit.length, hit.index + hit.length + 14);
        const isTargetWord =
          retailer.slug === "target" &&
          (/\b(?:my|a|the|set(?:\s+a)?)\s*$/i.test(before) || /^\s*(?:price|prices|budget|cost|amount|goal|deal)\b/i.test(after));
        if (isTargetWord) {
          // Drop the word so it does not act as a product keyword either.
          text = `${text.slice(0, hit.index)} ${text.slice(hit.index + hit.length)}`;
          continue;
        }
        retailersFound.push(retailer.slug);
        text = `${text.slice(0, hit.index)} ${text.slice(hit.index + hit.length)}`;
      }
    }
  }
  if (retailersFound.length) {
    filters.retailers = retailersFound;
    const names = retailersFound.map((slug) => ctx.retailers.find((r) => r.slug === slug)?.name ?? slug);
    understood.push(`Retailer: ${names.join(" or ")}`);
  }

  // ── Condition ──────────────────────────────────────────────
  if (/\b(refurbished|refurb|renewed|factory refurbished)\b/i.test(text)) {
    filters.condition = "REFURBISHED";
    text = text.replace(/\b(refurbished|refurb|renewed|factory refurbished)\b/gi, " ");
    understood.push("Condition: Refurbished");
  } else if (/\b(used|pre-?owned|second-?hand|previously owned)\b/i.test(text)) {
    filters.condition = "USED";
    text = text.replace(/\b(used|pre-?owned|second-?hand|previously owned)\b/gi, " ");
    understood.push("Condition: Used");
  } else if (/\b(brand[- ]new|new condition)\b/i.test(text)) {
    filters.condition = "NEW";
    text = text.replace(/\b(brand[- ]new|new condition)\b/gi, " ");
    understood.push("Condition: New");
  }

  // ── Category ───────────────────────────────────────────────
  let matchedDepartment: string | null = null;
  for (const rule of CATEGORY_RULES) {
    if (rule.regex.test(text)) {
      if (ctx.categories.some((c) => c.slug === rule.slug)) {
        matchedDepartment = rule.slug;
        let chosenSlug = rule.slug;
        for (const sub of SUBCATEGORY_RULES) {
          if (sub.parent !== rule.slug) continue;
          if (sub.regex.test(text) && ctx.categories.some((c) => c.slug === sub.slug)) {
            chosenSlug = sub.slug;
            break;
          }
        }
        filters.category = chosenSlug;
        const name = ctx.categories.find((c) => c.slug === chosenSlug)?.name ?? chosenSlug;
        understood.push(`Category: ${name}`);
      }
      break;
    }
  }
  void matchedDepartment;

  // ── Attributes (kept in the keyword query so they also constrain matching) ──
  const colorsFound = COLORS.filter((c) => new RegExp(`\\b${escapeRegex(c)}\\b`, "i").test(text));
  // Keep only the most specific color (e.g. "matte black" over "black").
  const colors = colorsFound.filter((c) => !colorsFound.some((other) => other !== c && other.includes(c)));
  if (colors.length) {
    filters.color = colors[0];
    filters.colors = colors;
    understood.push(`Color: ${colors.join(", ")}`);
  }

  const materialsFound = MATERIALS.filter((m) => new RegExp(`\\b${escapeRegex(m)}\\b`, "i").test(text));
  const materials = materialsFound.filter((m) => !materialsFound.some((other) => other !== m && other.includes(m)));
  if (materials.length) {
    filters.material = materials[0];
    understood.push(`Material: ${materials.join(", ")}`);
  }

  const sizeMatch = text.match(/\b(?:shoe\s+|us\s+)?size\s*:?\s*(\d+(?:\.\d+)?|xxs|xs|s|m|l|xl|xxl|2xl|3xl|\d+\s*oz|\d+\s*ml)\b/i);
  if (sizeMatch) {
    filters.size = sizeMatch[1].trim().toLowerCase();
    filters.sizes = [filters.size];
    text = stripMatch(text, sizeMatch);
    understood.push(`Size: ${filters.size.toUpperCase()}`);
  }

  const featuresFound = FEATURES.filter((f) => new RegExp(`(^|[^a-z0-9])${escapeRegex(f)}(?=$|[^a-z0-9])`, "i").test(text));
  if (featuresFound.length) {
    filters.features = [...new Set(featuresFound)];
    understood.push(`Features: ${filters.features.slice(0, 4).join(", ")}`);
  }

  const specsFound = SPEC_PATTERNS.filter((s) => s.regex.test(text)).map((s) => s.label);
  if (specsFound.length) {
    filters.specs = [...new Set(specsFound)];
    understood.push(`Specs: ${filters.specs.join(", ")}`);
  }

  // ── Availability / rating ──────────────────────────────────
  if (/\b(in stock|available now|ready to ship|ships? (?:now|today))\b/i.test(text)) {
    filters.availability = "in_stock";
    text = text.replace(/\b(in stock|available now|ready to ship|ships? (?:now|today))\b/gi, " ");
    understood.push("In stock only");
  }
  const ratingMatch = text.match(/\b([3-5](?:\.\d)?)\s*(?:\+|plus)?\s*stars?\s*(?:or (?:more|higher|above|better))?/i) ?? text.match(/\b(?:rated|rating)\s*(?:of|above|over|at least)?\s*([3-5](?:\.\d)?)\s*\+?/i);
  if (ratingMatch) {
    filters.minRating = Math.min(5, parseFloat(ratingMatch[1]));
    text = stripMatch(text, ratingMatch);
    understood.push(`Rated ${filters.minRating}+ stars`);
  } else if (/\b(highly rated|top[- ]rated|best[- ]rated|well[- ]rated|good ratings?)\b/i.test(text)) {
    filters.minRating = 4.5;
    text = text.replace(/\b(highly rated|top[- ]rated|best[- ]rated|well[- ]rated|good ratings?)\b/gi, " ");
    understood.push("Rated 4.5+ stars");
  }

  // ── Sorting ────────────────────────────────────────────────
  const sortTests: [PromptSort, RegExp][] = [
    ["price_asc", /\b(sort(?:ed)?\s+by\s+(?:the\s+)?lowest\s+price|lowest\s+price(?:\s+first)?|cheapest(?:\s+first)?|sort\s+by\s+price|price\s+low\s+to\s+high)\b/i],
    ["discount", /\b(sort(?:ed)?\s+by\s+(?:(?:the\s+)?(?:highest|biggest)\s+)?discount|(?:highest|biggest)\s+discount(?:s)?(?:\s+first)?|best\s+discounts?)\b/i],
    ["rating", /\b(sort(?:ed)?\s+by\s+(?:the\s+)?highest\s+rat(?:ing|ed)|(?:highest|top|best)[- ]rated(?:\s+first)?|sort\s+by\s+rating)\b/i],
    ["newest", /\b(sort(?:ed)?\s+by\s+(?:the\s+)?(?:newest|recently\s+added)|(?:newest|recently\s+added)(?:\s+first)?|sort\s+by\s+newest)\b/i],
    ["relevance", /\b(sort(?:ed)?\s+by\s+(?:the\s+)?most\s+relevant|most\s+relevant|sort\s+by\s+relevance)\b/i],
  ];
  for (const [sort, regex] of sortTests) {
    const m = text.match(regex);
    if (m) {
      filters.sort = sort;
      text = stripMatch(text, m);
      understood.push(`Sort: ${sort === "price_asc" ? "Lowest price first" : sort === "discount" ? "Biggest discount first" : sort === "rating" ? "Highest rated first" : sort === "newest" ? "Newest first" : "Most relevant"}`);
      break;
    }
  }
  if (!filters.sort && /\b(cheap|affordable|budget-friendly)\b/i.test(text)) {
    filters.sort = "price_asc";
    understood.push("Sort: Lowest price first");
  }

  // ── Remaining keywords ─────────────────────────────────────
  const cleaned = text
    .replace(/[$]/g, " ")
    .replace(/[^a-z0-9%\-'\s]/gi, " ")
    .split(/\s+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t) && !/^[-\s]+$/.test(t));
  // Remove stray "size" words and single-letter fragments.
  const tokens = cleaned.filter((t) => t !== "size" && t !== "colour" && t !== "color" && t.length > 1);
  filters.query = tokens.join(" ").trim();
  if (filters.query) understood.unshift(`Keywords: ${filters.query}`);

  return { filters, understood };
}

/**
 * Decide whether a follow-up should refine the previous filters or start fresh.
 */
export function mergePromptFilters(previous: PromptFilters, incoming: PromptFilters, rawText: string): PromptFilters {
  const text = rawText.toLowerCase().trim();
  const merged: PromptFilters = {
    ...previous,
    brands: previous.brands ? [...previous.brands] : undefined,
    retailers: previous.retailers ? [...previous.retailers] : undefined,
    colors: previous.colors ? [...previous.colors] : undefined,
    sizes: previous.sizes ? [...previous.sizes] : undefined,
    features: previous.features ? [...previous.features] : undefined,
    specs: previous.specs ? [...previous.specs] : undefined,
  };

  const sortOnly = /^(?:please\s+)?(?:now\s+)?(?:sort|order)\b/.test(text) || /^(?:lowest|highest|biggest|cheapest|newest|most relevant)\b/.test(text);
  if (sortOnly && incoming.sort) {
    merged.sort = incoming.sort;
    return merged;
  }

  const refinementCue = /^(?:only|just|also|and|but|with|without|under|below|over|above|between|max|min|make it|change|filter|refine|same|instead|now|for)\b/.test(text);
  const replaceBrandsOnly = /\b(only|just)\s+(?:show|include|from|with)?\s*(?:brands?\s+)?/i.test(text) && (incoming.brands?.length ?? 0) > 0 && !incoming.query;
  if (replaceBrandsOnly) {
    merged.brands = incoming.brands;
    return merged;
  }

  const incomingHasQuery = Boolean(incoming.query);
  const prevTokens = new Set(previous.query.split(/\s+/).filter(Boolean));
  const incomingTokens = incoming.query.split(/\s+/).filter(Boolean);
  const overlap = incomingTokens.some((t) => prevTokens.has(t) || prevTokens.has(t.replace(/s$/, "")) || [...prevTokens].some((p) => p.replace(/s$/, "") === t.replace(/s$/, "")));
  const fullNewSearch = incomingHasQuery && (!refinementCue || (!overlap && /\b(instead|actually|never ?mind|new search|show me|find(?: me)?|i want|i need|looking for)\b/.test(text)));

  if (fullNewSearch) {
    return { ...incoming };
  }

  // Refinement: overlay defined fields onto the previous filters.
  if (incoming.query) {
    if (overlap) {
      merged.query = incoming.query;
    } else if (incoming.category && !previous.category) {
      merged.query = `${previous.query} ${incoming.query}`.trim();
    } else if (incoming.query.split(/\s+/).length <= 3 && !incoming.category) {
      // e.g. "with traction", "wireless"
      merged.query = `${previous.query} ${incoming.query}`.trim();
    } else {
      merged.query = incoming.query;
    }
  }
  if (incoming.category) merged.category = incoming.category;
  if (incoming.brands?.length) merged.brands = incoming.brands;
  if (incoming.retailers?.length) merged.retailers = incoming.retailers;
  if (incoming.maxPrice != null) merged.maxPrice = incoming.maxPrice;
  if (incoming.minPrice != null) merged.minPrice = incoming.minPrice;
  if (incoming.minDiscount != null) merged.minDiscount = incoming.minDiscount;
  if (incoming.availability) merged.availability = incoming.availability;
  if (incoming.minRating != null) merged.minRating = incoming.minRating;
  if (incoming.sort) merged.sort = incoming.sort;
  if (incoming.color) { merged.color = incoming.color; merged.colors = incoming.colors; }
  if (incoming.material) merged.material = incoming.material;
  if (incoming.size) { merged.size = incoming.size; merged.sizes = incoming.sizes ?? [incoming.size]; }
  if (incoming.condition) merged.condition = incoming.condition;
  if (incoming.features?.length) merged.features = [...new Set([...(merged.features ?? []), ...incoming.features])];
  if (incoming.specs?.length) merged.specs = [...new Set([...(merged.specs ?? []), ...incoming.specs])];
  // If the follow-up explicitly increases the budget, replace the previous ceiling.
  if (incoming.maxPrice != null && incoming.minPrice == null) merged.minPrice = previous.minPrice ?? null;
  return merged;
}

/** Convert PromptFilters into URLSearchParams for /discover links. */
export function promptFiltersToSearchParams(filters: PromptFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.query) params.set("q", filters.query);
  if (filters.category) params.set("category", filters.category);
  if (filters.brands?.length) params.set("brand", filters.brands.join(","));
  if (filters.retailers?.length) params.set("retailer", filters.retailers.join(","));
  if (filters.maxPrice != null) params.set("maxPrice", String(Math.round(filters.maxPrice / 100)));
  if (filters.minPrice != null) params.set("minPrice", String(Math.round(filters.minPrice / 100)));
  if (filters.minDiscount != null) params.set("minDiscount", String(filters.minDiscount));
  if (filters.availability) params.set("availability", filters.availability);
  if (filters.minRating != null) params.set("minRating", String(filters.minRating));
  if (filters.condition) params.set("condition", filters.condition);
  if (filters.sizes?.length) params.set("size", filters.sizes.join(","));
  else if (filters.size) params.set("size", filters.size);
  if (filters.colors?.length) params.set("color", filters.colors.join(","));
  else if (filters.color) params.set("color", filters.color);
  if (filters.sort) params.set("sort", filters.sort);
  return params;
}
