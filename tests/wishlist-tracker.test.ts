import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import {
  addWishlistItem,
  createCollection,
  deleteCollection,
  getWishlistData,
  getWishlistIdMap,
  removeWishlistItem,
  updateCollection,
  updateWishlistItem,
  WishlistError,
} from "../src/lib/wishlist";
import {
  createOrUpdateAlert,
  deleteAlert,
  getTrackerData,
  TrackerError,
  updateAlert,
} from "../src/lib/tracker";
import { evaluateVariantAlerts } from "../src/lib/alerts";
import {
  clearAllNotifications,
  clearReadNotifications,
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
} from "../src/lib/notifications";
import { createCatalog, createExtraProduct, createUser, freshUser, resetDb, type CatalogFixture } from "./helpers/fixtures";

let fx: CatalogFixture;

beforeEach(async () => {
  await resetDb();
  fx = await createCatalog();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function rejection(promise: Promise<unknown>): Promise<WishlistError | TrackerError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof WishlistError || err instanceof TrackerError) return err;
    throw err;
  }
  throw new Error("Expected the call to be rejected");
}

describe("wishlist — Free plan behaviour and limits", () => {
  it("reports Free limits and an empty wishlist", async () => {
    const user = await createUser({ plan: "FREE" });
    const data = await getWishlistData(user);
    expect(data.items).toEqual([]);
    expect(data.collections).toEqual([]);
    expect(data.limits).toEqual({ wishlist: 8, collections: 1, notes: false, isPlus: false, plan: "FREE" });
    expect(data.usage).toEqual({ wishlist: 0, collections: 0 });
  });

  it("adds a product, treats duplicates as already saved, and removes it", async () => {
    const user = await createUser({ plan: "FREE" });
    const added = await addWishlistItem(user, { productId: fx.backpack.product.id });
    expect(added.alreadySaved).toBe(false);
    expect(added.item.productId).toBe(fx.backpack.product.id);

    const again = await addWishlistItem(user, { productId: fx.backpack.product.id });
    expect(again.alreadySaved).toBe(true);
    expect(again.item.id).toBe(added.item.id);

    const data = await getWishlistData(user);
    expect(data.items).toHaveLength(1);
    expect(data.items[0].card?.slug).toBe("trailhead-daypack-20l");
    expect(data.items[0].card?.isDemo).toBe(true);

    const map = await getWishlistIdMap(user.id);
    expect(map[fx.backpack.product.id]).toBe(added.item.id);

    expect(await removeWishlistItem(user, added.item.id)).toEqual({ productId: fx.backpack.product.id });
    expect((await getWishlistData(user)).usage.wishlist).toBe(0);
    expect((await rejection(removeWishlistItem(user, added.item.id))).code).toBe("NOT_FOUND");
  });

  it("rejects inactive or unknown products", async () => {
    const user = await createUser({ plan: "FREE" });
    expect((await rejection(addWishlistItem(user, { productId: fx.inactive.product.id }))).code).toBe("PRODUCT_NOT_FOUND");
    expect((await rejection(addWishlistItem(user, { productId: "missing-product" }))).code).toBe("PRODUCT_NOT_FOUND");
  });

  it("gates private notes behind PLUS (add and update)", async () => {
    const user = await createUser({ plan: "FREE" });
    const withNote = await rejection(addWishlistItem(user, { productId: fx.backpack.product.id, note: "Buy before the trip" }));
    expect(withNote).toMatchObject({ code: "UPGRADE_REQUIRED", status: 403 });
    expect((await getWishlistData(user)).usage.wishlist).toBe(0);

    const added = await addWishlistItem(user, { productId: fx.backpack.product.id });
    const patched = await rejection(updateWishlistItem(user, added.item.id, { note: "Smuggled note" }));
    expect(patched).toMatchObject({ code: "UPGRADE_REQUIRED", status: 403 });
    const stored = await prisma.wishlistItem.findUniqueOrThrow({ where: { id: added.item.id } });
    expect(stored.note).toBeNull();
  });

  it("stops Free users at 8 saved products but lets them update existing items at the limit", async () => {
    const user = await createUser({ plan: "FREE" });
    const extras = [];
    for (let i = 1; i <= 6; i++) extras.push(await createExtraProduct(i));
    const pool = [fx.headphones.product.id, fx.shoes.product.id, fx.backpack.product.id, fx.outOfStock.product.id, ...extras.map((e) => e.product.id)];

    for (let i = 0; i < 8; i++) {
      const res = await addWishlistItem(user, { productId: pool[i] });
      expect(res.alreadySaved).toBe(false);
    }
    const data = await getWishlistData(user);
    expect(data.usage.wishlist).toBe(8);

    const ninth = await rejection(addWishlistItem(user, { productId: pool[8] }));
    expect(ninth).toMatchObject({ code: "WISHLIST_LIMIT", status: 403 });
    expect((ninth as WishlistError).extra).toMatchObject({ limit: 8, isPlus: false });

    // Re-adding an existing product is idempotent and allowed at the limit.
    const duplicate = await addWishlistItem(user, { productId: pool[0] });
    expect(duplicate.alreadySaved).toBe(true);

    // Freeing a slot lets the ninth product in.
    const first = await prisma.wishlistItem.findFirstOrThrow({ where: { userId: user.id, productId: pool[0] } });
    await removeWishlistItem(user, first.id);
    const nowNinth = await addWishlistItem(user, { productId: pool[8] });
    expect(nowNinth.alreadySaved).toBe(false);
    expect((await getWishlistData(user)).usage.wishlist).toBe(8);
  });
});

