import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { logAdminAudit } from "@/lib/admin";

const schema = z.object({ resolved: z.boolean() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return apiError("Administrator access is required.", 403, "FORBIDDEN");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  const { id } = await params;
  const existing = await prisma.errorLog.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return apiError("Log entry not found.", 404, "NOT_FOUND");
  await prisma.errorLog.update({ where: { id: existing.id }, data: { resolved: parsed.data.resolved } });
  await logAdminAudit({
    actorId: admin.id,
    action: "ERROR_LOG_UPDATED",
    targetType: "errorLog",
    targetId: existing.id,
    meta: { resolved: parsed.data.resolved },
  });
  return apiOk({ ok: true });
}
