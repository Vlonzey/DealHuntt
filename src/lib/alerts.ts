import { prisma } from "./prisma";
import { getEntitlements } from "./entitlements";
import { formatPrice } from "./format";
import { logError } from "./errors";

export type NotificationType =
  | "PRICE_DROP"
  | "TARGET_REACHED"
  | "WISHLIST_UPDATE"
  | "RESTOCK"
  | "DEAL"
  | "SUBSCRIPTION"
  | "SYSTEM";

export async function pushNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string | null;
}): Promise<void> {
  await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title.slice(0, 180),
      body: input.body.slice(0, 600),
      href: input.href ?? null,
    },
  });
}

export async function getUnreadNotificationCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, readAt: null } });
}

/** The lowest currently in-stock offer for a variant (fallback: lowest offer of any status). */
export async function getLowestOfferForVariant(variantId: string) {
  const offers = await prisma.offer.findMany({
    where: { variantId, isDemo: false, retailer: { isDemo: false } },
    include: { retailer: true },
    orderBy: { price: "asc" },
  });
  if (offers.length === 0) return null;
  const available = offers.filter((o) => o.availability !== "OUT_OF_STOCK");
  return (available.length ? available : offers).sort(
    (a, b) =>
      a.price + (a.shippingCost ?? 0) - (b.price + (b.shippingCost ?? 0)) ||
      a.price - b.price
  )[0];
}

/**
 * Re-evaluate price alerts and wishlist updates after prices change or on sync.
 * Only real offers in the database are used — never synthetic price drops.
 */
export async function evaluateVariantAlerts(
  variantId: string,
  options: { previousLowest?: number | null; triggerWishlist?: boolean; restocked?: boolean } = {}
): Promise<{ targetReached: number; priceDrops: number; wishlistUpdates: number; restockAlerts: number }> {
  const result = { targetReached: 0, priceDrops: 0, wishlistUpdates: 0, restockAlerts: 0 };
  try {
    const variant = await prisma.productVariant.findUnique({
      where: { id: variantId },
      include: {
        product: { select: { id: true, slug: true, name: true, isDemo: true } },
        priceAlerts: {
          where: { active: true },
          include: { user: { include: { preferences: true, subscription: true } } },
        },
      },
    });
    if (!variant || variant.product.isDemo) return result;
    const lowestOffer = await getLowestOfferForVariant(variantId);
    if (!lowestOffer) return result;
    const currentLowest = lowestOffer.price;
    const hasDrop = options.previousLowest != null && currentLowest < options.previousLowest;
    const productHref = `/products/${variant.product.slug}?variant=${variant.id}`;
    const notified = new Set<string>();

    if (options.restocked) {
      const restockNotify = new Set<string>();
      for (const alert of variant.priceAlerts) {
        const user = alert.user;
        if (user.preferences && user.preferences.notifyPriceAlerts === false) continue;
        if (restockNotify.has(user.id)) continue;
        restockNotify.add(user.id);
        await pushNotification({
          userId: user.id,
          type: "RESTOCK",
          title: `Back in stock: ${variant.product.name}`,
          body: `${variant.name} is listed as available again at ${lowestOffer.retailer.name} for ${formatPrice(lowestOffer.price)}.`,
          href: productHref,
        });
        result.restockAlerts++;
      }
    }

    for (const alert of variant.priceAlerts) {
      const user = alert.user;
      const ent = getEntitlements(user.subscription);
      const prefs = user.preferences;
      if (prefs && prefs.notifyPriceAlerts === false) continue;

      const targetReached = currentLowest <= alert.targetPrice;
      const shouldNotifyTarget =
        targetReached &&
        (alert.lastTriggeredAt == null || (alert.lastNotifiedPrice != null && currentLowest < alert.lastNotifiedPrice));

      if (shouldNotifyTarget) {
        await pushNotification({
          userId: user.id,
          type: "TARGET_REACHED",
          title: `Target reached: ${variant.product.name}`,
          body: `${variant.name} is now ${formatPrice(lowestOffer.price)} at ${lowestOffer.retailer.name} — at or below your ${formatPrice(alert.targetPrice)} target.`,
          href: productHref,
        });
        await prisma.priceAlert.update({
          where: { id: alert.id },
          data: { lastTriggeredAt: new Date(), lastNotifiedPrice: currentLowest },
        });
        notified.add(user.id);
        result.targetReached++;
      } else if (ent.isPlus && alert.notifyOnAnyDrop && hasDrop) {
        await pushNotification({
          userId: user.id,
          type: "PRICE_DROP",
          title: `Price drop: ${variant.product.name}`,
          body: `${variant.name} is now ${formatPrice(lowestOffer.price)} at ${lowestOffer.retailer.name}, down from ${formatPrice(options.previousLowest!)}.`,
          href: productHref,
        });
        await prisma.priceAlert.update({
          where: { id: alert.id },
          data: { lastNotifiedPrice: currentLowest },
        });
        notified.add(user.id);
        result.priceDrops++;
      }
    }

    if (hasDrop && options.triggerWishlist !== false) {
      const wishlistItems = await prisma.wishlistItem.findMany({
        where: { productId: variant.product.id },
        include: { user: { include: { preferences: true, subscription: true } } },
      });
      for (const item of wishlistItems) {
        const user = item.user;
        if (notified.has(user.id)) continue;
        const ent = getEntitlements(user.subscription);
        if (!ent.isPlus) continue;
        if (user.preferences && user.preferences.notifyWishlist === false) continue;
        await pushNotification({
          userId: user.id,
          type: "WISHLIST_UPDATE",
          title: `Wishlist update: ${variant.product.name}`,
          body: `${variant.name} dropped to ${formatPrice(lowestOffer.price)} at ${lowestOffer.retailer.name}, down from ${formatPrice(options.previousLowest!)}.`,
          href: `/products/${variant.product.slug}`,
        });
        result.wishlistUpdates++;
      }
    }
  } catch (err) {
    await logError({ message: "Failed to evaluate price alerts", context: String(err) });
  }
  return result;
}

/**
 * Called when a user creates or edits an alert. If the target is already met by
 * a real current offer, a notification is created immediately.
 */
export async function triggerAlertIfAlreadyMet(alertId: string): Promise<boolean> {
  const alert = await prisma.priceAlert.findUnique({
    where: { id: alertId },
    include: {
      variant: { include: { product: { select: { slug: true, name: true, isDemo: true } } } },
      user: { include: { preferences: true } },
    },
  });
  if (!alert || !alert.active || alert.variant.product.isDemo) return false;
  if (alert.user.preferences && alert.user.preferences.notifyPriceAlerts === false) return false;
  const lowest = await getLowestOfferForVariant(alert.variantId);
  if (!lowest || lowest.price > alert.targetPrice) return false;
  const alreadyNotified =
    alert.lastTriggeredAt != null && alert.lastNotifiedPrice != null && alert.lastNotifiedPrice <= lowest.price;
  if (alreadyNotified) return false;

  await pushNotification({
    userId: alert.userId,
    type: "TARGET_REACHED",
    title: `Target reached: ${alert.variant.product.name}`,
    body: `${alert.variant.name} is already ${formatPrice(lowest.price)} at ${lowest.retailer.name} — at or below your ${formatPrice(alert.targetPrice)} target.`,
    href: `/products/${alert.variant.product.slug}?variant=${alert.variantId}`,
  });
  await prisma.priceAlert.update({
    where: { id: alert.id },
    data: { lastTriggeredAt: new Date(), lastNotifiedPrice: lowest.price },
  });
  return true;
}
