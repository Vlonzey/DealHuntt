import { prisma } from "./prisma";
import { logError } from "./errors";
import { evaluateVariantAlerts } from "./alerts";
import { DEPARTMENTS } from "../../prisma/data/taxonomy";
import { BUILTIN_ALIASES } from "./builtin-aliases";
import { buildProductSearchText, slugify, stripHtml, truncateText } from "./product-index";

/**
 * Built-in, credential-free catalog connectors.
 *
 *  - CheapShark public API: real PC game listings and live store prices
 *    (Steam, GOG, Epic Games Store, Fanatical and other participating stores).
 *    Outbound links use CheapShark's deal redirect so shoppers land on the exact
 *    offer that DEAL HUNT compared.
 *  - Apple Marketing Tools RSS + iTunes Search/Lookup API: real prices for
 *    e-books (Apple Books), albums (Apple Music / iTunes Store) and paid apps
 *    (App Store). Outbound links open the exact store product page.
 *
 * Physical-goods retailers are connected through the licensed JSON feed adapter
 * in `src/lib/integrations.ts`. Nothing in this file generates sample prices:
 * if a provider is unreachable the sync fails honestly and existing verified
 * offers remain untouched.
 */

export type BuiltinProvider = "cheapshark" | "itunes-books" | "itunes-music" | "itunes-apps";

export interface RetailerSeed {
  slug: string;
  name: string;
  website: string;
  color: string;
  provider: "cheapshark" | "itunes-books" | "itunes-music" | "itunes-apps" | "licensed-feed";
  integrationType: string;
  description: string;
  categories: string[];
  logoUrl?: string | null;
  enabled: boolean;
  status: "CONNECTED" | "NOT_CONFIGURED";
  capabilities: string[];
  requiredEnv: string[];
  cheapSharkStoreId?: number;
}

