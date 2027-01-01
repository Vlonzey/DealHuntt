import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { logAdminAudit } from "@/lib/admin";

const schema = z.object({
  isActive: z.boolean().optional(),
  featured: z.boolean().optional(),
  featuredNote: z.string().max(120, "Note is too long.").nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return apiError("Administrator access is required.", 403, "FORBIDDEN");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  const { id } = await params;

  const product = await prisma.product.findUnique({ where: { id }, include: { featuredDeal: true } });
  if (!product) return apiError("Product not found.", 404, "NOT_FOUND");

  const data: { isActive?: boolean } = {};
  if (parsed.data.isActive !== undefined) {
    if (!parsed.data.isActive && product.featuredDeal?.active) {
      return apiError("Remove this product from Featured Deals before deactivating it.", 409, "FEATURED_ACTIVE");
    }
    data.isActive = parsed.data.isActive;
  }
  if (Object.keys(data).length > 0) {
    await prisma.product.update({ where: { id: product.id }, data });
  }

  if (parsed.data.featured !== undefined || parsed.data.featuredNote !== undefined) {
    const note = parsed.data.featuredNote === undefined ? product.featuredDeal?.note : parsed.data.featuredNote?.trim() || null;
    const shouldFeature = parsed.data.featured ?? Boolean(product.featuredDeal?.active);
    if (shouldFeature && !(data.isActive ?? product.isActive)) {
      return apiError("An inactive product can't be featured. Reactivate it first.", 409, "INACTIVE_FEATURED");
    }
    if (shouldFeature) {
      await prisma.featuredDeal.upsert({
        where: { productId: product.id },
        create: { productId: product.id, active: true, note },
        update: { active: true, note },
      });
    } else if (product.featuredDeal) {
      await prisma.featuredDeal.update({ where: { id: product.featuredDeal.id }, data: { active: false } });
    }
  }

  await logAdminAudit({
    actorId: admin.id,
    action: "PRODUCT_UPDATED",
    targetType: "product",
    targetId: product.id,
    meta: { slug: product.slug, ...parsed.data },
  });
  return apiOk({ ok: true });
}
