"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleSlash,
  Clock,
  Globe,
  History,
  Info,
  Link2,
  Plug,
  PlugZap,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDateTime, formatPrice, timeAgo } from "@/lib/format";
import { Spinner } from "@/components/ui/bits";
import { useToast } from "@/components/providers/toast";
import type { IntegrationRow, SyncResult } from "@/lib/integrations";

export type { IntegrationRow };

export interface SyncJobRow {
  id: string;
  provider: string;
  providerLabel: string;
  status: string;
  processed: number;
  createdCount: number;
  updatedCount: number;
  skipped: number;
  pricePoints: number;
  alertsTriggered: number;
  message: string | null;
  startedAt: string;
  finishedAt: string | null;
}

const STATUS_META: Record<IntegrationRow["status"], { label: string; badge: string; icon: typeof Wifi }> = {
  NOT_CONFIGURED: { label: "Not connected", badge: "badge-soft", icon: CircleSlash },
  CONNECTED: { label: "Connected", badge: "badge-success", icon: Wifi },
  ERROR: { label: "Sync error", badge: "badge-danger", icon: WifiOff },
};

type FilterId = "all" | IntegrationRow["status"] | "healthy";

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "All retailers" },
  { id: "CONNECTED", label: "Connected" },
  { id: "NOT_CONFIGURED", label: "Not connected" },
  { id: "ERROR", label: "Errors" },
  { id: "healthy", label: "Needs attention" },
];

const HEALTH_META: Record<IntegrationRow["health"], { label: string; badge: string }> = {
  healthy: { label: "Healthy", badge: "badge-success" },
  stale: { label: "Stale feed", badge: "badge-demo" },
  error: { label: "Error", badge: "badge-danger" },
  not_configured: { label: "Not connected", badge: "badge-soft" },
};

