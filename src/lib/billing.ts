import Stripe from "stripe";
import { prisma } from "./prisma";
import { PLUS_PRICE_CENTS } from "./constants";
import { getEntitlements } from "./entitlements";
import { pushNotification } from "./alerts";
import { trackEvent } from "./analytics";
import { logError } from "./errors";
import type { CurrentUser } from "./auth";

export type BillingMode = "stripe" | "disabled";

export const REVENUE_EVENT_TYPES = ["invoice.paid"];

export class BillingError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "BILLING_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getBillingMode(): BillingMode {
  if (process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID_PLUS) return "stripe";
  return "disabled";
}

export function getBillingConfig() {
  const mode = getBillingMode();
  return {
    mode,
    plusPriceCents: PLUS_PRICE_CENTS,
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID_PLUS),
    webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
  };
}

let stripeClient: Stripe | null = null;
export function getStripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new BillingError("Card payments are not configured on this deployment.", 503, "STRIPE_NOT_CONFIGURED");
  }
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
}

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export async function ensureSubscription(userId: string) {
  const existing = await prisma.subscription.findUnique({ where: { userId } });
  if (existing) return existing;
  return prisma.subscription.create({
    data: { userId, plan: "FREE", status: "ACTIVE", provider: getBillingMode() === "stripe" ? "stripe" : "none", lastVerifiedAt: new Date() },
  });
}

/** Downgrade a Plus subscription that was canceled and has reached the end of its paid period. */
export async function reconcileUserSubscription(userId: string) {
  const sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!sub) return null;
  if (
    sub.plan === "PLUS" &&
    (sub.status === "ACTIVE" || sub.status === "TRIALING") &&
    sub.cancelAtPeriodEnd &&
    sub.currentPeriodEnd &&
    sub.currentPeriodEnd.getTime() <= Date.now()
  ) {
    const updated = await prisma.subscription.update({
      where: { id: sub.id },
      data: { plan: "FREE", status: "CANCELED", lastVerifiedAt: new Date() },
    });
    return updated;
  }
  return sub;
}

async function notifySubscription(userId: string, title: string, body: string) {
  try {
    const prefs = await prisma.userPreferences.findUnique({ where: { userId } });
    if (prefs && prefs.notifySubscription === false) return;
    await pushNotification({ userId, type: "SUBSCRIPTION", title, body, href: "/subscription" });
  } catch (err) {
    await logError({ message: "Failed to send subscription notification", context: String(err), level: "warn" });
  }
}

// ── Stripe checkout & portal ─────────────────────────────────

export async function createCheckout(user: CurrentUser): Promise<{ url: string; mode: BillingMode }> {
  const mode = getBillingMode();
  if (mode === "disabled") {
    throw new BillingError("Online billing isn't configured yet. Please check back soon.", 503, "BILLING_DISABLED");
  }
  await reconcileUserSubscription(user.id);
  const current = await prisma.subscription.findUnique({ where: { userId: user.id } });
  if (getEntitlements(current).isPlus) {
    throw new BillingError("You're already on DEAL HUNT PLUS.", 409, "ALREADY_PLUS");
  }

  const stripe = getStripe();
  const subscription = await ensureSubscription(user.id);
  let customerId = subscription.providerCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email,
      name: user.displayName,
      metadata: { userId: user.id },
    });
    customerId = customer.id;
    await prisma.subscription.update({ where: { id: subscription.id }, data: { providerCustomerId: customerId, provider: "stripe" } });
  }
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: user.id,
    line_items: [{ price: process.env.STRIPE_PRICE_ID_PLUS!, quantity: 1 }],
    allow_promotion_codes: true,
    success_url: `${appUrl()}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/subscription?checkout=cancel`,
    metadata: { userId: user.id },
    subscription_data: { metadata: { userId: user.id } },
  });
  if (!session.url) throw new BillingError("Stripe did not return a checkout link. Please try again.", 502, "CHECKOUT_FAILED");
  return { url: session.url, mode };
}

