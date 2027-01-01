import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { createSession, generateToken, hashPassword, hashToken } from "@/lib/auth";
import { checkRateLimit, clientKey } from "@/lib/rate-limit";
import { sendVerificationEmail } from "@/lib/email";
import { trackEvent } from "@/lib/analytics";
import { logError } from "@/lib/errors";

const signupSchema = z.object({
  displayName: z.string().trim().min(2, "Enter your name (at least 2 characters).").max(60, "Name is too long."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(100, "Password is too long.")
    .regex(/[A-Za-z]/, "Password must include at least one letter.")
    .regex(/[0-9]/, "Password must include at least one number."),
  acceptTerms: z.literal(true, { message: "Please accept the terms to create an account." }).optional(),
});

async function uniqueUsername(email: string): Promise<string> {
  const base =
    email
      .split("@")[0]
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 18) || "shopper";
  let candidate = base.length >= 3 ? base : `user_${base}`;
  for (let i = 0; i < 6; i++) {
    const existing = await prisma.user.findUnique({ where: { username: candidate }, select: { id: true } });
    if (!existing) return candidate;
    candidate = `${base.slice(0, 14)}_${Math.floor(1000 + Math.random() * 9000)}`;
  }
  return `${base.slice(0, 10)}_${Date.now().toString(36)}`;
}

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const limit = checkRateLimit(`signup:${clientKey(req)}`, 6, 10 * 60_000);
  if (!limit.allowed) {
    return apiError("Too many sign-up attempts. Please try again in a few minutes.", 429, "RATE_LIMITED");
  }
  const parsed = await parseBody(req, signupSchema);
  if (parsed.error) return parsed.error;
  const { displayName, email, password } = parsed.data;

  try {
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      return apiError("An account with this email already exists. Try signing in instead.", 409, "EMAIL_TAKEN");
    }

    const passwordHash = await hashPassword(password);
    const username = await uniqueUsername(email);
    const rawVerifyToken = generateToken(24);

    const user = await prisma.user.create({
      data: {
        email,
        username,
        displayName,
        passwordHash,
        emailVerifyToken: hashToken(rawVerifyToken),
        preferences: { create: {} },
        subscription: { create: { plan: "FREE", status: "ACTIVE", provider: "none", lastVerifiedAt: new Date() } },
      },
      include: { preferences: true, subscription: true },
    });

    const emailResult = await sendVerificationEmail({ email: user.email, displayName: user.displayName }, rawVerifyToken).catch(
      (err) => {
        logError({ message: "Verification email failed to send", context: String(err), level: "warn" }).catch(() => undefined);
        return { delivered: false, devLink: null as string | null };
      }
    );

    await createSession(user.id, req.headers.get("user-agent"));
    await trackEvent({ type: "SIGNUP", userId: user.id, entityType: "user", entityId: user.id, path: "/signup" });

    return apiOk(
      {
        ok: true,
        user: { id: user.id, email: user.email, displayName: user.displayName },
        emailDelivered: emailResult.delivered,
        devVerifyLink: emailResult.devLink,
        next: "/",
      },
      201
    );
  } catch (err) {
    await logError({ message: "Signup failed", context: String(err), path: "/api/auth/signup" });
    return apiError("We couldn't create your account right now. Please try again.", 500, "SIGNUP_FAILED");
  }
}
