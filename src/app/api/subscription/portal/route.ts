import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { BillingError, createPortalSession } from "@/lib/billing";

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  try {
    const result = await createPortalSession(user.id);
    return apiOk({ ok: true, url: result.url });
  } catch (err) {
    if (err instanceof BillingError) return apiError(err.message, err.status, err.code);
    return apiError("Couldn't open the billing portal. Please try again.", 500, "PORTAL_FAILED");
  }
}
