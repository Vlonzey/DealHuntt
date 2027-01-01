import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { addWishlistItem, getWishlistData, WishlistError } from "@/lib/wishlist";
import { trackEvent } from "@/lib/analytics";

const schema = z.object({
  productId: z.string().min(1, "Product is required.").max(60),
  collectionId: z.string().max(60).nullable().optional(),
  note: z.string().max(280, "Notes can be up to 280 characters.").nullable().optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  return apiOk(await getWishlistData(user));
}

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to save items.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  try {
    const result = await addWishlistItem(user, parsed.data);
    if (!result.alreadySaved) {
      await trackEvent({
        type: "WISHLIST_ADD",
        userId: user.id,
        entityType: "product",
        entityId: result.item.productId,
        metadata: { itemId: result.item.id },
        path: "/api/wishlist",
      });
    }
    return apiOk(result, result.alreadySaved ? 200 : 201);
  } catch (err) {
    if (err instanceof WishlistError) return apiError(err.message, err.status, err.code, err.extra);
    return apiError("Couldn't save that item. Please try again.", 500, "WISHLIST_FAILED");
  }
}
