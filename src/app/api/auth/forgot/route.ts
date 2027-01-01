import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { generateToken, hashToken } from "@/lib/auth";
import { checkRateLimit, clientKey } from "@/lib/rate-limit";
import { sendPasswordResetEmail } from "@/lib/email";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
});

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const limit = checkRateLimit(`forgot:${clientKey(req)}`, 6, 15 * 60_000);
  if (!limit.allowed) return apiError("Too many reset requests. Please try again in a few minutes.", 429, "RATE_LIMITED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;

  const genericMessage = "If an account exists for that email, we've sent a password reset link. The link expires in 1 hour.";
  try {
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user) {
      return apiOk({ ok: true, message: genericMessage, devLink: null });
    }
    const rawToken = generateToken(24);
    await prisma.user.update({
      where: { id: user.id },
      data: { resetToken: hashToken(rawToken), resetTokenExpiresAt: new Date(Date.now() + 60 * 60_000) },
    });
    const result = await sendPasswordResetEmail({ email: user.email, displayName: user.displayName }, rawToken);
    return apiOk({
      ok: true,
      message: genericMessage,
      emailDelivered: result.delivered,
      devLink: result.devLink,
    });
  } catch {
    // Never reveal whether the address exists.
    return apiOk({ ok: true, message: genericMessage, devLink: null });
  }
}
