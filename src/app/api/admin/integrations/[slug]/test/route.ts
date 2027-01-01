import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { logAdminAudit } from "@/lib/admin";
import { testRetailerConnection } from "@/lib/integrations";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return apiError("Administrator access is required.", 403, "FORBIDDEN");
  const { slug } = await params;
  const result = await testRetailerConnection(slug);
  await logAdminAudit({
    actorId: admin.id,
    action: "INTEGRATION_TEST",
    targetType: "retailer",
    targetId: slug,
    meta: { ok: result.ok, message: result.message },
  });
  return apiOk({ ok: true, result });
}
