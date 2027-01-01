"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  DollarSign,
  ExternalLink,
  Eye,
  FlaskConical,
  Heart,
  MousePointerClick,
  Search,
  Sparkles,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { cn, formatDateTime, formatPrice, pluralize } from "@/lib/format";

export interface AdminAnalyticsData {
  totalSearches: number;
  topSearches: { query: string; count: number; zeroResults: number }[];
  zeroSearchQueries: { query: string; count: number; zeroResults: number }[];
  topProducts: { slug: string; name: string; brand: string; events: number }[];
  eventSlices: { type: string; count: number }[];
  activitySeries: { date: string; label: string; value: number }[];
  searchSeries: { date: string; label: string; value: number }[];
  affiliate: {
    clicks: number;
    conversions: number;
    conversionRate: number;
    conversionValue: number;
    byRetailer: { name: string; slug: string; color: string; clicks: number; conversions: number; value: number }[];
    recentClicks: {
      id: string;
      retailer: string;
      productName: string;
      productSlug: string;
      price: number;
      isDemo: boolean;
      converted: boolean;
      conversionValue: number | null;
      subId: string;
      createdAt: string;
    }[];
  };
  soonestUnused: number;
}

type TabId = "engagement" | "searches" | "products" | "affiliate";

const TABS: { id: TabId; label: string; icon: typeof BarChart3 }[] = [
  { id: "engagement", label: "Engagement", icon: BarChart3 },
  { id: "searches", label: "Searches", icon: Search },
  { id: "products", label: "Products", icon: Eye },
  { id: "affiliate", label: "Affiliate & clicks", icon: MousePointerClick },
];

const EVENT_LABELS: Record<string, string> = {
  SEARCH: "Search",
  PRODUCT_VIEW: "Product view",
  DEAL_CLICK: "Outbound deal click",
  WISHLIST_ADD: "Wishlist add",
  WISHLIST_REMOVE: "Wishlist remove",
  PRICE_ALERT_CREATED: "Price alert created",
  DEAL_PROMPT: "Deal Prompt question",
  SIGNUP: "Signup",
  LOGIN: "Login",
  OFFER_CLICK: "Offer click",
  CONVERSION: "Conversion",
};

const EVENT_COLORS: string[] = [
  "bg-accent",
  "bg-[var(--info)]",
  "bg-[var(--warning)]",
  "bg-[var(--plus-2)]",
  "bg-[var(--danger)]",
  "bg-[var(--success)]",
];

