import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const { id } = await params;
  const existing = await prisma.savedPrompt.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!existing) return apiError("Saved prompt not found.", 404, "NOT_FOUND");
  await prisma.savedPrompt.update({ where: { id: existing.id }, data: { lastRunAt: new Date() } });
  return apiOk({ ok: true });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const { id } = await params;
  const res = await prisma.savedPrompt.deleteMany({ where: { id, userId: user.id } });
  if (res.count === 0) return apiError("Saved prompt not found.", 404, "NOT_FOUND");
  return apiOk({ ok: true });
}
