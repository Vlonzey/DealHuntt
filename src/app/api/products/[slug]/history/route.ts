import { prisma } from "@/lib/prisma";
import { apiError, apiOk } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlements } from "@/lib/entitlements";
import { getPriceHistory, HistoryError } from "@/lib/catalog";
import { HISTORY_RANGES } from "@/lib/constants";
import { reconcileUserSubscription } from "@/lib/billing";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const url = new URL(req.url);
  const variantId = url.searchParams.get("variantId") ?? "";
  const rangeRaw = parseInt(url.searchParams.get("range") ?? "30", 10);
  const range = (HISTORY_RANGES as readonly number[]).includes(rangeRaw) ? rangeRaw : 30;

  if (!variantId) return apiError("Choose a product option to view price history.", 400, "MISSING_VARIANT");

  const product = await prisma.product.findUnique({ where: { slug }, select: { id: true, isActive: true } });
  if (!product || !product.isActive) return apiError("Product not found.", 404, "NOT_FOUND");

  const user = await getCurrentUser();
  let subscription = user?.subscription ?? null;
  if (user && subscription?.plan === "PLUS" && subscription.cancelAtPeriodEnd) {
    subscription = (await reconcileUserSubscription(user.id)) ?? subscription;
  }
  const ent = getEntitlements(subscription);

  try {
    const result = await getPriceHistory(product.id, variantId, range, ent.isPlus);
    return apiOk(result, 200);
  } catch (err) {
    if (err instanceof HistoryError) {
      const status = err.code === "UPGRADE_REQUIRED" ? 403 : err.code === "NOT_FOUND" || err.code === "NO_HISTORY" ? 404 : 422;
      return apiError(err.message, status, err.code, {
        availableRanges: err.availableRanges,
        allowedRanges: err.allowedRanges,
        isPlus: ent.isPlus,
      });
    }
    return apiError("Price history is unavailable right now.", 500, "HISTORY_FAILED");
  }
}