const CHEAPSHARK_STORES: Omit<RetailerSeed, "provider" | "integrationType" | "enabled" | "status" | "capabilities" | "requiredEnv">[] = [
  { slug: "steam", name: "Steam", website: "https://store.steampowered.com", color: "#66c0f4", description: "Valve's PC game storefront. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 1 },
  { slug: "gamersgate", name: "GamersGate", website: "https://www.gamersgate.com", color: "#60a5fa", description: "Digital PC game store. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 2 },
  { slug: "greenmangaming", name: "Green Man Gaming", website: "https://www.greenmangaming.com", color: "#22c55e", description: "Authorised digital game retailer. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 3 },
  { slug: "gog", name: "GOG", website: "https://www.gog.com", color: "#a78bfa", description: "DRM-free PC game store. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 7 },
  { slug: "ubisoft-store", name: "Ubisoft Store", website: "https://store.ubisoft.com", color: "#3b82f6", description: "Ubisoft's official PC storefront. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 13 },
  { slug: "fanatical", name: "Fanatical", website: "https://www.fanatical.com", color: "#fb923c", description: "Digital game store. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 15 },
  { slug: "wingamestore", name: "WinGameStore", website: "https://www.wingamestore.com", color: "#f97316", description: "PC and Mac game store. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 21 },
  { slug: "gamebillet", name: "GameBillet", website: "https://www.gamebillet.com", color: "#f43f5e", description: "Authorised digital game retailer. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 23 },
  { slug: "epic-games-store", name: "Epic Games Store", website: "https://store.epicgames.com", color: "#e2e8f0", description: "Epic Games' PC storefront. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 25 },
  { slug: "gamesplanet", name: "Gamesplanet", website: "https://www.gamesplanet.com", color: "#38bdf8", description: "Digital game store. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 27 },
  { slug: "indiegala", name: "IndieGala", website: "https://www.indiegala.com", color: "#ec4899", description: "Indie game store. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 30 },
  { slug: "allyouplay", name: "AllYouPlay", website: "https://www.allyouplay.com", color: "#a3e635", description: "Digital game store. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 32 },
  { slug: "dreamgame", name: "DreamGame", website: "https://www.dreamgame.com", color: "#c084fc", description: "Digital game store. Prices and deal links are supplied through the CheapShark API.", categories: ["gaming"], cheapSharkStoreId: 35 },
];

const APPLE_RETAILERS: RetailerSeed[] = [
  {
    slug: "apple-books",
    name: "Apple Books",
    website: "https://books.apple.com",
    color: "#ff9500",
    provider: "itunes-books",
    integrationType: "apple-search-api",
    description: "E-books sold through Apple Books. Prices and product pages come from Apple's public iTunes Search API and top-paid book feed.",
    categories: ["books"],
    enabled: true,
    status: "CONNECTED",
    capabilities: ["E-book catalog", "List prices", "Exact product page URL", "Top-paid feed"],
    requiredEnv: [],
  },
  {
    slug: "apple-music",
    name: "Apple Music",
    website: "https://music.apple.com",
    color: "#fa2d48",
    provider: "itunes-music",
    integrationType: "apple-search-api",
    description: "Digital albums sold through the iTunes Store / Apple Music. Prices and product pages come from Apple's public iTunes Search API and most-played album feed.",
    categories: ["music"],
    enabled: true,
    status: "CONNECTED",
    capabilities: ["Album catalog", "List prices", "Exact product page URL", "Most-played feed"],
    requiredEnv: [],
  },
  {
    slug: "app-store",
    name: "App Store",
    website: "https://apps.apple.com",
    color: "#3b9cff",
    provider: "itunes-apps",
    integrationType: "apple-search-api",
    description: "Paid iPhone and iPad apps. Prices, ratings and product pages come from Apple's public iTunes Search API and top-paid app feed.",
    categories: ["gaming", "technology"],
    enabled: true,
    status: "CONNECTED",
    capabilities: ["App catalog", "List prices", "App ratings", "Exact product page URL", "Top-paid feed"],
    requiredEnv: [],
  },
];

/** Physical / marketplace retailers supported by the generic licensed-feed adapter. */
export const TARGET_RETAILERS: Omit<RetailerSeed, "provider" | "integrationType" | "enabled" | "status" | "categories" | "logoUrl">[] = [
  { slug: "amazon", name: "Amazon", website: "https://www.amazon.com", color: "#ff9900", description: "General marketplace. Requires an authorised Product Advertising API or affiliate feed connection.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Affiliate links"], requiredEnv: ["AMAZON_FEED_URL", "AMAZON_FEED_TOKEN"] },
  { slug: "walmart", name: "Walmart", website: "https://www.walmart.com", color: "#47a3ff", description: "General merchandise retailer. Requires an approved Walmart affiliate or content API feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Affiliate links"], requiredEnv: ["WALMART_FEED_URL", "WALMART_FEED_TOKEN"] },
  { slug: "target", name: "Target", website: "https://www.target.com", color: "#ff5a5f", description: "General merchandise retailer. Requires an approved Target affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Affiliate links"], requiredEnv: ["TARGET_FEED_URL", "TARGET_FEED_TOKEN"] },
  { slug: "bestbuy", name: "Best Buy", website: "https://www.bestbuy.com", color: "#ffe000", description: "Consumer electronics retailer. Requires a Best Buy Developer API key or approved affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Affiliate links"], requiredEnv: ["BESTBUY_FEED_URL", "BESTBUY_FEED_TOKEN"] },
  { slug: "costco", name: "Costco", website: "https://www.costco.com", color: "#e31837", description: "Warehouse club. Requires an authorised Costco affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["COSTCO_FEED_URL", "COSTCO_FEED_TOKEN"] },
  { slug: "sams-club", name: "Sam's Club", website: "https://www.samsclub.com", color: "#0067a0", description: "Membership warehouse club. Requires an approved affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["SAMS_CLUB_FEED_URL", "SAMS_CLUB_FEED_TOKEN"] },
  { slug: "home-depot", name: "The Home Depot", website: "https://www.homedepot.com", color: "#f96302", description: "Home improvement retailer. Requires an approved Home Depot affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["HOME_DEPOT_FEED_URL", "HOME_DEPOT_FEED_TOKEN"] },
  { slug: "lowes", name: "Lowe's", website: "https://www.lowes.com", color: "#004990", description: "Home improvement retailer. Requires an approved Lowe's affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["LOWES_FEED_URL", "LOWES_FEED_TOKEN"] },
  { slug: "ikea", name: "IKEA", website: "https://www.ikea.com", color: "#ffda1a", description: "Home furnishings retailer. Requires an authorised IKEA product feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["IKEA_FEED_URL", "IKEA_FEED_TOKEN"] },
  { slug: "macys", name: "Macy's", website: "https://www.macys.com", color: "#e21a2c", description: "Department store. Requires an approved Macy's affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["MACYS_FEED_URL", "MACYS_FEED_TOKEN"] },
  { slug: "kohls", name: "Kohl's", website: "https://www.kohls.com", color: "#7cc242", description: "Department store. Requires an approved Kohl's affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["KOHLS_FEED_URL", "KOHLS_FEED_TOKEN"] },
  { slug: "jcpenney", name: "JCPenney", website: "https://www.jcpenney.com", color: "#e31e24", description: "Department store. Requires an approved JCPenney affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["JCPENNEY_FEED_URL", "JCPENNEY_FEED_TOKEN"] },
  { slug: "newegg", name: "Newegg", website: "https://www.newegg.com", color: "#f60", description: "Computer hardware and electronics retailer. Requires an approved Newegg affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Affiliate links"], requiredEnv: ["NEWEGG_FEED_URL", "NEWEGG_FEED_TOKEN"] },
  { slug: "micro-center", name: "Micro Center", website: "https://www.microcenter.com", color: "#e4002b", description: "Computer and electronics retailer. Requires an approved Micro Center feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["MICRO_CENTER_FEED_URL", "MICRO_CENTER_FEED_TOKEN"] },
  { slug: "bh-photo", name: "B&H Photo", website: "https://www.bhphotovideo.com", color: "#f5c518", description: "Photo, video and electronics retailer. Requires an approved B&H affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Affiliate links"], requiredEnv: ["BH_PHOTO_FEED_URL", "BH_PHOTO_FEED_TOKEN"] },
  { slug: "adorama", name: "Adorama", website: "https://www.adorama.com", color: "#e03a3e", description: "Photo and electronics retailer. Requires an approved Adorama affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["ADORAMA_FEED_URL", "ADORAMA_FEED_TOKEN"] },
  { slug: "gamestop", name: "GameStop", website: "https://www.gamestop.com", color: "#e1251b", description: "Games and gaming hardware retailer. Requires an approved GameStop affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Condition"], requiredEnv: ["GAMESTOP_FEED_URL", "GAMESTOP_FEED_TOKEN"] },
  { slug: "dell", name: "Dell", website: "https://www.dell.com", color: "#0076ce", description: "Computers and electronics manufacturer store. Requires an approved Dell affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["DELL_FEED_URL", "DELL_FEED_TOKEN"] },
  { slug: "hp", name: "HP", website: "https://www.hp.com", color: "#0096d6", description: "Computers and printers manufacturer store. Requires an approved HP affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["HP_FEED_URL", "HP_FEED_TOKEN"] },
  { slug: "lenovo", name: "Lenovo", website: "https://www.lenovo.com", color: "#e2231a", description: "Computers and electronics manufacturer store. Requires an approved Lenovo affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["LENOVO_FEED_URL", "LENOVO_FEED_TOKEN"] },
  { slug: "apple", name: "Apple", website: "https://www.apple.com", color: "#a3a3a3", description: "Apple's online store. Requires an authorised Apple affiliate feed. (Apple Books, Apple Music and the App Store are connected separately.)", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["APPLE_FEED_URL", "APPLE_FEED_TOKEN"] },
  { slug: "samsung", name: "Samsung", website: "https://www.samsung.com", color: "#1428a0", description: "Electronics manufacturer store. Requires an approved Samsung affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["SAMSUNG_FEED_URL", "SAMSUNG_FEED_TOKEN"] },
  { slug: "logitech", name: "Logitech", website: "https://www.logitech.com", color: "#00b8fc", description: "Peripherals and gaming gear store. Requires an approved Logitech affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["LOGITECH_FEED_URL", "LOGITECH_FEED_TOKEN"] },
  { slug: "razer", name: "Razer", website: "https://www.razer.com", color: "#44d62c", description: "Gaming hardware store. Requires an approved Razer affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["RAZER_FEED_URL", "RAZER_FEED_TOKEN"] },
  { slug: "nike", name: "Nike", website: "https://www.nike.com", color: "#f4f4f5", description: "Footwear and apparel store. Requires an approved Nike affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants", "Affiliate links"], requiredEnv: ["NIKE_FEED_URL", "NIKE_FEED_TOKEN"] },
  { slug: "adidas", name: "Adidas", website: "https://www.adidas.com", color: "#e8f4ff", description: "Footwear and apparel store. Requires an approved Adidas affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["ADIDAS_FEED_URL", "ADIDAS_FEED_TOKEN"] },
  { slug: "footlocker", name: "Foot Locker", website: "https://www.footlocker.com", color: "#e01a2b", description: "Footwear retailer. Requires an approved Foot Locker affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants", "Affiliate links"], requiredEnv: ["FOOTLOCKER_FEED_URL", "FOOTLOCKER_FEED_TOKEN"] },
  { slug: "jd-sports", name: "JD Sports", website: "https://www.jdsports.com", color: "#1d1d1b", description: "Footwear and sportswear retailer. Requires an approved JD Sports affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["JD_SPORTS_FEED_URL", "JD_SPORTS_FEED_TOKEN"] },
  { slug: "finish-line", name: "Finish Line", website: "https://www.finishline.com", color: "#e4002b", description: "Footwear and athletic apparel retailer. Requires an approved Finish Line affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["FINISH_LINE_FEED_URL", "FINISH_LINE_FEED_TOKEN"] },
  { slug: "champs-sports", name: "Champs Sports", website: "https://www.champssports.com", color: "#1c1c1c", description: "Footwear and athletic apparel retailer. Requires an approved Champs Sports affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["CHAMPS_SPORTS_FEED_URL", "CHAMPS_SPORTS_FEED_TOKEN"] },
  { slug: "dicks", name: "Dick's Sporting Goods", website: "https://www.dickssportinggoods.com", color: "#3ddc84", description: "Sporting goods retailer. Requires an approved Dick's Sporting Goods affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Affiliate links"], requiredEnv: ["DICKS_FEED_URL", "DICKS_FEED_TOKEN"] },
  { slug: "underarmour", name: "Under Armour", website: "https://www.underarmour.com", color: "#f4f4f5", description: "Performance apparel and footwear store. Requires an approved Under Armour affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["UNDERARMOUR_FEED_URL", "UNDERARMOUR_FEED_TOKEN"] },
  { slug: "puma", name: "Puma", website: "https://us.puma.com", color: "#f4f4f5", description: "Footwear and apparel store. Requires an approved Puma affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["PUMA_FEED_URL", "PUMA_FEED_TOKEN"] },
  { slug: "newbalance", name: "New Balance", website: "https://www.newbalance.com", color: "#e21a2c", description: "Footwear and apparel store. Requires an approved New Balance affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["NEWBALANCE_FEED_URL", "NEWBALANCE_FEED_TOKEN"] },
  { slug: "asos", name: "ASOS", website: "https://www.asos.com", color: "#f4f4f5", description: "Fashion retailer. Requires an approved ASOS affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["ASOS_FEED_URL", "ASOS_FEED_TOKEN"] },
  { slug: "nordstrom", name: "Nordstrom", website: "https://www.nordstrom.com", color: "#f4f4f5", description: "Department store. Requires an approved Nordstrom affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["NORDSTROM_FEED_URL", "NORDSTROM_FEED_TOKEN"] },
  { slug: "zappos", name: "Zappos", website: "https://www.zappos.com", color: "#1e88e5", description: "Shoes and clothing retailer. Requires an approved Zappos affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability", "Size & color variants"], requiredEnv: ["ZAPPOS_FEED_URL", "ZAPPOS_FEED_TOKEN"] },
  { slug: "academy-sports", name: "Academy Sports + Outdoors", website: "https://www.academy.com", color: "#00539b", description: "Sporting goods and outdoor retailer. Requires an approved affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["ACADEMY_SPORTS_FEED_URL", "ACADEMY_SPORTS_FEED_TOKEN"] },
  { slug: "scheels", name: "Scheels", website: "https://www.scheels.com", color: "#e31837", description: "Sporting goods and outdoor retailer. Requires an approved affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["SCHEELS_FEED_URL", "SCHEELS_FEED_TOKEN"] },
  { slug: "rei", name: "REI", website: "https://www.rei.com", color: "#4c8c2b", description: "Outdoor recreation retailer. Requires an approved REI affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["REI_FEED_URL", "REI_FEED_TOKEN"] },
  { slug: "everlast", name: "Everlast", website: "https://www.everlast.com", color: "#c8102e", description: "Boxing and fitness equipment store. Requires an approved Everlast affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["EVERLAST_FEED_URL", "EVERLAST_FEED_TOKEN"] },
  { slug: "kroger", name: "Kroger", website: "https://www.kroger.com", color: "#0f4f95", description: "Grocery retailer. Requires an approved Kroger affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["KROGER_FEED_URL", "KROGER_FEED_TOKEN"] },
  { slug: "albertsons", name: "Albertsons", website: "https://www.albertsons.com", color: "#1f4e9c", description: "Grocery retailer. Requires an approved Albertsons affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["ALBERTSONS_FEED_URL", "ALBERTSONS_FEED_TOKEN"] },
  { slug: "safeway", name: "Safeway", website: "https://www.safeway.com", color: "#e31837", description: "Grocery retailer. Requires an approved Safeway affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["SAFEWAY_FEED_URL", "SAFEWAY_FEED_TOKEN"] },
  { slug: "walgreens", name: "Walgreens", website: "https://www.walgreens.com", color: "#e31837", description: "Pharmacy and everyday essentials retailer. Requires an approved Walgreens affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["WALGREENS_FEED_URL", "WALGREENS_FEED_TOKEN"] },
  { slug: "cvs", name: "CVS", website: "https://www.cvs.com", color: "#cc0000", description: "Pharmacy and everyday essentials retailer. Requires an approved CVS affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["CVS_FEED_URL", "CVS_FEED_TOKEN"] },
  { slug: "wayfair", name: "Wayfair", website: "https://www.wayfair.com", color: "#7f187f", description: "Home furnishings retailer. Requires an approved Wayfair affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["WAYFAIR_FEED_URL", "WAYFAIR_FEED_TOKEN"] },
  { slug: "ashley-furniture", name: "Ashley Furniture", website: "https://www.ashleyfurniture.com", color: "#4a5568", description: "Furniture retailer. Requires an approved Ashley Furniture affiliate feed.", capabilities: ["Product catalog", "Offer pricing", "Availability"], requiredEnv: ["ASHLEY_FURNITURE_FEED_URL", "ASHLEY_FURNITURE_FEED_TOKEN"] },
];

export const CONNECTED_RETAILERS: RetailerSeed[] = [
  ...CHEAPSHARK_STORES.map((s) => ({
    ...s,
    provider: "cheapshark" as const,
    integrationType: "cheapshark-api",
    enabled: true,
    status: "CONNECTED" as const,
    capabilities: ["PC game catalog", "Live listed price", "Original list price", "Exact offer link via CheapShark", "Cross-store comparison"],
    requiredEnv: [],
  })),
  ...APPLE_RETAILERS,
];

export const BUILTIN_PROVIDERS: { provider: BuiltinProvider; label: string; retailerSlugs: string[] }[] = [
  { provider: "cheapshark", label: "CheapShark (PC game stores)", retailerSlugs: CHEAPSHARK_STORES.map((s) => s.slug) },
  { provider: "itunes-books", label: "Apple Books", retailerSlugs: ["apple-books"] },
  { provider: "itunes-music", label: "Apple Music", retailerSlugs: ["apple-music"] },
  { provider: "itunes-apps", label: "App Store", retailerSlugs: ["app-store"] },
];

export function isBuiltinProvider(value: string): value is BuiltinProvider {
  return value === "cheapshark" || value === "itunes-books" || value === "itunes-music" || value === "itunes-apps";
}

export function cheapSharkStoreBySlug(slug: string) {
  return CHEAPSHARK_STORES.find((s) => s.slug === slug) ?? null;
}

// ── Taxonomy + retailer bootstrap ────────────────────────────

export async function ensureTaxonomy(): Promise<void> {
  for (let i = 0; i < DEPARTMENTS.length; i++) {
    const dept = DEPARTMENTS[i];
    const parent = await prisma.category.upsert({
      where: { slug: dept.slug },
      create: {
        slug: dept.slug,
        name: dept.name,
        tagline: dept.tagline,
        description: dept.description,
        icon: dept.icon,
        emoji: dept.emoji,
        color: dept.color,
        imageUrl: null,
        sortOrder: i + 1,
        isDepartment: true,
        filterConfig: JSON.stringify({ filters: dept.filters, pricePresets: dept.pricePresets }),
      },
      update: {
        name: dept.name,
        tagline: dept.tagline,
        description: dept.description,
        icon: dept.icon,
        emoji: dept.emoji,
        color: dept.color,
        sortOrder: i + 1,
        parentId: null,
        isDepartment: true,
        filterConfig: JSON.stringify({ filters: dept.filters, pricePresets: dept.pricePresets }),
      },
    });
    for (let j = 0; j < dept.subcategories.length; j++) {
      const sub = dept.subcategories[j];
      await prisma.category.upsert({
        where: { slug: sub.slug },
        create: {
          slug: sub.slug,
          name: sub.name,
          tagline: `${dept.name} · ${sub.name}`,
          description: `Shop ${sub.name.toLowerCase()} in ${dept.name} across connected retailers.`,
          icon: dept.icon,
          emoji: dept.emoji,
          color: dept.color,
          sortOrder: j + 1,
          parentId: parent.id,
          isDepartment: false,
          filterConfig: JSON.stringify({ filters: dept.filters, pricePresets: dept.pricePresets }),
        },
        update: {
          name: sub.name,
          parentId: parent.id,
          icon: dept.icon,
          emoji: dept.emoji,
          color: dept.color,
          sortOrder: j + 1,
          isDepartment: false,
        },
      });
    }
  }
}

export async function ensureRetailers(): Promise<void> {
  for (const r of CONNECTED_RETAILERS) {
    await prisma.retailer.upsert({
      where: { slug: r.slug },
      create: {
        slug: r.slug,
        name: r.name,
        color: r.color,
        website: r.website,
        integrationType: r.integrationType,
        provider: r.provider,
        // A provider is only marked CONNECTED after a sync actually succeeds.
        status: "NOT_CONFIGURED",
        capabilities: JSON.stringify(r.capabilities),
        requiredEnv: JSON.stringify(r.requiredEnv),
        isDemo: false,
        enabled: r.enabled,
        logoUrl: r.logoUrl ?? null,
        description: r.description,
        directProductUrls: true,
        categories: JSON.stringify(r.categories),
      },
      update: {
        name: r.name,
        color: r.color,
        website: r.website,
        integrationType: r.integrationType,
        provider: r.provider,
        capabilities: JSON.stringify(r.capabilities),
        requiredEnv: JSON.stringify(r.requiredEnv),
        isDemo: false,
        enabled: r.enabled,
        description: r.description,
        directProductUrls: true,
        categories: JSON.stringify(r.categories),
      },
    });
  }
  for (const t of TARGET_RETAILERS) {
    await prisma.retailer.upsert({
      where: { slug: t.slug },
      create: {
        slug: t.slug,
        name: t.name,
        color: t.color,
        website: t.website,
        integrationType: "licensed-feed",
        provider: "licensed-feed",
        status: "NOT_CONFIGURED",
        capabilities: JSON.stringify(t.capabilities),
        requiredEnv: JSON.stringify(t.requiredEnv),
        isDemo: false,
        enabled: false,
        description: t.description,
        directProductUrls: true,
        categories: "[]",
      },
      update: {
        name: t.name,
        color: t.color,
        website: t.website,
        description: t.description,
        capabilities: JSON.stringify(t.capabilities),
        requiredEnv: JSON.stringify(t.requiredEnv),
        isDemo: false,
      },
    });
  }
}

export async function ensureBuiltinAliases(): Promise<void> {
  for (const a of BUILTIN_ALIASES) {
    await prisma.productAlias.upsert({
      where: { alias: a.alias },
      create: { alias: a.alias, canonical: a.canonical, kind: a.kind, categorySlug: a.categorySlug ?? null },
      update: {},
    });
  }
}

// ── Fetch helpers ────────────────────────────────────────────

const USER_AGENT = "DealHunt/2.0 (catalog sync; contact: support@dealhunt.app)";

async function fetchJson(url: string, timeoutMs = 20_000): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Request failed with HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > 12_000_000) throw new Error("Response is too large");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Response was not valid JSON");
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

// ── Shared upsert helpers ────────────────────────────────────

async function uniqueProductSlug(base: string, externalKey: string, existingId?: string | null): Promise<string> {
  const cleanBase = slugify(base) || "product";
  let candidate = cleanBase;
  let attempt = 0;
  while (true) {
    const clash = await prisma.product.findUnique({ where: { slug: candidate }, select: { id: true, externalKey: true } });
    if (!clash) return candidate;
    if (existingId && clash.id === existingId) return candidate;
    if (clash.externalKey === externalKey) return candidate;
    attempt++;
    const suffix = slugify(externalKey).slice(-8) || String(attempt);
    candidate = `${cleanBase.slice(0, 64)}-${suffix}${attempt > 1 ? `-${attempt}` : ""}`;
  }
}

async function ensureCategoryId(slug: string, fallbackDepartment = "gaming"): Promise<string> {
  const found = await prisma.category.findUnique({ where: { slug }, select: { id: true } });
  if (found) return found.id;
  const parentSlug = (await prisma.category.findUnique({ where: { slug: fallbackDepartment }, select: { id: true } }))?.id;
  const parent = parentSlug ?? (await prisma.category.findFirst({ where: { isDepartment: true }, orderBy: { sortOrder: "asc" }, select: { id: true } }))?.id;
  if (!parent) throw new Error("Taxonomy is not initialised. Run ensureTaxonomy() before syncing.");
  const created = await prisma.category.upsert({
    where: { slug },
    create: { slug, name: slug.replace(/-/g, " "), tagline: "Catalog", description: "Catalog category", icon: "Package", parentId: parent, sortOrder: 99 },
    update: {},
  });
  return created.id;
}

interface IngestOffer {
  retailerId: string;
  price: number;
  originalPrice: number | null;
  shippingCost: number | null;
  availability: string;
  condition: string;
  url: string;
  affiliateUrl?: string | null;
  destinationHost: string;
  providerDealId: string | null;
  source: string;
}

interface IngestResult {
  created: boolean;
  updated: boolean;
  pricePoints: number;
  alertsTriggered: number;
  restocks: number;
}

async function ingestProduct(input: {
  externalKey: string;
  name: string;
  brand: string;
  model?: string | null;
  categorySlug: string;
  fallbackDepartment: string;
  description: string;
  features: string[];
  specs: Record<string, string>;
  rating?: number | null;
  reviewCount?: number | null;
  ratingSource?: string | null;
  imageUrl: string;
  imageAlt: string;
  source: string;
  variantSku: string;
  variantName: string;
  variantColor?: string | null;
  variantSize?: string | null;
  offers: IngestOffer[];
  now: Date;
  extraTerms?: string[];
}): Promise<IngestResult> {
  const result: IngestResult = { created: false, updated: false, pricePoints: 0, alertsTriggered: 0, restocks: 0 };
  const existing = await prisma.product.findUnique({ where: { externalKey: input.externalKey }, include: { variants: true } });
  const categoryId = await ensureCategoryId(input.categorySlug, input.fallbackDepartment);
  const slug = await uniqueProductSlug(input.name, input.externalKey, existing?.id);
  const productData = {
    name: input.name,
    slug,
    brand: input.brand,
    model: input.model ?? null,
    categoryId,
    description: input.description,
    features: JSON.stringify(input.features),
    specs: JSON.stringify(input.specs),
    rating: input.rating ?? null,
    reviewCount: input.reviewCount ?? null,
    ratingSource: input.ratingSource ?? null,
    imageUrl: input.imageUrl,
    imageAlt: input.imageAlt,
    externalKey: input.externalKey,
    source: input.source,
    isDemo: false,
    isActive: true,
  };
  const product = existing
    ? await prisma.product.update({ where: { id: existing.id }, data: productData })
    : await prisma.product.create({ data: productData });
  if (existing) result.updated = true;
  else result.created = true;

  const variant = await prisma.productVariant.upsert({
    where: { sku: input.variantSku },
    create: {
      productId: product.id,
      name: input.variantName,
      sku: input.variantSku,
      color: input.variantColor ?? null,
      size: input.variantSize ?? null,
      sortOrder: 0,
    },
    update: { productId: product.id, name: input.variantName, color: input.variantColor ?? null, size: input.variantSize ?? null },
  });

  const priorOffers = await prisma.offer.findMany({ where: { variantId: variant.id } });
  const priorLowest = priorOffers.length
    ? Math.min(...priorOffers.filter((o) => o.availability !== "OUT_OF_STOCK").map((o) => o.price).concat(priorOffers.map((o) => o.price)))
    : null;
  const priorById = new Map(priorOffers.map((o) => [o.id, o]));
  const previousStatus = new Map(priorOffers.map((o) => [o.retailerId, o.availability]));
  const seenRetailers = new Set<string>();
  let restocked = false;

  for (const o of input.offers) {
    if (seenRetailers.has(o.retailerId)) continue;
    seenRetailers.add(o.retailerId);
    const existingOffer = priorOffers.find((x) => x.retailerId === o.retailerId) ?? null;
    const offer = await prisma.offer.upsert({
      where: { variantId_retailerId: { variantId: variant.id, retailerId: o.retailerId } },
      create: {
        productId: product.id,
        variantId: variant.id,
        retailerId: o.retailerId,
        price: o.price,
        originalPrice: o.originalPrice,
        currency: "USD",
        shippingCost: o.shippingCost,
        availability: o.availability,
        condition: o.condition,
        url: o.url,
        affiliateUrl: o.affiliateUrl ?? null,
        destinationHost: o.destinationHost,
        providerDealId: o.providerDealId,
        isDemo: false,
        lastVerifiedAt: input.now,
      },
      update: {
        productId: product.id,
        price: o.price,
        originalPrice: o.originalPrice,
        shippingCost: o.shippingCost,
        availability: o.availability,
        condition: o.condition,
        url: o.url,
        affiliateUrl: o.affiliateUrl ?? null,
        destinationHost: o.destinationHost,
        providerDealId: o.providerDealId,
        isDemo: false,
        lastVerifiedAt: input.now,
      },
    });
    if (existingOffer && previousStatus.get(o.retailerId) === "OUT_OF_STOCK" && o.availability !== "OUT_OF_STOCK") restocked = true;

    const latestPoint = await prisma.pricePoint.findFirst({ where: { offerId: offer.id }, orderBy: { recordedAt: "desc" } });
    const changed = existingOffer ? existingOffer.price !== o.price : true;
    const stale = !latestPoint || input.now.getTime() - latestPoint.recordedAt.getTime() > 20 * 3_600_000;
    if (latestPoint && (changed || stale)) {
      await prisma.pricePoint.create({
        data: { offerId: offer.id, productId: product.id, variantId: variant.id, price: o.price, recordedAt: input.now, source: o.source },
      });
      result.pricePoints++;
    } else if (!latestPoint) {
      await prisma.pricePoint.create({
        data: { offerId: offer.id, productId: product.id, variantId: variant.id, price: o.price, recordedAt: input.now, source: o.source },
      });
      result.pricePoints++;
    }
  }

  // Offers that disappeared from this provider's latest listing are no longer
  // presented as available. They stay in the database so price history survives.
  for (const prior of priorOffers) {
    if (!seenRetailers.has(prior.retailerId) && prior.availability !== "OUT_OF_STOCK" && prior.providerDealId != null) {
      await prisma.offer.update({ where: { id: prior.id }, data: { availability: "OUT_OF_STOCK", lastVerifiedAt: input.now } });
    }
  }

  if (restocked) {
    await notifyTrackersOfRestock(product.id, product.slug, product.name, variant.id, variant.name, input.now).catch(() => undefined);
    result.restocks++;
  }

  // Denormalised search index.
  const variants = await prisma.productVariant.findMany({ where: { productId: product.id }, select: { name: true, color: true, size: true, sku: true } });
  const allOffers = await prisma.offer.findMany({ where: { productId: product.id, isDemo: false }, include: { retailer: { select: { name: true } } } });
  const searchText = buildProductSearchText({
    name: input.name,
    brand: input.brand,
    model: input.model ?? null,
    description: input.description,
    features: input.features,
    specs: input.specs,
    category: { name: input.categorySlug.replace(/-/g, " "), slug: input.categorySlug, parentName: input.fallbackDepartment },
    variants,
    offers: allOffers,
    extraTerms: input.extraTerms,
  });
  await prisma.product.update({ where: { id: product.id }, data: { searchText } });

  // Re-evaluate real price alerts / wishlist updates after all offers are current.
  if (result.created || result.updated) {
    const freshOffersCount = await prisma.offer.count({ where: { variantId: variant.id, isDemo: false } });
    if (freshOffersCount > 0) {
      const evalRes = await evaluateVariantAlerts(variant.id, { previousLowest: result.created ? null : priorLowest, triggerWishlist: true, restocked });
      result.alertsTriggered += evalRes.targetReached + evalRes.priceDrops + evalRes.wishlistUpdates + evalRes.restockAlerts;
    }
  }
  return result;
}

async function notifyTrackersOfRestock(productId: string, slug: string, productName: string, variantId: string, variantName: string, now: Date) {
  const items = await prisma.wishlistItem.findMany({ where: { productId }, select: { userId: true } });
  const alerts = await prisma.priceAlert.findMany({ where: { variantId, active: true }, select: { userId: true } });
  const userIds = [...new Set([...items.map((i) => i.userId), ...alerts.map((a) => a.userId)])];
  for (const userId of userIds) {
    const prefs = await prisma.userPreferences.findUnique({ where: { userId }, select: { notifyWishlist: true, notifyPriceAlerts: true } });
    if (prefs && prefs.notifyWishlist === false && prefs.notifyPriceAlerts === false) continue;
    const recent = await prisma.notification.findFirst({
      where: { userId, type: "RESTOCK", href: `/products/${slug}?variant=${variantId}`, createdAt: { gte: new Date(now.getTime() - 12 * 3_600_000) } },
      select: { id: true },
    });
    if (recent) continue;
    await prisma.notification.create({
      data: {
        userId,
        type: "RESTOCK",
        title: `Back in stock: ${productName}`,
        body: `${variantName} is listed as available again at a connected store. Check the current price before you buy.`,
        href: `/products/${slug}?variant=${variantId}`,
      },
    });
  }
}

// ── CheapShark connector ─────────────────────────────────────

const SKIP_TITLE_WORDS = /\b(soundtrack|ost|demo|dlc|upgrade|season pass|expansion|pack|bundle|artbook|art book|wallpaper|beta)\b/i;

function genreToSubcategory(genres: string[]): string {
  const joined = genres.join(" ").toLowerCase();
  if (joined.includes("racing") || joined.includes("sports")) return "racing-sports-games";
  if (joined.includes("rpg") || joined.includes("role-playing")) return "rpg-games";
  if (joined.includes("strategy") || joined.includes("simulation") || joined.includes("management")) return "strategy-games";
  if (joined.includes("adventure")) return "adventure-games";
  if (joined.includes("indie") || joined.includes("casual")) return "indie-games";
  if (joined.includes("action")) return "action-games";
  return "games";
}

interface SteamDetails {
  name?: string;
  developers?: string[];
  publishers?: string[];
  genres?: { description?: string }[];
  categories?: { description?: string }[];
  short_description?: string;
  header_image?: string;
  release_date?: { date?: string; coming_soon?: boolean };
  metacritic?: { score?: number };
  platforms?: Record<string, boolean>;
}

async function fetchSteamDetails(appId: string): Promise<SteamDetails | null> {
  try {
    const json = asRecord(await fetchJson(`https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&cc=us&l=en`, 12_000));
    const entry = asRecord(json?.[appId]);
    if (!entry || entry.success !== true) return null;
    return asRecord(entry.data) as SteamDetails | null;
  } catch {
    return null;
  }
}

interface CheapSharkDeal {
  storeID: string;
  dealID: string;
  price: string;
  retailPrice: string;
  savings?: string;
}

const CHEAPSHARK_BASE = "https://www.cheapshark.com/api/1.0";
// The public CheapShark API allows a limited number of calls per window. Every
// request is queued, spaced out and retried with backoff on HTTP 429 so a sync
// never bursts through the limit.
const CHEAPSHARK_MIN_INTERVAL_MS = Math.max(500, Number(process.env.CHEAPSHARK_MIN_INTERVAL_MS || 1300));
let cheapSharkQueue: Promise<unknown> = Promise.resolve();
let lastCheapSharkAt = 0;

function cheapSharkFetch(path: string, timeoutMs = 15_000): Promise<unknown> {
  const run = async (): Promise<unknown> => {
    let rateLimitHits = 0;
    while (true) {
      const wait = lastCheapSharkAt + CHEAPSHARK_MIN_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastCheapSharkAt = Date.now();
      const res = await fetch(`${CHEAPSHARK_BASE}${path}`, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429) {
        rateLimitHits++;
        if (rateLimitHits > 5) throw new Error("CheapShark is rate limiting requests (HTTP 429). Try again in a few minutes.");
        const retryAfter = Number(res.headers.get("retry-after"));
        const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : Math.min(45_000, 7_000 * rateLimitHits);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (!res.ok) throw new Error(`CheapShark request failed with HTTP ${res.status}`);
      const text = await res.text();
      try {
        lastCheapSharkAt = Date.now();
        return JSON.parse(text);
      } catch {
        throw new Error("CheapShark returned invalid JSON");
      }
    }
  };
  const next = cheapSharkQueue.then(run, run);
  cheapSharkQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function discoverCheapSharkGameIds(limit: number): Promise<string[]> {
  const storeIds = CHEAPSHARK_STORES.map((s) => s.cheapSharkStoreId).join(",");
  const lists: string[][] = [];
  for (const sortBy of ["Deal Rating", "Metacritic"]) {
    const url = `/deals?storeID=${storeIds}&pageSize=60&sortBy=${encodeURIComponent(sortBy)}&desc=1&upperPrice=70&lowerPrice=3`;
    const page = await cheapSharkFetch(url);
    if (!Array.isArray(page)) continue;
    const ids: string[] = [];
    for (const raw of page) {
      const rec = asRecord(raw);
      if (!rec) continue;
      const id = str(rec.gameID);
      const title = str(rec.title);
      if (!id || !title || ids.includes(id)) continue;
      if (SKIP_TITLE_WORDS.test(title)) continue;
      ids.push(id);
    }
    lists.push(ids);
  }
  // Round-robin between sort orders so both deal quality and critical acclaim are represented.
  const picked: string[] = [];
  let index = 0;
  while (picked.length < limit && lists.some((l) => index < l.length)) {
    for (const list of lists) {
      if (picked.length >= limit) break;
      const id = list[index];
      if (id && !picked.includes(id)) picked.push(id);
    }
    index++;
  }
  return picked;
}

async function syncCheapShark(options: { limit?: number; gameIds?: string[] } = {}): Promise<{ processed: number; created: number; updated: number; skipped: number; pricePoints: number; alertsTriggered: number; retailerIds: Map<string, string> }> {
  const now = new Date();
  const stats = { processed: 0, created: 0, updated: 0, skipped: 0, pricePoints: 0, alertsTriggered: 0, retailerIds: new Map<string, string>() };
  const storeMetaById = new Map<number, { logo?: string }>();

  // Store logos (optional enrichment; the sync still works if this call fails).
  try {
    const storesRaw = await cheapSharkFetch("/stores");
    if (Array.isArray(storesRaw)) {
      for (const s of storesRaw) {
        const rec = asRecord(s);
        const id = num(rec?.storeID);
        const images = asRecord(rec?.images);
        if (id != null && images) storeMetaById.set(id, { logo: str(images.logo) || undefined });
      }
    }
  } catch {
    // ignore logo enrichment failure
  }

  for (const r of CHEAPSHARK_STORES) {
    const db = await prisma.retailer.upsert({
      where: { slug: r.slug },
      create: {
        slug: r.slug, name: r.name, color: r.color, website: r.website, integrationType: "cheapshark-api", provider: "cheapshark",
        status: "CONNECTED", capabilities: JSON.stringify(["PC game catalog", "Live listed price", "Original list price", "Exact offer link via CheapShark"]),
        requiredEnv: "[]", isDemo: false, enabled: true, description: r.description, categories: JSON.stringify(["gaming"]),
      },
      update: { isDemo: false, enabled: true, provider: "cheapshark", integrationType: "cheapshark-api", description: r.description },
    });
    stats.retailerIds.set(String(r.cheapSharkStoreId), db.id);
    const meta = storeMetaById.get(r.cheapSharkStoreId!);
    const logoUrl = meta?.logo ? `https://www.cheapshark.com${meta.logo.startsWith("/") ? meta.logo : `/${meta.logo}`}` : null;
    if (logoUrl) await prisma.retailer.update({ where: { id: db.id }, data: { logoUrl } });
  }

  let gameIds = options.gameIds ?? [];
  if (gameIds.length === 0) {
    gameIds = await discoverCheapSharkGameIds(Math.min(60, Math.max(1, options.limit ?? 24)));
  }
  if (gameIds.length === 0) throw new Error("CheapShark returned no game listings for the connected stores.");

  const lastRefresh = dateKey(now);
  for (const gameId of gameIds) {
    try {
      const detail = asRecord(await cheapSharkFetch(`/games?id=${encodeURIComponent(gameId)}`));
      const info = asRecord(detail?.info);
      const rawDeals = Array.isArray(detail?.deals) ? detail.deals : [];
      const title = str(info?.title).replace(/\s+/g, " ").trim();
      if (!title) {
        stats.skipped++;
        continue;
      }
      // Keep the lowest current deal per connected store.
      const byStore = new Map<string, CheapSharkDeal>();
      for (const raw of rawDeals) {
        const rec = asRecord(raw);
        if (!rec) continue;
        const storeID = str(rec.storeID);
        if (!stats.retailerIds.has(storeID)) continue;
        const price = num(rec.price);
        const dealID = str(rec.dealID);
        if (price == null || price <= 0 || !dealID) continue;
        const deal: CheapSharkDeal = {
          storeID,
          dealID,
          price: str(rec.price),
          retailPrice: str(rec.retailPrice),
          savings: str(rec.savings),
        };
        const prev = byStore.get(storeID);
        if (!prev || Number(deal.price) < Number(prev.price)) byStore.set(storeID, deal);
      }
      const deals = [...byStore.values()];
      if (deals.length === 0) {
        stats.skipped++;
        continue;
      }

      const steamAppId = str(info?.steamAppID).trim();
      const steam = steamAppId ? await fetchSteamDetails(steamAppId) : null;
      const genres = (steam?.genres ?? []).map((g) => str(g?.description)).filter(Boolean);
      const categories = (steam?.categories ?? []).map((c) => str(c?.description)).filter(Boolean);
      const subcategory = genreToSubcategory(genres);
      const developers = (steam?.developers ?? []).filter(Boolean);
      const publishers = (steam?.publishers ?? []).filter(Boolean);
      const brand = publishers[0] || developers[0] || "Not specified";
      const model = developers[0] && publishers[0] && developers[0] !== publishers[0] ? developers[0] : null;
      const releaseDate = steam?.release_date?.date && !steam.release_date.coming_soon ? steam.release_date.date : null;

      const specs: Record<string, string> = { Platform: "PC (Windows)" };
      if (developers.length) specs.Developer = developers.join(", ");
      if (publishers.length) specs.Publisher = publishers.join(", ");
      if (releaseDate) specs["Release date"] = releaseDate;
      if (genres.length) specs.Genres = genres.join(", ");
      if (steam?.metacritic?.score) specs["Metacritic score"] = `${steam.metacritic.score}/100`;
      if (categories.length) specs.Features = categories.slice(0, 4).join(", ");
      specs["Price source"] = "CheapShark";

      const rawDescription = steam?.short_description ? stripHtml(steam.short_description) : "";
      const description = rawDescription
        ? truncateText(rawDescription, 900)
        : `${title} for PC — compare live listed prices from connected PC game stores. Prices are refreshed from CheapShark and show when they were last verified.`;
      const imageUrl = steam?.header_image || str(info?.thumb) || "/logo-mark.svg";

      const feeds = deals.map((d) => {
        const retailerId = stats.retailerIds.get(d.storeID);
        if (!retailerId) throw new Error("missing retailer");
        const price = Math.round(Number(d.price) * 100);
        const retail = Number(d.retailPrice);
        return {
          retailerId,
          price,
          originalPrice: Number.isFinite(retail) && Math.round(retail * 100) > price ? Math.round(retail * 100) : null,
          shippingCost: null,
          availability: "UNKNOWN",
          condition: "NEW",
          url: `https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(d.dealID)}`,
          affiliateUrl: null,
          destinationHost: "www.cheapshark.com",
          providerDealId: d.dealID,
          source: "CHEAPSHARK",
        } satisfies IngestOffer;
      });

      const res = await ingestProduct({
        externalKey: `cheapshark:${gameId}`,
        name: title,
        brand,
        model,
        categorySlug: subcategory,
        fallbackDepartment: "gaming",
        description,
        features: [...new Set([...genres, ...categories.slice(0, 4)])].slice(0, 8),
        specs,
        rating: null,
        reviewCount: null,
        ratingSource: null,
        imageUrl,
        imageAlt: `${title} cover art`,
        source: "cheapshark",
        variantSku: `CS-${gameId}-STD`,
        variantName: "Standard Edition",
        offers: feeds,
        now,
        extraTerms: ["pc game", "steam key", "digital download", steamAppId ? `steam app ${steamAppId}` : "", "game"],
      });
      stats.processed++;
      stats.pricePoints += res.pricePoints;
      stats.alertsTriggered += res.alertsTriggered;
      if (res.created) stats.created++;
      if (res.updated) stats.updated++;
    } catch (err) {
      stats.skipped++;
      await logError({ message: `CheapShark sync skipped game ${gameId}`, context: String(err), level: "warn" });
    }
  }

  if (stats.processed === 0) {
    throw new Error("CheapShark did not return usable offers for any game. Check the error log and retry the sync.");
  }

  // Mark every CheapShark retailer as connected after a successful cycle.
  await prisma.retailer.updateMany({
    where: { provider: "cheapshark" },
    data: { status: "CONNECTED", lastSyncAt: now, feedFreshnessAt: new Date(lastRefresh), lastError: null, enabled: true, isDemo: false },
  });
  return stats;
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// ── Apple connectors ─────────────────────────────────────────

const APPLE_CONFIG: Record<Exclude<BuiltinProvider, "cheapshark">, { retailerSlug: string; rssPath: string; lookupEntity?: string; source: string; limit: number }> = {
  "itunes-books": { retailerSlug: "apple-books", rssPath: "books/top-paid/25/books.json", source: "ITUNES_BOOKS", limit: 25 },
  "itunes-music": { retailerSlug: "apple-music", rssPath: "music/most-played/25/albums.json", source: "ITUNES_MUSIC", limit: 25 },
  "itunes-apps": { retailerSlug: "app-store", rssPath: "apps/top-paid/25/apps.json", source: "ITUNES_APPS", limit: 25 },
};

function upscaleArtwork(url: string): string {
  return url.replace(/\/\d+x\d+bb\.(jpg|png|jpeg|webp)$/i, "/600x600bb.$1");
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

async function syncApple(provider: Exclude<BuiltinProvider, "cheapshark">, options: { limit?: number } = {}): Promise<{ processed: number; created: number; updated: number; skipped: number; pricePoints: number; alertsTriggered: number }> {
  const cfg = APPLE_CONFIG[provider];
  const now = new Date();
  const stats = { processed: 0, created: 0, updated: 0, skipped: 0, pricePoints: 0, alertsTriggered: 0 };
  const retailer = await prisma.retailer.upsert({
    where: { slug: cfg.retailerSlug },
    create: {
      slug: cfg.retailerSlug,
      name: provider === "itunes-books" ? "Apple Books" : provider === "itunes-music" ? "Apple Music" : "App Store",
      color: provider === "itunes-books" ? "#ff9500" : provider === "itunes-music" ? "#fa2d48" : "#3b9cff",
      website: provider === "itunes-books" ? "https://books.apple.com" : provider === "itunes-music" ? "https://music.apple.com" : "https://apps.apple.com",
      integrationType: "apple-search-api", provider, status: "CONNECTED", requiredEnv: "[]", isDemo: false, enabled: true,
      capabilities: JSON.stringify(["Catalog", "List prices", "Exact product page URL"]),
      categories: JSON.stringify(provider === "itunes-apps" ? ["gaming", "technology"] : provider === "itunes-music" ? ["music"] : ["books"]),
    },
    update: { isDemo: false, enabled: true, provider, integrationType: "apple-search-api" },
  });

  const rss = asRecord(await fetchJson(`https://rss.applemarketingtools.com/api/v2/us/${cfg.rssPath}`));
  const feed = asRecord(rss?.feed);
  const results = Array.isArray(feed?.results) ? feed.results : [];
  const ids = results
    .map((r) => str(asRecord(r)?.id).trim())
    .filter(Boolean)
    .slice(0, Math.min(options.limit ?? cfg.limit, 50));
  if (ids.length === 0) throw new Error("Apple feed returned no product identifiers");

  const lookupUrl = `https://itunes.apple.com/lookup?id=${ids.join(",")}&country=us${cfg.lookupEntity ? `&entity=${cfg.lookupEntity}` : ""}`;
  const lookupRaw = asRecord(await fetchJson(lookupUrl, 25_000));
  const lookupItems = Array.isArray(lookupRaw?.results) ? lookupRaw.results : [];
  const allowedHosts = new Set(["books.apple.com", "music.apple.com", "apps.apple.com", "itunes.apple.com", "geo.music.apple.com"]);
  const limit = options.limit ?? cfg.limit;

  for (const raw of lookupItems.slice(0, limit)) {
    try {
      const item = asRecord(raw);
      if (!item) continue;
      const priceNum = provider === "itunes-music" ? (num(item.collectionPrice) ?? num(item.trackPrice)) : num(item.price);
      if (priceNum == null || priceNum <= 0) {
        stats.skipped++;
        continue;
      }
      const itemPrice = Math.round(priceNum * 100);
      const rawUrl = provider === "itunes-music" ? str(item.collectionViewUrl || item.trackViewUrl) : str(item.trackViewUrl);
      let productUrl = "";
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === "https:" && allowedHosts.has(parsed.hostname)) productUrl = parsed.toString();
      } catch {
        productUrl = "";
      }
      if (!productUrl) {
        stats.skipped++;
        continue;
      }
      const artwork = upscaleArtwork(str(item.artworkUrl100 || item.artworkUrl60 || item.artworkUrl512));
      const artworkFallback = artwork || "/logo-mark.svg";
      stats.processed++;

      const offerBase = {
        retailerId: retailer.id,
        price: itemPrice,
        originalPrice: null,
        shippingCost: 0,
        availability: "IN_STOCK",
        condition: "NEW",
        url: productUrl,
        affiliateUrl: null,
        destinationHost: hostOf(productUrl),
        source: cfg.source,
      } satisfies Omit<IngestOffer, "providerDealId">;

      if (provider === "itunes-books") {
        const trackId = str(item.trackId || item.id);
        const name = str(item.trackName || item.trackCensoredName || item.collectionName);
        const author = str(item.artistName) || "Unknown author";
        if (!trackId || !name) { stats.skipped++; continue; }
        const genresRaw = Array.isArray(item.genres) ? item.genres.map((g) => str(g)) : [str(item.primaryGenreName)].filter(Boolean);
        const genres = genresRaw.length ? genresRaw : ["Books"];
        const genreText = genres.join(" ").toLowerCase();
        let subcategory = "ebooks";
        if (/\b(business|economics|finance|management|leadership)\b/.test(genreText)) subcategory = "business";
        else if (/\b(self-help|self-improvement|personal growth|motivation)\b/.test(genreText)) subcategory = "self-development";
        else if (/\b(textbook|education|study|teaching|reference)\b/.test(genreText)) subcategory = "education";
        else if (/\b(children|kids|young adult)\b/.test(genreText)) subcategory = "childrens-books";
        else if (/\b(fiction|mystery|romance|thriller|fantasy|sci-fi|science fiction|horror|literary)\b/.test(genreText)) subcategory = "fiction";
        else if (/\b(biography|history|science|politics|philosophy|nonfiction|non-fiction)\b/.test(genreText)) subcategory = "nonfiction";
        const desc = stripHtml(str(item.description)) || `${name} by ${author}, available as an e-book from Apple Books.`;
        const specs: Record<string, string> = { Format: "E-book", Author: author, Genres: genres.slice(0, 3).join(", ") };
        if (item.releaseDate) specs["Published"] = new Date(str(item.releaseDate)).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
        specs["Price source"] = "Apple Books";
        const res = await ingestProduct({
          externalKey: `itunes:book:${trackId}`,
          name,
          brand: author,
          model: null,
          categorySlug: subcategory,
          fallbackDepartment: "books",
          description: truncateText(desc, 900),
          features: genres.slice(0, 5),
          specs,
          rating: null,
          reviewCount: null,
          ratingSource: null,
          imageUrl: artworkFallback,
          imageAlt: `Cover of ${name} by ${author}`,
          source: "itunes",
          variantSku: `APL-BOOK-${trackId}`,
          variantName: "E-book",
          offers: [{ ...offerBase, providerDealId: trackId }],
          now,
          extraTerms: ["ebook", "e-book", "book", "kindle alternative", "apple books"],
        });
        stats.created += res.created ? 1 : 0;
        stats.updated += res.updated ? 1 : 0;
        stats.pricePoints += res.pricePoints;
        stats.alertsTriggered += res.alertsTriggered;
      } else if (provider === "itunes-music") {
        const collectionId = str(item.collectionId || item.trackId || item.id);
        const name = str(item.collectionName || item.trackName || item.trackCensoredName);
        const artist = str(item.artistName) || "Unknown artist";
        if (!collectionId || !name) { stats.skipped++; continue; }
        const genre = str(item.primaryGenreName) || "Music";
        const trackCount = num(item.trackCount);
        const specs: Record<string, string> = { Format: "Digital album", Artist: artist, Genre: genre };
        if (trackCount != null) specs.Tracks = String(trackCount);
        if (item.releaseDate) specs.Released = new Date(str(item.releaseDate)).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
        if (item.copyright) specs.Copyright = truncateText(str(item.copyright), 160);
        specs["Price source"] = "Apple Music / iTunes Store";
        const desc = `${name} by ${artist} — ${trackCount ? `${trackCount}-track ` : ""}digital album in ${genre}. Buy the album from Apple Music / iTunes Store.`;
        const res = await ingestProduct({
          externalKey: `itunes:album:${collectionId}`,
          name: `${name}`,
          brand: artist,
          model: null,
          categorySlug: "albums",
          fallbackDepartment: "music",
          description: desc,
          features: [genre, "Digital album", "Apple Music"].filter(Boolean),
          specs,
          rating: null,
          reviewCount: null,
          ratingSource: null,
          imageUrl: artworkFallback,
          imageAlt: `Cover art for ${name} by ${artist}`,
          source: "itunes",
          variantSku: `APL-ALBUM-${collectionId}`,
          variantName: "Digital album",
          offers: [{ ...offerBase, providerDealId: collectionId }],
          now,
          extraTerms: ["album", "music", "song", "record", "itunes", genre],
        });
        stats.created += res.created ? 1 : 0;
        stats.updated += res.updated ? 1 : 0;
        stats.pricePoints += res.pricePoints;
        stats.alertsTriggered += res.alertsTriggered;
      } else {
        const trackId = str(item.trackId || item.id);
        const name = str(item.trackName || item.trackCensoredName);
        const developer = str(item.artistName || item.sellerName) || "Unknown developer";
        if (!trackId || !name) { stats.skipped++; continue; }
        const genresRaw = Array.isArray(item.genres) ? item.genres.map((g) => str(g)) : [];
        const genre = str(item.primaryGenreName) || genresRaw[0] || "App";
        const isGame = /game/i.test(genre) || genresRaw.some((g) => /game/i.test(g));
        const categorySlug = isGame ? "games" : "tech-accessories";
        const department = isGame ? "gaming" : "technology";
        const ratingVal = num(item.averageUserRating);
        const ratingCount = num(item.userRatingCount);
        const desc = stripHtml(str(item.description)) || `${name} by ${developer}, available on the App Store.`;
        const specs: Record<string, string> = { Platform: "iPhone & iPad", Developer: developer, Category: genre, "Price source": "App Store" };
        if (item.contentAdvisoryRating) specs["Age rating"] = str(item.contentAdvisoryRating);
        if (item.minimumOsVersion) specs["Requires iOS"] = str(item.minimumOsVersion);
        if (ratingVal != null && ratingCount != null && ratingCount > 0) specs["App Store rating"] = `${ratingVal.toFixed(1)} / 5 from ${ratingCount.toLocaleString("en-US")} ratings`;
        const res = await ingestProduct({
          externalKey: `itunes:app:${trackId}`,
          name,
          brand: developer,
          model: null,
          categorySlug,
          fallbackDepartment: department,
          description: truncateText(desc, 900),
          features: [...new Set([genre, ...genresRaw, "iOS app"])].slice(0, 6),
          specs,
          rating: ratingVal != null && ratingCount != null && ratingCount > 0 ? Math.min(5, Math.round(ratingVal * 10) / 10) : null,
          reviewCount: ratingVal != null && ratingCount != null && ratingCount > 0 ? Math.round(ratingCount) : null,
          ratingSource: ratingVal != null && ratingCount ? "App Store" : null,
          imageUrl: artworkFallback,
          imageAlt: `${name} app icon`,
          source: "itunes",
          variantSku: `APL-APP-${trackId}`,
          variantName: "App download",
          offers: [{ ...offerBase, providerDealId: trackId }],
          now,
          extraTerms: ["app", "ios app", "iphone", "ipad", genre, isGame ? "mobile game" : "utility"],
        });
        stats.created += res.created ? 1 : 0;
        stats.updated += res.updated ? 1 : 0;
        stats.pricePoints += res.pricePoints;
        stats.alertsTriggered += res.alertsTriggered;
      }
    } catch (err) {
      stats.skipped++;
      await logError({ message: `Apple catalog sync skipped an item (${provider})`, context: String(err), level: "warn" });
    }
  }

  if (stats.processed === 0) {
    throw new Error("Apple catalog feed returned no usable products. Existing verified offers were left untouched.");
  }

  await prisma.retailer.update({
    where: { id: retailer.id },
    data: { status: "CONNECTED", lastSyncAt: now, feedFreshnessAt: now, lastError: null, enabled: true, isDemo: false },
  });
  return stats;
}

// ── Public orchestration ─────────────────────────────────────

export interface CatalogSyncResult {
  provider: BuiltinProvider;
  status: "SUCCESS" | "ERROR";
  processed: number;
  created: number;
  updated: number;
  skipped: number;
  pricePoints: number;
  alertsTriggered: number;
  message: string;
}

export async function syncCatalogProvider(
  provider: BuiltinProvider,
  options: { limit?: number; gameIds?: string[]; logJob?: boolean } = {}
): Promise<CatalogSyncResult> {
  const logJob = options.logJob !== false;
  const job = logJob
    ? await prisma.syncJob.create({ data: { provider, status: "RUNNING" } }).catch(() => null)
    : null;
  const started = Date.now();
  try {
    const stats =
      provider === "cheapshark"
        ? await syncCheapShark({ limit: options.limit, gameIds: options.gameIds })
        : await syncApple(provider, { limit: options.limit });
    const result: CatalogSyncResult = {
      provider,
      status: "SUCCESS",
      processed: stats.processed,
      created: stats.created,
      updated: stats.updated,
      skipped: stats.skipped,
      pricePoints: stats.pricePoints,
      alertsTriggered: stats.alertsTriggered,
      message: `Synced ${stats.processed} listings (${stats.created} new, ${stats.updated} updated, ${stats.skipped} skipped) in ${Math.round((Date.now() - started) / 1000)}s.`,
    };
    if (job) {
      await prisma.syncJob.update({
        where: { id: job.id },
        data: {
          status: "SUCCESS",
          processed: stats.processed,
          createdCount: stats.created,
          updatedCount: stats.updated,
          skipped: stats.skipped,
          pricePoints: stats.pricePoints,
          alertsTriggered: stats.alertsTriggered,
          message: result.message,
          finishedAt: new Date(),
        },
      }).catch(() => undefined);
    }
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const providersRetailers = BUILTIN_PROVIDERS.find((p) => p.provider === provider)?.retailerSlugs ?? [];
    await prisma.retailer.updateMany({
      where: { slug: { in: providersRetailers } },
      data: { status: "ERROR", lastSyncAt: new Date(), lastError: message.slice(0, 400) },
    }).catch(() => undefined);
    if (job) {
      await prisma.syncJob.update({ where: { id: job.id }, data: { status: "ERROR", message: message.slice(0, 400), finishedAt: new Date() } }).catch(() => undefined);
    }
    await logError({ message: `Catalog sync failed (${provider})`, context: message, path: "/api/admin/integrations" });
    return {
      provider,
      status: "ERROR",
      processed: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      pricePoints: 0,
      alertsTriggered: 0,
      message: `Sync failed: ${message}`,
    };
  }
}

export async function syncAllBuiltInProviders(options: { limit?: number; logJob?: boolean } = {}): Promise<CatalogSyncResult[]> {
  const out: CatalogSyncResult[] = [];
  for (const p of BUILTIN_PROVIDERS) {
    out.push(await syncCatalogProvider(p.provider, { limit: options.limit, logJob: options.logJob }));
  }
  return out;
}

/** Bootstrap taxonomy, connected/target retailers and built-in aliases. */
export async function bootstrapCatalog(): Promise<void> {
  await ensureTaxonomy();
  await ensureRetailers();
  await ensureBuiltinAliases();
}
