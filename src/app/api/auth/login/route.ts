import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { createSession, safeNextPath, verifyPassword } from "@/lib/auth";
import { checkRateLimit, clientKey } from "@/lib/rate-limit";
import { trackEvent } from "@/lib/analytics";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
  password: z.string().min(1, "Enter your password.").max(100),
  next: z.string().max(300).optional(),
});

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const parsed = await parseBody(req, loginSchema);
  if (parsed.error) return parsed.error;
  const { email, password, next } = parsed.data;

  const ipLimit = checkRateLimit(`login-ip:${clientKey(req)}`, 25, 10 * 60_000);
  const emailLimit = checkRateLimit(`login-email:${email}`, 10, 10 * 60_000);
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return apiError("Too many sign-in attempts. Please wait a few minutes and try again.", 429, "RATE_LIMITED");
  }

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      // Constant-ish work factor to reduce timing differences.
      await verifyPassword(password, "$2a$12$C6UzMDM.H6dfI/f/IKcEeO6Qh1h1h1h1h1h1h1h1h1h1h1h1h1h1");
      return apiError("Email or password is incorrect.", 401, "INVALID_CREDENTIALS");
    }
    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) return apiError("Email or password is incorrect.", 401, "INVALID_CREDENTIALS");

    await createSession(user.id, req.headers.get("user-agent"));
    await trackEvent({ type: "LOGIN", userId: user.id, entityType: "user", entityId: user.id, path: "/login" });
    return apiOk({
      ok: true,
      next: safeNextPath(next, "/"),
      user: { id: user.id, displayName: user.displayName, role: user.role },
    });
  } catch {
    return apiError("We couldn't sign you in right now. Please try again.", 500, "LOGIN_FAILED");
  }
}