describe("wishlist — collections", () => {
  it("limits Free users to one collection and allows 100+ for PLUS", async () => {
    const free = await createUser({ plan: "FREE" });
    const first = await createCollection(free, { name: "Gift ideas", description: "For birthdays" });
    expect(first.name).toBe("Gift ideas");
    const second = await rejection(createCollection(free, { name: "Later" }));
    expect(second).toMatchObject({ code: "COLLECTION_LIMIT", status: 403 });

    const plus = await createUser({ plan: "PLUS" });
    for (let i = 1; i <= 4; i++) {
      await createCollection(plus, { name: `Plus list ${i}` });
    }
    const plusData = await getWishlistData(plus);
    expect(plusData.limits.collections).toBe(100);
    expect(plusData.usage.collections).toBe(4);

    const dup = await rejection(createCollection(plus, { name: "Plus list 1" }));
    expect(dup.code).toBe("DUPLICATE_NAME");
    const tooShort = await rejection(createCollection(plus, { name: "x" }));
    expect(tooShort.code).toBe("VALIDATION_ERROR");
  });

  it("assigns items to owned collections and keeps items when a collection is deleted", async () => {
    const user = await createUser({ plan: "FREE" });
    const other = await createUser({ plan: "FREE" });
    const collection = await createCollection(user, { name: "Weekend gear" });
    const foreign = await createCollection(other, { name: "Someone else's" });

    const added = await addWishlistItem(user, { productId: fx.backpack.product.id, collectionId: collection.id });
    expect(added.item.collectionId).toBe(collection.id);

    const crossAssign = await rejection(updateWishlistItem(user, added.item.id, { collectionId: foreign.id }));
    expect(crossAssign.code).toBe("COLLECTION_NOT_FOUND");
    expect((await rejection(updateWishlistItem(other, added.item.id, { collectionId: null }))).code).toBe("NOT_FOUND");

    const renamed = await updateCollection(user, collection.id, { name: "Long weekend gear", description: "Updated" });
    expect(renamed).toMatchObject({ name: "Long weekend gear", description: "Updated" });
    expect((await rejection(updateCollection(user, foreign.id, { name: "Hijacked" }))).code).toBe("NOT_FOUND");

    const before = await getWishlistData(user);
    expect(before.collections[0].itemCount).toBe(1);

    await deleteCollection(user, collection.id);
    const after = await getWishlistData(user);
    expect(after.collections).toEqual([]);
    expect(after.items).toHaveLength(1);
    expect(after.items[0].collectionId).toBeNull();
    expect((await rejection(deleteCollection(user, collection.id))).code).toBe("NOT_FOUND");
  });
});

