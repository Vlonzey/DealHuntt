import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { BillingError, resumePlusSubscription } from "@/lib/billing";

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  try {
    await resumePlusSubscription(user);
    return apiOk({ ok: true, message: "Welcome back — your Plus plan will renew as scheduled." });
  } catch (err) {
    if (err instanceof BillingError) return apiError(err.message, err.status, err.code);
    return apiError("Couldn't resume your subscription right now. Please try again.", 500, "RESUME_FAILED");
  }
}
