import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { createOrUpdateAlert, getTrackerData, TrackerError } from "@/lib/tracker";

const schema = z.object({
  variantId: z.string().min(1, "Choose a product option first.").max(60),
  targetPriceCents: z.number().int("Enter a valid target price.").min(100, "Target price must be at least $1.00.").max(9_999_900, "Target price is too high."),
  notifyOnAnyDrop: z.boolean().optional().default(false),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  return apiOk(await getTrackerData(user));
}

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to track prices.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  try {
    const result = await createOrUpdateAlert(user, {
      variantId: parsed.data.variantId,
      targetPrice: parsed.data.targetPriceCents,
      notifyOnAnyDrop: parsed.data.notifyOnAnyDrop,
    });
    return apiOk(result, result.created ? 201 : 200);
  } catch (err) {
    if (err instanceof TrackerError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't set that price alert. Please try again.", 500, "TRACKER_FAILED");
  }
}
