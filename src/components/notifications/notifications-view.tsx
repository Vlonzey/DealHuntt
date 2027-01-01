"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Crown,
  Heart,
  Info,
  MailOpen,
  MailX,
  Settings2,
  Tag,
  Trash2,
  TrendingDown,
  Undo2,
} from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDateTime, pluralize, timeAgo } from "@/lib/format";
import { EmptyState } from "@/components/empty-state";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/bits";
import { useToast } from "@/components/providers/toast";

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsData {
  items: NotificationItem[];
  total: number;
  unreadCount: number;
  allCount: number;
  page: number;
  perPage: number;
  totalPages: number;
}

function TypeIcon({ type }: { type: string }) {
  const map: Record<string, { icon: typeof Bell; className: string }> = {
    PRICE_DROP: { icon: TrendingDown, className: "bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-[var(--success)]" },
    TARGET_REACHED: { icon: Bell, className: "bg-accent/12 text-accent-text" },
    WISHLIST_UPDATE: { icon: Heart, className: "bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] text-[var(--danger)]" },
    DEAL: { icon: Tag, className: "bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] text-[var(--warning)]" },
    SUBSCRIPTION: { icon: Crown, className: "bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] text-[var(--warning)]" },
    SYSTEM: { icon: Info, className: "bg-panel-3 text-muted" },
  };
  const entry = map[type] ?? { icon: Bell, className: "bg-panel-3 text-muted" };
  const Icon = entry.icon;
  return (
    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", entry.className)}>
      <Icon size={17} aria-hidden />
    </span>
  );
}

