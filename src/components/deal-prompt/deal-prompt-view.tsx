"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkPlus,
  Crown,
  ExternalLink,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import type { DealPromptResponse } from "@/lib/deal-prompt";
import { ApiClientError, apiFetch, errorMessage } from "@/lib/client";
import { formatPrice, pluralize, timeAgo } from "@/lib/format";
import { buildDiscoverUrlFromPromptFilters, buildDiscoverUrlFromSavedFilters } from "@/lib/prompt-links";
import { ProductGrid } from "@/components/product-card";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/ui/bits";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/providers/toast";

export interface SavedPromptLite {
  id: string;
  kind: string;
  title: string;
  prompt: string;
  filters: Record<string, unknown>;
  createdAt: string;
  lastRunAt: string | null;
}

interface DealPromptApiResponse extends DealPromptResponse {
  conversationId: string;
  title: string;
  messagesUsed: number;
  history: { role: "user" | "assistant"; content: string }[];
}

interface Turn {
  id: string;
  userMessage: string;
  response: DealPromptResponse;
}

const SUGGESTIONS = [
  "Noise cancelling headphones under $120",
  "Nike running shoes under $100",
  "Backpack under $50 in olive",
  "Hoodies under $60",
  "Waterproof jacket under $50",
  "Gaming monitor under $300 with at least 20% off",
  "Court sneakers from Adidas under $60",
  "Sort by lowest price under $40",
];

const STARTERS = [
  {
    title: "Say it like you'd tell a friend",
    body: "“Running shoes under $100” or “a backpack under $50 in olive”. Budgets, brands, colors, features and discounts are all understood.",
  },
  {
    title: "Refine without starting over",
    body: "Follow up with “make it under $70”, “only in stock” or “sort by lowest price” and Deal Prompt narrows the same search.",
  },
  {
    title: "Every result is real catalog data",
    body: "Matches come straight from the DEAL HUNT catalog. Seeded products are demo data and are labelled as such on every card.",
  },
];

function engineLabel(response: DealPromptResponse): string {
  if (response.engine === "ai") return "AI interpretation";
  return response.aiConfigured ? "Built-in parser (AI fallback)" : "Built-in parser · no AI key configured";
}

