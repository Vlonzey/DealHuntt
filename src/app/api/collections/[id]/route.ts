import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { deleteCollection, updateCollection, WishlistError } from "@/lib/wishlist";

const patchSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(60, "Name is too long.").optional(),
  description: z.string().max(200, "Description is too long.").nullable().optional(),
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
    const collection = await updateCollection(user, id, parsed.data);
    return apiOk({ collection });
  } catch (err) {
    if (err instanceof WishlistError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't update that collection. Please try again.", 500, "COLLECTION_FAILED");
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const { id } = await params;
  try {
    const result = await deleteCollection(user, id);
    return apiOk({ ok: true, ...result });
  } catch (err) {
    if (err instanceof WishlistError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't delete that collection. Please try again.", 500, "COLLECTION_FAILED");
  }
}
