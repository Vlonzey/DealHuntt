import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import {
  clearAllNotifications,
  clearReadNotifications,
  getNotifications,
  markAllNotificationsRead,
} from "@/lib/notifications";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    if (new URL(req.url).searchParams.get("count") === "1") return apiOk({ unreadCount: 0, authenticated: false });
    return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  }
  const url = new URL(req.url);
  if (url.searchParams.get("count") === "1") {
    const data = await getNotifications(user.id, { page: 1 });
    return apiOk({ unreadCount: data.unreadCount, authenticated: true }, 200, { "Cache-Control": "no-store" });
  }
  const type = url.searchParams.get("type") ?? undefined;
  const statusRaw = url.searchParams.get("status");
  const status = statusRaw === "unread" || statusRaw === "read" ? statusRaw : "all";
  const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const data = await getNotifications(user.id, { type, status, page });
  return apiOk(data, 200, { "Cache-Control": "no-store" });
}

const patchSchema = z.object({ action: z.literal("mark_all_read") });

export async function PATCH(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, patchSchema);
  if (parsed.error) return parsed.error;
  const updated = await markAllNotificationsRead(user.id);
  return apiOk({ ok: true, updated });
}

const deleteSchema = z.object({ scope: z.enum(["read", "all"]) });

export async function DELETE(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, deleteSchema);
  if (parsed.error) return parsed.error;
  const deleted = parsed.data.scope === "all" ? await clearAllNotifications(user.id) : await clearReadNotifications(user.id);
  return apiOk({ ok: true, deleted });
}