function DayChart({ series, colorClass = "bg-accent/70", label }: { series: { label: string; value: number }[]; colorClass?: string; label: string }) {
  const max = Math.max(1, ...series.map((s) => s.value));
  const total = series.reduce((a, s) => a + s.value, 0);
  return (
    <div>
      <div className="flex h-36 items-end gap-1" role="img" aria-label={`${label}: ${series.length} days, peak ${max}, total ${total}`}>
        {series.map((p, i) => (
          <div key={i} className="group relative flex h-full flex-1 flex-col justify-end" title={`${p.label}: ${p.value}`}>
            <div
              className={cn("w-full rounded-t-sm transition hover:opacity-100", colorClass, p.value === 0 && "opacity-25")}
              style={{ height: `${Math.max(2, (p.value / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[0.62rem] font-semibold text-faint">
        <span>{series[0]?.label}</span>
        <span>{series[Math.floor(series.length / 2)]?.label}</span>
        <span>{series[series.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function AdminAnalyticsView({ data }: { data: AdminAnalyticsData }) {
  const [tab, setTab] = useState<TabId>("engagement");
  const { affiliate, eventSlices, activitySeries, searchSeries } = data;

  const totalEvents = eventSlices.reduce((a, s) => a + s.count, 0);
  const peakEvents = Math.max(1, ...activitySeries.map((p) => p.value));
  const searchTotal30 = searchSeries.reduce((a, p) => a + p.value, 0);

  return (
    <div className="space-y-4">
      {/* Tabs */}
      <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1" role="tablist" aria-label="Analytics sections">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition",
                active
                  ? "border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-accent/12 text-accent-text"
                  : "border-line bg-panel-2 text-muted hover:border-[var(--line-strong)] hover:text-ink"
              )}
            >
              <Icon size={14} aria-hidden /> {t.label}
            </button>
          );
        })}
      </div>

      {/* ── Engagement ─────────────────────────────────────────── */}
      {tab === "engagement" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card-flat p-4">
              <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Events · 30 days</p>
              <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{totalEvents}</p>
              <p className="mt-1 text-[0.72rem] text-faint">Peak day {peakEvents} events</p>
            </div>
            <div className="card-flat p-4">
              <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Searches · 30 days</p>
              <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{data.totalSearches}</p>
              <p className="mt-1 text-[0.72rem] text-faint">Saved search history entries</p>
            </div>
            <div className="card-flat p-4">
              <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Outbound clicks · 30d</p>
              <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{affiliate.clicks}</p>
              <p className="mt-1 text-[0.72rem] text-faint">{affiliate.conversionRate}% conversion rate</p>
            </div>
            <div className="card-flat p-4">
              <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Attributed value · 30d</p>
              <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{formatPrice(affiliate.conversionValue)}</p>
              <p className="mt-1 text-[0.72rem] text-faint">{pluralize(affiliate.conversions, "conversion")} reported</p>
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
            <section className="card p-5">
              <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
                <TrendingUp size={16} className="text-accent-text" aria-hidden /> Events per day · last 30 days
              </h2>
              <p className="mt-0.5 text-xs text-muted">Analytics events recorded by the app (searches, views, clicks, wishlist adds, prompts).</p>
              <div className="mt-4">
                <DayChart series={activitySeries} label="Events per day" />
              </div>
            </section>

            <section className="card p-5">
              <h2 className="font-display text-base font-bold tracking-tight text-ink">Event mix · last 30 days</h2>
              <p className="mt-0.5 text-xs text-muted">Share of each event type.</p>
              {eventSlices.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-muted">No events recorded in the last 30 days.</p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {eventSlices.map((s, i) => {
                    const pct = totalEvents > 0 ? Math.round((s.count / totalEvents) * 1000) / 10 : 0;
                    return (
                      <li key={s.type}>
                        <div className="flex items-center justify-between gap-2 text-xs font-bold">
                          <span className="inline-flex items-center gap-2 text-muted">
                            <span className={cn("h-2.5 w-2.5 rounded-full", EVENT_COLORS[i % EVENT_COLORS.length])} aria-hidden />
                            {EVENT_LABELS[s.type] ?? s.type}
                          </span>
                          <span className="text-ink">
                            {s.count} <span className="font-semibold text-faint">· {pct}%</span>
                          </span>
                        </div>
                        <div className="progress-track mt-1.5">
                          <div className="progress-fill" style={{ width: `${Math.max(2, pct)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ── Searches ───────────────────────────────────────────── */}
      {tab === "searches" && (
        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
              <Search size={16} className="text-accent-text" aria-hidden /> Search volume · last 30 days
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {pluralize(searchTotal30, "saved search")} in the last 30 days. Searches are only saved when the user has “Save my search history” turned on.
            </p>
            <div className="mt-4">
              <DayChart series={searchSeries} colorClass="bg-[var(--info)]/75" label="Searches per day" />
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="font-display text-base font-bold tracking-tight text-ink">Top searches · 30 days</h2>
              <p className="mt-0.5 text-xs text-muted">Most frequent queries. Results count is recorded at search time.</p>
              {data.topSearches.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-muted">No saved searches yet.</p>
              ) : (
                <div className="table-wrap mt-3 !rounded-xl">
                  <table className="table-clean min-w-[320px]">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Query</th>
                        <th scope="col" className="text-right">Searches</th>
                        <th scope="col" className="text-right">Zero-result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topSearches.map((s, i) => (
                        <tr key={s.query}>
                          <td className="text-faint">{i + 1}</td>
                          <td>
                            <Link href={`/discover?q=${encodeURIComponent(s.query)}`} className="link font-semibold">
                              {s.query}
                            </Link>
                          </td>
                          <td className="text-right font-bold text-ink">{s.count}</td>
                          <td className={cn("text-right", s.zeroResults > 0 ? "font-semibold text-[var(--warn-ink)]" : "text-faint")}>{s.zeroResults}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card p-5">
              <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
                <XCircle size={16} className="text-[var(--warning)]" aria-hidden /> Zero-result searches
              </h2>
              <p className="mt-0.5 text-xs text-muted">Queries that returned nothing — useful candidates for catalog expansion.</p>
              {data.zeroSearchQueries.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-muted">No zero-result searches in the last 30 days.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {data.zeroSearchQueries.map((s) => (
                    <li key={s.query} className="flex items-center justify-between gap-3 rounded-xl border border-[color-mix(in_srgb,var(--warning)_28%,var(--line))] bg-[color-mix(in_srgb,var(--warning)_6%,transparent)] px-3 py-2.5 text-sm">
                      <span className="min-w-0 truncate font-semibold text-ink">“{s.query}”</span>
                      <span className="shrink-0 text-xs font-semibold text-muted">
                        {s.zeroResults} zero-result / {s.count} total
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 flex items-start gap-2 text-[0.72rem] leading-relaxed text-faint">
                <Sparkles size={13} className="mt-0.5 shrink-0" aria-hidden /> Seeded demo searches are included in these totals so the report is populated
                on first run.
              </p>
            </section>
          </div>
        </div>
      )}

      {/* ── Products ───────────────────────────────────────────── */}
      {tab === "products" && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
            <Eye size={16} className="text-accent-text" aria-hidden /> Most engaged products · last 30 days
          </h2>
          <p className="mt-0.5 text-xs text-muted">Combined product views, outbound deal clicks and wishlist adds.</p>
          {data.topProducts.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-line px-3 py-8 text-center text-sm text-muted">No product engagement recorded yet.</p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {data.topProducts.map((p, i) => {
                const max = Math.max(1, ...data.topProducts.map((x) => x.events));
                return (
                  <li key={p.slug} className="flex items-center gap-3 rounded-2xl border border-line bg-panel-2/60 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-panel-3 font-display text-xs font-bold text-muted">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                        <p className="min-w-0 truncate text-sm font-bold text-ink">
                          {p.brand && <span className="text-accent-text">{p.brand} · </span>}
                          {p.name}
                        </p>
                        <span className="shrink-0 text-xs font-bold text-ink">{pluralize(p.events, "event")}</span>
                      </div>
                      <div className="progress-track mt-1.5">
                        <div className="progress-fill" style={{ width: `${Math.max(4, (p.events / max) * 100)}%` }} />
                      </div>
                    </div>
                    {p.slug && (
                      <Link
                        href={`/products/${p.slug}`}
                        className="btn btn-ghost btn-icon btn-sm shrink-0"
                        aria-label={`Open ${p.name}`}
                        title="Open product page"
                      >
                        <ExternalLink size={14} />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* ── Affiliate ──────────────────────────────────────────── */}
      {tab === "affiliate" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="card-flat p-4">
              <p className="flex items-center gap-1.5 text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">
                <MousePointerClick size={12} aria-hidden /> Clicks · 30 days
              </p>
              <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{affiliate.clicks}</p>
              <p className="mt-1 text-[0.72rem] text-faint">Outbound offer clicks logged via /go</p>
            </div>
            <div className="card-flat p-4">
              <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Conversions</p>
              <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{affiliate.conversions}</p>
              <p className="mt-1 text-[0.72rem] text-faint">Reported via /api/affiliate/conversion</p>
            </div>
            <div className="card-flat p-4">
              <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">Conversion rate</p>
              <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{affiliate.conversionRate}%</p>
              <p className="mt-1 text-[0.72rem] text-faint">Converted clicks ÷ total clicks</p>
            </div>
            <div className="card-flat p-4">
              <p className="flex items-center gap-1.5 text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">
                <DollarSign size={12} aria-hidden /> Attributed value
              </p>
              <p className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">{formatPrice(affiliate.conversionValue)}</p>
              <p className="mt-1 text-[0.72rem] text-faint">Commission value reported by network</p>
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
            <section className="card p-5">
              <h2 className="font-display text-base font-bold tracking-tight text-ink">By retailer · last 30 days</h2>
              <p className="mt-0.5 text-xs text-muted">Clicks and conversions per retailer.</p>
              {affiliate.byRetailer.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-muted">No outbound clicks in the last 30 days.</p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {affiliate.byRetailer.map((r) => {
                    const max = Math.max(1, ...affiliate.byRetailer.map((x) => x.clicks));
                    return (
                      <li key={r.slug}>
                        <div className="flex items-center justify-between gap-2 text-xs font-bold">
                          <span className="inline-flex items-center gap-2 text-ink">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color || "#64748b" }} aria-hidden />
                            {r.name}
                          </span>
                          <span className="text-muted">
                            {r.clicks} clicks · {r.conversions} conv
                            {r.value > 0 && <> · {formatPrice(r.value)}</>}
                          </span>
                        </div>
                        <div className="progress-track mt-1.5">
                          <div className="progress-fill" style={{ width: `${Math.max(3, (r.clicks / max) * 100)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-4 rounded-xl border border-dashed border-line bg-panel-2/60 px-3 py-2.5 text-[0.72rem] leading-relaxed text-faint">
                Conversions are accepted by <code>POST /api/affiliate/conversion</code> (requires <code>subId</code>, optional <code>valueCents</code> and a
                configured <code>AFFILIATE_CONVERSION_SECRET</code> header). Seeded clicks and conversions are demo data.
              </p>
            </section>

            <section className="card overflow-hidden">
              <div className="border-b border-line px-4 py-4 sm:px-5">
                <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
                  <Heart size={16} className="text-faint" aria-hidden /> Recent outbound clicks
                </h2>
                <p className="mt-0.5 text-xs text-muted">Newest first · last 30 days.</p>
              </div>
              {affiliate.recentClicks.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-muted">No clicks recorded yet. Try clicking “View offer” on any product page.</p>
              ) : (
                <div className="table-wrap !rounded-none !border-0">
                  <table className="table-clean min-w-[560px]">
                    <thead>
                      <tr>
                        <th scope="col">When</th>
                        <th scope="col">Product</th>
                        <th scope="col">Retailer</th>
                        <th scope="col" className="text-right">Price</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {affiliate.recentClicks.map((c) => (
                        <tr key={c.id}>
                          <td className="whitespace-nowrap text-xs text-muted">{formatDateTime(c.createdAt)}</td>
                          <td>
                            <Link href={`/products/${c.productSlug}`} className="link inline-flex max-w-[220px] items-center gap-1 truncate font-semibold">
                              <span className="truncate">{c.productName}</span>
                              <ArrowUpRight size={12} className="shrink-0" aria-hidden />
                            </Link>
                            {c.isDemo && (
                              <span className="badge badge-demo ml-1.5">
                                <FlaskConical size={9} aria-hidden /> Demo
                              </span>
                            )}
                            <span className="block font-mono text-[0.64rem] text-faint">subId: {c.subId}</span>
                          </td>
                          <td className="text-xs font-semibold text-ink">{c.retailer}</td>
                          <td className="whitespace-nowrap text-right font-semibold text-ink">{formatPrice(c.price)}</td>
                          <td>
                            {c.converted ? (
                              <span className="badge badge-success">Converted{c.conversionValue ? ` · ${formatPrice(c.conversionValue)}` : ""}</span>
                            ) : (
                              <span className="badge badge-soft">Clicked</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      <p className="flex items-start gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-xs leading-relaxed text-faint">
        <Sparkles size={14} className="mt-0.5 shrink-0" aria-hidden /> Analytics cover recorded events only — nothing is estimated or extrapolated. Seeded
        demo activity is mixed in so the dashboard is useful on a fresh install.
      </p>
    </div>
  );
}