export async function createPortalSession(userId: string): Promise<{ url: string }> {
  const mode = getBillingMode();
  if (mode !== "stripe") {
    throw new BillingError("Online billing isn't configured on this deployment.", 400, "PORTAL_UNAVAILABLE");
  }
  const sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!sub?.providerCustomerId) throw new BillingError("No billing profile found. Please upgrade first.", 400, "NO_CUSTOMER");
  const stripe = getStripe();
  const portal = await stripe.billingPortal.sessions.create({
    customer: sub.providerCustomerId,
    return_url: process.env.STRIPE_PORTAL_RETURN_URL || `${appUrl()}/subscription`,
  });
  return { url: portal.url };
}

// ── Cancel / resume (provider-agnostic) ──────────────────────

export async function cancelPlusSubscription(user: CurrentUser) {
  await reconcileUserSubscription(user.id);
  const sub = await prisma.subscription.findUnique({ where: { userId: user.id } });
  const ent = getEntitlements(sub);
  if (!sub || !ent.isPlus) {
    throw new BillingError("You don't have an active Plus subscription to cancel.", 400, "NOT_SUBSCRIBED");
  }
  if (sub.cancelAtPeriodEnd) {
    return sub;
  }
  if (sub.provider === "stripe" && sub.providerSubscriptionId && getBillingMode() === "stripe") {
    const stripe = getStripe();
    await stripe.subscriptions.update(sub.providerSubscriptionId, { cancel_at_period_end: true });
  }
  const updated = await prisma.subscription.update({
    where: { id: sub.id },
    data: { cancelAtPeriodEnd: true, canceledAt: new Date(), lastVerifiedAt: new Date() },
  });
  await trackEvent({ type: "SUBSCRIPTION_CANCEL", userId: user.id, entityType: "subscription", entityId: sub.id, metadata: { atPeriodEnd: true }, path: "/subscription" });
  const endText = sub.currentPeriodEnd ? sub.currentPeriodEnd.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "the end of your billing period";
  await notifySubscription(
    user.id,
    "DEAL HUNT PLUS canceled",
    `Your Plus plan will remain active until ${endText} and will not renew. After that, your account returns to the Free plan.`
  );
  return updated;
}

export async function resumePlusSubscription(user: CurrentUser) {
  await reconcileUserSubscription(user.id);
  const sub = await prisma.subscription.findUnique({ where: { userId: user.id } });
  if (!sub || !getEntitlements(sub).isPlus || !sub.cancelAtPeriodEnd) {
    throw new BillingError("There is no canceled Plus subscription to resume.", 400, "NOT_CANCELED");
  }
  if (sub.provider === "stripe" && sub.providerSubscriptionId && getBillingMode() === "stripe") {
    const stripe = getStripe();
    await stripe.subscriptions.update(sub.providerSubscriptionId, { cancel_at_period_end: false });
  }
  const updated = await prisma.subscription.update({
    where: { id: sub.id },
    data: { cancelAtPeriodEnd: false, canceledAt: null, lastVerifiedAt: new Date() },
  });
  await notifySubscription(user.id, "DEAL HUNT PLUS resumed", "Your Plus plan will renew as scheduled. Thanks for staying with Plus.");
  return updated;
}

// ── Stripe subscription sync + webhooks ──────────────────────

interface LooseStripeSubscription {
  id: string;
  customer: string | { id: string } | null;
  status: string;
  cancel_at_period_end?: boolean;
  canceled_at?: number | null;
  current_period_start?: number;
  current_period_end?: number;
  metadata?: Record<string, string> | null;
  items?: { data?: { current_period_start?: number; current_period_end?: number; price?: { id?: string } }[] };
}