export function AdminIntegrationsView({
  integrations: initial,
  billingMode,
  jobs: initialJobs,
}: {
  integrations: IntegrationRow[];
  billingMode: "stripe" | "disabled";
  jobs: SyncJobRow[];
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState(initial);
  const [jobs, setJobs] = useState(initialJobs);
  const [filter, setFilter] = useState<FilterId>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, { ok: boolean; title: string; message: string; detail?: string }>>({});
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    setRows(initial);
  }, [initial]);
  useEffect(() => {
    setJobs(initialJobs);
  }, [initialJobs]);

  const counts = useMemo(() => {
    const c: Record<FilterId, number> = { all: rows.length, CONNECTED: 0, NOT_CONFIGURED: 0, ERROR: 0, healthy: 0 };
    for (const r of rows) {
      c[r.status]++;
      if (r.health === "stale" || r.health === "error") c.healthy++;
    }
    return c;
  }, [rows]);

  const visible = filter === "all" ? rows : filter === "healthy" ? rows.filter((r) => r.health === "stale" || r.health === "error") : rows.filter((r) => r.status === filter);
  const totalOffers = rows.reduce((a, r) => a + r.offerCount, 0);

  async function runTest(row: IntegrationRow) {
    setBusy(`test:${row.slug}`);
    try {
      const res = await apiFetch<{ ok: boolean; result: { ok: boolean; message: string; offerCount?: number } }>(
        `/api/admin/integrations/${encodeURIComponent(row.slug)}/test`,
        { method: "POST", json: {} }
      );
      const r = res.result;
      setResults((prev) => ({
        ...prev,
        [row.slug]: {
          ok: r.ok,
          title: r.ok ? "Connection test passed" : "Connection test failed",
          message: r.message,
          detail: r.offerCount != null ? `${r.offerCount} offers returned by the feed` : undefined,
        },
      }));
      setExpanded(row.slug);
      toast(r.ok ? `${row.name}: source is reachable.` : `${row.name}: ${r.message}`, r.ok ? "success" : "info");
    } catch (err) {
      const msg = errorMessage(err, "Connection test failed.");
      setResults((prev) => ({ ...prev, [row.slug]: { ok: false, title: "Connection test failed", message: msg } }));
      setExpanded(row.slug);
      toast(msg, "error");
    } finally {
      setBusy(null);
    }
  }

  async function runSync(row: IntegrationRow) {
    setBusy(`sync:${row.slug}`);
    try {
      const res = await apiFetch<{ ok: boolean; result: SyncResult }>(
        `/api/admin/integrations/${encodeURIComponent(row.slug)}/sync`,
        { method: "POST", json: {} }
      );
      const r = res.result;
      const now = new Date().toISOString();
      setRows((prev) =>
        prev.map((x) => {
          if (x.slug !== row.slug) return x;
          const nextStatus = r.status;
          return {
            ...x,
            status: nextStatus,
            lastSyncAt: now,
            lastError: nextStatus === "ERROR" ? r.message.slice(0, 400) : null,
            health: nextStatus === "ERROR" ? "error" : nextStatus === "CONNECTED" ? "healthy" : "not_configured",
            freshnessHours: nextStatus === "CONNECTED" ? 0 : x.freshnessHours,
          };
        })
      );
      setResults((prev) => ({
        ...prev,
        [row.slug]: {
          ok: r.status !== "ERROR",
          title: r.status === "CONNECTED" ? "Sync completed" : r.status === "ERROR" ? "Sync failed" : "Not connected",
          message: r.message,
        },
      }));
      setExpanded(row.slug);
      toast(
        r.status === "CONNECTED"
          ? `${row.name} synced: ${r.created} new, ${r.updated} updated, ${r.skipped} skipped.`
          : r.status === "NOT_CONFIGURED"
            ? `${row.name} has no feed or provider configured.`
            : `${row.name}: ${r.message}`,
        r.status === "ERROR" ? "error" : "success"
      );
      try {
        const refreshed = await apiFetch<{ jobs?: SyncJobRow[] }>("/api/admin/integrations/jobs", { cache: "no-store" });
        if (refreshed.jobs) setJobs(refreshed.jobs);
      } catch {
        // Job list refresh is best-effort.
      }
    } catch (err) {
      toast(errorMessage(err, "Sync failed."), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card-flat p-4">
          <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Retailer integrations</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{rows.length}</p>
          <p className="mt-1 text-[0.72rem] text-faint">{counts.CONNECTED} connected · {counts.NOT_CONFIGURED} not connected · {counts.ERROR} errors</p>
        </div>
        <div className="card-flat p-4">
          <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Verified listings</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{totalOffers}</p>
          <p className="mt-1 text-[0.72rem] text-faint">Offers from connected sources</p>
        </div>
        <div className="card-flat p-4">
          <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Needs attention</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{counts.healthy}</p>
          <p className="mt-1 text-[0.72rem] text-faint">Sync errors or feeds older than 48h</p>
        </div>
        <div className="card-flat p-4">
          <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Billing mode</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{billingMode === "stripe" ? "Stripe" : "Disabled"}</p>
          <p className="mt-1 text-[0.72rem] text-faint">{billingMode === "stripe" ? "Stripe keys configured" : "Set STRIPE_SECRET_KEY and STRIPE_PRICE_ID_PLUS to enable Plus checkout"}</p>
        </div>
      </div>

      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent-text">
          <Plug size={17} aria-hidden />
        </span>
        <div className="min-w-0 text-sm leading-relaxed text-muted">
          <h2 className="font-display text-base font-bold tracking-tight text-ink">How retailer connections work</h2>
          <p className="mt-1 text-xs leading-relaxed">
            <strong className="text-ink">Built-in public APIs</strong> (CheapShark for PC game stores, Apple Marketing Tools / iTunes Search API for Apple Books,
            Apple Music and the App Store) sync automatically and carry no credentials. <strong className="text-ink">Licensed-feed retailers</strong> connect only
            after you set <code className="rounded bg-panel-3 px-1 py-0.5 text-[0.68rem] text-ink">&lt;RETAILER&gt;_FEED_URL</code> and{" "}
            <code className="rounded bg-panel-3 px-1 py-0.5 text-[0.68rem] text-ink">&lt;RETAILER&gt;_FEED_TOKEN</code> (for example{" "}
            <code className="rounded bg-panel-3 px-1 py-0.5 text-[0.68rem] text-ink">AMAZON_FEED_URL</code>) and a sync writes valid offers. A retailer is never
            marked connected without verified listings. DEAL HUNT does not scrape retailers and never invents prices.
          </p>
        </div>
      </div>

      <div className="card-flat flex flex-wrap items-center gap-1.5 p-3" role="group" aria-label="Filter integrations">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id} className={cn("chip", filter === f.id && "chip-accent")}>
            {f.label} <span className="opacity-70">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="card px-5 py-10 text-center">
          <p className="font-display text-lg font-bold text-ink">No retailers in this state</p>
          <button type="button" onClick={() => setFilter("all")} className="btn btn-secondary btn-sm mt-3">
            Show all retailers
          </button>
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((row) => {
            const meta = STATUS_META[row.status];
            const StatusIcon = meta.icon;
            const health = HEALTH_META[row.health];
            const testBusy = busy === `test:${row.slug}`;
            const syncBusy = busy === `sync:${row.slug}`;
            const anyBusy = busy !== null;
            const result = results[row.slug];
            const open = expanded === row.slug;
            const envList = row.requiredEnv.length ? row.requiredEnv : [`${row.slug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_FEED_URL`, `${row.slug.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_FEED_TOKEN`];
            return (
              <li key={row.slug} className={cn("card p-4 sm:p-5", row.status === "ERROR" && "border-[color-mix(in_srgb,var(--danger)_35%,var(--line))]")}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {row.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={row.logoUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl bg-panel-3 object-contain p-1" />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold text-white" style={{ backgroundColor: row.color || "#334155" }} aria-hidden>
                        {row.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="font-display text-base font-bold tracking-tight text-ink">{row.name}</h2>
                        <span className={cn("badge", meta.badge)}>
                          <StatusIcon size={10} aria-hidden /> {meta.label}
                        </span>
                        <span className={cn("badge", health.badge)}>{health.label}</span>
                        {row.kind === "builtin-provider" ? (
                          <span className="badge badge-accent">
                            <ShieldCheck size={10} aria-hidden /> Public provider API
                          </span>
                        ) : row.liveConfigured ? (
                          <span className="badge badge-accent">
                            <Link2 size={10} aria-hidden /> Feed configured
                          </span>
                        ) : (
                          <span className="badge badge-soft">Credentials needed</span>
                        )}
                        {row.directProductUrls && (
                          <span className="badge badge-soft">
                            <Link2 size={10} aria-hidden /> Direct product URLs
                          </span>
                        )}
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        <span className="font-mono text-[0.7rem] text-faint">/{row.slug}</span>
                        <span>{row.integrationType.replace(/-/g, " ")}</span>
                        <a href={row.website} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex items-center gap-1">
                          <Globe size={11} aria-hidden /> {row.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                        </a>
                      </p>
                      {row.description && <p className="mt-1.5 text-xs leading-relaxed text-muted">{row.description}</p>}
                      <p className="mt-1.5 text-xs text-muted">
                        <strong className="text-ink">{row.offerCount}</strong> verified listings · <strong className="text-ink">{row.productCount}</strong> products ·{" "}
                        <strong className="text-ink">{row.clickCount}</strong> outbound clicks
                        {row.conversionValue > 0 && <> · {formatPrice(row.conversionValue)} attributed</>}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] text-faint">
                        <Clock size={11} aria-hidden />
                        {row.lastSyncAt ? (
                          <>
                            Last sync {timeAgo(row.lastSyncAt)} ({formatDateTime(row.lastSyncAt)})
                            {row.freshnessHours != null && row.status === "CONNECTED" && <> · {row.freshnessHours}h old</>}
                          </>
                        ) : (
                          "Never synced"
                        )}
                      </p>
                      {row.lastError && (
                        <p className="mt-2 flex items-start gap-1.5 rounded-xl border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] px-2.5 py-2 text-[0.72rem] leading-relaxed text-[var(--danger)]">
                          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden /> {row.lastError}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 lg:w-[230px] lg:flex-col lg:items-stretch">
                    <button
                      type="button"
                      onClick={() => void runSync(row)}
                      disabled={anyBusy}
                      className={cn("btn btn-sm", row.status === "CONNECTED" ? "btn-primary" : "btn-secondary")}
                      title={row.liveConfigured ? "Run a catalog sync for this source" : "No source configured — reports status without changing data"}
                    >
                      {syncBusy ? <Spinner size={13} /> : <RefreshCw size={13} aria-hidden />}
                      {syncBusy ? "Syncing…" : row.kind === "builtin-provider" ? "Sync provider" : row.liveConfigured ? "Sync feed" : "Run sync check"}
                    </button>
                    <button type="button" onClick={() => void runTest(row)} disabled={anyBusy} className="btn btn-secondary btn-sm">
                      {testBusy ? <Spinner size={13} /> : <PlugZap size={13} aria-hidden />}
                      {testBusy ? "Testing…" : "Test connection"}
                    </button>
                    <button type="button" onClick={() => setExpanded(open ? null : row.slug)} aria-expanded={open} className="btn btn-ghost btn-sm text-faint">
                      <Terminal size={13} aria-hidden /> {open ? "Hide details" : "Auth & feed setup"}
                    </button>
                  </div>
                </div>

                {result && (
                  <div
                    role="status"
                    className={cn(
                      "mt-3 flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-xs leading-relaxed",
                      result.ok
                        ? "border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_8%,transparent)]"
                        : "border-[color-mix(in_srgb,var(--warn-line)_60%,var(--line))] bg-[var(--warn-bg)]"
                    )}
                  >
                    {result.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[var(--success)]" aria-hidden /> : <Info size={15} className="mt-0.5 shrink-0 text-[var(--warn-ink)]" aria-hidden />}
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-bold text-ink">{result.title}</p>
                      <p className="mt-0.5 text-muted">{result.message}</p>
                      {result.detail && <p className="mt-1 text-[0.7rem] text-faint">{result.detail}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setResults((prev) => {
                          const next = { ...prev };
                          delete next[row.slug];
                          return next;
                        })
                      }
                      className="rounded-md p-1 text-faint hover:text-ink"
                      aria-label="Dismiss result"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                {open && (
                  <div className="mt-3 grid gap-3 rounded-2xl border border-line bg-panel-2/60 p-4 text-xs leading-relaxed text-muted sm:grid-cols-2">
                    <div>
                      <p className="flex items-center gap-1.5 font-display text-sm font-bold text-ink">
                        <Server size={14} className="text-faint" aria-hidden /> Authentication
                      </p>
                      {row.kind === "builtin-provider" ? (
                        <p className="mt-2 text-[0.72rem]">
                          Uses the public {row.provider === "cheapshark" ? "CheapShark API" : "Apple iTunes Search / Marketing Tools API"}. No API key or secret is required. Outbound
                          offer links are validated before redirecting.
                        </p>
                      ) : (
                        <>
                          <ul className="mt-2 space-y-1 font-mono text-[0.7rem]">
                            {envList.map((k) => {
                              const missing = row.missingEnv.includes(k);
                              return (
                                <li key={k} className={cn("flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-2 py-1", missing ? "text-[var(--warn-ink)]" : "text-ink")}>
                                  <span>{k}</span>
                                  <span className="text-[0.62rem] uppercase tracking-wide">{missing ? "missing" : "set"}</span>
                                </li>
                              );
                            })}
                          </ul>
                          <p className="mt-2 text-[0.7rem] text-faint">
                            FEED_URL must be HTTPS (HTTP only for localhost); FEED_TOKEN is sent as a bearer token and is required for remote hosts. Credentials stay on
                            the server and are never sent to the browser.
                          </p>
                        </>
                      )}
                    </div>
                    <div>
                      <p className="flex items-center gap-1.5 font-display text-sm font-bold text-ink">
                        <Info size={14} className="text-faint" aria-hidden /> Features, categories & disclosure
                      </p>
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {(row.capabilities.length ? row.capabilities : ["price", "availability", "url"]).map((c) => (
                          <li key={c} className="badge badge-soft">
                            {c}
                          </li>
                        ))}
                      </ul>
                      {row.categories.length > 0 && (
                        <p className="mt-2 text-[0.7rem] text-faint">Categories: {row.categories.join(", ")}</p>
                      )}
                      <p className="mt-2 text-[0.72rem] leading-relaxed text-muted">{row.disclosure}</p>
                      {row.kind === "licensed-feed" && (
                        <p className="mt-2 rounded-xl border border-dashed border-line bg-panel px-2.5 py-2 text-[0.7rem] text-faint">
                          Feed schema: <code>{`{ "retailer": "${row.slug}", "offers": [{ "sku", "price", "originalPrice?", "shippingCost?", "availability?", "condition?", "url", "affiliateUrl?" }] }`}</code>{" "}
                          — prices are integer cents. Offers are matched to catalog variants by SKU.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {jobs.length > 0 && (
        <section aria-labelledby="sync-jobs-heading" className="card p-4 sm:p-5">
          <h2 id="sync-jobs-heading" className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
            <History size={16} aria-hidden /> Recent sync jobs
          </h2>
          <ul className="mt-3 divide-y divide-line">
            {jobs.map((j) => (
              <li key={j.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">
                    {j.providerLabel}{" "}
                    <span className={cn("badge ml-1", j.status === "SUCCESS" ? "badge-success" : j.status === "ERROR" ? "badge-danger" : "badge-soft")}>{j.status.toLowerCase()}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted">{j.message ?? "Running…"}</p>
                </div>
                <p className="shrink-0 text-[0.7rem] text-faint">
                  {j.processed} processed · {j.createdCount} new · {j.updatedCount} updated · {j.skipped} skipped · {formatDateTime(j.startedAt)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="flex items-start gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-xs leading-relaxed text-faint">
        <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
        Sync and connection-test actions are recorded in the admin audit log and failed syncs write to the error log. Affiliate clicks are logged when shoppers leave via
        validated DEAL HUNT outbound links; conversions can be posted to <code>/api/affiliate/conversion</code> from your affiliate network&apos;s postback.
      </p>
    </div>
  );
}
