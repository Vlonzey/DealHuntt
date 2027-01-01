import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Boxes,
  Crown,
  DollarSign,
  Heart,
  MousePointerClick,
  ReceiptText,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { getAdminOverview } from "@/lib/admin";
import { formatDateTime, formatPrice, pluralize, timeAgo } from "@/lib/format";
import { cn } from "@/lib/format";

export const dynamic = "force-dynamic";

function MiniBars({ series, accentClass = "bg-accent/70" }: { series: { label: string; value: number }[]; accentClass?: string }) {
  const max = Math.max(1, ...series.map((s) => s.value));
  return (
    <div className="flex h-28 items-end gap-1.5" role="img" aria-label={`Bar chart with ${series.length} days of data, peak ${max}`}>
      {series.map((p, i) => (
        <div key={i} className="group relative flex h-full flex-1 flex-col justify-end" title={`${p.label}: ${p.value}`}>
          <div
            className={cn("w-full rounded-t-md transition group-hover:opacity-100", accentClass, p.value === 0 && "opacity-30")}
            style={{ height: `${Math.max(3, (p.value / max) * 100)}%` }}
          />
          {(i === 0 || i === series.length - 1 || i === Math.floor(series.length / 2)) && (
            <span className="mt-1 block truncate text-center text-[0.6rem] font-semibold text-faint">{p.label}</span>
          )}
        </div>
      ))}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  href,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  icon: typeof Users;
  href?: string;
  tone?: "default" | "warning" | "accent" | "plus";
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.13em] text-faint">{label}</p>
        <span
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-xl",
            tone === "warning"
              ? "bg-[color-mix(in_srgb,var(--warning)_15%,transparent)] text-[var(--warning)]"
              : tone === "accent"
                ? "bg-accent/12 text-accent-text"
                : tone === "plus"
                  ? "bg-[var(--plus-grad)] text-[#251600]"
                  : "bg-panel-3 text-muted"
          )}
        >
          <Icon size={15} aria-hidden />
        </span>
      </div>
      <p className="mt-2 font-display text-2xl font-bold tracking-tight text-ink sm:text-[1.7rem]">{value}</p>
      {hint && <p className="mt-1 text-[0.72rem] leading-relaxed text-faint">{hint}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="card-flat card-hover block p-4">
      {body}
    </Link>
  ) : (
    <div className="card-flat p-4">{body}</div>
  );
}

