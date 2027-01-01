import { z } from "zod";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { apiError, apiOk, csrfFailure, parseBody } from "@/lib/api";
import { getCurrentUser, generateToken } from "@/lib/auth";
import { ANON_COOKIE } from "@/lib/constants";
import { DealPromptError, runDealPrompt } from "@/lib/deal-prompt";
import { isAIConfigured } from "@/lib/ai";
import type { PromptFilters } from "@/lib/deal-prompt-parser";
import { checkRateLimit, clientKey } from "@/lib/rate-limit";
import { logError } from "@/lib/errors";

const schema = z.object({
  message: z.string().trim().min(1, "Type what you're looking for first.").max(400, "Keep prompts under 400 characters."),
  conversationId: z.string().max(60).nullable().optional(),
});

function parseFilters(raw: string | null | undefined): PromptFilters | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && typeof parsed.query === "string") return parsed as PromptFilters;
  } catch {
    // ignore malformed
  }
  return null;
}

function parseHistory(raw: string | null | undefined): { role: "user" | "assistant"; content: string }[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .map((m) => ({ role: m.role, content: String(m.content).slice(0, 1200) }));
    }
  } catch {
    // ignore
  }
  return [];
}

export async function POST(req: Request) {
  const csrf = csrfFailure(req);
  if (csrf) return csrf;
  const parsed = await parseBody(req, schema);
  if (parsed.error) return parsed.error;

  const ipLimit = checkRateLimit(`prompt-ip:${clientKey(req)}`, 40, 60_000);
  if (!ipLimit.allowed) return apiError("You're sending prompts very quickly. Please wait a moment.", 429, "RATE_LIMITED");

  try {
    const user = await getCurrentUser();
    const jar = await cookies();
    let anonId = jar.get(ANON_COOKIE)?.value ?? null;
    if (!user && !anonId) {
      anonId = generateToken(18);
      jar.set(ANON_COOKIE, anonId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    if (user) {
      const userLimit = checkRateLimit(`prompt-user:${user.id}`, 30, 60_000);
      if (!userLimit.allowed) return apiError("You're sending prompts very quickly. Please wait a moment.", 429, "RATE_LIMITED");
    }

    // Load an existing conversation owned by this actor.
    let conversation = parsed.data.conversationId
      ? await prisma.promptConversation.findFirst({
          where: user
            ? { id: parsed.data.conversationId, userId: user.id }
            : { id: parsed.data.conversationId, anonId: anonId ?? "__none__", userId: null },
        })
      : null;

    const previousFilters = conversation ? parseFilters(conversation.filters) : null;
    const history = conversation ? parseHistory(conversation.history) : [];

    const response = await runDealPrompt({
      message: parsed.data.message,
      previousFilters,
      history,
      priorMessages: conversation?.messages ?? 0,
      subscription: user?.subscription,
    });

    const newHistory = [
      ...history,
      { role: "user" as const, content: parsed.data.message },
      { role: "assistant" as const, content: response.reply },
    ].slice(-12);
    const messagesUsed = (conversation?.messages ?? 0) + 1;
    const title = conversation?.title && conversation.title !== "New conversation"
      ? conversation.title
      : parsed.data.message.replace(/\s+/g, " ").trim().slice(0, 70);

    if (conversation) {
      conversation = await prisma.promptConversation.update({
        where: { id: conversation.id },
        data: {
          filters: JSON.stringify(response.filters),
          history: JSON.stringify(newHistory),
          messages: messagesUsed,
          title,
          engine: response.engine,
          ...(user ? { userId: user.id, anonId: null } : {}),
        },
      });
    } else {
      conversation = await prisma.promptConversation.create({
        data: {
          userId: user?.id ?? null,
          anonId: user ? null : anonId,
          title,
          filters: JSON.stringify(response.filters),
          history: JSON.stringify(newHistory),
          messages: messagesUsed,
          engine: response.engine,
        },
      });
    }

    return apiOk(
      {
        conversationId: conversation.id,
        title,
        messagesUsed,
        history: newHistory,
        ...response,
        aiConfigured: isAIConfigured(),
      },
      200,
      { "Cache-Control": "no-store" }
    );
  } catch (err) {
    if (err instanceof DealPromptError) {
      return apiError(err.message, err.status, err.code, err.extra);
    }
    await logError({ message: "Deal Prompt failed", context: String(err), path: "/api/deal-prompt" });
    return apiError("Deal Prompt is unavailable right now. Please try again.", 500, "PROMPT_FAILED");
  }
}
