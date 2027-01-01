import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import Stripe from "stripe";
import { prisma } from "../src/lib/prisma";
import {
  applyStripeSubscription,
  BillingError,
  cancelPlusSubscription,
  createCheckout,
  createPortalSession,
  ensureSubscription,
  getBillingConfig,
  getBillingMode,
  handleStripeWebhook,
  reconcileUserSubscription,
  resumePlusSubscription,
  syncStripeCheckoutSession,
} from "../src/lib/billing";
import { getEntitlements } from "../src/lib/entitlements";
import { createUser, freshUser, resetDb } from "./helpers/fixtures";

const ENV_KEYS = ["STRIPE_SECRET_KEY", "STRIPE_PRICE_ID_PLUS", "STRIPE_WEBHOOK_SECRET"] as const;
const TEST_STRIPE_KEY = "sk_test_dealhunt_vitest_key";
const TEST_WEBHOOK_SECRET = "whsec_dealhunt_vitest_secret";
const tester = new Stripe(TEST_STRIPE_KEY);

let savedEnv: Record<string, string | undefined> = {};

beforeEach(async () => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  await resetDb();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function expectBillingError(promise: Promise<unknown>, code: string, status?: number): Promise<BillingError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(BillingError);
    const billingError = err as BillingError;
    expect(billingError.code).toBe(code);
    if (status !== undefined) expect(billingError.status).toBe(status);
    return billingError;
  }
  throw new Error(`Expected BillingError ${code}`);
}

function signEvent(event: Record<string, unknown>): { payload: string; signature: string } {
  const payload = JSON.stringify(event);
  const signature = tester.webhooks.generateTestHeaderString({ payload, secret: TEST_WEBHOOK_SECRET });
  return { payload, signature };
}

describe("billing mode detection", () => {
  it("is disabled when neither Stripe nor sandbox is configured", () => {
    expect(getBillingMode()).toBe("disabled");
    expect(getBillingConfig()).toEqual({
      mode: "disabled",
      plusPriceCents: 1500,
      stripeConfigured: false,
      webhookConfigured: false,
    });
  });

  it("enables Stripe only when the secret key and Plus price are present", () => {
    process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
    expect(getBillingMode()).toBe("disabled"); // price id still missing
    process.env.STRIPE_PRICE_ID_PLUS = "price_test_plus";
    expect(getBillingMode()).toBe("stripe");
    expect(getBillingConfig()).toMatchObject({ mode: "stripe", stripeConfigured: true, webhookConfigured: false });
  });
});

describe("checkout entry points", () => {
  it("refuses checkout when billing is disabled", async () => {
    const user = await createUser({ plan: "FREE" });
    await expectBillingError(createCheckout(user), "BILLING_DISABLED", 503);
  });

  it("keeps checkout disabled even for users who are already PLUS", async () => {
    const user = await createUser({ plan: "PLUS" });
    await expectBillingError(createCheckout(user), "BILLING_DISABLED", 503);
  });

  it("rejects portal sessions outside Stripe billing", async () => {
    const user = await createUser({ plan: "PLUS" });
    await expectBillingError(createPortalSession(user.id), "PORTAL_UNAVAILABLE", 400);
  });

  it("rejects Stripe checkout session sync when Stripe is not configured", async () => {
    const user = await createUser({ plan: "FREE" });
    await expectBillingError(syncStripeCheckoutSession(user, "cs_test_123"), "STRIPE_NOT_CONFIGURED", 400);
  });
});

