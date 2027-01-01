import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { deleteNotification, markNotificationRead, markNotificationUnread } from "@/lib/notifications";

const patchSchema = z.object({ read: z.boolean() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, patchSchema);
  if (parsed.error) return parsed.error;
  const { id } = await params;
  const ok = parsed.data.read ? await markNotificationRead(user.id, id) : await markNotificationUnread(user.id, id);
  if (!ok) return apiError("Notification not found.", 404, "NOT_FOUND");
  return apiOk({ ok: true });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const { id } = await params;
  const ok = await deleteNotification(user.id, id);
  if (!ok) return apiError("Notification not found.", 404, "NOT_FOUND");
  return apiOk({ ok: true });
}
