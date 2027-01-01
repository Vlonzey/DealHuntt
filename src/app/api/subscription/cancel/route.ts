import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { BillingError, cancelPlusSubscription } from "@/lib/billing";

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  try {
    const sub = await cancelPlusSubscription(user);
    return apiOk({
      ok: true,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
      message: sub.currentPeriodEnd
        ? `Your Plus plan will stay active until ${sub.currentPeriodEnd.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })} and will not renew.`
        : "Your Plus plan has been canceled and will not renew.",
    });
  } catch (err) {
    if (err instanceof BillingError) return apiError(err.message, err.status, err.code);
    return apiError("Couldn't cancel your subscription right now. Please try again.", 500, "CANCEL_FAILED");
  }
}