describe("wishlist — PLUS features", () => {
  it("allows private notes and more than 8 items on PLUS", async () => {
    const user = await createUser({ plan: "PLUS" });
    const collection = await createCollection(user, { name: "Wish list" });

    const added = await addWishlistItem(user, {
      productId: fx.backpack.product.id,
      collectionId: collection.id,
      note: "  Buy   before the trip  ",
    });
    expect(added.item.note).toBe("Buy before the trip");

    const updated = await updateWishlistItem(user, added.item.id, { note: "Wait for a drop", collectionId: null });
    expect(updated).toMatchObject({ note: "Wait for a drop", collectionId: null });
    const cleared = await updateWishlistItem(user, added.item.id, { note: "   " });
    expect(cleared.note).toBeNull();

    for (let i = 1; i <= 10; i++) {
      const extra = await createExtraProduct(i);
      const res = await addWishlistItem(user, { productId: extra.product.id });
      expect(res.alreadySaved).toBe(false);
    }
    const data = await getWishlistData(user);
    expect(data.usage.wishlist).toBe(11);
    expect(data.limits).toMatchObject({ wishlist: 100_000, notes: true, isPlus: true, plan: "PLUS" });
  });
});

describe("price tracker — creation, limits and premium gates", () => {
  it("creates a target alert, reports when the target is already met, and notifies", async () => {
    const user = await createUser({ plan: "FREE" });
    const created = await createOrUpdateAlert(user, { variantId: fx.headphones.black.id, targetPrice: 50000 });
    expect(created.created).toBe(true);
    expect(created.alreadyMet).toBe(true);
    expect(created.message).toMatch(/already met/i);
    expect(created.message).toMatch(/Sample catalog price/i);

    const notifications = await prisma.notification.findMany({ where: { userId: user.id } });
    expect(notifications).toHaveLength(1);
    expect(notifications[0].type).toBe("TARGET_REACHED");
    expect(notifications[0].title).toContain("Aurel Quiet Wireless Headphones");

    const alert = await prisma.priceAlert.findUniqueOrThrow({ where: { id: created.alertId } });
    expect(alert.targetPrice).toBe(50000);
    expect(alert.lastTriggeredAt).not.toBeNull();
    expect(alert.lastNotifiedPrice).toBe(12000);

    // Updating to a target above the current price does not notify again.
    await updateAlert(user, created.alertId, { targetPrice: 10000 });
    const updated = await prisma.priceAlert.findUniqueOrThrow({ where: { id: created.alertId } });
    expect(updated.targetPrice).toBe(10000);

    // Setting the same variant again updates in place instead of creating a second alert.
    const again = await createOrUpdateAlert(user, { variantId: fx.headphones.black.id, targetPrice: 9500 });
    expect(again.created).toBe(false);
    expect(again.alertId).toBe(created.alertId);
    expect(again.alreadyMet).toBe(false);
    expect(await prisma.priceAlert.count({ where: { userId: user.id } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(1);
  });

  it("validates target prices and variants", async () => {
    const user = await createUser({ plan: "FREE" });
    expect((await rejection(createOrUpdateAlert(user, { variantId: fx.headphones.black.id, targetPrice: 50 }))).code).toBe("VALIDATION_ERROR");
    expect((await rejection(createOrUpdateAlert(user, { variantId: fx.headphones.black.id, targetPrice: 10_000_000 }))).code).toBe("VALIDATION_ERROR");
    expect((await rejection(createOrUpdateAlert(user, { variantId: "missing-variant", targetPrice: 5000 }))).code).toBe("VARIANT_NOT_FOUND");
    expect((await rejection(createOrUpdateAlert(user, { variantId: fx.inactive.variant.id, targetPrice: 5000 }))).code).toBe("VARIANT_NOT_FOUND");
  });

  it("gates any-drop alerts behind PLUS on create and update", async () => {
    const free = await createUser({ plan: "FREE" });
    const blocked = await rejection(createOrUpdateAlert(free, { variantId: fx.headphones.black.id, targetPrice: 9000, notifyOnAnyDrop: true }));
    expect(blocked).toMatchObject({ code: "UPGRADE_REQUIRED", status: 403 });

    const plain = await createOrUpdateAlert(free, { variantId: fx.headphones.black.id, targetPrice: 9000 });
    expect((await rejection(updateAlert(free, plain.alertId, { notifyOnAnyDrop: true }))).code).toBe("UPGRADE_REQUIRED");

    const plus = await createUser({ plan: "PLUS" });
    const created = await createOrUpdateAlert(plus, { variantId: fx.headphones.black.id, targetPrice: 9000, notifyOnAnyDrop: true });
    expect(created.created).toBe(true);
    const alert = await prisma.priceAlert.findUniqueOrThrow({ where: { id: created.alertId } });
    expect(alert.notifyOnAnyDrop).toBe(true);
    await updateAlert(plus, created.alertId, { targetPrice: 8500 });
    const updated = await prisma.priceAlert.findUniqueOrThrow({ where: { id: created.alertId } });
    expect(updated.notifyOnAnyDrop).toBe(true);
  });

  it("stops Free users at 3 tracked variants while allowing updates to existing ones", async () => {
    const user = await createUser({ plan: "FREE" });
    const first = await createOrUpdateAlert(user, { variantId: fx.headphones.black.id, targetPrice: 9000 });
    await createOrUpdateAlert(user, { variantId: fx.headphones.white.id, targetPrice: 9000 });
    await createOrUpdateAlert(user, { variantId: fx.shoes.blue.id, targetPrice: 5000 });

    const extra = await createExtraProduct(1);
    const fourth = await rejection(createOrUpdateAlert(user, { variantId: extra.variant.id, targetPrice: 4000 }));
    expect(fourth).toMatchObject({ code: "TRACKER_LIMIT", status: 403 });
    expect((fourth as TrackerError).extra).toMatchObject({ limit: 3, isPlus: false });

    const update = await updateAlert(user, first.alertId, { targetPrice: 11000, active: false });
    expect(update.id).toBe(first.alertId);
    expect((await rejection(updateAlert(user, first.alertId, { targetPrice: 10 }))).code).toBe("VALIDATION_ERROR");
  });

  it("summarises tracker data with limits, target progress and variant history", async () => {
    const free = await createUser({ plan: "FREE" });
    await createOrUpdateAlert(free, { variantId: fx.headphones.black.id, targetPrice: 50000 });
    const data = await getTrackerData(free);
    expect(data.limits).toEqual({ tracker: 3, anyDropAlerts: false, isPlus: false, plan: "FREE" });
    expect(data.usage.tracker).toBe(1);
    const entry = data.entries[0];
    expect(entry).toMatchObject({
      productSlug: "aurel-quiet-wireless-headphones",
      variantId: fx.headphones.black.id,
      variantSku: "T-HP-BLK",
      targetPrice: 50000,
      lowestPrice: 12000,
      lowestRetailer: "Amazon",
      targetMet: true,
      percentToTarget: 100,
      amountAway: 0,
      isDemo: true,
    });
    expect(entry.lowestOffer?.isDemo).toBe(true);
    expect(entry.history.map((h) => h.price)).toEqual([13000, 12000]);
    expect(entry.card?.isDemo).toBe(true);

    const plus = await createUser({ plan: "PLUS" });
    for (let i = 1; i <= 4; i++) {
      const extra = await createExtraProduct(i);
      await createOrUpdateAlert(plus, { variantId: extra.variant.id, targetPrice: 4000, notifyOnAnyDrop: true });
    }
    const plusData = await getTrackerData(plus);
    expect(plusData.limits).toEqual({ tracker: 100, anyDropAlerts: true, isPlus: true, plan: "PLUS" });
    expect(plusData.usage.tracker).toBe(4);
  });

  it("enforces alert ownership on update and delete", async () => {
    const owner = await createUser({ plan: "FREE" });
    const other = await createUser({ plan: "FREE" });
    const created = await createOrUpdateAlert(owner, { variantId: fx.shoes.blue.id, targetPrice: 5000 });
    expect((await rejection(updateAlert(other, created.alertId, { targetPrice: 4000 }))).code).toBe("NOT_FOUND");
    expect((await rejection(deleteAlert(other, created.alertId))).code).toBe("NOT_FOUND");
    expect(await deleteAlert(owner, created.alertId)).toEqual({ id: created.alertId });
    expect(await prisma.priceAlert.count()).toBe(0);
  });
});

describe("alerts evaluation — only real price changes trigger notifications", () => {
  it("notifies target-reached for both plans, any-drop and wishlist updates only for PLUS", async () => {
    const freeWatcher = await createUser({ plan: "FREE" });
    const plusWatcher = await createUser({ plan: "PLUS" });
    const plusWishlist = await createUser({ plan: "PLUS" });
    const freeWishlist = await createUser({ plan: "FREE" });
    const muted = await createUser({ plan: "FREE", notifyPriceAlerts: false });

    for (const u of [freeWatcher, plusWatcher, muted]) {
      await prisma.priceAlert.create({
        data: { userId: u.id, productId: fx.headphones.product.id, variantId: fx.headphones.black.id, targetPrice: 8000 },
      });
    }
    for (const u of [plusWishlist, freeWishlist]) {
      await addWishlistItem(u, { productId: fx.headphones.product.id });
    }

    // Real offer price drop: Amazon Midnight Black 120.00 → 70.00 (below the 80.00 targets).
    await prisma.offer.update({ where: { id: fx.headphones.blackAmazonOffer.id }, data: { price: 7000 } });
    const result = await evaluateVariantAlerts(fx.headphones.black.id, { previousLowest: 12000, triggerWishlist: true });
    expect(result).toEqual({ targetReached: 2, priceDrops: 0, wishlistUpdates: 1 });

    const typeCounts = async (userId: string) => {
      const rows = await prisma.notification.findMany({ where: { userId }, select: { type: true, body: true } });
      return rows;
    };
    expect((await typeCounts(freeWatcher.id)).map((n) => n.type)).toEqual(["TARGET_REACHED"]);
    expect((await typeCounts(plusWatcher.id)).map((n) => n.type)).toEqual(["TARGET_REACHED"]);
    expect((await typeCounts(muted.id)).map((n) => n.type)).toEqual([]);
    expect((await typeCounts(plusWishlist.id)).map((n) => n.type)).toEqual(["WISHLIST_UPDATE"]);
    expect((await typeCounts(freeWishlist.id)).map((n) => n.type)).toEqual([]);
    const body = (await typeCounts(freeWatcher.id))[0].body;
    expect(body).toMatch(/Sample catalog price/i);

    // Re-evaluating at the same price does not spam notifications.
    const repeat = await evaluateVariantAlerts(fx.headphones.black.id, { previousLowest: 7000, triggerWishlist: true });
    expect(repeat).toEqual({ targetReached: 0, priceDrops: 0, wishlistUpdates: 0 });

    // A further drop notifies again because the notified price improved.
    await prisma.offer.update({ where: { id: fx.headphones.blackAmazonOffer.id }, data: { price: 5000 } });
    const lower = await evaluateVariantAlerts(fx.headphones.black.id, { previousLowest: 7000, triggerWishlist: true });
    expect(lower).toEqual({ targetReached: 2, priceDrops: 0, wishlistUpdates: 1 });
  });

  it("sends any-drop PRICE_DROP notifications only to PLUS alerts whose target is not met", async () => {
    const plus = await createUser({ plan: "PLUS" });
    const free = await createUser({ plan: "FREE" });
    await prisma.priceAlert.create({
      data: { userId: plus.id, productId: fx.shoes.product.id, variantId: fx.shoes.blue.id, targetPrice: 3000, notifyOnAnyDrop: true },
    });
    await prisma.priceAlert.create({
      data: { userId: free.id, productId: fx.shoes.product.id, variantId: fx.shoes.blue.id, targetPrice: 3000, notifyOnAnyDrop: false },
    });

    // Walmart 70.00 → 60.00 (still above the 30.00 target).
    await prisma.offer.update({ where: { id: fx.shoes.walmartOffer.id }, data: { price: 6000 } });
    const result = await evaluateVariantAlerts(fx.shoes.blue.id, { previousLowest: 7000, triggerWishlist: false });
    expect(result).toEqual({ targetReached: 0, priceDrops: 1, wishlistUpdates: 0 });

    const plusNotes = await prisma.notification.findMany({ where: { userId: plus.id } });
    expect(plusNotes.map((n) => n.type)).toEqual(["PRICE_DROP"]);
    expect(plusNotes[0].body).toContain("$60.00");
    expect(await prisma.notification.count({ where: { userId: free.id } })).toBe(0);
  });

  it("does not notify when the price did not drop", async () => {
    const plus = await createUser({ plan: "PLUS" });
    await prisma.priceAlert.create({
      data: { userId: plus.id, productId: fx.shoes.product.id, variantId: fx.shoes.blue.id, targetPrice: 3000, notifyOnAnyDrop: true },
    });
    const result = await evaluateVariantAlerts(fx.shoes.blue.id, { previousLowest: 7000, triggerWishlist: true });
    expect(result).toEqual({ targetReached: 0, priceDrops: 0, wishlistUpdates: 0 });
    expect(await prisma.notification.count()).toBe(0);
  });
});

describe("notifications inbox", () => {
  async function seed(userId: string) {
    for (let i = 0; i < 17; i++) {
      await prisma.notification.create({
        data: {
          userId,
          type: i % 2 === 0 ? "PRICE_DROP" : "SYSTEM",
          title: `Notification ${i + 1}`,
          body: `Body ${i + 1}`,
          href: "/notifications",
        },
      });
    }
  }

  it("paginates, counts unread items and filters by type and status", async () => {
    const user = await createUser();
    const other = await createUser();
    await seed(user.id);
    await seed(other.id);

    const page1 = await getNotifications(user.id);
    expect(page1).toMatchObject({ total: 17, unreadCount: 17, allCount: 17, page: 1, perPage: 15, totalPages: 2 });
    expect(page1.items).toHaveLength(15);
    const page2 = await getNotifications(user.id, { page: 2 });
    expect(page2.items).toHaveLength(2);

    const priceDrops = await getNotifications(user.id, { type: "PRICE_DROP" });
    expect(priceDrops.total).toBe(9);
    expect(priceDrops.items.every((n) => n.type === "PRICE_DROP")).toBe(true);

    const bogusType = await getNotifications(user.id, { type: "NOT_A_TYPE" });
    expect(bogusType.total).toBe(17);

    const first = page1.items[0].id;
    expect(await markNotificationRead(user.id, first)).toBe(true);
    expect(await markNotificationRead(user.id, first)).toBe(true); // idempotent
    expect(await markNotificationRead(other.id, first)).toBe(false); // wrong owner
    expect((await getNotifications(user.id, { status: "read" })).total).toBe(1);
    expect((await getNotifications(user.id, { status: "unread" })).total).toBe(16);
    expect((await getNotifications(user.id)).unreadCount).toBe(16);

    expect(await markNotificationUnread(user.id, first)).toBe(true);
    expect(await markNotificationUnread(user.id, "missing")).toBe(false);
    expect((await getNotifications(user.id)).unreadCount).toBe(17);
  });

  it("marks all read, clears read and all notifications, and deletes single items", async () => {
    const user = await createUser();
    const other = await createUser();
    await seed(user.id);
    await seed(other.id);
    const first = (await getNotifications(user.id, { page: 1 })).items[0].id;

    expect(await markAllNotificationsRead(user.id)).toBe(17);
    expect(await markAllNotificationsRead(user.id)).toBe(0);
    expect((await getNotifications(user.id)).unreadCount).toBe(0);
    expect((await getNotifications(other.id)).unreadCount).toBe(17); // other user untouched

    await markNotificationUnread(user.id, first);
    expect(await clearReadNotifications(user.id)).toBe(16);
    expect((await getNotifications(user.id)).total).toBe(1);

    expect(await deleteNotification(other.id, first)).toBe(false);
    expect(await deleteNotification(user.id, first)).toBe(true);
    expect(await deleteNotification(user.id, first)).toBe(false);

    await seed(user.id);
    expect(await clearAllNotifications(user.id)).toBe(17);
    expect((await getNotifications(user.id)).allCount).toBe(0);
    expect((await getNotifications(other.id)).allCount).toBe(17);
  });

  it("marks a user's seeded state untouched by fresh user helpers", async () => {
    const user = await createUser({ plan: "PLUS" });
    const reloaded = await freshUser(user.id);
    expect(reloaded.subscription?.plan).toBe("PLUS");
  });
});
