import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { removeWishlistItem, updateWishlistItem, WishlistError } from "@/lib/wishlist";

const patchSchema = z.object({
  collectionId: z.string().max(60).nullable().optional(),
  note: z.string().max(280, "Notes can be up to 280 characters.").nullable().optional(),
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
    const item = await updateWishlistItem(user, id, parsed.data);
    return apiOk({ item });
  } catch (err) {
    if (err instanceof WishlistError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't update that saved item. Please try again.", 500, "WISHLIST_FAILED");
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const { id } = await params;
  try {
    const result = await removeWishlistItem(user, id);
    return apiOk({ ok: true, ...result });
  } catch (err) {
    if (err instanceof WishlistError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't remove that item. Please try again.", 500, "WISHLIST_FAILED");
  }
}
