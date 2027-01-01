import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { isAIConfigured } from "@/lib/ai";
import { DealPromptView, type SavedPromptLite } from "@/components/deal-prompt/deal-prompt-view";

export const metadata: Metadata = {
  title: "Deal Prompt",
  description: "Describe what you're looking for in plain language and Deal Prompt finds matching products in the catalog.",
};

function parseFilters(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default async function DealPromptPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const ent = getEntitlements(user?.subscription);

  const savedRows = user
    ? await prisma.savedPrompt.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 50 })
    : [];

  const savedPrompts: SavedPromptLite[] = savedRows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    prompt: r.prompt,
    filters: parseFilters(r.filters),
    createdAt: r.createdAt.toISOString(),
    lastRunAt: r.lastRunAt ? r.lastRunAt.toISOString() : null,
  }));

  const rawInitial = typeof sp.q === "string" ? sp.q : typeof sp.prompt === "string" ? sp.prompt : "";

  return (
    <DealPromptView
      viewer={{ isLoggedIn: Boolean(user), isPlus: ent.isPlus }}
      messagesPerConversation={ent.limits.dealPromptMessages}
      canSavePrompts={ent.limits.savedPrompts > 0}
      savedPrompts={savedPrompts}
      aiConfigured={isAIConfigured()}
      initialPrompt={rawInitial.slice(0, 400)}
    />
  );
}
