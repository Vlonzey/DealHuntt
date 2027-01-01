import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { BillingError, syncStripeCheckoutSession } from "@/lib/billing";

const schema = z.object({ sessionId: z.string().trim().min(3).max(200) });

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  try {
    const sub = await syncStripeCheckoutSession(user, parsed.data.sessionId);
    return apiOk({
      ok: true,
      plan: sub?.plan ?? "FREE",
      status: sub?.status ?? "ACTIVE",
      message: sub?.plan === "PLUS" ? "Payment confirmed. DEAL HUNT PLUS is now active." : "Checkout completed, but the subscription isn't active yet.",
    });
  } catch (err) {
    if (err instanceof BillingError) return apiError(err.message, err.status, err.code);
    return apiError("We couldn't verify that checkout session. Please try again.", 500, "SYNC_FAILED");
  }
}
