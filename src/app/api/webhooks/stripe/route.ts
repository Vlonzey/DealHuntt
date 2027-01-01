import { NextResponse } from "next/server";
import { BillingError, handleStripeWebhook } from "@/lib/billing";
import { logError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * Stripe webhook endpoint. Uses the raw request body for signature verification.
 * Configure this URL in Stripe: https://your-domain/api/webhooks/stripe
 * and set STRIPE_WEBHOOK_SECRET.
 */
export async function POST(req: Request) {
  const signature = req.headers.get("stripe-signature");
  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ error: "Could not read request body." }, { status: 400 });
  }
  try {
    const result = await handleStripeWebhook(rawBody, signature);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof BillingError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status === 503 ? 503 : 400 });
    }
    await logError({ message: "Unhandled Stripe webhook error", context: String(err), path: "/api/webhooks/stripe" });
    // Returning 500 lets Stripe retry; idempotency makes retries safe.
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
