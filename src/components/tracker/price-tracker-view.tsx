"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  Crown,
  Info,
  LineChart,
  Pause,
  Pencil,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type { TrackerData, TrackerEntry } from "@/lib/tracker";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDate, formatPrice } from "@/lib/format";
import { EmptyState } from "@/components/empty-state";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/bits";
import { Sparkline } from "@/components/price-chart";
import { useToast } from "@/components/providers/toast";

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

function parseCents(value: string): number | null {
  const cleaned = value.replace(/[^0-9.]/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export function PriceTrackerView({ initialData }: { initialData: TrackerData }) {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<TrackerData>(initialData);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editEntry, setEditEntry] = useState<TrackerEntry | null>(null);
  const [targetInput, setTargetInput] = useState("");
  const [anyDrop, setAnyDrop] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [deleteEntry, setDeleteEntry] = useState<TrackerEntry | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const { entries, limits, usage } = data;
  const atLimit = usage.tracker >= limits.tracker;
  const metCount = entries.filter((e) => e.targetMet && e.active).length;
  const pausedCount = entries.filter((e) => !e.active).length;

  function patchEntry(id: string, patch: Partial<TrackerEntry>) {
    setData((prev) => ({ ...prev, entries: prev.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  }

  function openEdit(entry: TrackerEntry) {
    setEditEntry(entry);
    setTargetInput(centsToInput(entry.targetPrice));
    setAnyDrop(entry.notifyOnAnyDrop);
    setEditError(null);
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editEntry) return;
    const cents = parseCents(targetInput);
    if (cents == null || cents < 100) {
      setEditError("Enter a target price of at least $1.00.");
      return;
    }
    if (anyDrop && !limits.anyDropAlerts) {
      setEditError("Any-drop alerts are a DEAL HUNT PLUS feature. Turn the option off or upgrade to Plus.");
      return;
    }
    setEditBusy(true);
    setEditError(null);
    try {
      await apiFetch(`/api/tracker/${encodeURIComponent(editEntry.id)}`, {
        method: "PATCH",
        json: { targetPriceCents: cents, notifyOnAnyDrop: anyDrop, active: true },
      });
      patchEntry(editEntry.id, { targetPrice: cents, notifyOnAnyDrop: anyDrop, active: true });
      toast(
        editEntry.lowestPrice != null && editEntry.lowestPrice <= cents
          ? "Target updated — it's already met by the current lowest price. Check your notifications."
          : "Price alert updated.",
        "success"
      );
      setEditEntry(null);
      router.refresh();
    } catch (err) {
      setEditError(errorMessage(err, "Couldn't update that alert."));
    } finally {
      setEditBusy(false);
    }
  }

  async function toggleActive(entry: TrackerEntry) {
    setBusyId(entry.id);
    const next = !entry.active;
    patchEntry(entry.id, { active: next });
    try {
      await apiFetch(`/api/tracker/${encodeURIComponent(entry.id)}`, { method: "PATCH", json: { active: next } });
      toast(next ? "Alert resumed." : "Alert paused. We won't notify you until it's resumed.", "success");
      router.refresh();
    } catch (err) {
      patchEntry(entry.id, { active: !next });
      toast(errorMessage(err, "Couldn't update that alert."), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleAnyDrop(entry: TrackerEntry) {
    if (!limits.anyDropAlerts) {
      toast("Any-drop alerts are a DEAL HUNT PLUS feature. Free alerts notify you when your target is reached.", "info");
      return;
    }
    setBusyId(entry.id);
    const next = !entry.notifyOnAnyDrop;
    patchEntry(entry.id, { notifyOnAnyDrop: next });
    try {
      await apiFetch(`/api/tracker/${encodeURIComponent(entry.id)}`, { method: "PATCH", json: { notifyOnAnyDrop: next } });
      toast(next ? "Any-drop alerts on. You'll be notified every time the lowest price falls." : "Any-drop alerts off.", "success");
      router.refresh();
    } catch (err) {
      patchEntry(entry.id, { notifyOnAnyDrop: !next });
      toast(errorMessage(err, "Couldn't update that alert."), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteEntry) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/tracker/${encodeURIComponent(deleteEntry.id)}`, { method: "DELETE" });
      setData((prev) => ({
        ...prev,
        entries: prev.entries.filter((e) => e.id !== deleteEntry.id),
        usage: { ...prev.usage, tracker: Math.max(0, prev.usage.tracker - 1) },
      }));
      toast("Price alert deleted.", "success");
      setDeleteEntry(null);
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't delete that alert."), "error");
    } finally {
      setDeleteBusy(false);
    }
  }

  const stats = useMemo(
    () => [
      { label: "Tracking", value: `${usage.tracker} / ${limits.tracker}`, hint: limits.tracker >= 100 ? "Up to 100 on Plus" : "Free plan limit" },
      { label: "Targets met", value: String(metCount), hint: "At or below your target" },
      { label: "Paused", value: String(pausedCount), hint: "Not sending alerts" },
    ],
    [usage.tracker, limits.tracker, metCount, pausedCount]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <LineChart size={13} aria-hidden /> Price Tracker
          </p>
          <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Price alerts</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Set the price you&apos;re willing to pay. We compare it against the lowest listed offer for the exact option you chose and notify
            you when it&apos;s reached.
          </p>
        </div>
        <Link href="/discover" className="btn btn-secondary">
          <Plus size={15} aria-hidden /> Track a new product
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="inset px-3.5 py-3">
            <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.13em] text-faint">{s.label}</p>
            <p className="mt-1 font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">{s.value}</p>
            <p className="mt-0.5 hidden text-[0.7rem] text-faint sm:block">{s.hint}</p>
          </div>
        ))}
      </div>

      {atLimit && (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Crown size={18} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
            <p className="text-sm leading-relaxed text-ink">
              {limits.isPlus ? (
                <>
                  <strong>You&apos;re tracking {limits.tracker} products — the Plus limit.</strong>{" "}
                  <span className="text-muted">Delete an alert you no longer need to make room.</span>
                </>
              ) : (
                <>
                  <strong>You&apos;re using all {limits.tracker} Free price alerts.</strong>{" "}
                  <span className="text-muted">Existing alerts keep working. Plus raises the limit to 100 alerts and unlocks any-drop alerts.</span>
                </>
              )}
            </p>
          </div>
          {!limits.isPlus && (
            <Link href="/subscription" className="btn btn-primary btn-sm shrink-0">
              Go Plus · $15/mo
            </Link>
          )}
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState
          kind="tracker"
          title="No price alerts yet"
          description="Open any product, pick the exact option you want and set your target price. We'll tell you when the lowest listed offer reaches it."
          action={
            <Link href="/discover" className="btn btn-primary">
              Find something to track <ArrowRight size={15} aria-hidden />
            </Link>
          }
        />
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {entries.map((entry) => {
            const busy = busyId === entry.id;
            const pct = Math.max(0, Math.min(100, entry.percentToTarget));
            return (
              <li key={entry.id} className={cn("card flex flex-col p-4", !entry.active && "opacity-80")}>
                <div className="flex gap-3.5">
                  <Link
                    href={`/products/${entry.productSlug}?variant=${entry.variantId}`}
                    className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-panel-2 sm:h-28 sm:w-28"
                  >
                    <Image src={entry.productImage} alt={entry.productImageAlt} fill sizes="112px" className="object-cover" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.targetMet && entry.active ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={11} aria-hidden /> Target met
                        </span>
                      ) : !entry.active ? (
                        <span className="badge badge-soft">Paused</span>
                      ) : (
                        <span className="badge badge-accent">Watching</span>
                      )}
                      {entry.notifyOnAnyDrop && (
                        <span className="badge badge-plus">
                          <Crown size={10} aria-hidden /> Any drop
                        </span>
                      )}
                      {entry.isDemo && <span className="badge badge-demo">Demo · sample price</span>}
                    </div>
                    <h2 className="mt-1.5 font-display text-base font-bold leading-snug tracking-tight text-ink">
                      <Link href={`/products/${entry.productSlug}?variant=${entry.variantId}`} className="hover:text-accent-text">
                        {entry.productName}
                      </Link>
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-muted">
                      {entry.variantName} <span className="text-faint">· SKU {entry.variantSku}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1">
                      <div>
                        <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.12em] text-faint">Lowest listed price</p>
                        <p className="font-display text-xl font-bold leading-tight tracking-tight text-ink">
                          {entry.lowestPrice != null ? formatPrice(entry.lowestPrice) : "No offers"}
                          {entry.lowestRetailer && <span className="ml-1.5 text-xs font-semibold text-muted">at {entry.lowestRetailer}</span>}
                        </p>
                      </div>
                      <div className="sm:border-l sm:border-line sm:pl-3">
                        <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.12em] text-faint">Your target</p>
                        <p className="font-display text-xl font-bold leading-tight tracking-tight text-accent-text">{formatPrice(entry.targetPrice)}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Progress toward target */}
                <div className="mt-4">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className={cn(entry.targetMet ? "text-[var(--success)]" : "text-muted")}>
                      {entry.lowestPrice == null
                        ? "No current offer to compare against your target."
                        : entry.targetMet
                          ? "The lowest listed price is at or below your target."
                          : `${formatPrice(entry.amountAway)} above your target`}
                    </span>
                    <span className="text-faint">{entry.lowestPrice != null ? `${pct}% of the way` : ""}</span>
                  </div>
                  <div className="progress-track mt-2">
                    <div
                      className={cn("progress-fill", entry.targetMet && "!bg-[var(--success)]")}
                      style={{ width: `${entry.lowestPrice != null ? Math.max(2, pct) : 0}%` }}
                    />
                  </div>
                </div>

                {/* 30-day sparkline */}
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 rounded-xl border border-line bg-panel-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.12em] text-faint">Last 30 days · lowest recorded</p>
                    <Sparkline points={entry.history.map((h) => h.price)} className="mt-1 h-9 w-full max-w-[220px]" />
                  </div>
                  <div className="text-right text-[0.7rem] leading-relaxed text-faint">
                    {entry.lastTriggeredAt ? (
                      <>
                        <span className="block font-bold text-ink">Last notified {formatDate(entry.lastTriggeredAt, { month: "short", day: "numeric" })}</span>
                        {entry.lastNotifiedPrice != null && <span>at {formatPrice(entry.lastNotifiedPrice)}</span>}
                      </>
                    ) : (
                      <span>No alert sent yet</span>
                    )}
                  </div>
                </div>

                {/* Controls */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => openEdit(entry)} className="btn btn-secondary btn-sm">
                    <Pencil size={13} aria-hidden /> Edit target
                  </button>
                  <button type="button" onClick={() => void toggleActive(entry)} disabled={busy} className="btn btn-secondary btn-sm">
                    {busy ? <Spinner size={13} /> : entry.active ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
                    {entry.active ? "Pause" : "Resume"}
                  </button>
                  <div className="flex items-center gap-2 rounded-lg border border-line bg-panel-2 px-2.5 py-1.5">
                    <span className="text-[0.72rem] font-bold text-ink">Any drop</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={entry.notifyOnAnyDrop}
                      aria-label={`Any-drop alerts for ${entry.productName}`}
                      disabled={busy}
                      onClick={() => void toggleAnyDrop(entry)}
                      className="switch"
                      title={limits.anyDropAlerts ? "Notify me on any price drop" : "Any-drop alerts are a DEAL HUNT PLUS feature"}
                    />
                    {!limits.anyDropAlerts && <Crown size={12} className="text-[var(--warning)]" aria-hidden />}
                  </div>
                  <div className="ml-auto flex items-center gap-1">
                    {entry.lowestOffer && (
                      <a
                        href={`/go/${entry.lowestOffer.id}`}
                        target="_blank"
                        rel="noopener noreferrer nofollow sponsored"
                        className="btn btn-ghost btn-sm"
                        title={entry.isDemo ? "View sample offer notice" : `View at ${entry.lowestRetailer}`}
                      >
                        {entry.isDemo ? "Sample offer" : "View offer"} <ArrowUpRight size={13} aria-hidden />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteEntry(entry)}
                      className="btn btn-ghost btn-icon btn-sm text-faint hover:text-[var(--danger)]"
                      aria-label={`Delete price alert for ${entry.productName}`}
                      title="Delete alert"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!limits.isPlus && entries.length > 0 && (
        <div className="card-flat flex flex-col items-start justify-between gap-3 border-dashed p-4 sm:flex-row sm:items-center">
          <p className="text-sm leading-relaxed text-muted">
            <strong className="text-ink">Track more, hear about every drop.</strong> Plus includes up to 100 price alerts, any-drop alerts and
            wishlist price-drop notifications.
          </p>
          <Link href="/subscription" className="btn btn-secondary btn-sm shrink-0">
            <Crown size={13} className="text-[var(--warning)]" aria-hidden /> See Plus
          </Link>
        </div>
      )}

      <div className="card-flat flex items-start gap-3 border-dashed p-4 text-xs leading-relaxed text-muted">
        <Info size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden />
        <div>
          <p className="font-display text-sm font-bold text-ink">How alerts are evaluated</p>
          <p className="mt-1">
            An alert checks the lowest in-stock offer for the exact option you selected. Alerts are evaluated when prices change: when a
            connected retailer feed syncs, when the price-check job runs, or immediately when you set or edit an alert. With seeded products,
            this compares against <strong className="text-ink">sample demo prices</strong>, and notifications say so. Free alerts notify you once
            your target is reached (and again only if the price falls further); any-drop alerts are a Plus feature.
          </p>
        </div>
      </div>

      {/* Edit modal */}
      <Modal
        open={Boolean(editEntry)}
        onClose={() => {
          if (!editBusy) setEditEntry(null);
        }}
        title="Edit price alert"
        description={editEntry ? `${editEntry.productName} · ${editEntry.variantName}` : undefined}
        size="sm"
      >
        <form onSubmit={saveEdit} className="space-y-4">
          <div className="inset flex items-center justify-between gap-3 px-3.5 py-3 text-sm">
            <span className="text-muted">Lowest listed price now</span>
            <span className="font-display text-base font-bold text-ink">
              {editEntry?.lowestPrice != null ? formatPrice(editEntry.lowestPrice) : "—"}
              {editEntry?.isDemo && editEntry.lowestPrice != null && <span className="badge badge-demo ml-1.5">Sample</span>}
            </span>
          </div>
          <div>
            <label htmlFor="tracker-target" className="label">
              Target price (USD)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-faint">$</span>
              <input
                id="tracker-target"
                type="number"
                inputMode="decimal"
                min={1}
                step="0.01"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                className="input pl-7"
                autoFocus
                required
              />
            </div>
            {editEntry?.lowestPrice != null && parseCents(targetInput) != null && parseCents(targetInput)! >= editEntry.lowestPrice && (
              <p className="mt-1.5 text-xs font-bold text-accent-text">
                That target is already met — saving will notify you right away.
              </p>
            )}
          </div>
          <div className={cn("rounded-xl border border-line bg-panel-2 p-3", !limits.anyDropAlerts && "opacity-90")}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  Also alert me on any price drop
                  {!limits.anyDropAlerts && (
                    <span className="badge badge-plus">
                      <Crown size={10} aria-hidden /> Plus
                    </span>
                  )}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {limits.anyDropAlerts
                    ? "Notifies you every time the lowest listed price falls below its last notified price."
                    : "Any-drop alerts are available on DEAL HUNT PLUS."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={anyDrop}
                aria-label="Notify on any price drop"
                disabled={!limits.anyDropAlerts}
                onClick={() => setAnyDrop((v) => !v)}
                className="switch mt-0.5 shrink-0"
              />
            </div>
            {!limits.anyDropAlerts && (
              <Link href="/subscription" className="link mt-2 inline-flex items-center gap-1 text-xs" onClick={() => setEditEntry(null)}>
                <Crown size={12} aria-hidden /> Unlock any-drop alerts with Plus
              </Link>
            )}
          </div>
          {editEntry?.isDemo && (
            <p className="flex items-start gap-2 rounded-xl border border-dashed border-[var(--warn-line)] bg-[var(--warn-bg)] px-3 py-2 text-[0.72rem] leading-relaxed text-[var(--warn-ink)]">
              <ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden /> This product uses sample demo prices; alerts are evaluated against the
              demo catalog.
            </p>
          )}
          {editError && (
            <p role="alert" className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
              {editError}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setEditEntry(null)} disabled={editBusy} className="btn btn-ghost">
              Cancel
            </button>
            <button type="submit" disabled={editBusy} className="btn btn-primary">
              {editBusy ? <Spinner size={15} /> : <BellRing size={15} aria-hidden />} Save changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete modal */}
      <Modal
        open={Boolean(deleteEntry)}
        onClose={() => {
          if (!deleteBusy) setDeleteEntry(null);
        }}
        title="Delete this price alert?"
        size="sm"
      >
        <p className="text-sm leading-relaxed text-muted">
          You&apos;ll stop receiving alerts for <strong className="text-ink">{deleteEntry?.productName}</strong> ({deleteEntry?.variantName}). You can
          set a new alert anytime from the product page. Your{" "}
          <Link href="/notifications" className="link">
            notification history
          </Link>{" "}
          is kept.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setDeleteEntry(null)} disabled={deleteBusy} className="btn btn-ghost">
            Keep alert
          </button>
          <button type="button" onClick={() => void confirmDelete()} disabled={deleteBusy} className="btn btn-danger">
            {deleteBusy ? <Spinner size={15} /> : <Trash2 size={15} aria-hidden />} Delete alert
          </button>
        </div>
      </Modal>
    </div>
  );
}
