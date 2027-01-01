import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { destroyCurrentSession, getCurrentUser, verifyPassword } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";

const schema = z.object({
  password: z.string().min(1, "Enter your password to confirm.").max(100),
  confirm: z.literal("DELETE", { message: 'Type DELETE to confirm account deletion.' }),
});

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const limit = checkRateLimit(`account-delete:${user.id}`, 5, 15 * 60_000);
  if (!limit.allowed) return apiError("Too many attempts. Please try again later.", 429, "RATE_LIMITED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) return apiError("Your password is incorrect.", 400, "INVALID_PASSWORD");

  if (user.role === "ADMIN") {
    const otherAdmins = await prisma.user.count({ where: { role: "ADMIN", id: { not: user.id } } });
    if (otherAdmins === 0) {
      return apiError("You're the only administrator. Promote another account to admin before deleting your own.", 409, "LAST_ADMIN");
    }
  }

  await prisma.user.delete({ where: { id: user.id } });
  await destroyCurrentSession();
  return apiOk({ ok: true, message: "Your account and personal data have been deleted." });
}
