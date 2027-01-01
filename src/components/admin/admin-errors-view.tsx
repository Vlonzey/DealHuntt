"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
  Mail,
  MailCheck,
  MailWarning,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDateTime, timeAgo } from "@/lib/format";
import { Spinner } from "@/components/ui/bits";
import { useToast } from "@/components/providers/toast";

export interface AdminErrorRow {
  id: string;
  level: string;
  message: string;
  context: string | null;
  path: string | null;
  resolved: boolean;
  createdAt: string;
}

export interface AdminOutboxRow {
  id: string;
  to: string;
  subject: string;
  kind: string;
  provider: string;
  deliveredAt: string | null;
  error: string | null;
  createdAt: string;
}

export interface AdminErrorsData {
  errors: AdminErrorRow[];
  outbox: AdminOutboxRow[];
  emailConfigured: boolean;
}

type ErrorFilter = "open" | "resolved" | "all";

function levelBadge(level: string) {
  const l = level.toLowerCase();
  if (l === "error") {
    return (
      <span className="badge badge-danger">
        <AlertTriangle size={10} aria-hidden /> Error
      </span>
    );
  }
  if (l === "warn" || l === "warning") {
    return (
      <span className="badge badge-demo">
        <AlertTriangle size={10} aria-hidden /> Warning
      </span>
    );
  }
  return (
    <span className="badge badge-soft">
      <Info size={10} aria-hidden /> {level}
    </span>
  );
}

const KIND_LABELS: Record<string, string> = {
  VERIFY_EMAIL: "Email verification",
  PASSWORD_RESET: "Password reset",
  WELCOME: "Welcome",
  PRICE_ALERT: "Price alert",
  WISHLIST_DROP: "Wishlist drop",
  SUBSCRIPTION: "Subscription",
  RECOMMENDATION: "Recommendation",
  TEST: "Test email",
};

