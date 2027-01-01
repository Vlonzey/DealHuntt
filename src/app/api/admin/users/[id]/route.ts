import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { logAdminAudit } from "@/lib/admin";
import { pushNotification } from "@/lib/alerts";

const schema = z.object({
  role: z.enum(["USER", "ADMIN"]).optional(),
  plan: z.enum(["FREE", "PLUS"]).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const admin = await getCurrentUser();
  if (!admin || admin.role !== "ADMIN") return apiError("Administrator access is required.", 403, "FORBIDDEN");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  if (parsed.data.role === undefined && parsed.data.plan === undefined) {
    return apiError("Nothing to update.", 422, "VALIDATION_ERROR");
  }
  const { id } = await params;
  const target = await prisma.user.findUnique({ where: { id }, include: { subscription: true } });
  if (!target) return apiError("User not found.", 404, "NOT_FOUND");

  if (parsed.data.role !== undefined && parsed.data.role !== target.role) {
    if (target.id === admin.id) return apiError("You can't change your own admin role. Ask another administrator.", 409, "SELF_ROLE");
    if (parsed.data.role === "USER") {
      const admins = await prisma.user.count({ where: { role: "ADMIN" } });
      if (admins <= 1) return apiError("At least one administrator is required.", 409, "LAST_ADMIN");
    }
    await prisma.user.update({ where: { id: target.id }, data: { role: parsed.data.role } });
  }

  let planChanged: string | null = null;
  if (parsed.data.plan !== undefined) {
    const now = new Date();
    if (parsed.data.plan === "PLUS") {
      await prisma.subscription.upsert({
        where: { userId: target.id },
        create: {
          userId: target.id,
          plan: "PLUS",
          status: "ACTIVE",
          provider: "admin",
          currentPeriodStart: now,
          currentPeriodEnd: null,
          lastVerifiedAt: now,
        },
        update: {
          plan: "PLUS",
          status: "ACTIVE",
          provider: "admin",
          currentPeriodStart: now,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          canceledAt: null,
          lastVerifiedAt: now,
        },
      });
      await pushNotification({
        userId: target.id,
        type: "SUBSCRIPTION",
        title: "DEAL HUNT PLUS is active",
        body: "An administrator granted your account DEAL HUNT PLUS access. You can review your plan from Subscription.",
        href: "/subscription",
      }).catch(() => undefined);
      planChanged = "PLUS";
    } else {
      await prisma.subscription.upsert({
        where: { userId: target.id },
        create: { userId: target.id, plan: "FREE", status: "ACTIVE", provider: "none", lastVerifiedAt: now },
        update: { plan: "FREE", status: "CANCELED", cancelAtPeriodEnd: false, canceledAt: now, lastVerifiedAt: now },
      });
      await pushNotification({
        userId: target.id,
        type: "SUBSCRIPTION",
        title: "Your plan was changed to Free",
        body: "An administrator moved your account to the Free plan. Your saved data is kept, and Free features remain available.",
        href: "/subscription",
      }).catch(() => undefined);
      planChanged = "FREE";
    }
  }

  await logAdminAudit({
    actorId: admin.id,
    action: "USER_UPDATED",
    targetType: "user",
    targetId: target.id,
    meta: { email: target.email, role: parsed.data.role ?? null, plan: planChanged },
  });
  return apiOk({ ok: true });
}
