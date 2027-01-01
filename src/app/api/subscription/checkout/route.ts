import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { BillingError, createCheckout } from "@/lib/billing";

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to upgrade.", 401, "UNAUTHENTICATED");
  try {
    const result = await createCheckout(user);
    return apiOk({ ok: true, ...result });
  } catch (err) {
    if (err instanceof BillingError) return apiError(err.message, err.status, err.code);
    return apiError("Couldn't start checkout right now. Please try again.", 500, "CHECKOUT_FAILED");
  }
}
