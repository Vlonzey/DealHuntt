import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure } from "@/lib/api";
import { destroyCurrentSession, getCurrentSessionId, getCurrentUser } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/constants";

function describeAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "Device";
  return `${browser} on ${os}`;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const currentId = await getCurrentSessionId();
  const sessions = await prisma.session.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  return apiOk({
    sessions: sessions.map((s) => ({
      id: s.id,
      device: describeAgent(s.userAgent),
      current: s.id === currentId,
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
    })),
  });
}

export async function DELETE(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const url = new URL(req.url);
  const scope = url.searchParams.get("scope");
  const id = url.searchParams.get("id");

  if (scope === "others") {
    const currentId = await getCurrentSessionId();
    const res = await prisma.session.deleteMany({
      where: { userId: user.id, ...(currentId ? { id: { not: currentId } } : {}) },
    });
    return apiOk({ ok: true, removed: res.count });
  }
  if (scope === "all") {
    await prisma.session.deleteMany({ where: { userId: user.id } });
    const jar = await cookies();
    jar.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
    return apiOk({ ok: true, signedOut: true });
  }
  if (!id) return apiError("Choose a session to sign out.", 400, "MISSING_SESSION");
  const session = await prisma.session.findFirst({ where: { id, userId: user.id } });
  if (!session) return apiError("Session not found.", 404, "NOT_FOUND");
  const currentId = await getCurrentSessionId();
  const isCurrent = session.id === currentId;
  await prisma.session.delete({ where: { id: session.id } });
  if (isCurrent) await destroyCurrentSession();
  return apiOk({ ok: true, current: isCurrent });
}
