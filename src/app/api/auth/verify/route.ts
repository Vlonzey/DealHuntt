import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { hashToken } from "@/lib/auth";

const schema = z.object({
  token: z.string().trim().min(10, "This verification link is incomplete.").max(300),
});

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;

  const user = await prisma.user.findFirst({ where: { emailVerifyToken: hashToken(parsed.data.token) } });
  if (!user) {
    return apiError("This verification link is invalid or has already been used. Sign in and request a new one if needed.", 400, "INVALID_TOKEN");
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerified: new Date(), emailVerifyToken: null },
  });
  return apiOk({ ok: true, message: "Email verified. Thanks for confirming your address." });
}