function customerIdOf(value: LooseStripeSubscription["customer"]): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export async function applyStripeSubscription(stripeSub: Stripe.Subscription | LooseStripeSubscription, fallbackUserId?: string | null) {
  const sub = stripeSub as unknown as LooseStripeSubscription;
  const customerId = customerIdOf(sub.customer);
  let local = await prisma.subscription.findFirst({
    where: {
      OR: [
        { providerSubscriptionId: sub.id },
        ...(customerId ? [{ providerCustomerId: customerId }] : []),
      ],
    },
  });
  const userId = sub.metadata?.userId || fallbackUserId || local?.userId;
  if (!local && userId) {
    local = await ensureSubscription(userId);
  }
  if (!local) {
    await logError({ message: "Stripe subscription could not be matched to a user", context: { subscriptionId: sub.id } });
    return null;
  }

  const item = sub.items?.data?.[0];
  const periodStartUnix = sub.current_period_start ?? item?.current_period_start;
  const periodEndUnix = sub.current_period_end ?? item?.current_period_end;
  const periodStart = periodStartUnix ? new Date(periodStartUnix * 1000) : null;
  const periodEnd = periodEndUnix ? new Date(periodEndUnix * 1000) : null;

  const statusMap: Record<string, string> = {
    active: "ACTIVE",
    trialing: "TRIALING",
    past_due: "PAST_DUE",
    canceled: "CANCELED",
    unpaid: "UNPAID",
    incomplete: "INCOMPLETE",
    incomplete_expired: "CANCELED",
    paused: "PAUSED",
  };
  const mappedStatus = statusMap[sub.status] ?? "INCOMPLETE";
  const grantsAccess = mappedStatus === "ACTIVE" || mappedStatus === "TRIALING";
  const nextPlan = grantsAccess ? "PLUS" : "FREE";

  const updated = await prisma.subscription.update({
    where: { id: local.id },
    data: {
      plan: nextPlan,
      status: mappedStatus,
      provider: "stripe",
      providerCustomerId: customerId ?? local.providerCustomerId,
      providerSubscriptionId: sub.id,
      providerPriceId: item?.price?.id ?? local.providerPriceId,
      currentPeriodStart: periodStart ?? local.currentPeriodStart,
      currentPeriodEnd: periodEnd ?? local.currentPeriodEnd,
      cancelAtPeriodEnd: sub.status === "canceled" ? false : Boolean(sub.cancel_at_period_end),
      canceledAt: sub.canceled_at ? new Date(sub.canceled_at * 1000) : mappedStatus === "CANCELED" ? (local.canceledAt ?? new Date()) : null,
      lastVerifiedAt: new Date(),
    },
  });
  return updated;
}

export async function syncStripeCheckoutSession(user: CurrentUser, sessionId: string) {
  if (getBillingMode() !== "stripe") {
    throw new BillingError("Stripe billing is not configured on this deployment.", 400, "STRIPE_NOT_CONFIGURED");
  }
  if (!sessionId || sessionId.length > 200) throw new BillingError("Missing checkout session.", 400, "NO_SESSION");
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
  const belongsToUser = session.client_reference_id === user.id || session.metadata?.userId === user.id;
  if (!belongsToUser) {
    throw new BillingError("This checkout session doesn't belong to your account.", 403, "SESSION_MISMATCH");
  }
  if (session.payment_status !== "paid" && session.status !== "complete") {
    throw new BillingError("Payment hasn't completed yet. If you were charged, your plan will update automatically.", 409, "PAYMENT_PENDING");
  }
  const subscription = session.subscription;
  if (!subscription) throw new BillingError("No subscription was found for this checkout.", 400, "NO_SUBSCRIPTION");
  const stripeSub = typeof subscription === "string" ? await stripe.subscriptions.retrieve(subscription) : subscription;
  return applyStripeSubscription(stripeSub, user.id);
}

function amountFromStripeObject(object: Record<string, unknown>): { amount: number | null; currency: string | null } {
  const candidates = ["amount_paid", "amount_total", "amount_due", "amount"];
  for (const key of candidates) {
    const value = object[key];
    if (typeof value === "number") {
      return { amount: value, currency: typeof object.currency === "string" ? object.currency.toUpperCase() : "USD" };
    }
  }
  return { amount: null, currency: null };
}

/**
 * Verify and process a Stripe webhook. The raw request body is required for
 * signature verification. Safe to call repeatedly thanks to event idempotency.
 */