export function AdminErrorsView({ data }: { data: AdminErrorsData }) {
  const { toast } = useToast();
  const [errors, setErrors] = useState(data.errors);
  const [filter, setFilter] = useState<ErrorFilter>("open");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [outbox, setOutbox] = useState(data.outbox);

  useEffect(() => {
    setErrors(data.errors);
    setOutbox(data.outbox);
  }, [data]);

  const counts = useMemo(
    () => ({
      open: errors.filter((e) => !e.resolved).length,
      resolved: errors.filter((e) => e.resolved).length,
      all: errors.length,
    }),
    [errors]
  );

  const visible = errors.filter((e) => (filter === "all" ? true : filter === "open" ? !e.resolved : e.resolved));
  const undelivered = outbox.filter((o) => !o.deliveredAt && o.error).length;

  async function setResolved(row: AdminErrorRow, resolved: boolean) {
    setBusyId(row.id);
    const prev = errors;
    setErrors((list) => list.map((e) => (e.id === row.id ? { ...e, resolved } : e)));
    try {
      await apiFetch(`/api/admin/errors/${encodeURIComponent(row.id)}`, { method: "PATCH", json: { resolved } });
      toast(resolved ? "Marked as resolved." : "Reopened — the entry is back in the open list.", "success");
    } catch (err) {
      setErrors(prev);
      toast(errorMessage(err, "Couldn't update that log entry."), "error");
    } finally {
      setBusyId(null);
    }
  }

  function prettyContext(ctx: string | null): string {
    if (!ctx) return "—";
    try {
      return JSON.stringify(JSON.parse(ctx), null, 2);
    } catch {
      return ctx;
    }
  }

  return (
    <div className="space-y-5">
      {/* Email delivery */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
              <Mail size={16} className="text-accent-text" aria-hidden /> Outbox · recent email
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {data.emailConfigured
                ? "Resend is configured — emails are delivered and logged here."
                : "Resend isn't configured, so emails are saved to the developer outbox instead of being sent. Verification and reset links are shown on-screen in dev."}
            </p>
          </div>
          <span className={cn("badge shrink-0", data.emailConfigured ? "badge-success" : "badge-demo")}>
            {data.emailConfigured ? (
              <>
                <MailCheck size={11} aria-hidden /> Resend configured
              </>
            ) : (
              <>
                <MailWarning size={11} aria-hidden /> Dev outbox mode
              </>
            )}
          </span>
        </div>

        {undelivered > 0 && (
          <p className="mx-4 mt-4 flex items-start gap-2 rounded-xl border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] px-3 py-2.5 text-xs leading-relaxed text-muted sm:mx-5">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
            {undelivered} email{undelivered === 1 ? "" : "s"} failed to send. Check <code className="rounded bg-panel-3 px-1">RESEND_API_KEY</code> and{" "}
            <code className="rounded bg-panel-3 px-1">EMAIL_FROM</code>.
          </p>
        )}

        {outbox.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">No emails have been composed yet.</p>
        ) : (
          <div className="table-wrap !rounded-none !border-0">
            <table className="table-clean min-w-[720px]">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">To</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {outbox.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap text-xs text-muted">
                      {formatDateTime(o.createdAt)}
                      <span className="block text-faint">{timeAgo(o.createdAt)}</span>
                    </td>
                    <td className="text-xs font-semibold text-ink">{o.to}</td>
                    <td className="max-w-[280px]">
                      <p className="truncate text-xs font-semibold text-ink" title={o.subject}>
                        {o.subject}
                      </p>
                      {o.error && <p className="mt-0.5 truncate text-[0.68rem] text-[var(--danger)]" title={o.error}>{o.error}</p>}
                    </td>
                    <td>
                      <span className="badge badge-soft">{KIND_LABELS[o.kind] ?? o.kind}</span>
                    </td>
                    <td>
                      {o.deliveredAt ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={10} aria-hidden /> {o.provider === "resend" ? "Sent" : "Outbox"}
                        </span>
                      ) : o.error ? (
                        <span className="badge badge-danger">
                          <AlertTriangle size={10} aria-hidden /> Failed
                        </span>
                      ) : (
                        <span className="badge badge-soft">{o.provider}</span>
                      )}
                      {o.deliveredAt && (
                        <span className="mt-0.5 block text-[0.66rem] text-faint">via {o.provider} · {timeAgo(o.deliveredAt)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-line px-4 py-3 text-[0.72rem] leading-relaxed text-faint sm:px-5">
          In dev outbox mode, signup, forgot-password resend and email-verification links appear directly in the UI so every flow can be completed without
          an email provider. Configure <code>RESEND_API_KEY</code> and <code>EMAIL_FROM</code> in <code>.env</code> to send real email.
        </p>
      </section>

      {/* Error log */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
              <AlertTriangle size={16} className="text-[var(--warning)]" aria-hidden /> Error log
            </h2>
            <p className="mt-0.5 text-xs text-muted">Server-side failures captured by the app (API handlers, jobs, retailer syncs and webhooks). Newest first.</p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter errors">
            {(
              [
                { id: "open", label: "Open" },
                { id: "resolved", label: "Resolved" },
                { id: "all", label: "All" },
              ] as const
            ).map((f) => (
              <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id} className={cn("chip", filter === f.id && "chip-accent")}>
                {f.label} <span className="opacity-70">{counts[f.id]}</span>
              </button>
            ))}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--success)_12%,transparent)] text-[var(--success)]">
              <ShieldCheck size={22} aria-hidden />
            </span>
            <p className="mt-3 font-display text-lg font-bold text-ink">
              {filter === "open" ? "No open errors" : filter === "resolved" ? "Nothing resolved yet" : "The error log is empty"}
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              {filter === "open" ? "Everything is running cleanly. Resolved entries stay in the log for reference." : "Captured server errors and warnings will appear here."}
            </p>
            {filter !== "all" && (
              <button type="button" onClick={() => setFilter("all")} className="btn btn-secondary btn-sm mt-4">
                View all entries
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {visible.map((e) => {
              const open = openId === e.id;
              const busy = busyId === e.id;
              return (
                <li key={e.id} className={cn("px-4 py-3.5 sm:px-5", e.resolved && "opacity-75")}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <button
                      type="button"
                      onClick={() => setOpenId(open ? null : e.id)}
                      aria-expanded={open}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <span className="mt-0.5 text-faint">{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {levelBadge(e.level)}
                          {e.resolved ? (
                            <span className="badge badge-success">
                              <CheckCircle2 size={10} aria-hidden /> Resolved
                            </span>
                          ) : (
                            <span className="badge badge-demo">Open</span>
                          )}
                          {e.path && <span className="font-mono text-[0.68rem] text-faint">{e.path}</span>}
                        </div>
                        <p className="mt-1 break-words text-sm font-bold text-ink">{e.message}</p>
                        <p className="mt-0.5 text-[0.7rem] text-faint">
                          {formatDateTime(e.createdAt)} · {timeAgo(e.createdAt)}
                        </p>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-2 sm:pl-4">
                      {e.resolved ? (
                        <button type="button" onClick={() => void setResolved(e, false)} disabled={busy} className="btn btn-secondary btn-sm">
                          {busy ? <Spinner size={13} /> : <RotateCcw size={13} aria-hidden />} Reopen
                        </button>
                      ) : (
                        <button type="button" onClick={() => void setResolved(e, true)} disabled={busy} className="btn btn-primary btn-sm">
                          {busy ? <Spinner size={13} /> : <CheckCircle2 size={13} aria-hidden />} Mark resolved
                        </button>
                      )}
                    </div>
                  </div>
                  {open && (
                    <div className="mt-3 rounded-2xl border border-line bg-panel-2/70 p-3.5">
                      <p className="text-[0.64rem] font-extrabold uppercase tracking-[0.12em] text-faint">Details</p>
                      <pre className="mt-1.5 max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[0.7rem] leading-relaxed text-muted">
                        {prettyContext(e.context)}
                      </pre>
                      <p className="mt-2 font-mono text-[0.64rem] text-faint">log id: {e.id}</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="border-t border-line px-4 py-3 text-[0.72rem] leading-relaxed text-faint sm:px-5">
          <Bell size={12} className="mr-1 inline" aria-hidden />
          Only the most recent 60 entries are shown. Resolving an entry only changes its status — it never deletes data.
        </p>
      </section>
    </div>
  );
}