describe("subscription state", () => {
  it("cancels at period end while keeping access, and can be resumed", async () => {
    const user = await createUser({ plan: "PLUS", currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) });

    const canceled = await cancelPlusSubscription(await freshUser(user.id));
    expect(canceled.cancelAtPeriodEnd).toBe(true);
    expect(canceled.canceledAt).not.toBeNull();
    expect(canceled.plan).toBe("PLUS");
    const duringGrace = getEntitlements((await freshUser(user.id)).subscription);
    expect(duringGrace.isPlus).toBe(true);
    expect(duringGrace.activeUntilPeriodEnd).toBe(true);

    // Canceling again is idempotent and does not send duplicate notifications.
    const again = await cancelPlusSubscription(await freshUser(user.id));
    expect(again.cancelAtPeriodEnd).toBe(true);
    const cancelNotices = await prisma.notification.count({
      where: { userId: user.id, title: "DEAL HUNT PLUS canceled" },
    });
    expect(cancelNotices).toBe(1);

    const resumed = await resumePlusSubscription(await freshUser(user.id));
    expect(resumed.cancelAtPeriodEnd).toBe(false);
    expect(resumed.canceledAt).toBeNull();
    expect(resumed.plan).toBe("PLUS");
    await expectBillingError(resumePlusSubscription(await freshUser(user.id)), "NOT_CANCELED", 400);
  });

  it("rejects cancel/resume when there is no Plus subscription", async () => {
    const user = await createUser({ plan: "FREE" });
    await expectBillingError(cancelPlusSubscription(user), "NOT_SUBSCRIBED", 400);
    await expectBillingError(resumePlusSubscription(user), "NOT_CANCELED", 400);
  });

  it("downgrades an expired canceled subscription during reconciliation", async () => {
    const user = await createUser({ plan: "PLUS" });
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { userId: user.id } });
    await prisma.subscription.update({
      where: { id: sub.id },
      data: { cancelAtPeriodEnd: true, currentPeriodEnd: new Date(Date.now() - 60_000) },
    });

    const reconciled = await reconcileUserSubscription(user.id);
    expect(reconciled?.plan).toBe("FREE");
    expect(reconciled?.status).toBe("CANCELED");

    // Checkout remains unavailable until Stripe is configured.
    await expectBillingError(createCheckout(await freshUser(user.id)), "BILLING_DISABLED", 503);
    // Repeated reconciliation does not duplicate the expiry event.
    await reconcileUserSubscription(user.id);
    await reconcileUserSubscription(user.id);
    expect(await prisma.paymentEvent.count({ where: { userId: user.id } })).toBe(0);
  });

  it("leaves active non-canceled subscriptions untouched during reconciliation", async () => {
    const user = await createUser({ plan: "PLUS" });
    const reconciled = await reconcileUserSubscription(user.id);
    expect(reconciled?.plan).toBe("PLUS");
    expect(reconciled?.status).toBe("ACTIVE");
    expect(await prisma.paymentEvent.count({ where: { userId: user.id, type: "sandbox.subscription.expired" } })).toBe(0);
  });
});

describe("Stripe subscription state mapping", () => {
  it("maps Stripe statuses to plan access and stores provider ids", async () => {
    const user = await createUser({ plan: "FREE" });
    await ensureSubscription(user.id);
    const apply = (status: string, extra: Record<string, unknown> = {}) =>
      applyStripeSubscription(
        {
          id: "sub_map_1",
          customer: "cus_map_1",
          status,
          cancel_at_period_end: false,
          metadata: { userId: user.id },
          current_period_start: 1_800_000_000,
          current_period_end: 1_802_592_000,
          items: { data: [{ price: { id: "price_map_plus" } }] },
          ...extra,
        } as unknown as Stripe.Subscription,
        user.id
      );

    let sub = await apply("active");
    expect(sub).toMatchObject({
      plan: "PLUS",
      status: "ACTIVE",
      provider: "stripe",
      providerSubscriptionId: "sub_map_1",
      providerCustomerId: "cus_map_1",
      providerPriceId: "price_map_plus",
    });
    expect(getEntitlements(sub).isPlus).toBe(true);
    expect(sub?.currentPeriodEnd).toEqual(new Date(1_802_592_000 * 1000));

    sub = await apply("past_due");
    expect(sub).toMatchObject({ plan: "FREE", status: "PAST_DUE" });
    expect(getEntitlements(sub).isPlus).toBe(false);

    sub = await apply("trialing");
    expect(sub).toMatchObject({ plan: "PLUS", status: "TRIALING" });

    sub = await apply("unpaid");
    expect(sub).toMatchObject({ plan: "FREE", status: "UNPAID" });

    // Matches by provider subscription id even without metadata.
    sub = await applyStripeSubscription(
      { id: "sub_map_1", customer: "cus_map_1", status: "canceled", canceled_at: 1_800_000_500 } as unknown as Stripe.Subscription
    );
    expect(sub).toMatchObject({ userId: user.id, plan: "FREE", status: "CANCELED", cancelAtPeriodEnd: false });
    expect(sub?.canceledAt).toEqual(new Date(1_800_000_500 * 1000));
  });
});