export function DealPromptView({
  viewer,
  messagesPerConversation,
  canSavePrompts,
  savedPrompts: initialSaved,
  aiConfigured,
  initialPrompt,
}: {
  viewer: { isLoggedIn: boolean; isPlus: boolean };
  messagesPerConversation: number;
  canSavePrompts: boolean;
  savedPrompts: SavedPromptLite[];
  aiConfigured: boolean;
  initialPrompt: string;
}) {
  const { toast } = useToast();
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(messagesPerConversation);
  const [limitReached, setLimitReached] = useState(false);
  const [input, setInput] = useState(initialPrompt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [saved, setSaved] = useState<SavedPromptLite[]>(initialSaved);
  const [saveTarget, setSaveTarget] = useState<Turn | null>(null);
  const [saveTitle, setSaveTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const turnCount = useRef(0);

  useEffect(() => {
    setSaved(initialSaved);
  }, [initialSaved]);

  const scrollToEnd = useCallback(() => {
    window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
  }, []);

  const send = useCallback(
    async (raw: string, options: { newConversation?: boolean } = {}) => {
      const message = raw.replace(/\s+/g, " ").trim().slice(0, 400);
      if (!message) {
        setError({ message: "Type what you're looking for first.", code: "EMPTY_PROMPT" });
        return;
      }
      if (busy) return;
      setBusy(true);
      setError(null);
      const sendConversationId = options.newConversation ? null : conversationId;
      try {
        const res = await apiFetch<DealPromptApiResponse>("/api/deal-prompt", {
          json: { message, conversationId: sendConversationId },
        });
        turnCount.current += 1;
        setTurns((prev) => [...prev, { id: `${res.conversationId}-${turnCount.current}`, userMessage: message, response: res }]);
        setConversationId(res.conversationId);
        setRemaining(res.messagesRemaining);
        setLimitReached(res.messagesRemaining <= 0);
        setInput("");
        scrollToEnd();
      } catch (err) {
        if (err instanceof ApiClientError && err.code === "PROMPT_LIMIT") {
          setLimitReached(true);
          setError({ message: err.message, code: err.code });
        } else {
          setError({ message: errorMessage(err, "Deal Prompt couldn't answer that. Please try again."), code: err instanceof ApiClientError ? err.code : undefined });
        }
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, conversationId, scrollToEnd]
  );

  function startNewConversation() {
    setTurns([]);
    setConversationId(null);
    setRemaining(messagesPerConversation);
    setLimitReached(false);
    setError(null);
    inputRef.current?.focus();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (limitReached) return;
    void send(input);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!busy && !limitReached) void send(input);
    }
  }

  function openSave(turn: Turn) {
    setSaveTarget(turn);
    setSaveTitle(turn.userMessage.slice(0, 70));
  }

  async function savePrompt(e: React.FormEvent) {
    e.preventDefault();
    if (!saveTarget) return;
    const title = saveTitle.trim();
    if (title.length < 2) {
      toast("Give this prompt a short title (at least 2 characters).", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ prompt: SavedPromptLite }>("/api/saved-prompts", {
        json: {
          kind: "DEAL_PROMPT",
          title,
          prompt: saveTarget.userMessage,
          filters: saveTarget.response.filters,
        },
      });
      setSaved((prev) => [res.prompt, ...prev]);
      toast("Prompt saved. Run it again anytime from here or your profile.", "success");
      setSaveTarget(null);
    } catch (err) {
      toast(errorMessage(err, "Couldn't save that prompt."), "error");
    } finally {
      setSaving(false);
    }
  }

  async function deleteSaved(p: SavedPromptLite) {
    setDeletingId(p.id);
    try {
      await apiFetch(`/api/saved-prompts/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      setSaved((prev) => prev.filter((x) => x.id !== p.id));
      toast("Saved prompt removed.", "success");
    } catch (err) {
      toast(errorMessage(err, "Couldn't remove that saved prompt."), "error");
    } finally {
      setDeletingId(null);
    }
  }

  function runSaved(p: SavedPromptLite) {
    if (p.kind === "SEARCH" || !("query" in p.filters)) {
      if (viewer.isLoggedIn) {
        fetch(`/api/saved-prompts/${encodeURIComponent(p.id)}`, { method: "PATCH" }).catch(() => undefined);
      }
      router.push(buildDiscoverUrlFromSavedFilters(p.filters));
      return;
    }
    if (viewer.isLoggedIn) {
      fetch(`/api/saved-prompts/${encodeURIComponent(p.id)}`, { method: "PATCH" }).catch(() => undefined);
    }
    setLimitReached(false);
    void send(p.prompt, { newConversation: true });
  }

  const saveLocked = !canSavePrompts || !viewer.isLoggedIn;
  const inputDisabled = busy || limitReached;
  const latest = turns[turns.length - 1];

  const savedPanel = useMemo(
    () => (
      <aside className="space-y-4">
        <section className="card-flat p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
              <Bookmark size={16} className="text-accent-text" aria-hidden /> Saved prompts
            </h2>
            {viewer.isPlus ? (
              <span className="badge badge-plus">Plus</span>
            ) : (
              <span className="badge badge-soft">Plus only</span>
            )}
          </div>

          {saved.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-line px-3 py-5 text-center">
              <p className="text-sm font-semibold text-ink">Nothing saved yet</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {!viewer.isLoggedIn
                  ? "Sign in to keep your best prompts one click away."
                  : viewer.isPlus
                    ? "After a result you like, choose “Save prompt” to run it again later."
                    : "Saved prompts are a DEAL HUNT PLUS feature. Free accounts get 3 prompts per conversation."}
              </p>
              {!viewer.isLoggedIn ? (
                <Link href="/login?next=/deal-prompt" className="btn btn-secondary btn-sm mt-3">
                  Sign in
                </Link>
              ) : !viewer.isPlus ? (
                <Link href="/subscription" className="btn btn-secondary btn-sm mt-3">
                  <Crown size={13} className="text-[var(--warning)]" aria-hidden /> See Plus
                </Link>
              ) : null}
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {saved.map((p) => (
                <li key={p.id} className="rounded-xl border border-line bg-panel-2 p-3">
                  <p className="text-sm font-bold leading-snug text-ink">{p.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">{p.prompt}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[0.68rem] font-semibold text-faint">
                      {p.lastRunAt ? `Last run ${timeAgo(p.lastRunAt)}` : `Saved ${timeAgo(p.createdAt)}`}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => runSaved(p)}
                        disabled={busy}
                        className="btn btn-primary btn-sm h-7 px-2.5 text-[0.72rem]"
                        title={p.kind === "SEARCH" ? "Open this search in Discover" : "Run this prompt in a new conversation"}
                      >
                        {p.kind === "SEARCH" ? <ExternalLink size={12} aria-hidden /> : <RotateCcw size={12} aria-hidden />}
                        {p.kind === "SEARCH" ? "Open" : "Run"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteSaved(p)}
                        disabled={deletingId === p.id}
                        className="btn btn-ghost btn-sm btn-icon h-7 w-7 text-faint hover:text-[var(--danger)]"
                        aria-label={`Delete saved prompt ${p.title}`}
                      >
                        {deletingId === p.id ? <Spinner size={13} /> : <Trash2 size={14} />}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card-flat p-4">
          <h2 className="font-display text-base font-bold tracking-tight text-ink">How Deal Prompt works</h2>
          <ul className="mt-3 space-y-3 text-xs leading-relaxed text-muted">
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent/12 font-display text-[0.68rem] font-bold text-accent-text">1</span>
              <span>
                A <strong className="text-ink">built-in parser</strong> reads your message on every plan — budgets, categories, brands, colors, sizes,
                features and discount thresholds.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent/12 font-display text-[0.68rem] font-bold text-accent-text">2</span>
              <span>
                {aiConfigured
                  ? "Plus accounts try the configured AI interpreter first and fall back to the parser automatically if it fails."
                  : "No AI key is configured on this deployment, so every plan uses the parser. If an OpenAI-compatible key is added, Plus accounts get AI interpretation first."}
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-accent/12 font-display text-[0.68rem] font-bold text-accent-text">3</span>
              <span>
                Results always come from the DEAL HUNT database — Deal Prompt never invents products, prices or discounts.
              </span>
            </li>
          </ul>
        </section>
      </aside>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saved, viewer.isLoggedIn, viewer.isPlus, busy, deletingId, aiConfigured]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <Sparkles size={13} aria-hidden /> Deal Prompt
          </p>
          <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">What are you hunting for?</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Describe it in plain language. Deal Prompt turns your words into filters and searches the catalog for matches — no invented
            deals, ever.
          </p>
        </div>
        {turns.length > 0 && (
          <button type="button" onClick={startNewConversation} disabled={busy} className="btn btn-secondary btn-sm">
            <Plus size={14} aria-hidden /> New conversation
          </button>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
        <div className="min-w-0 space-y-4">
          {/* Conversation thread */}
          {turns.length === 0 ? (
            <EmptyState
              kind="prompt"
              title="Start with a sentence — not filters"
              description={
                viewer.isPlus
                  ? "Your Plus plan includes up to 50 prompts per conversation, saved prompts and AI interpretation when configured."
                  : `Free accounts get up to ${pluralize(messagesPerConversation, "prompt")} per conversation. Try one of these to get going:`
              }
              action={
                <div className="flex max-w-2xl flex-wrap justify-center gap-2">
                  {["Noise cancelling headphones under $120", "Nike running shoes under $100", "Backpack under $50 in olive", "Hoodies under $60"].map(
                    (s) => (
                      <button key={s} type="button" onClick={() => void send(s)} className="chip hover:border-[var(--line-strong)] hover:text-ink">
                        <Wand2 size={12} className="text-accent-text" aria-hidden /> {s}
                      </button>
                    )
                  )}
                </div>
              }
            />
          ) : (
            <ol className="space-y-4">
              {turns.map((turn) => (
                <li key={turn.id} className="space-y-3">
                  {/* User message */}
                  <div className="flex justify-end">
                    <div className="max-w-[92%] rounded-2xl rounded-br-md border border-[color-mix(in_srgb,var(--accent)_28%,transparent)] bg-accent/10 px-4 py-2.5 sm:max-w-[80%]">
                      <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.13em] text-accent-text">You</p>
                      <p className="mt-0.5 text-sm font-semibold leading-relaxed text-ink">{turn.userMessage}</p>
                    </div>
                  </div>

                  {/* Assistant response */}
                  <div className="card overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-on-accent">
                          <Sparkles size={14} aria-hidden />
                        </span>
                        <span className="font-display text-sm font-bold text-ink">Deal Prompt</span>
                      </div>
                      <span className="badge badge-soft" title="How this response was interpreted">
                        {engineLabel(turn.response)}
                      </span>
                    </div>

                    <div className="space-y-3 px-4 py-4">
                      <p className="text-sm leading-relaxed text-ink">{turn.response.reply}</p>

                      {turn.response.understood.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[0.68rem] font-extrabold uppercase tracking-[0.12em] text-faint">Understood</span>
                          {turn.response.understood.map((u) => (
                            <span key={u} className="chip chip-accent !h-7 text-[0.7rem]">
                              {u}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={buildDiscoverUrlFromPromptFilters(turn.response.filters)}
                          className="btn btn-secondary btn-sm"
                          title="Open these filters in Discover for full filtering and sorting"
                        >
                          <ExternalLink size={13} aria-hidden /> Open in Discover
                        </Link>
                        {turn.response.intent === "refine" && <span className="badge badge-soft">Refined previous search</span>}
                        {saveLocked ? (
                          viewer.isLoggedIn ? (
                            <Link href="/subscription" className="btn btn-ghost btn-sm" title="Saving prompts is a DEAL HUNT PLUS feature">
                              <Crown size={13} className="text-[var(--warning)]" aria-hidden /> Save prompt · Plus
                            </Link>
                          ) : (
                            <span title="Sign in to save prompts">
                              <Link href={`/login?next=${encodeURIComponent("/deal-prompt")}`} className="btn btn-ghost btn-sm">
                                <BookmarkPlus size={14} aria-hidden /> Sign in to save
                              </Link>
                            </span>
                          )
                        ) : (
                          <button type="button" onClick={() => openSave(turn)} className="btn btn-ghost btn-sm">
                            <BookmarkPlus size={14} aria-hidden /> Save prompt
                          </button>
                        )}
                      </div>
                    </div>

                    {turn.response.results.items.length > 0 && (
                      <div className="border-t border-line bg-panel-2/50 px-4 py-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold text-muted">
                            Showing {turn.response.results.items.length} of {pluralize(turn.response.results.total, "matching product")} from the demo catalog
                          </p>
                          <span className="badge badge-demo">Demo · sample prices</span>
                        </div>
                        <ProductGrid
                          items={turn.response.results.items.slice(0, 8)}
                          className="!grid-cols-1 sm:!grid-cols-2 xl:!grid-cols-3"
                        />
                        {turn.response.results.total > 8 && (
                          <div className="mt-3 text-center">
                            <Link href={buildDiscoverUrlFromPromptFilters(turn.response.filters)} className="btn btn-secondary btn-sm">
                              See all {turn.response.results.total} matches in Discover <ArrowRight size={14} aria-hidden />
                            </Link>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div ref={endRef} />

          {/* Limit / upgrade banner */}
          {limitReached && (
            <div className="flex flex-col items-start gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--warning)_18%,transparent)] text-[var(--warning)]">
                  <Crown size={17} aria-hidden />
                </span>
                <div>
                  <p className="font-display text-sm font-bold text-ink">
                    {viewer.isPlus ? "This conversation reached its prompt limit" : "Free conversation limit reached"}
                  </p>
                  <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted">
                    {viewer.isPlus
                      ? `Plus conversations include up to ${messagesPerConversation} prompts. Start a new conversation to keep hunting.`
                      : `Free conversations include ${pluralize(messagesPerConversation, "prompt")}. Start a new conversation, or upgrade to Plus for up to 50 prompts per conversation and saved prompts.`}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button type="button" onClick={startNewConversation} className="btn btn-secondary btn-sm">
                  <Plus size={14} aria-hidden /> New conversation
                </button>
                {!viewer.isPlus && (
                  <Link href="/subscription" className="btn btn-primary btn-sm">
                    Go Plus · $15/mo
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* Composer */}
          <form onSubmit={handleSubmit} className="card p-3 sm:p-4">
            <label htmlFor="deal-prompt-input" className="sr-only">
              Describe what you are looking for
            </label>
            <div className="relative">
              <textarea
                id="deal-prompt-input"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                maxLength={400}
                disabled={inputDisabled}
                placeholder={limitReached ? "Start a new conversation to keep hunting…" : "e.g. waterproof jacket under $50, or make it under $70"}
                className="input min-h-[72px] resize-y pr-3 text-sm leading-relaxed disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[0.72rem] text-faint">
                {limitReached
                  ? "Conversation limit reached."
                  : turns.length > 0
                    ? `Refine this search or start a new topic · ${remaining} of ${messagesPerConversation} prompts left`
                    : `Up to ${pluralize(messagesPerConversation, "prompt")} per conversation · press Enter to send`}
              </p>
              <div className="flex items-center gap-2">
                <span className="text-[0.7rem] font-semibold text-faint">{input.length}/400</span>
                <button type="submit" disabled={inputDisabled || !input.trim()} className="btn btn-primary h-10 px-4">
                  {busy ? <Spinner size={15} /> : <Send size={15} aria-hidden />}
                  {busy ? "Hunting…" : "Send"}
                </button>
              </div>
            </div>
            {error && (
              <p
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]"
              >
                <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden /> {error.message}
              </p>
            )}
          </form>

          {/* Suggestion chips */}
          <div>
            <p className="mb-2 text-[0.68rem] font-extrabold uppercase tracking-[0.13em] text-faint">
              {turns.length > 0 ? "Try a follow-up" : "Try a prompt"}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={inputDisabled}
                  onClick={() => void send(s)}
                  className="chip disabled:cursor-not-allowed disabled:opacity-50"
                  title={latest ? "Starts a fresh search in this conversation" : undefined}
                >
                  {s}
                </button>
              ))}
            </div>
            {turns.length > 0 && !limitReached && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {["Make it under $40", "Only in stock", "Sort by lowest price", "Only show 30%+ off"].map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={busy}
                    onClick={() => void send(s)}
                    className="chip chip-accent disabled:opacity-50"
                  >
                    <Wand2 size={12} aria-hidden /> {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Starters */}
          <section className="grid gap-3 sm:grid-cols-3">
            {STARTERS.map((s, i) => (
              <div key={s.title} className="card-flat p-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/12 font-display text-sm font-bold text-accent-text">
                  {i + 1}
                </span>
                <h3 className="mt-2.5 font-display text-sm font-bold tracking-tight text-ink">{s.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{s.body}</p>
              </div>
            ))}
          </section>
        </div>

        {savedPanel}
      </div>

      {/* Save prompt modal */}
      <Modal
        open={Boolean(saveTarget)}
        onClose={() => {
          if (!saving) setSaveTarget(null);
        }}
        title="Save this prompt"
        description="Saved prompts are a DEAL HUNT PLUS feature. Running a saved prompt always re-searches the live catalog."
        size="sm"
      >
        <form onSubmit={savePrompt} className="space-y-4">
          <div>
            <label htmlFor="saved-prompt-title" className="label">
              Title
            </label>
            <input
              id="saved-prompt-title"
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              maxLength={80}
              className="input"
              placeholder="e.g. Headphones under $120"
              autoFocus
              required
            />
          </div>
          {saveTarget && (
            <div className="rounded-xl border border-line bg-panel-2 px-3.5 py-3">
              <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.13em] text-faint">Prompt</p>
              <p className="mt-1 text-sm font-semibold text-ink">{saveTarget.userMessage}</p>
              {saveTarget.response.understood.length > 0 && (
                <p className="mt-1.5 text-xs text-muted">{saveTarget.response.understood.join(" · ")}</p>
              )}
              {saveTarget.response.results.total > 0 && (
                <p className="mt-1 text-xs text-faint">
                  Currently matches {pluralize(saveTarget.response.results.total, "product")}
                  {(() => {
                    const prices = saveTarget.response.results.items
                      .map((i) => i.bestOffer?.price)
                      .filter((p): p is number => p != null);
                    return prices.length ? ` · lowest from ${formatPrice(Math.min(...prices))}` : "";
                  })()}
                </p>
              )}
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setSaveTarget(null)} disabled={saving} className="btn btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn btn-primary">
              {saving ? <Spinner size={15} /> : <Bookmark size={15} aria-hidden />} Save prompt
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