export default async function AdminOverviewPage() {
  const data = await getAdminOverview();
  const { metrics, funnel, activitySeries, signupSeries, recentPayments, auditLogs } = data;
  const sandboxPayments = recentPayments.some((p) => p.provider === "sandbox") || metrics.revenueAllCents > 0;
  const funnelSteps = [
    { label: "Searches (30d)", value: funnel.searches, icon: Search },
    { label: "Product views (30d)", value: funnel.productViews, icon: Boxes },
    { label: "Deal clicks (30d)", value: funnel.dealClicks, icon: MousePointerClick },
    { label: "Wishlist adds (30d)", value: funnel.wishlistAdds, icon: Heart },
  ];
  const funnelMax = Math.max(1, ...funnelSteps.map((s) => s.value));
  const activity30 = activitySeries;
  const peakActivity = Math.max(1, ...activity30.map((p) => p.value));

  return (
    <div className="space-y-5">
      {/* Headline metrics */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Users"
          value={String(metrics.totalUsers)}
          hint={`${metrics.plusActive} on Plus · ${metrics.freeUsers} on Free`}
          icon={Users}
          href="/admin/users"
        />
        <StatCard
          label="Active Plus"
          value={String(metrics.plusActive)}
          hint={`Est. MRR ${formatPrice(metrics.mrrCents)} at $15/mo per active Plus`}
          icon={Crown}
          tone="plus"
          href="/admin/users"
        />
        <StatCard
          label="Revenue · last 30 days"
          value={formatPrice(metrics.revenue30Cents)}
          hint={`${formatPrice(metrics.revenueAllCents)} all time · ${sandboxPayments ? "includes sandbox test events (no real charges)" : "Stripe payment events"}`}
          icon={DollarSign}
          tone="accent"
        />
        <StatCard
          label="Unresolved errors"
          value={String(metrics.errorsUnresolved)}
          hint={metrics.errorsUnresolved > 0 ? "Review the error log" : "Nothing needs attention"}
          icon={AlertTriangle}
          tone={metrics.errorsUnresolved > 0 ? "warning" : "default"}
          href="/admin/errors"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active products" value={String(metrics.products)} hint={`${pluralize(metrics.offers, "offer")} across retailers`} icon={Boxes} href="/admin/catalog" />
        <StatCard label="Wishlist saves" value={String(metrics.wishlistItems)} hint="All users" icon={Heart} />
        <StatCard label="Price alerts" value={String(metrics.alerts)} hint="Active and paused" icon={Bell} />
        <StatCard
          label="Affiliate clicks · 30d"
          value={String(metrics.clicks30)}
          hint={`${metrics.conversionRate}% conversion · ${metrics.conversionsAll} conversions all time`}
          icon={MousePointerClick}
          href="/admin/analytics"
        />
      </div>

      {sandboxPayments && (
        <p className="flex items-start gap-2 rounded-2xl border border-dashed border-[var(--warn-line)] bg-[var(--warn-bg)] px-4 py-3 text-xs leading-relaxed text-[var(--warn-ink)]">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
          Revenue figures include <strong>sandbox test-mode subscription events</strong> recorded when Plus is activated without Stripe. They are
          not real payments. Once Stripe keys are configured, sandbox billing is disabled and only Stripe payment events count.
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        {/* Activity chart */}
        <section className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
                <Activity size={16} className="text-accent-text" aria-hidden /> Activity · last 14 days
              </h2>
              <p className="mt-0.5 text-xs text-muted">Analytics events recorded per day across the app.</p>
            </div>
            <span className="badge badge-soft">{pluralize(activitySeries.reduce((a, p) => a + p.value, 0), "event")}</span>
          </div>
          <div className="mt-4">
            <MiniBars series={activitySeries} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-[0.64rem] font-extrabold uppercase tracking-[0.12em] text-faint">Peak day</p>
              <p className="mt-0.5 font-display text-lg font-bold text-ink">{peakActivity}</p>
            </div>
            <div>
              <p className="text-[0.64rem] font-extrabold uppercase tracking-[0.12em] text-faint">New users · 14d</p>
              <p className="mt-0.5 font-display text-lg font-bold text-ink">{signupSeries.reduce((a, p) => a + p.value, 0)}</p>
            </div>
            <div>
              <p className="text-[0.64rem] font-extrabold uppercase tracking-[0.12em] text-faint">Conversions</p>
              <p className="mt-0.5 font-display text-lg font-bold text-ink">{metrics.conversionsAll}</p>
            </div>
          </div>
        </section>

        {/* Funnel */}
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
            <TrendingUp size={16} className="text-accent-text" aria-hidden /> Engagement funnel · last 30 days
          </h2>
          <p className="mt-0.5 text-xs text-muted">Recorded product interactions, newest first for the most recent search window.</p>
          <ul className="mt-4 space-y-3.5">
            {funnelSteps.map((s) => {
              const Icon = s.icon;
              return (
                <li key={s.label}>
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <Icon size={13} className="text-faint" aria-hidden /> {s.label}
                    </span>
                    <span className="text-ink">{s.value}</span>
                  </div>
                  <div className="progress-track mt-1.5">
                    <div className="progress-fill" style={{ width: `${Math.max(2, (s.value / funnelMax) * 100)}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 rounded-xl border border-dashed border-line bg-panel-2/60 px-3 py-2 text-[0.72rem] leading-relaxed text-faint">
            Counts include seeded demo activity plus events recorded while you use the app. Click tracking covers outbound offer clicks.
          </p>
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        {/* Recent payments */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4 sm:px-5">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
                <ReceiptText size={16} className="text-faint" aria-hidden /> Recent payment events
              </h2>
              <p className="mt-0.5 text-xs text-muted">Latest subscription and invoice events, newest first.</p>
            </div>
            <Link href="/admin/analytics" className="link text-xs">
              Affiliate report <ArrowRight size={12} className="inline" aria-hidden />
            </Link>
          </div>
          {recentPayments.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">No payment events recorded yet.</p>
          ) : (
            <div className="table-wrap !rounded-none !border-0">
              <table className="table-clean min-w-[640px]">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">User</th>
                    <th scope="col">Event</th>
                    <th scope="col">Source</th>
                    <th scope="col" className="text-right">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recentPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap text-muted">{formatDateTime(p.receivedAt)}</td>
                      <td className="text-ink">{p.userEmail ?? "—"}</td>
                      <td className="font-semibold text-ink">{p.type}</td>
                      <td>
                        {p.provider === "sandbox" ? (
                          <span className="badge badge-demo">Sandbox · test</span>
                        ) : (
                          <span className="badge badge-soft">Stripe</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-right font-semibold text-ink">
                        {p.amount != null ? formatPrice(p.amount) : "—"}
                        {p.provider === "sandbox" && p.amount != null && (
                          <span className="block text-[0.66rem] font-normal text-faint">no real charge</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Audit log */}
        <section className="card p-5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
            <ShieldCheck size={16} className="text-faint" aria-hidden /> Recent admin activity
          </h2>
          <p className="mt-0.5 text-xs text-muted">The last eight actions taken in the admin console.</p>
          {auditLogs.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-muted">No admin actions recorded yet.</p>
          ) : (
            <ol className="mt-3 space-y-3">
              {auditLogs.map((l) => (
                <li key={l.id} className="flex gap-3 text-xs">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-ink">
                      {l.action} <span className="font-medium text-muted">· {l.actorName}</span>
                    </p>
                    <p className="mt-0.5 truncate text-faint">
                      {l.targetType ?? "system"}
                      {l.targetId ? ` · ${l.targetId}` : ""} · {timeAgo(l.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
            <Link href="/admin/integrations" className="btn btn-secondary btn-sm">
              Integrations
            </Link>
            <Link href="/admin/catalog" className="btn btn-secondary btn-sm">
              Catalog
            </Link>
          </div>
          <p className="mt-3 text-[0.68rem] text-faint">Generated {timeAgo(data.generatedAt)}</p>
        </section>
      </div>
    </div>
  );
}
