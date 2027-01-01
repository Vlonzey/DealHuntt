import { prisma } from "./prisma";
import { getEntitlements } from "./entitlements";
import { PRODUCT_INCLUDE, serializeProductCard, type ProductCard } from "./search";
import type { CurrentUser } from "./auth";

export class WishlistError extends Error {
  code: string;
  status: number;
  extra: Record<string, unknown>;
  constructor(message: string, code: string, status = 400, extra: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export interface WishlistEntry {
  id: string;
  productId: string;
  collectionId: string | null;
  note: string | null;
  createdAt: string;
  card: ProductCard | null;
}

export interface CollectionSummary {
  id: string;
  name: string;
  description: string | null;
  itemCount: number;
  createdAt: string;
}

export interface WishlistData {
  items: WishlistEntry[];
  collections: CollectionSummary[];
  limits: { wishlist: number; collections: number; notes: boolean; isPlus: boolean; plan: string };
  usage: { wishlist: number; collections: number };
}

export async function getWishlistData(user: CurrentUser): Promise<WishlistData> {
  const ent = getEntitlements(user.subscription);
  const [items, collections] = await Promise.all([
    prisma.wishlistItem.findMany({
      where: { userId: user.id },
      include: { product: { include: PRODUCT_INCLUDE } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.collection.findMany({
      where: { userId: user.id },
      include: { _count: { select: { items: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const collectionIds = new Set(collections.map((c) => c.id));
  return {
    items: items.map((item) => ({
      id: item.id,
      productId: item.productId,
      collectionId: item.collectionId && collectionIds.has(item.collectionId) ? item.collectionId : null,
      note: item.note,
      createdAt: item.createdAt.toISOString(),
      card: item.product.isActive && !item.product.isDemo ? serializeProductCard(item.product) : null,
    })),
    collections: collections.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      itemCount: c._count.items,
      createdAt: c.createdAt.toISOString(),
    })),
    limits: {
      wishlist: ent.limits.wishlist,
      collections: ent.limits.collections,
      notes: ent.limits.notes,
      isPlus: ent.isPlus,
      plan: ent.plan,
    },
    usage: { wishlist: items.length, collections: collections.length },
  };
}

/** Lightweight productId → wishlistItemId map used by the client wishlist provider. */
export async function getWishlistIdMap(userId: string): Promise<Record<string, string>> {
  const items = await prisma.wishlistItem.findMany({ where: { userId }, select: { id: true, productId: true } });
  const map: Record<string, string> = {};
  for (const item of items) map[item.productId] = item.id;
  return map;
}

function cleanText(value: string | null | undefined, max: number): string | null {
  if (value == null) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

export async function addWishlistItem(
  user: CurrentUser,
  input: { productId: string; collectionId?: string | null; note?: string | null }
): Promise<{ item: { id: string; productId: string; collectionId: string | null; note: string | null }; alreadySaved: boolean }> {
  const ent = getEntitlements(user.subscription);
  const product = await prisma.product.findUnique({ where: { id: input.productId }, select: { id: true, isActive: true, isDemo: true } });
  if (!product || !product.isActive || product.isDemo) throw new WishlistError("That product isn't available anymore.", "PRODUCT_NOT_FOUND", 404);

  const existing = await prisma.wishlistItem.findUnique({
    where: { userId_productId: { userId: user.id, productId: product.id } },
  });
  if (existing) return { item: { id: existing.id, productId: existing.productId, collectionId: existing.collectionId, note: existing.note }, alreadySaved: true };

  const count = await prisma.wishlistItem.count({ where: { userId: user.id } });
  if (count >= ent.limits.wishlist) {
    throw new WishlistError(
      `Free accounts can save up to ${ent.limits.wishlist} wishlist items. Upgrade to DEAL HUNT PLUS for unlimited wishlist saves.`,
      "WISHLIST_LIMIT",
      403,
      { limit: ent.limits.wishlist, isPlus: ent.isPlus }
    );
  }

  let collectionId: string | null = null;
  if (input.collectionId) {
    const collection = await prisma.collection.findFirst({ where: { id: input.collectionId, userId: user.id }, select: { id: true } });
    if (!collection) throw new WishlistError("That collection could not be found.", "COLLECTION_NOT_FOUND", 404);
    collectionId = collection.id;
  }

  let note: string | null = null;
  if (input.note != null && cleanText(input.note, 280)) {
    if (!ent.limits.notes) {
      throw new WishlistError("Private notes on saved items are a DEAL HUNT PLUS feature.", "UPGRADE_REQUIRED", 403, { isPlus: false });
    }
    note = cleanText(input.note, 280);
  }

  const created = await prisma.wishlistItem.create({
    data: { userId: user.id, productId: product.id, collectionId, note },
  });
  return {
    item: { id: created.id, productId: created.productId, collectionId: created.collectionId, note: created.note },
    alreadySaved: false,
  };
}

export async function removeWishlistItem(user: CurrentUser, itemId: string): Promise<{ productId: string }> {
  const item = await prisma.wishlistItem.findFirst({ where: { id: itemId, userId: user.id }, select: { id: true, productId: true } });
  if (!item) throw new WishlistError("That saved item could not be found.", "NOT_FOUND", 404);
  await prisma.wishlistItem.delete({ where: { id: item.id } });
  return { productId: item.productId };
}

export async function updateWishlistItem(
  user: CurrentUser,
  itemId: string,
  input: { collectionId?: string | null; note?: string | null }
): Promise<{ id: string; collectionId: string | null; note: string | null }> {
  const ent = getEntitlements(user.subscription);
  const item = await prisma.wishlistItem.findFirst({ where: { id: itemId, userId: user.id } });
  if (!item) throw new WishlistError("That saved item could not be found.", "NOT_FOUND", 404);

  const data: { collectionId?: string | null; note?: string | null } = {};
  if (input.collectionId !== undefined) {
    if (input.collectionId === null) {
      data.collectionId = null;
    } else {
      const collection = await prisma.collection.findFirst({ where: { id: input.collectionId, userId: user.id }, select: { id: true } });
      if (!collection) throw new WishlistError("That collection could not be found.", "COLLECTION_NOT_FOUND", 404);
      data.collectionId = collection.id;
    }
  }
  if (input.note !== undefined) {
    const cleaned = cleanText(input.note, 280);
    if (!ent.limits.notes) {
      if (cleaned !== null || (item.note ?? null) !== null) {
        throw new WishlistError("Notes on saved items are a DEAL HUNT PLUS feature. Upgrade to add and keep private notes.", "UPGRADE_REQUIRED", 403, { isPlus: false });
      }
    } else {
      data.note = cleaned;
    }
  }
  const updated = await prisma.wishlistItem.update({ where: { id: item.id }, data });
  return { id: updated.id, collectionId: updated.collectionId, note: updated.note };
}

export async function createCollection(user: CurrentUser, input: { name: string; description?: string | null }) {
  const ent = getEntitlements(user.subscription);
  const name = cleanText(input.name, 60);
  if (!name || name.length < 2) throw new WishlistError("Give your collection a name of at least 2 characters.", "VALIDATION_ERROR", 422);
  const count = await prisma.collection.count({ where: { userId: user.id } });
  if (count >= ent.limits.collections) {
    throw new WishlistError(
      `Free accounts can create ${ent.limits.collections} collection. Upgrade to DEAL HUNT PLUS for up to 100 collections.`,
      "COLLECTION_LIMIT",
      403,
      { limit: ent.limits.collections, isPlus: ent.isPlus }
    );
  }
  const duplicate = await prisma.collection.findUnique({ where: { userId_name: { userId: user.id, name } } });
  if (duplicate) throw new WishlistError("You already have a collection with that name.", "DUPLICATE_NAME", 409);
  const created = await prisma.collection.create({
    data: { userId: user.id, name, description: cleanText(input.description, 200) },
  });
  const itemCount = await prisma.wishlistItem.count({ where: { collectionId: created.id } });
  return { id: created.id, name: created.name, description: created.description, itemCount, createdAt: created.createdAt.toISOString() };
}

export async function updateCollection(user: CurrentUser, collectionId: string, input: { name?: string; description?: string | null }) {
  const collection = await prisma.collection.findFirst({ where: { id: collectionId, userId: user.id } });
  if (!collection) throw new WishlistError("That collection could not be found.", "NOT_FOUND", 404);
  const data: { name?: string; description?: string | null } = {};
  if (input.name !== undefined) {
    const name = cleanText(input.name, 60);
    if (!name || name.length < 2) throw new WishlistError("Give your collection a name of at least 2 characters.", "VALIDATION_ERROR", 422);
    if (name !== collection.name) {
      const duplicate = await prisma.collection.findUnique({ where: { userId_name: { userId: user.id, name } } });
      if (duplicate) throw new WishlistError("You already have a collection with that name.", "DUPLICATE_NAME", 409);
    }
    data.name = name;
  }
  if (input.description !== undefined) data.description = cleanText(input.description, 200);
  const updated = await prisma.collection.update({ where: { id: collection.id }, data });
  return { id: updated.id, name: updated.name, description: updated.description };
}

export async function deleteCollection(user: CurrentUser, collectionId: string): Promise<{ id: string }> {
  const collection = await prisma.collection.findFirst({ where: { id: collectionId, userId: user.id }, select: { id: true } });
  if (!collection) throw new WishlistError("That collection could not be found.", "NOT_FOUND", 404);
  // Items in the collection are kept and become uncategorized.
  await prisma.wishlistItem.updateMany({ where: { collectionId: collection.id, userId: user.id }, data: { collectionId: null } });
  await prisma.collection.delete({ where: { id: collection.id } });
  return { id: collection.id };
}