describe("Stripe webhook signature verification and idempotency", () => {
  it("refuses to process webhooks when the signing secret is missing", async () => {
    await expectBillingError(handleStripeWebhook("{}", "t=1,v1=abc"), "WEBHOOK_NOT_CONFIGURED", 503);
  });

  it("rejects a missing signature", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
    await expectBillingError(handleStripeWebhook("{}", null), "NO_SIGNATURE", 400);
  });

  it("rejects a tampered payload or wrong signature", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
    const { payload, signature } = signEvent({ id: "evt_tamper", type: "charge.refunded", data: { object: {} } });

    await expectBillingError(handleStripeWebhook(payload.replace("tamper", "tampered"), signature), "INVALID_SIGNATURE", 400);
    await expectBillingError(handleStripeWebhook(payload, "t=1,v1=deadbeef"), "INVALID_SIGNATURE", 400);
    const wrongSecret = tester.webhooks.generateTestHeaderString({ payload, secret: "whsec_someone_else" });
    await expectBillingError(handleStripeWebhook(payload, wrongSecret), "INVALID_SIGNATURE", 400);
    expect(await prisma.paymentEvent.count()).toBe(0);
  });

  it("applies a signed subscription event, records the payment event, and ignores replays", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
    const user = await createUser({ plan: "FREE" });
    const nowSec = Math.floor(Date.now() / 1000);

    const event = {
      id: "evt_test_sub_updated_1",
      object: "event",
      api_version: "2025-01-27.acacia",
      created: nowSec,
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_webhook_1",
          object: "subscription",
          customer: "cus_webhook_1",
          status: "active",
          cancel_at_period_end: false,
          canceled_at: null,
          current_period_start: nowSec - 3600,
          current_period_end: nowSec + 30 * 86_400,
          metadata: { userId: user.id },
          items: { data: [{ current_period_start: nowSec - 3600, current_period_end: nowSec + 30 * 86_400, price: { id: "price_webhook_plus" } }] },
        },
      },
    };
    const { payload, signature } = signEvent(event);

    const first = await handleStripeWebhook(payload, signature);
    expect(first).toEqual({ received: true, duplicate: false });

    const sub = await prisma.subscription.findUniqueOrThrow({ where: { userId: user.id } });
    expect(sub).toMatchObject({
      plan: "PLUS",
      status: "ACTIVE",
      provider: "stripe",
      providerCustomerId: "cus_webhook_1",
      providerSubscriptionId: "sub_webhook_1",
      providerPriceId: "price_webhook_plus",
    });
    expect(getEntitlements(sub).isPlus).toBe(true);

    const events = await prisma.paymentEvent.findMany();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      provider: "stripe",
      providerEventId: "evt_test_sub_updated_1",
      type: "customer.subscription.updated",
      status: "PROCESSED",
      userId: user.id,
    });
    expect(events[0].processedAt).not.toBeNull();

    // Replaying the same signed event is a safe no-op.
    const replay = await handleStripeWebhook(payload, signature);
    expect(replay).toEqual({ received: true, duplicate: true });
    expect(await prisma.paymentEvent.count()).toBe(1);
    expect((await prisma.subscription.findUniqueOrThrow({ where: { userId: user.id } })).plan).toBe("PLUS");

    // A cancellation event downgrades the user and notifies them.
    const deleted = signEvent({
      id: "evt_test_sub_deleted_1",
      object: "event",
      created: nowSec,
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_webhook_1",
          object: "subscription",
          customer: "cus_webhook_1",
          status: "canceled",
          canceled_at: nowSec,
          metadata: {},
        },
      },
    });
    expect(await handleStripeWebhook(deleted.payload, deleted.signature)).toEqual({ received: true, duplicate: false });
    const after = await prisma.subscription.findUniqueOrThrow({ where: { userId: user.id } });
    expect(after).toMatchObject({ plan: "FREE", status: "CANCELED", cancelAtPeriodEnd: false });
    expect(getEntitlements(after).isPlus).toBe(false);
    const notice = await prisma.notification.findFirst({ where: { userId: user.id, type: "SUBSCRIPTION" } });
    expect(notice?.title).toBe("DEAL HUNT PLUS ended");
    expect(await prisma.paymentEvent.count()).toBe(2);
  });

  it("records unrelated signed events without touching subscriptions", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
    process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
    const user = await createUser({ plan: "PLUS" });
    const { payload, signature } = signEvent({
      id: "evt_test_refund_1",
      object: "event",
      created: Math.floor(Date.now() / 1000),
      type: "charge.refunded",
      data: { object: { id: "ch_1", amount: 1500, currency: "usd", refunded: true } },
    });
    expect(await handleStripeWebhook(payload, signature)).toEqual({ received: true, duplicate: false });
    const events = await prisma.paymentEvent.findMany();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "charge.refunded", amount: 1500, currency: "USD", status: "PROCESSED", userId: null });
    expect((await prisma.subscription.findUniqueOrThrow({ where: { userId: user.id } })).plan).toBe("PLUS");
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(0);
  });
});
