import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { generateToken, getCurrentUser, hashToken } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { sendVerificationEmail } from "@/lib/email";

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  if (user.emailVerified) return apiOk({ ok: true, alreadyVerified: true, message: "Your email is already verified." });

  const limit = checkRateLimit(`resend-verify:${user.id}`, 3, 15 * 60_000);
  if (!limit.allowed) return apiError("Please wait a few minutes before requesting another email.", 429, "RATE_LIMITED");

  const rawToken = generateToken(24);
  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifyToken: hashToken(rawToken) },
  });
  const result = await sendVerificationEmail({ email: user.email, displayName: user.displayName }, rawToken);
  return apiOk({
    ok: true,
    emailDelivered: result.delivered,
    devLink: result.devLink,
    message: result.delivered
      ? "Verification email sent. Check your inbox."
      : "Email delivery isn't configured on this deployment, so your verification link is shown here instead.",
  });
}
