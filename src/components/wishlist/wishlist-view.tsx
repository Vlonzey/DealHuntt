"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Crown,
  FolderHeart,
  FolderPlus,
  Heart,
  NotebookPen,
  Pencil,
  Plus,
  Sparkles,
  Store,
  Trash2,
} from "lucide-react";
import type { CollectionSummary, WishlistData, WishlistEntry } from "@/lib/wishlist";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatPrice, pluralize } from "@/lib/format";
import { EmptyState } from "@/components/empty-state";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/bits";
import { useToast } from "@/components/providers/toast";

export function WishlistView({ initialData }: { initialData: WishlistData }) {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<WishlistData>(initialData);
  const [active, setActive] = useState<string>("all");

  // Re-sync whenever the server sends fresh data (after router.refresh()).
  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const [collectionModal, setCollectionModal] = useState<{ mode: "create" } | { mode: "edit"; collection: CollectionSummary } | null>(null);
  const [collectionName, setCollectionName] = useState("");
  const [collectionDesc, setCollectionDesc] = useState("");
  const [collectionBusy, setCollectionBusy] = useState(false);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const [deleteCollection, setDeleteCollection] = useState<CollectionSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [noteEntry, setNoteEntry] = useState<WishlistEntry | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);

  const [pendingItem, setPendingItem] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<WishlistEntry | null>(null);

  const { items, collections, limits, usage } = data;
  const isPlus = limits.isPlus;
  const unlimited = limits.wishlist >= 10_000;
  const collectionsAtLimit = usage.collections >= limits.collections;
  const wishlistAtLimit = !unlimited && usage.wishlist >= limits.wishlist;
  const uncategorizedCount = items.filter((i) => !i.collectionId).length;

  // If the active collection disappeared (deleted), fall back to All.
  useEffect(() => {
    if (active !== "all" && active !== "none" && !collections.some((c) => c.id === active)) setActive("all");
  }, [active, collections]);

  const visible = useMemo(() => {
    if (active === "all") return items;
    if (active === "none") return items.filter((i) => !i.collectionId);
    return items.filter((i) => i.collectionId === active);
  }, [active, items]);

  function recount(nextItems: WishlistEntry[], nextCollections: CollectionSummary[]): { items: WishlistEntry[]; collections: CollectionSummary[] } {
    const counts = new Map<string, number>();
    for (const item of nextItems) {
      if (item.collectionId) counts.set(item.collectionId, (counts.get(item.collectionId) ?? 0) + 1);
    }
    return {
      items: nextItems,
      collections: nextCollections.map((c) => ({ ...c, itemCount: counts.get(c.id) ?? 0 })),
    };
  }

  function applyItems(nextItems: WishlistEntry[]) {
    setData((prev) => {
      const rec = recount(nextItems, prev.collections);
      return { ...prev, items: rec.items, collections: rec.collections, usage: { ...prev.usage, wishlist: rec.items.length } };
    });
  }

  // ── Collections ──────────────────────────────────────────────

  function openCreateCollection() {
    if (collectionsAtLimit) {
      toast(
        isPlus
          ? `You've reached the limit of ${limits.collections} collections. Delete one to create another.`
          : "Free accounts can create 1 collection. Upgrade to DEAL HUNT PLUS for up to 100 collections.",
        "info"
      );
      return;
    }
    setCollectionName("");
    setCollectionDesc("");
    setCollectionError(null);
    setCollectionModal({ mode: "create" });
  }

  function openEditCollection(c: CollectionSummary) {
    setCollectionName(c.name);
    setCollectionDesc(c.description ?? "");
    setCollectionError(null);
    setCollectionModal({ mode: "edit", collection: c });
  }

  async function submitCollection(e: React.FormEvent) {
    e.preventDefault();
    if (!collectionModal) return;
    const name = collectionName.trim();
    if (name.length < 2) {
      setCollectionError("Give your collection a name of at least 2 characters.");
      return;
    }
    setCollectionBusy(true);
    setCollectionError(null);
    try {
      if (collectionModal.mode === "create") {
        const res = await apiFetch<{ collection: CollectionSummary }>("/api/collections", {
          json: { name, description: collectionDesc.trim() || null },
        });
        setData((prev) => ({
          ...prev,
          collections: [...prev.collections, res.collection],
          usage: { ...prev.usage, collections: prev.usage.collections + 1 },
        }));
        setActive(res.collection.id);
        toast(`Collection “${res.collection.name}” created.`, "success");
      } else {
        const id = collectionModal.collection.id;
        const res = await apiFetch<{ collection: { id: string; name: string; description: string | null } }>(
          `/api/collections/${encodeURIComponent(id)}`,
          { method: "PATCH", json: { name, description: collectionDesc.trim() || null } }
        );
        setData((prev) => ({
          ...prev,
          collections: prev.collections.map((c) =>
            c.id === id ? { ...c, name: res.collection.name, description: res.collection.description } : c
          ),
        }));
        toast("Collection updated.", "success");
      }
      setCollectionModal(null);
      router.refresh();
    } catch (err) {
      setCollectionError(errorMessage(err, "Couldn't save that collection."));
    } finally {
      setCollectionBusy(false);
    }
  }

  async function confirmDeleteCollection() {
    if (!deleteCollection) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/collections/${encodeURIComponent(deleteCollection.id)}`, { method: "DELETE" });
      const nextItems = items.map((i) => (i.collectionId === deleteCollection.id ? { ...i, collectionId: null } : i));
      setData((prev) => ({
        ...prev,
        items: nextItems,
        collections: prev.collections.filter((c) => c.id !== deleteCollection.id),
        usage: { ...prev.usage, collections: Math.max(0, prev.usage.collections - 1) },
      }));
      if (active === deleteCollection.id) setActive("all");
      toast("Collection deleted. Its items are still in your wishlist.", "success");
      setDeleteCollection(null);
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't delete that collection."), "error");
    } finally {
      setDeleteBusy(false);
    }
  }

  // ── Items ────────────────────────────────────────────────────

  async function moveItem(entry: WishlistEntry, collectionId: string) {
    const next = collectionId || null;
    if ((entry.collectionId ?? null) === next) return;
    setPendingItem(entry.id);
    try {
      const res = await apiFetch<{ item: { id: string; collectionId: string | null; note: string | null } }>(
        `/api/wishlist/${encodeURIComponent(entry.id)}`,
        { method: "PATCH", json: { collectionId: next } }
      );
      applyItems(items.map((i) => (i.id === entry.id ? { ...i, collectionId: res.item.collectionId } : i)));
      const target = next ? collections.find((c) => c.id === next)?.name : null;
      toast(target ? `Moved to “${target}”.` : "Moved to Uncategorized.", "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't move that item."), "error");
    } finally {
      setPendingItem(null);
    }
  }

  async function removeItem(entry: WishlistEntry) {
    setPendingItem(entry.id);
    try {
      await apiFetch(`/api/wishlist/${encodeURIComponent(entry.id)}`, { method: "DELETE" });
      applyItems(items.filter((i) => i.id !== entry.id));
      setConfirmRemove(null);
      toast("Removed from wishlist.", "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't remove that item."), "error");
    } finally {
      setPendingItem(null);
    }
  }

  function openNote(entry: WishlistEntry) {
    setNoteEntry(entry);
    setNoteText(entry.note ?? "");
  }

  async function saveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteEntry) return;
    if (noteText.length > 280) {
      toast("Notes can be up to 280 characters.", "error");
      return;
    }
    setNoteBusy(true);
    try {
      const res = await apiFetch<{ item: { id: string; note: string | null } }>(`/api/wishlist/${encodeURIComponent(noteEntry.id)}`, {
        method: "PATCH",
        json: { note: noteText.trim() ? noteText.trim() : null },
      });
      applyItems(items.map((i) => (i.id === noteEntry.id ? { ...i, note: res.item.note } : i)));
      toast(res.item.note ? "Note saved." : "Note cleared.", "success");
      setNoteEntry(null);
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't save that note."), "error");
    } finally {
      setNoteBusy(false);
    }
  }

  const activeCollection = active !== "all" && active !== "none" ? collections.find((c) => c.id === active) ?? null : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <Heart size={13} aria-hidden /> Saved
          </p>
          <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Your wishlist</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Keep products you&apos;re watching in one place, group them into collections and add private notes on Plus.
          </p>
        </div>
        <Link href="/discover" className="btn btn-secondary">
          <Sparkles size={15} aria-hidden /> Find more to save
        </Link>
      </div>

      {/* Usage bar */}
      <div className="card-flat flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
        <div className="min-w-[200px] flex-1">
          <div className="flex items-center justify-between gap-2 text-xs font-bold">
            <span className="text-ink">Wishlist saves</span>
            <span className="text-muted">
              {unlimited ? `${usage.wishlist} saved · unlimited on Plus` : `${usage.wishlist} of ${limits.wishlist} used on Free`}
            </span>
          </div>
          <div className="progress-track mt-2">
            <div
              className={cn("progress-fill", wishlistAtLimit && "!bg-[var(--warning)]")}
              style={{ width: `${unlimited ? Math.min(100, Math.max(3, (usage.wishlist / 40) * 100)) : Math.min(100, (usage.wishlist / Math.max(1, limits.wishlist)) * 100)}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold text-muted">
          <FolderHeart size={14} className="text-faint" aria-hidden />
          {usage.collections} of {limits.collections} {limits.collections === 1 ? "collection" : "collections"}
          {limits.notes ? (
            <span className="badge badge-plus ml-1">
              <Crown size={10} aria-hidden /> Notes unlocked
            </span>
          ) : (
            <span className="badge badge-soft ml-1">Notes · Plus</span>
          )}
        </div>
      </div>

      {wishlistAtLimit && (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Crown size={18} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
            <p className="text-sm leading-relaxed text-ink">
              <strong>Your Free wishlist is full ({limits.wishlist} of {limits.wishlist}).</strong>{" "}
              <span className="text-muted">Existing saves stay put. Upgrade to Plus for unlimited saves, notes and up to 100 collections.</span>
            </p>
          </div>
          <Link href="/subscription" className="btn btn-primary btn-sm shrink-0">
            Go Plus · $15/mo
          </Link>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          kind="wishlist"
          title="Nothing saved yet"
          description="Tap the heart on any product to keep it here. You can group saved items into collections and track their prices."
          action={
            <>
              <Link href="/discover" className="btn btn-primary">
                Browse products <ArrowRight size={15} aria-hidden />
              </Link>
              <Link href="/deal-prompt" className="btn btn-secondary">
                <Sparkles size={15} aria-hidden /> Ask Deal Prompt
              </Link>
            </>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_290px] lg:items-start">
          <div className="min-w-0 space-y-4">
            {/* Filter tabs */}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setActive("all")} className={cn("chip", active === "all" && "chip-accent")} aria-pressed={active === "all"}>
                All items <span className="opacity-70">{items.length}</span>
              </button>
              {collections.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActive(c.id)}
                  className={cn("chip", active === c.id && "chip-accent")}
                  aria-pressed={active === c.id}
                >
                  {c.name} <span className="opacity-70">{c.itemCount}</span>
                </button>
              ))}
              {uncategorizedCount > 0 && collections.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActive("none")}
                  className={cn("chip", active === "none" && "chip-accent")}
                  aria-pressed={active === "none"}
                >
                  Uncategorized <span className="opacity-70">{uncategorizedCount}</span>
                </button>
              )}
            </div>

            {activeCollection && activeCollection.description && (
              <p className="text-xs leading-relaxed text-muted">{activeCollection.description}</p>
            )}

            {visible.length === 0 ? (
              <div className="card-flat px-5 py-8 text-center">
                <p className="font-display text-base font-bold text-ink">No items in this view</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted">
                  {activeCollection
                    ? "Move an item into this collection using the collection menu on any saved item."
                    : "Everything is already sorted into collections."}
                </p>
                <button type="button" onClick={() => setActive("all")} className="btn btn-secondary btn-sm mt-4">
                  Show all saved items
                </button>
              </div>
            ) : (
              <ul className="space-y-3">
                {visible.map((entry) => {
                  const card = entry.card;
                  const offer = card?.bestOffer ?? null;
                  const busy = pendingItem === entry.id;
                  return (
                    <li key={entry.id} className="card p-3 sm:p-4">
                      <div className="flex flex-col gap-4 sm:flex-row">
                        {card ? (
                          <Link
                            href={`/products/${card.slug}`}
                            className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-xl bg-panel-2 sm:h-28 sm:w-36"
                          >
                            <Image src={card.imageUrl} alt={card.imageAlt} fill sizes="(max-width: 640px) 100vw, 144px" className="object-cover" />
                          </Link>
                        ) : (
                          <div className="flex aspect-[4/3] w-full shrink-0 items-center justify-center rounded-xl border border-dashed border-line bg-panel-2 text-xs font-semibold text-faint sm:h-28 sm:w-36">
                            Unavailable
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              {card ? (
                                <>
                                  <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">
                                    <span className="text-accent-text">{card.brand}</span> · {card.category.name}
                                  </p>
                                  <h2 className="mt-0.5 font-display text-base font-bold leading-snug tracking-tight text-ink">
                                    <Link href={`/products/${card.slug}`} className="hover:text-accent-text">
                                      {card.name}
                                    </Link>
                                  </h2>
                                  <div className="mt-1.5 flex flex-wrap items-end gap-x-2 gap-y-1">
                                    <span className="font-display text-lg font-bold tracking-tight text-ink">
                                      {offer ? `${card.variantCount > 1 ? "From " : ""}${formatPrice(offer.price)}` : "No offers right now"}
                                    </span>
                                    {offer?.originalPrice && offer.originalPrice > offer.price && (
                                      <span className="pb-0.5 text-xs font-semibold text-faint line-through">{formatPrice(offer.originalPrice)}</span>
                                    )}
                                    {offer?.discountPercent != null && offer.discountPercent > 0 && (
                                      <span className="badge-discount mb-0.5">−{offer.discountPercent}%{offer.isDemo ? " sample" : ""}</span>
                                    )}
                                    {card.isDemo && <span className="badge badge-demo mb-0.5">Demo · sample data</span>}
                                  </div>
                                  {offer && (
                                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted">
                                      <Store size={12} className="text-faint" aria-hidden /> Lowest at <span className="font-bold text-ink">{offer.retailer.name}</span> ·{" "}
                                      {pluralize(card.offerCount, "offer")}
                                    </p>
                                  )}
                                </>
                              ) : (
                                <p className="text-sm font-semibold text-muted">This product is no longer listed in the catalog. You can remove it from your wishlist.</p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setConfirmRemove(entry)}
                              disabled={busy}
                              className="btn btn-ghost btn-icon btn-sm shrink-0 text-faint hover:text-[var(--danger)]"
                              aria-label={`Remove ${card?.name ?? "item"} from wishlist`}
                              title="Remove from wishlist"
                            >
                              {busy ? <Spinner size={14} /> : <Trash2 size={16} />}
                            </button>
                          </div>

                          {/* Note */}
                          {entry.note && (
                            <p className="mt-2 rounded-lg border border-line bg-panel-2 px-2.5 py-1.5 text-xs leading-relaxed text-muted">
                              <span className="font-bold text-ink">Note:</span> {entry.note}
                            </p>
                          )}

                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {card && (
                              <Link href={`/products/${card.slug}`} className="btn btn-secondary btn-sm">
                                Compare offers <ArrowRight size={13} aria-hidden />
                              </Link>
                            )}
                            {collections.length > 0 && (
                              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
                                <span className="sr-only sm:not-sr-only">Collection</span>
                                <select
                                  aria-label={`Collection for ${card?.name ?? "item"}`}
                                  className="input h-8 w-auto max-w-[180px] py-0 pr-7 text-xs"
                                  value={entry.collectionId ?? ""}
                                  disabled={busy}
                                  onChange={(e) => void moveItem(entry, e.target.value)}
                                >
                                  <option value="">Uncategorized</option>
                                  {collections.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                            {isPlus && limits.notes ? (
                              <button type="button" onClick={() => openNote(entry)} className="btn btn-ghost btn-sm">
                                <NotebookPen size={14} aria-hidden /> {entry.note ? "Edit note" : "Add note"}
                              </button>
                            ) : (
                              <Link
                                href="/subscription"
                                className="btn btn-ghost btn-sm"
                                title="Private notes on saved items are a DEAL HUNT PLUS feature"
                              >
                                <Crown size={13} className="text-[var(--warning)]" aria-hidden /> {entry.note ? "Edit note" : "Add note"} · Plus
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Collections sidebar */}
          <aside className="space-y-4 lg:sticky lg:top-[84px]">
            <section className="card-flat p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold tracking-tight text-ink">Collections</h2>
                <button
                  type="button"
                  onClick={openCreateCollection}
                  disabled={collectionsAtLimit}
                  className={cn("btn btn-sm", collectionsAtLimit ? "btn-secondary" : "btn-primary")}
                  title={
                    collectionsAtLimit
                      ? isPlus
                        ? "Collection limit reached"
                        : "Free accounts can create 1 collection — upgrade to Plus for up to 100"
                      : "Create a new collection"
                  }
                >
                  {collectionsAtLimit && !isPlus ? <Crown size={13} className="text-[var(--warning)]" aria-hidden /> : <FolderPlus size={14} aria-hidden />}
                  New
                </button>
              </div>
              <p className="mt-1 text-xs text-muted">
                {usage.collections} of {limits.collections} used{!isPlus ? " · Free includes 1 collection" : ""}
              </p>

              {collections.length === 0 ? (
                <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs leading-relaxed text-muted">
                  No collections yet. Create one to group ideas, gifts or rooms.
                </p>
              ) : (
                <ul className="mt-3 space-y-1.5">
                  {collections.map((c) => (
                    <li
                      key={c.id}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition",
                        active === c.id ? "border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-accent/8" : "border-line bg-panel-2"
                      )}
                    >
                      <button type="button" onClick={() => setActive(c.id)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-sm font-bold text-ink">{c.name}</span>
                        <span className="text-[0.7rem] font-semibold text-faint">{pluralize(c.itemCount, "item")}</span>
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEditCollection(c)}
                          className="btn btn-ghost btn-icon btn-sm h-7 w-7"
                          aria-label={`Edit collection ${c.name}`}
                          title="Edit collection"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteCollection(c)}
                          className="btn btn-ghost btn-icon btn-sm h-7 w-7 text-faint hover:text-[var(--danger)]"
                          aria-label={`Delete collection ${c.name}`}
                          title="Delete collection"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {collectionsAtLimit && !isPlus && (
                <div className="mt-3 rounded-xl border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-3 text-xs leading-relaxed text-muted">
                  <span className="font-bold text-ink">Want more collections?</span> Plus includes up to 100 collections and private notes.
                  <Link href="/subscription" className="link mt-2 flex items-center gap-1 font-bold">
                    <Crown size={12} aria-hidden /> Upgrade to Plus
                  </Link>
                </div>
              )}
            </section>

            {!isPlus && (
              <section className="card-flat p-4">
                <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
                  <Crown size={16} className="text-[var(--warning)]" aria-hidden /> Free vs Plus
                </h2>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-muted">
                  <li>
                    <strong className="text-ink">Free:</strong> {limits.wishlist} wishlist saves, {limits.collections} collection, no notes.
                  </li>
                  <li>
                    <strong className="text-ink">Plus ($15/mo):</strong> unlimited saves, up to 100 collections, private notes, 100 price alerts, 12-month
                    price history and saved prompts.
                  </li>
                </ul>
                <Link href="/subscription" className="btn btn-secondary btn-sm mt-3 w-full">
                  See everything in Plus <ArrowRight size={13} aria-hidden />
                </Link>
              </section>
            )}
          </aside>
        </div>
      )}

      {/* Create / edit collection modal */}
      <Modal
        open={Boolean(collectionModal)}
        onClose={() => {
          if (!collectionBusy) setCollectionModal(null);
        }}
        title={collectionModal?.mode === "edit" ? "Edit collection" : "New collection"}
        description={
          collectionModal?.mode === "edit"
            ? "Rename this collection or update its description."
            : "Group saved items by occasion, room, person or anything else."
        }
        size="sm"
      >
        <form onSubmit={submitCollection} className="space-y-4">
          <div>
            <label htmlFor="collection-name" className="label">
              Name
            </label>
            <input
              id="collection-name"
              value={collectionName}
              onChange={(e) => setCollectionName(e.target.value)}
              className="input"
              maxLength={60}
              placeholder="e.g. Home office upgrade"
              autoFocus
              required
            />
          </div>
          <div>
            <label htmlFor="collection-desc" className="label">
              Description <span className="font-medium normal-case tracking-normal text-faint">(optional)</span>
            </label>
            <textarea
              id="collection-desc"
              value={collectionDesc}
              onChange={(e) => setCollectionDesc(e.target.value)}
              className="input min-h-[72px] text-sm"
              maxLength={200}
              placeholder="What is this collection for?"
            />
          </div>
          {collectionError && (
            <p role="alert" className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
              {collectionError}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setCollectionModal(null)} disabled={collectionBusy} className="btn btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={collectionBusy} className="btn btn-primary">
              {collectionBusy ? <Spinner size={15} /> : collectionModal?.mode === "edit" ? <Pencil size={14} aria-hidden /> : <Plus size={15} aria-hidden />}
              {collectionModal?.mode === "edit" ? "Save changes" : "Create collection"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete collection modal */}
      <Modal
        open={Boolean(deleteCollection)}
        onClose={() => {
          if (!deleteBusy) setDeleteCollection(null);
        }}
        title="Delete this collection?"
        size="sm"
      >
        <p className="text-sm leading-relaxed text-muted">
          <strong className="text-ink">{deleteCollection?.name}</strong> will be deleted. Its {pluralize(deleteCollection?.itemCount ?? 0, "item")}{" "}
          will stay in your wishlist and move to Uncategorized.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setDeleteCollection(null)} disabled={deleteBusy} className="btn btn-ghost">
            Keep it
          </button>
          <button type="button" onClick={() => void confirmDeleteCollection()} disabled={deleteBusy} className="btn btn-danger">
            {deleteBusy ? <Spinner size={15} /> : <Trash2 size={15} aria-hidden />} Delete collection
          </button>
        </div>
      </Modal>

      {/* Note modal (Plus) */}
      <Modal
        open={Boolean(noteEntry)}
        onClose={() => {
          if (!noteBusy) setNoteEntry(null);
        }}
        title="Private note"
        description={noteEntry?.card ? `${noteEntry.card.name} — only visible to you` : "Only visible to you"}
        size="sm"
      >
        <form onSubmit={saveNote} className="space-y-4">
          <div>
            <label htmlFor="wishlist-note" className="label">
              Note
            </label>
            <textarea
              id="wishlist-note"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              maxLength={280}
              className="input min-h-[96px] text-sm leading-relaxed"
              placeholder="e.g. Wait for a drop below $100 before buying for Dad's birthday"
              autoFocus
            />
            <p className="mt-1 text-right text-[0.7rem] text-faint">{noteText.length}/280</p>
          </div>
          <div className="flex items-center justify-between gap-2">
            {noteEntry?.note ? (
              <button
                type="button"
                onClick={() => setNoteText("")}
                disabled={noteBusy}
                className="btn btn-ghost btn-sm text-[var(--danger)]"
              >
                Clear note
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setNoteEntry(null)} disabled={noteBusy} className="btn btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={noteBusy} className="btn btn-primary">
                {noteBusy ? <Spinner size={15} /> : <NotebookPen size={15} aria-hidden />} Save note
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Remove item confirm modal */}
      <Modal
        open={Boolean(confirmRemove)}
        onClose={() => {
          if (pendingItem !== confirmRemove?.id) setConfirmRemove(null);
        }}
        title="Remove from wishlist?"
        size="sm"
      >
        <p className="text-sm leading-relaxed text-muted">
          <strong className="text-ink">{confirmRemove?.card?.name ?? "This item"}</strong> will be removed from your wishlist
          {confirmRemove?.note ? ", along with its note" : ""}. Price alerts for this product are separate and won&apos;t be changed.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setConfirmRemove(null)} disabled={pendingItem === confirmRemove?.id} className="btn btn-ghost">
            Keep it
          </button>
          <button
            type="button"
            onClick={() => confirmRemove && void removeItem(confirmRemove)}
            disabled={pendingItem === confirmRemove?.id}
            className="btn btn-danger"
          >
            {pendingItem === confirmRemove?.id ? <Spinner size={15} /> : <Trash2 size={15} aria-hidden />} Remove
          </button>
        </div>
      </Modal>
    </div>
  );
}
