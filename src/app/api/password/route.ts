import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import {
  getCurrentSessionId,
  getCurrentUser,
  hashPassword,
  revokeAllSessions,
  verifyPassword,
} from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(100),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(100, "Password is too long.")
    .regex(/[A-Za-z]/, "New password must include at least one letter.")
    .regex(/[0-9]/, "New password must include at least one number."),
});

export async function PATCH(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const limit = checkRateLimit(`password-change:${user.id}`, 5, 15 * 60_000);
  if (!limit.allowed) return apiError("Too many password attempts. Please wait a few minutes.", 429, "RATE_LIMITED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return apiError("Choose a new password that's different from your current one.", 422, "SAME_PASSWORD");
  }
  const valid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!valid) return apiError("Your current password is incorrect.", 400, "INVALID_PASSWORD");
  const passwordHash = await hashPassword(parsed.data.newPassword);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  const currentSessionId = await getCurrentSessionId();
  await revokeAllSessions(user.id, currentSessionId);
  return apiOk({ ok: true, message: "Password updated. Other sessions have been signed out." });
}
