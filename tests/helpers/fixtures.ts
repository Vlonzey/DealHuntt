import type { Category, Offer, Product, ProductVariant, Retailer } from "@prisma/client";
import { prisma } from "../../src/lib/prisma";
import type { CurrentUser } from "../../src/lib/auth";

export const DAY = 86_400_000;
export const TEST_DATABASE_URL = "file:./test.db";

export function assertTestDatabase() {
  if (process.env.DATABASE_URL !== TEST_DATABASE_URL) {
    throw new Error(`Tests must run against ${TEST_DATABASE_URL}, got ${String(process.env.DATABASE_URL)}`);
  }
}

/** Remove every row from the test database (children first). */
export async function resetDb() {
  assertTestDatabase();
  await prisma.adminAuditLog.deleteMany();
  await prisma.syncJob.deleteMany();
  await prisma.productAlias.deleteMany();
  await prisma.analyticsEvent.deleteMany();
  await prisma.affiliateClick.deleteMany();
  await prisma.pricePoint.deleteMany();
  await prisma.paymentEvent.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.priceAlert.deleteMany();
  await prisma.wishlistItem.deleteMany();
  await prisma.collection.deleteMany();
  await prisma.savedPrompt.deleteMany();
  await prisma.searchHistory.deleteMany();
  await prisma.promptConversation.deleteMany();
  await prisma.session.deleteMany();
  await prisma.emailOutbox.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.userPreferences.deleteMany();
  await prisma.featuredDeal.deleteMany();
  await prisma.offer.deleteMany();
  await prisma.productVariant.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.retailer.deleteMany();
  await prisma.errorLog.deleteMany();
  await prisma.user.deleteMany();
}

// ── Users ────────────────────────────────────────────────────

let userCounter = 0;

export async function createUser(opts: {
  email?: string;
  username?: string;
  displayName?: string;
  role?: "USER" | "ADMIN";
  plan?: "FREE" | "PLUS";
  status?: string;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: Date | null;
  emailVerified?: boolean;
  notifyPriceAlerts?: boolean;
  notifyWishlist?: boolean;
  notifySubscription?: boolean;
} = {}): Promise<CurrentUser> {
  assertTestDatabase();
  userCounter += 1;
  const email = opts.email ?? `user${userCounter}@test.example`;
  const username = opts.username ?? `user_${userCounter}`;
  const user = await prisma.user.create({
    data: {
      email,
      username,
      displayName: opts.displayName ?? `Test User ${userCounter}`,
      passwordHash: "test-password-hash-not-used",
      role: opts.role ?? "USER",
      emailVerified: opts.emailVerified === false ? null : new Date(),
      preferences: {
        create: {
          theme: "dark",
          accent: "green",
          notifyPriceAlerts: opts.notifyPriceAlerts ?? true,
          notifyWishlist: opts.notifyWishlist ?? true,
          notifySubscription: opts.notifySubscription ?? true,
        },
      },
      subscription: {
        create: {
          plan: opts.plan ?? "FREE",
          status: opts.status ?? "ACTIVE",
          provider: "none",
          cancelAtPeriodEnd: opts.cancelAtPeriodEnd ?? false,
          currentPeriodEnd: opts.currentPeriodEnd ?? null,
          lastVerifiedAt: new Date(),
        },
      },
    },
    include: { preferences: true, subscription: true },
  });
  return user;
}

/** Re-read a user with preferences + subscription (the CurrentUser shape) after changes. */
export async function freshUser(userId: string): Promise<CurrentUser> {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { preferences: true, subscription: true },
  });
}

// ── Catalog ──────────────────────────────────────────────────

export interface CatalogFixture {
  categories: { technology: Category; footwear: Category; accessories: Category };
  retailers: { amazon: Retailer; walmart: Retailer };
  headphones: {
    product: Product;
    black: ProductVariant;
    white: ProductVariant;
    blackAmazonOffer: Offer;
    blackWalmartOffer: Offer;
    whiteAmazonOffer: Offer;
  };
  shoes: {
    product: Product;
    blue: ProductVariant;
    walmartOffer: Offer;
    amazonOffer: Offer;
  };
  backpack: {
    product: Product;
    variant: ProductVariant;
    amazonOffer: Offer;
  };
  outOfStock: {
    product: Product;
    variant: ProductVariant;
    amazonOffer: Offer;
  };
  inactive: {
    product: Product;
    variant: ProductVariant;
    amazonOffer: Offer;
  };
}