export async function handleStripeWebhook(rawBody: string, signature: string | null) {
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    throw new BillingError("Stripe webhook secret is not configured.", 503, "WEBHOOK_NOT_CONFIGURED");
  }
  if (!signature) throw new BillingError("Missing Stripe signature.", 400, "NO_SIGNATURE");
  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    throw new BillingError("Invalid Stripe webhook signature.", 400, "INVALID_SIGNATURE");
  }

  const existing = await prisma.paymentEvent.findUnique({ where: { providerEventId: event.id } });
  if (existing?.status === "PROCESSED") {
    return { received: true, duplicate: true };
  }

  const object = event.data.object as unknown as Record<string, unknown>;
  const { amount, currency } = amountFromStripeObject(object);
  const eventRow = existing
    ? await prisma.paymentEvent.update({
        where: { id: existing.id },
        data: { status: "PROCESSED", payload: rawBody.slice(0, 20_000), amount, currency, type: event.type },
      })
    : await prisma.paymentEvent.create({
        data: {
          provider: "stripe",
          providerEventId: event.id,
          type: event.type,
          status: "PROCESSED",
          amount,
          currency,
          payload: rawBody.slice(0, 20_000),
        },
      });

  let userId: string | null = null;
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        userId = session.client_reference_id ?? session.metadata?.userId ?? null;
        if (session.mode === "subscription" && session.subscription) {
          const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
          const stripeSub = await stripe.subscriptions.retrieve(subId);
          const updated = await applyStripeSubscription(stripeSub, userId);
          userId = updated?.userId ?? userId;
          if (userId) {
            await trackEvent({ type: "SUBSCRIPTION_START", userId, entityType: "subscription", entityId: updated?.id, metadata: { mode: "stripe" }, path: "/checkout/success" });
            await notifySubscription(userId, "DEAL HUNT PLUS is active", "Your payment was confirmed and Plus features are now unlocked. Manage or cancel anytime from Subscription.");
          }
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const stripeSub = event.data.object as Stripe.Subscription;
        const updated = await applyStripeSubscription(stripeSub);
        userId = updated?.userId ?? null;
        if (updated && updated.status === "PAST_DUE" && userId) {
          await notifySubscription(userId, "Payment failed for DEAL HUNT PLUS", "We couldn't process your latest Plus payment. Update your payment method in the billing portal to keep Plus features.");
        }
        break;
      }
      case "customer.subscription.deleted": {
        const stripeSub = event.data.object as Stripe.Subscription;
        const updated = await applyStripeSubscription({ ...stripeSub, status: "canceled", cancel_at_period_end: false } as Stripe.Subscription);
        userId = updated?.userId ?? null;
        if (userId) {
          await notifySubscription(userId, "DEAL HUNT PLUS ended", "Your Plus subscription has ended and your account is back on the Free plan. You can upgrade again anytime.");
        }
        break;
      }
      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const invoiceLoose = invoice as unknown as { subscription?: string | { id: string } | null; parent?: { subscription_details?: { subscription?: string | { id: string } } } };
        const subRef = invoiceLoose.subscription ?? invoiceLoose.parent?.subscription_details?.subscription;
        const subId = typeof subRef === "string" ? subRef : subRef?.id;
        if (subId) {
          const stripeSub = await stripe.subscriptions.retrieve(subId);
          const updated = await applyStripeSubscription(stripeSub);
          userId = updated?.userId ?? null;
          if (updated && event.type === "invoice.payment_failed" && userId) {
            await notifySubscription(userId, "Payment failed for DEAL HUNT PLUS", "We couldn't process your latest Plus payment. Update your payment method in the billing portal to restore Plus features.");
          }
        }
        break;
      }
      default:
        break;
    }

    await prisma.paymentEvent.update({
      where: { id: eventRow.id },
      data: { userId, processedAt: new Date(), status: "PROCESSED" },
    });
    return { received: true, duplicate: false };
  } catch (err) {
    await prisma.paymentEvent.update({ where: { id: eventRow.id }, data: { status: "FAILED", processedAt: new Date(), userId } }).catch(() => undefined);
    await logError({ message: `Stripe webhook processing failed (${event.type})`, context: String(err), path: "/api/webhooks/stripe" });
    throw err;
  }
}
