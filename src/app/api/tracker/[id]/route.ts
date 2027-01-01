import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { deleteAlert, updateAlert, TrackerError } from "@/lib/tracker";

const patchSchema = z.object({
  targetPriceCents: z.number().int("Enter a valid target price.").min(100).max(9_999_900).optional(),
  active: z.boolean().optional(),
  notifyOnAnyDrop: z.boolean().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, patchSchema);
  if (parsed.error) return parsed.error;
  const { id } = await params;
  try {
    const result = await updateAlert(user, id, {
      targetPrice: parsed.data.targetPriceCents,
      active: parsed.data.active,
      notifyOnAnyDrop: parsed.data.notifyOnAnyDrop,
    });
    return apiOk(result);
  } catch (err) {
    if (err instanceof TrackerError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't update that price alert. Please try again.", 500, "TRACKER_FAILED");
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const { id } = await params;
  try {
    const result = await deleteAlert(user, id);
    return apiOk({ ok: true, ...result });
  } catch (err) {
    if (err instanceof TrackerError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't delete that price alert. Please try again.", 500, "TRACKER_FAILED");
  }
}
