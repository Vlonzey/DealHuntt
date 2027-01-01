/**
 * DEAL HUNT bootstrap + catalog sync.
 *
 * This seed never creates sample products, prices, reviews or users.
 * It:
 *   1. Removes legacy sample/demo rows (products, retailers, categories and
 *      demo accounts) while preserving real shopper accounts.
 *   2. Installs the department taxonomy (19 departments + subcategories),
 *      connected retailer sources and built-in search aliases.
 *   3. Optionally creates an administrator from ADMIN_EMAIL / ADMIN_PASSWORD.
 *   4. Pulls live catalog data from the credential-free connected sources
 *      (CheapShark for PC game stores, Apple Books / Music / App Store).
 *
 * Run with: npm run db:seed   (or npm run setup)
 * Set SEED_SKIP_SYNC=1 to skip the network sync (taxonomy + admin only).
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { DEPARTMENTS, DEPARTMENT_SLUGS } from "./data/taxonomy";
import {
  bootstrapCatalog,
  syncAllBuiltInProviders,
} from "../src/lib/catalog-sync";

const prisma = new PrismaClient();

const LEGACY_DEMO_EMAILS = [
  "admin@dealhunt.demo",
  "shopper@dealhunt.demo",
  "plus@dealhunt.demo",
  "jordan@example.com",
];

async function removeLegacyDemoData(): Promise<void> {
  // Legacy demo users (and their cascaded rows).
  await prisma.user.deleteMany({ where: { email: { in: LEGACY_DEMO_EMAILS } } });

  // Legacy sample products (cascade removes offers, price points, wishlist rows...).
  await prisma.product.deleteMany({ where: { isDemo: true } });
  await prisma.retailer.deleteMany({ where: { isDemo: true } });
  // SQLite LIKE (used by `contains`) is case-insensitive for ASCII, so this
  // also removes legacy "DEMO" snapshots.
  await prisma.pricePoint.deleteMany({ where: { source: { contains: "DEMO" } } });

  // Remove catalog categories that are not part of the current taxonomy.
  const validSlugs = new Set<string>();
  for (const dept of DEPARTMENTS) {
    validSlugs.add(dept.slug);
    for (const sub of dept.subcategories) validSlugs.add(sub.slug);
  }
  await prisma.category.deleteMany({
    where: {
      slug: { notIn: [...validSlugs] },
      products: { none: {} },
      children: { none: {} },
    },
  });

  // Legacy sandbox subscriptions are not real paid subscriptions.
  await prisma.subscription.updateMany({
    where: { provider: "sandbox" },
    data: { plan: "FREE", status: "ACTIVE", provider: "none", cancelAtPeriodEnd: false, currentPeriodEnd: null },
  });

  // Legacy seed activity that is not tied to a real user action.
  await prisma.analyticsEvent.deleteMany({ where: { userId: null, type: { in: ["SEARCH", "PRODUCT_VIEW", "DEAL_CLICK"] } } });
  await prisma.searchHistory.deleteMany({ where: { userId: null } });
}

async function ensureAdmin(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.log("· ADMIN_EMAIL / ADMIN_PASSWORD not set — skipping administrator bootstrap.");
    return;
  }
  if (password.length < 10) {
    throw new Error("ADMIN_PASSWORD must be at least 10 characters.");
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const usernameBase = email.split("@")[0].replace(/[^a-z0-9_]/g, "_").slice(0, 20) || "admin";
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: "ADMIN", passwordHash, emailVerified: existing.emailVerified ?? new Date() },
    });
    console.log(`✓ Administrator ensured: ${email}`);
    return;
  }
  let username = usernameBase;
  let n = 1;
  while (await prisma.user.findUnique({ where: { username }, select: { id: true } })) {
    username = `${usernameBase.slice(0, 16)}_${n++}`;
  }
  await prisma.user.create({
    data: {
      email,
      username,
      displayName: "DEAL HUNT Admin",
      passwordHash,
      role: "ADMIN",
      emailVerified: new Date(),
      preferences: {
        create: {
          theme: "dark",
          accent: "green",
          preferredCategories: JSON.stringify(["gaming", "books"]),
        },
      },
      subscription: { create: { plan: "FREE", status: "ACTIVE", provider: "admin" } },
    },
  });
  console.log(`✓ Administrator created: ${email} (username: ${username})`);
}

async function main() {
  console.log("DEAL HUNT — bootstrap");
  await removeLegacyDemoData();
  await bootstrapCatalog();
  const departments = await prisma.category.count({ where: { isDepartment: true } });
  const subcategories = await prisma.category.count({ where: { isDepartment: false, parentId: { not: null } } });
  console.log(`✓ Taxonomy: ${departments} departments, ${subcategories} subcategories (${DEPARTMENT_SLUGS.length} departments defined)`);
  await ensureAdmin();

  if (process.env.SEED_SKIP_SYNC === "1") {
    console.log("· SEED_SKIP_SYNC=1 — skipping live catalog sync.");
    return;
  }

  const limit = Number(process.env.SEED_GAME_LIMIT || "45");
  console.log(`→ Syncing connected catalog sources (CheapShark limit ${limit}, Apple Books / Music / App Store)…`);
  const results = await syncAllBuiltInProviders({ limit: Number.isFinite(limit) && limit > 0 ? limit : 45 });
  for (const r of results) {
    console.log(`  ${r.status === "SUCCESS" ? "✓" : "✗"} ${r.provider}: ${r.message}`);
  }
  const counts = await Promise.all([
    prisma.product.count({ where: { isActive: true, isDemo: false } }),
    prisma.offer.count({ where: { isDemo: false, retailer: { isDemo: false, enabled: true } } }),
    prisma.retailer.count({ where: { enabled: true, isDemo: false, status: "CONNECTED" } }),
    prisma.pricePoint.count(),
  ]);
  console.log(`Catalog: ${counts[0]} products · ${counts[1]} offers · ${counts[2]} connected retailers · ${counts[3]} verified price snapshots`);
  if (results.every((r) => r.status === "ERROR")) {
    console.warn("⚠ All live sources failed. The app will show honest empty states until a sync succeeds. Check network access and retry from Admin → Integrations.");
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
