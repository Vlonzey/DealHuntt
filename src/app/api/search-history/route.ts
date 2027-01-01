import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { trackEvent } from "@/lib/analytics";

const recordSchema = z.object({
  query: z.string().trim().min(1).max(140),
  filters: z.record(z.string(), z.string()).default({}),
  resultCount: z.number().int().min(0).max(100_000).default(0),
});

/** Record a search from the Discover UI (used to power Trending searches). */
export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const parsed = await parseBody(req, recordSchema);
  if (parsed.error) return parsed.error;
  const user = await getCurrentUser();
  if (user?.preferences && user.preferences.saveSearchHistory === false) {
    return apiOk({ ok: true, recorded: false, reason: "history_disabled" });
  }
  const query = parsed.data.query.replace(/\s+/g, " ").trim().slice(0, 140);
  const filtersJson = JSON.stringify(parsed.data.filters).slice(0, 2000);
  await prisma.searchHistory.create({
    data: { userId: user?.id ?? null, query, filters: filtersJson, resultCount: parsed.data.resultCount },
  });
  await trackEvent({
    type: "SEARCH",
    userId: user?.id ?? null,
    entityType: "query",
    entityId: query,
    metadata: { resultCount: parsed.data.resultCount, filters: parsed.data.filters },
    path: "/discover",
  });
  return apiOk({ ok: true, recorded: true });
}

export async function DELETE(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const res = await prisma.searchHistory.deleteMany({ where: { userId: user.id } });
  return apiOk({ ok: true, deleted: res.count });
}
