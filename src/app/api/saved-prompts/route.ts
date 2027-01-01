import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlements } from "@/lib/entitlements";

const schema = z.object({
  kind: z.enum(["DEAL_PROMPT", "SEARCH"]).default("DEAL_PROMPT"),
  title: z.string().trim().min(2, "Give this a short title (2+ characters).").max(80, "Title is too long."),
  prompt: z.string().trim().min(2, "Add the prompt or search description.").max(400, "Prompt is too long."),
  filters: z.record(z.string(), z.unknown()).default({}),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to continue.", 401, "UNAUTHENTICATED");
  const rows = await prisma.savedPrompt.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } });
  return apiOk({
    prompts: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      prompt: r.prompt,
      filters: safeParse(r.filters),
      createdAt: r.createdAt.toISOString(),
      lastRunAt: r.lastRunAt ? r.lastRunAt.toISOString() : null,
    })),
  });
}

function safeParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const user = await getCurrentUser();
  if (!user) return apiError("Please sign in to save prompts and searches.", 401, "UNAUTHENTICATED");
  const ent = getEntitlements(user.subscription);
  if (ent.limits.savedPrompts <= 0) {
    return apiError("Saving Deal Prompt conversations and searches is a DEAL HUNT PLUS feature.", 403, "UPGRADE_REQUIRED", { isPlus: false });
  }
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;

  const count = await prisma.savedPrompt.count({ where: { userId: user.id } });
  if (count >= ent.limits.savedPrompts) {
    return apiError(`You've reached the limit of ${ent.limits.savedPrompts} saved prompts. Delete one to save another.`, 403, "SAVED_PROMPT_LIMIT", {
      limit: ent.limits.savedPrompts,
    });
  }
  const filtersJson = JSON.stringify(parsed.data.filters).slice(0, 4000);
  const created = await prisma.savedPrompt.create({
    data: {
      userId: user.id,
      kind: parsed.data.kind,
      title: parsed.data.title,
      prompt: parsed.data.prompt,
      filters: filtersJson,
    },
  });
  return apiOk(
    {
      prompt: {
        id: created.id,
        kind: created.kind,
        title: created.title,
        prompt: created.prompt,
        filters: parsed.data.filters,
        createdAt: created.createdAt.toISOString(),
        lastRunAt: null,
      },
    },
    201
  );
}
