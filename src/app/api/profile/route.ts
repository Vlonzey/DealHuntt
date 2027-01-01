import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { AVATAR_OPTIONS } from "@/lib/constants";

const schema = z.object({
  displayName: z.string().trim().min(2, "Enter your name (at least 2 characters).").max(60, "Name is too long.").optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Username must be at least 3 characters.")
    .max(24, "Username must be 24 characters or fewer.")
    .regex(/^[a-z0-9_]+$/, "Username can only use lowercase letters, numbers and underscores.")
    .optional(),
  avatarUrl: z.enum(AVATAR_OPTIONS, { message: "Choose one of the available avatars." }).nullable().optional(),
});

export async function PATCH(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;
  const data: { displayName?: string; username?: string; avatarUrl?: string | null } = {};

  if (parsed.data.displayName !== undefined) data.displayName = parsed.data.displayName;
  if (parsed.data.avatarUrl !== undefined) data.avatarUrl = parsed.data.avatarUrl;
  if (parsed.data.username !== undefined && parsed.data.username !== user.username) {
    const taken = await prisma.user.findUnique({ where: { username: parsed.data.username }, select: { id: true } });
    if (taken) return apiError("That username is already taken. Try another.", 409, "USERNAME_TAKEN");
    data.username = parsed.data.username;
  }
  if (Object.keys(data).length === 0) return apiOk({ ok: true, user: { displayName: user.displayName, username: user.username, avatarUrl: user.avatarUrl } });
  try {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data,
      select: { displayName: true, username: true, avatarUrl: true },
    });
    return apiOk({ ok: true, user: updated });
  } catch {
    return apiError("Couldn't update your profile. Please try again.", 500, "PROFILE_FAILED");
  }
}