const now = () => Date.now();
const ago = (days: number) => new Date(now() - days * DAY);

/**
 * Deterministic catalog used by database-backed tests. All prices are in cents.
 * Mirrors real verified catalog records (non-demo, connected retailers).
 */
export async function createCatalog(): Promise<CatalogFixture> {
  assertTestDatabase();

  const technology = await prisma.category.create({
    data: { slug: "technology", name: "Technology", tagline: "Tech that earns its place.", description: "Audio, desk and gaming gear.", icon: "Laptop", color: "#4da3ff", sortOrder: 1 },
  });
  const footwear = await prisma.category.create({
    data: { slug: "footwear", name: "Footwear", tagline: "Comfort for every step.", description: "Running shoes, sneakers and more.", icon: "Footprints", color: "#c8ff3d", sortOrder: 2 },
  });
  const accessories = await prisma.category.create({
    data: { slug: "accessories", name: "Accessories", tagline: "Everyday carry.", description: "Bags and essentials.", icon: "Backpack", color: "#a78bfa", sortOrder: 3 },
  });

  const walmart = await prisma.retailer.create({
    data: { slug: "walmart", name: "Walmart", color: "#4da3ff", website: "https://www.walmart.com", status: "CONNECTED", isDemo: false, enabled: true },
  });
  const amazon = await prisma.retailer.create({
    data: { slug: "amazon", name: "Amazon", color: "#ffb23e", website: "https://www.amazon.com", status: "DEMO", isDemo: false },
  });

  // ── Product A: headphones (two variants) ───────────────────
  const hp = await prisma.product.create({
    data: {
      slug: "aurel-quiet-wireless-headphones",
      name: "Aurel Quiet Wireless Headphones",
      brand: "Aurel",
      categoryId: technology.id,
      description: "Over-ear wireless headphones with active noise cancelling and 30-hour battery life.",
      features: JSON.stringify(["Wireless", "Noise cancelling", "Bluetooth 5.3"]),
      specs: JSON.stringify({ Battery: "30 hours", Connectivity: "Bluetooth" }),
      rating: 4.6,
      reviewCount: 128,
      imageUrl: "/images/products/headphones.jpg",
      imageAlt: "Aurel Quiet Wireless Headphones",
      isDemo: false,
      createdAt: ago(5),
    },
  });
  const black = await prisma.productVariant.create({
    data: { productId: hp.id, name: "Midnight Black", color: "Black", sku: "T-HP-BLK", sortOrder: 0 },
  });
  const white = await prisma.productVariant.create({
    data: { productId: hp.id, name: "Arctic White", color: "White", sku: "T-HP-WHT", sortOrder: 1 },
  });
  const blackAmazonOffer = await prisma.offer.create({
    data: { productId: hp.id, variantId: black.id, retailerId: amazon.id, price: 12000, originalPrice: 15000, shippingCost: 0, availability: "IN_STOCK", url: "https://www.amazon.com/dp/DEMO-HP-BLK", isDemo: false },
  });
  const blackWalmartOffer = await prisma.offer.create({
    data: { productId: hp.id, variantId: black.id, retailerId: walmart.id, price: 12500, originalPrice: 15000, shippingCost: 599, availability: "IN_STOCK", url: "https://www.walmart.com/ip/DEMO-HP-BLK", isDemo: false },
  });
  const whiteAmazonOffer = await prisma.offer.create({
    data: { productId: hp.id, variantId: white.id, retailerId: amazon.id, price: 11000, originalPrice: 15000, shippingCost: 0, availability: "IN_STOCK", url: "https://www.amazon.com/dp/DEMO-HP-WHT", isDemo: false },
  });

  // Price history: black has 380 days of history, white only 20 days.
  await prisma.pricePoint.createMany({
    data: [
      { offerId: blackAmazonOffer.id, productId: hp.id, variantId: black.id, price: 15000, recordedAt: ago(380), source: "CATALOG" },
      { offerId: blackAmazonOffer.id, productId: hp.id, variantId: black.id, price: 14500, recordedAt: ago(200), source: "CATALOG" },
      { offerId: blackAmazonOffer.id, productId: hp.id, variantId: black.id, price: 14000, recordedAt: ago(100), source: "CATALOG" },
      { offerId: blackAmazonOffer.id, productId: hp.id, variantId: black.id, price: 13000, recordedAt: ago(10), source: "CATALOG" },
      { offerId: blackAmazonOffer.id, productId: hp.id, variantId: black.id, price: 12000, recordedAt: ago(0), source: "CATALOG" },
      { offerId: whiteAmazonOffer.id, productId: hp.id, variantId: white.id, price: 12000, recordedAt: ago(40), source: "CATALOG" },
      { offerId: whiteAmazonOffer.id, productId: hp.id, variantId: white.id, price: 11000, recordedAt: ago(20), source: "CATALOG" },
      { offerId: whiteAmazonOffer.id, productId: hp.id, variantId: white.id, price: 11000, recordedAt: ago(0), source: "CATALOG" },
    ],
  });

  // ── Product B: running shoes ───────────────────────────────
  const runner = await prisma.product.create({
    data: {
      slug: "stride-daily-runner",
      name: "Stride Daily Runner",
      brand: "Stride",
      categoryId: footwear.id,
      description: "Cushioned daily running shoes for road miles.",
      features: JSON.stringify(["Cushioned", "Breathable"]),
      specs: JSON.stringify({ Drop: "8mm" }),
      rating: 4.2,
      reviewCount: 64,
      imageUrl: "/images/products/runner.jpg",
      imageAlt: "Stride Daily Runner",
      isDemo: false,
      createdAt: ago(2),
    },
  });
  const blue = await prisma.productVariant.create({
    data: { productId: runner.id, name: "Signal Blue / Size 10", color: "Blue", size: "10", sku: "T-RS-BLU", sortOrder: 0 },
  });
  const walmartOffer = await prisma.offer.create({
    data: { productId: runner.id, variantId: blue.id, retailerId: walmart.id, price: 7000, originalPrice: 9000, shippingCost: 0, availability: "IN_STOCK", url: "https://www.walmart.com/ip/DEMO-RS-BLU", isDemo: false },
  });
  const amazonOffer = await prisma.offer.create({
    data: { productId: runner.id, variantId: blue.id, retailerId: amazon.id, price: 7500, originalPrice: 9000, shippingCost: 0, availability: "IN_STOCK", url: "https://www.amazon.com/dp/DEMO-RS-BLU", isDemo: false },
  });

  // ── Product C: backpack (featured, no discount) ────────────
  const pack = await prisma.product.create({
    data: {
      slug: "trailhead-daypack-20l",
      name: "Trailhead Daypack 20L",
      brand: "Trailhead",
      categoryId: accessories.id,
      description: "Water-resistant 20L daypack with a padded laptop sleeve.",
      features: JSON.stringify(["Water-resistant", "Laptop sleeve"]),
      specs: JSON.stringify({ Capacity: "20L" }),
      rating: 4.8,
      reviewCount: 210,
      imageUrl: "/images/products/daypack.jpg",
      imageAlt: "Trailhead Daypack 20L",
      isDemo: false,
      createdAt: ago(10),
      featuredDeal: { create: { note: "Editor pick", active: true } },
    },
  });
  const packVariant = await prisma.productVariant.create({
    data: { productId: pack.id, name: "Slate", color: "Slate", sku: "T-BP-SLT", sortOrder: 0 },
  });
  const packAmazonOffer = await prisma.offer.create({
    data: { productId: pack.id, variantId: packVariant.id, retailerId: amazon.id, price: 4500, originalPrice: null, shippingCost: 0, availability: "IN_STOCK", url: "https://www.amazon.com/dp/DEMO-BP-SLT", isDemo: false },
  });

  // ── Product F: out of stock everywhere ─────────────────────
  const oos = await prisma.product.create({
    data: {
      slug: "vault-court-sneaker",
      name: "Vault Court Sneaker",
      brand: "Vault",
      categoryId: footwear.id,
      description: "Leather court sneakers, currently between drops.",
      features: JSON.stringify(["Leather"]),
      specs: JSON.stringify({ Upper: "Leather" }),
      rating: 4.0,
      reviewCount: 12,
      imageUrl: "/images/products/court.jpg",
      imageAlt: "Vault Court Sneaker",
      isDemo: false,
      createdAt: ago(1),
    },
  });
  const oosVariant = await prisma.productVariant.create({
    data: { productId: oos.id, name: "White / Size 9", color: "White", size: "9", sku: "T-VC-WHT", sortOrder: 0 },
  });
  const oosOffer = await prisma.offer.create({
    data: { productId: oos.id, variantId: oosVariant.id, retailerId: amazon.id, price: 9900, originalPrice: 12000, shippingCost: 0, availability: "OUT_OF_STOCK", url: "https://www.amazon.com/dp/DEMO-VC-WHT", isDemo: false },
  });

  // ── Product D: inactive (must never appear in search) ──────
  const retired = await prisma.product.create({
    data: {
      slug: "retired-demo-product",
      name: "Retired Demo Headphones",
      brand: "Aurel",
      categoryId: technology.id,
      description: "Discontinued sample product.",
      features: JSON.stringify(["Wireless"]),
      specs: JSON.stringify({}),
      rating: 3.5,
      reviewCount: 2,
      imageUrl: "/images/products/retired.jpg",
      imageAlt: "Retired Demo Headphones",
      isDemo: false,
      isActive: false,
      createdAt: ago(30),
    },
  });
  const retiredVariant = await prisma.productVariant.create({
    data: { productId: retired.id, name: "Black", color: "Black", sku: "T-RET-BLK", sortOrder: 0 },
  });
  const retiredOffer = await prisma.offer.create({
    data: { productId: retired.id, variantId: retiredVariant.id, retailerId: amazon.id, price: 1000, originalPrice: 2000, shippingCost: 0, availability: "IN_STOCK", url: "https://www.amazon.com/dp/DEMO-RET", isDemo: false },
  });

  return {
    categories: { technology, footwear, accessories },
    retailers: { amazon, walmart },
    headphones: { product: hp, black, white, blackAmazonOffer, blackWalmartOffer, whiteAmazonOffer },
    shoes: { product: runner, blue, walmartOffer, amazonOffer },
    backpack: { product: pack, variant: packVariant, amazonOffer: packAmazonOffer },
    outOfStock: { product: oos, variant: oosVariant, amazonOffer: oosOffer },
    inactive: { product: retired, variant: retiredVariant, amazonOffer: retiredOffer },
  };
}

