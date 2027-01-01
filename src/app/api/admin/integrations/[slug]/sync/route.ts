import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { logAdminAudit } from "@/lib/admin";
import { syncRetailer } from "@/lib/integrations";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return apiError("Administrator access is required.", 403, "FORBIDDEN");
  const { slug } = await params;
  const { prisma } = await import("@/lib/prisma");
  const retailer = await prisma.retailer.findUnique({ where: { slug }, select: { id: true } });
  if (!retailer) return apiError("Retailer not found.", 404, "NOT_FOUND");
  const result = await syncRetailer(retailer.id);
  await logAdminAudit({
    actorId: admin.id,
    action: "INTEGRATION_SYNC",
    targetType: "retailer",
    targetId: slug,
    meta: { status: result.status, message: result.message },
  });
  return apiOk({ ok: true, result });
}
