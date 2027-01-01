import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { hashPassword, hashToken, revokeAllSessions } from "@/lib/auth";
import { checkRateLimit, clientKey } from "@/lib/rate-limit";

const schema = z.object({
  token: z.string().trim().min(10, "This reset link is incomplete.").max(300),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(100, "Password is too long.")
    .regex(/[A-Za-z]/, "Password must include at least one letter.")
    .regex(/[0-9]/, "Password must include at least one number."),
});

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const limit = checkRateLimit(`reset:${clientKey(req)}`, 10, 15 * 60_000);
  if (!limit.allowed) return apiError("Too many attempts. Please try again shortly.", 429, "RATE_LIMITED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;

  const user = await prisma.user.findFirst({
    where: {
      resetToken: hashToken(parsed.data.token),
      resetTokenExpiresAt: { gt: new Date() },
    },
  });
  if (!user) {
    return apiError("This reset link is invalid or has expired. Request a new one.", 400, "INVALID_TOKEN");
  }
  const passwordHash = await hashPassword(parsed.data.password);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, resetToken: null, resetTokenExpiresAt: null },
  });
  await revokeAllSessions(user.id);
  return apiOk({ ok: true, message: "Your password has been updated. Sign in with your new password." });
}