/** Create a simple active product with one variant and one in-stock Amazon offer. */
export async function createExtraProduct(index: number, categorySlug = "technology") {
  assertTestDatabase();
  const category = await prisma.category.findUniqueOrThrow({ where: { slug: categorySlug } });
  const retailer = await prisma.retailer.findFirstOrThrow({ where: { enabled: true }, orderBy: { slug: "asc" } });
  const product = await prisma.product.create({
    data: {
      slug: `extra-product-${index}`,
      name: `Extra Product ${index}`,
      brand: `ExtraBrand${index}`,
      categoryId: category.id,
      description: `Extra test product ${index}.`,
      features: JSON.stringify([]),
      specs: JSON.stringify({}),
      rating: 4.0,
      reviewCount: 5,
      imageUrl: "/images/products/extra.jpg",
      imageAlt: `Extra Product ${index}`,
      isDemo: false,
    },
  });
  const variant = await prisma.productVariant.create({
    data: { productId: product.id, name: "Default", sku: `EXTRA-${index}`, sortOrder: 0 },
  });
  const offer = await prisma.offer.create({
    data: { productId: product.id, variantId: variant.id, retailerId: retailer.id, price: 5000 + index * 100, originalPrice: null, shippingCost: 0, availability: "IN_STOCK", url: `https://www.amazon.com/dp/EXTRA-${index}`, isDemo: false },
  });
  return { product, variant, offer };
}