export function NotificationsView({
  data: initialData,
  filters,
  types,
  typeLabels,
}: {
  data: NotificationsData;
  filters: { type: string; status: "all" | "unread" | "read"; page: number };
  types: string[];
  typeLabels: Record<string, string>;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<NotificationsData>(initialData);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const readCount = Math.max(0, data.allCount - data.unreadCount);
  const filtering = filters.type !== "" || filters.status !== "all";

  function navigate(next: { type?: string; status?: string; page?: number }) {
    const p = new URLSearchParams();
    const type = next.type ?? filters.type;
    const status = next.status ?? filters.status;
    const page = next.page ?? 1;
    if (type) p.set("type", type);
    if (status && status !== "all") p.set("status", status);
    if (page > 1) p.set("page", String(page));
    const qs = p.toString();
    router.push(qs ? `/notifications?${qs}` : "/notifications", { scroll: false });
  }

  async function setRead(item: NotificationItem, read: boolean) {
    setBusyId(item.id);
    const before = data;
    // Optimistic update; the server response is authoritative after refresh.
    const removeFromList = (filters.status === "unread" && read) || (filters.status === "read" && !read);
    setData((prev) => ({
      ...prev,
      unreadCount: Math.max(0, Math.min(prev.allCount, prev.unreadCount + (read ? -1 : 1))),
      items: removeFromList
        ? prev.items.filter((n) => n.id !== item.id)
        : prev.items.map((n) => (n.id === item.id ? { ...n, readAt: read ? new Date().toISOString() : null } : n)),
    }));
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(item.id)}`, { method: "PATCH", json: { read } });
      router.refresh();
    } catch (err) {
      setData(before);
      toast(errorMessage(err, "Couldn't update that notification."), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteOne(item: NotificationItem) {
    setBusyId(item.id);
    const before = data;
    setData((prev) => ({
      ...prev,
      items: prev.items.filter((n) => n.id !== item.id),
      total: Math.max(0, prev.total - 1),
      allCount: Math.max(0, prev.allCount - 1),
      unreadCount: item.readAt ? prev.unreadCount : Math.max(0, prev.unreadCount - 1),
    }));
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      toast("Notification deleted.", "success");
      router.refresh();
    } catch (err) {
      setData(before);
      toast(errorMessage(err, "Couldn't delete that notification."), "error");
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    if (data.unreadCount === 0) return;
    setBulkBusy("read");
    try {
      const res = await apiFetch<{ updated: number }>("/api/notifications", { method: "PATCH", json: { action: "mark_all_read" } });
      setData((prev) => ({
        ...prev,
        unreadCount: 0,
        items: prev.items.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
      }));
      toast(res.updated > 0 ? `Marked ${pluralize(res.updated, "notification")} as read.` : "Everything was already read.", "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't mark notifications as read."), "error");
    } finally {
      setBulkBusy(null);
    }
  }

  async function clearRead() {
    setBulkBusy("clear-read");
    try {
      const res = await apiFetch<{ deleted: number }>("/api/notifications", { method: "DELETE", json: { scope: "read" } });
      if (res.deleted === 0) {
        toast("There are no read notifications to clear.", "info");
      } else {
        toast(`Cleared ${pluralize(res.deleted, "read notification")}.`, "success");
        setData((prev) => ({
          ...prev,
          items: prev.items.filter((n) => !n.readAt),
          total: Math.max(0, prev.total - res.deleted),
          allCount: Math.max(0, prev.allCount - res.deleted),
        }));
      }
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't clear read notifications."), "error");
    } finally {
      setBulkBusy(null);
    }
  }

  async function clearAll() {
    setBulkBusy("clear-all");
    try {
      const res = await apiFetch<{ deleted: number }>("/api/notifications", { method: "DELETE", json: { scope: "all" } });
      setData((prev) => ({ ...prev, items: [], total: 0, allCount: 0, unreadCount: 0, totalPages: 1, page: 1 }));
      setConfirmAll(false);
      toast(res.deleted > 0 ? `Deleted ${pluralize(res.deleted, "notification")}.` : "There was nothing to delete.", "success");
      if (filters.type || filters.status !== "all" || filters.page > 1) {
        router.push("/notifications");
      } else {
        router.refresh();
      }
    } catch (err) {
      toast(errorMessage(err, "Couldn't clear notifications."), "error");
    } finally {
      setBulkBusy(null);
    }
  }

  const pages = Array.from({ length: data.totalPages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === data.totalPages || Math.abs(p - data.page) <= 1
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <Bell size={13} aria-hidden /> Inbox
          </p>
          <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Notifications</h1>
          <p className="mt-2 text-sm text-muted">
            {data.allCount > 0 ? (
              <>
                {pluralize(data.unreadCount, "unread notification")} · {pluralize(data.allCount, "total")}
              </>
            ) : (
              "Price alert and account notifications will appear here."
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void markAllRead()} disabled={data.unreadCount === 0 || bulkBusy !== null} className="btn btn-secondary btn-sm">
            {bulkBusy === "read" ? <Spinner size={14} /> : <CheckCheck size={15} aria-hidden />} Mark all read
          </button>
          <button type="button" onClick={() => void clearRead()} disabled={readCount === 0 || bulkBusy !== null} className="btn btn-secondary btn-sm">
            {bulkBusy === "clear-read" ? <Spinner size={14} /> : <MailX size={15} aria-hidden />} Clear read
          </button>
          <button
            type="button"
            onClick={() => setConfirmAll(true)}
            disabled={data.allCount === 0 || bulkBusy !== null}
            className="btn btn-ghost btn-sm text-faint hover:text-[var(--danger)]"
          >
            <Trash2 size={15} aria-hidden /> Clear all
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card-flat flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by read status">
          {(
            [
              { id: "all", label: "All", count: data.allCount },
              { id: "unread", label: "Unread", count: data.unreadCount },
              { id: "read", label: "Read", count: readCount },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate({ status: tab.id, page: 1 })}
              aria-pressed={filters.status === tab.id}
              className={cn("chip", filters.status === tab.id && "chip-accent")}
            >
              {tab.label} <span className="opacity-70">{tab.count}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="notification-type" className="text-xs font-bold text-faint">
            Type
          </label>
          <select
            id="notification-type"
            value={filters.type}
            onChange={(e) => navigate({ type: e.target.value, page: 1 })}
            className="input h-9 w-[180px] py-0 text-xs"
          >
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {typeLabels[t] ?? t}
              </option>
            ))}
          </select>
          <Link href="/settings#notifications" className="btn btn-ghost btn-sm" title="Notification preferences">
            <Settings2 size={14} aria-hidden /> Preferences
          </Link>
        </div>
      </div>

      {/* List */}
      {data.items.length === 0 ? (
        <EmptyState
          kind="bell"
          title={filtering ? "No notifications match these filters" : data.page > 1 ? "No more notifications on this page" : "You're all caught up"}
          description={
            filtering
              ? "Try switching the status or type filter to see more of your notifications."
              : "Set a price alert on a product and we'll notify you here when the lowest listed price reaches your target."
          }
          action={
            filtering || data.page > 1 ? (
              <button type="button" onClick={() => router.push("/notifications")} className="btn btn-secondary">
                Show all notifications
              </button>
            ) : (
              <>
                <Link href="/discover" className="btn btn-primary">
                  Browse products
                </Link>
                <Link href="/price-tracker" className="btn btn-secondary">
                  Manage price alerts
                </Link>
              </>
            )
          }
        />
      ) : (
        <ul className="space-y-2.5">
          {data.items.map((n) => {
            const unread = !n.readAt;
            const busy = busyId === n.id;
            return (
              <li
                key={n.id}
                className={cn(
                  "card group relative flex gap-3.5 p-4 transition",
                  unread ? "border-[color-mix(in_srgb,var(--accent)_26%,var(--line))] bg-panel" : "bg-panel-2/40"
                )}
              >
                {unread && <span className="absolute left-0 top-4 h-[calc(100%-2rem)] w-[3px] rounded-r-full bg-accent" aria-hidden />}
                <TypeIcon type={n.type} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="badge badge-soft">{typeLabels[n.type] ?? n.type}</span>
                    {unread ? (
                      <span className="badge badge-accent">Unread</span>
                    ) : (
                      <span className="text-[0.7rem] font-semibold text-faint">Read</span>
                    )}
                    {!unread && n.readAt && (
                      <span className="text-[0.7rem] text-faint" title={formatDateTime(n.readAt)}>
                        · read {timeAgo(n.readAt)}
                      </span>
                    )}
                  </div>
                  <h2 className={cn("mt-1.5 font-display text-base leading-snug tracking-tight text-ink", unread ? "font-bold" : "font-semibold")}>
                    {n.title}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{n.body}</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="text-[0.72rem] font-semibold text-faint" title={formatDateTime(n.createdAt)}>
                      {timeAgo(n.createdAt)} · {formatDateTime(n.createdAt)}
                    </span>
                    {n.href && (
                      <Link
                        href={n.href}
                        onClick={() => {
                          if (unread) {
                            fetch(`/api/notifications/${encodeURIComponent(n.id)}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ read: true }),
                            }).catch(() => undefined);
                          }
                        }}
                        className="link text-xs font-bold"
                      >
                        View product →
                      </Link>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-start">
                  <button
                    type="button"
                    onClick={() => void setRead(n, unread)}
                    disabled={busy}
                    className="btn btn-ghost btn-sm h-8 px-2 text-xs"
                    title={unread ? "Mark as read" : "Mark as unread"}
                    aria-label={unread ? `Mark ${n.title} as read` : `Mark ${n.title} as unread`}
                  >
                    {busy ? <Spinner size={13} /> : unread ? <MailOpen size={14} aria-hidden /> : <Undo2 size={14} aria-hidden />}
                    <span className="hidden sm:inline">{unread ? "Read" : "Unread"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteOne(n)}
                    disabled={busy}
                    className="btn btn-ghost btn-icon btn-sm h-8 w-8 text-faint hover:text-[var(--danger)]"
                    aria-label={`Delete notification ${n.title}`}
                    title="Delete notification"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Pagination */}
      {data.totalPages > 1 && (
        <nav aria-label="Notification pages" className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            disabled={data.page <= 1}
            onClick={() => navigate({ page: data.page - 1 })}
            className="btn btn-secondary btn-sm"
          >
            <ChevronLeft size={15} aria-hidden /> Previous
          </button>
          {pages.map((p, i) => (
            <span key={p} className="flex items-center gap-1.5">
              {i > 0 && p - pages[i - 1] > 1 && <span className="px-1 text-faint">…</span>}
              <button
                type="button"
                onClick={() => navigate({ page: p })}
                aria-current={p === data.page ? "page" : undefined}
                className={cn("btn btn-sm h-9 w-9 px-0", p === data.page ? "btn-primary" : "btn-secondary")}
              >
                {p}
              </button>
            </span>
          ))}
          <button
            type="button"
            disabled={data.page >= data.totalPages}
            onClick={() => navigate({ page: data.page + 1 })}
            className="btn btn-secondary btn-sm"
          >
            Next <ChevronRight size={15} aria-hidden />
          </button>
        </nav>
      )}

      <p className="flex items-start gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-xs leading-relaxed text-faint">
        <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
        Notifications are stored in your DEAL HUNT inbox. Price-alert notifications about seeded products are marked as sample prices. You can
        turn notification types on or off in{" "}
        <Link href="/settings#notifications" className="link font-bold">
          Settings → Notifications
        </Link>
        .
      </p>

      {/* Confirm clear all */}
      <Modal open={confirmAll} onClose={() => !bulkBusy && setConfirmAll(false)} title="Clear all notifications?" size="sm">
        <p className="text-sm leading-relaxed text-muted">
          This permanently deletes all <strong className="text-ink">{pluralize(data.allCount, "notification")}</strong>, including unread ones. Price
          alerts and tracked products are not affected.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setConfirmAll(false)} disabled={bulkBusy !== null} className="btn btn-ghost">
            Cancel
          </button>
          <button type="button" onClick={() => void clearAll()} disabled={bulkBusy !== null} className="btn btn-danger">
            {bulkBusy === "clear-all" ? <Spinner size={15} /> : <Trash2 size={15} aria-hidden />} Delete everything
          </button>
        </div>
      </Modal>
    </div>
  );
}
