import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { logAdminAudit } from "@/lib/admin";

const availabilityValues = ["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK", "UNKNOWN"] as const;

const schema = z.object({
  priceCents: z.number().int().min(1).max(50_000_000).optional(),
  originalPriceCents: z.number().int().min(1).max(50_000_000).nullable().optional(),
  shippingCostCents: z.number().int().min(0).max(1_000_000).nullable().optional(),
  availability: z.enum(availabilityValues).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return apiError("Administrator access is required.", 403, "FORBIDDEN");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  const { id } = await params;

  const offer = await prisma.offer.findUnique({ where: { id }, include: { product: { select: { slug: true } }, retailer: { select: { name: true } } } });
  if (!offer) return apiError("Offer not found.", 404, "NOT_FOUND");

  const nextPrice = parsed.data.priceCents ?? offer.price;
  const nextOriginal = parsed.data.originalPriceCents === undefined ? offer.originalPrice : parsed.data.originalPriceCents;
  if (nextOriginal != null && nextOriginal <= nextPrice) {
    return apiError("Original price must be higher than the current price (or leave it blank).", 422, "INVALID_ORIGINAL");
  }

  const now = new Date();
  const data: Record<string, unknown> = { lastVerifiedAt: now };
  if (parsed.data.priceCents !== undefined) data.price = parsed.data.priceCents;
  if (parsed.data.originalPriceCents !== undefined) data.originalPrice = parsed.data.originalPriceCents;
  if (parsed.data.shippingCostCents !== undefined) data.shippingCost = parsed.data.shippingCostCents;
  if (parsed.data.availability !== undefined) data.availability = parsed.data.availability;

  await prisma.offer.update({ where: { id: offer.id }, data });
  if (parsed.data.priceCents !== undefined && parsed.data.priceCents !== offer.price) {
    await prisma.pricePoint.create({
      data: { offerId: offer.id, productId: offer.productId, variantId: offer.variantId, price: parsed.data.priceCents, recordedAt: now, source: "ADMIN" },
    });
  }
  await logAdminAudit({
    actorId: admin.id,
    action: "OFFER_UPDATED",
    targetType: "offer",
    targetId: offer.id,
    meta: { product: offer.product.slug, retailer: offer.retailer.name, before: { price: offer.price, originalPrice: offer.originalPrice }, ...parsed.data },
  });
  return apiOk({ ok: true });
}
