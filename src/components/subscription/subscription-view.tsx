"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  Info,
  Minus,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { ACCENTS, LIMITS } from "@/lib/constants";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDate, formatDateTime, formatPrice } from "@/lib/format";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/bits";
import { useToast } from "@/components/providers/toast";

interface PlanInfo {
  effectivePlan: "FREE" | "PLUS";
  isPlus: boolean;
  statusLabel: string;
  status: string;
  provider: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  lastVerifiedAt: string | null;
  hasBillingProfile: boolean;
}

interface BillingInfo {
  mode: "stripe" | "disabled";
  plusPriceCents: number;
  stripeConfigured: boolean;
  webhookConfigured: boolean;
}

interface PaymentRow {
  id: string;
  provider: string;
  type: string;
  status: string;
  amount: number | null;
  currency: string | null;
  receivedAt: string;
}

interface FeatureRow {
  label: string;
  free: string;
  plus: string;
  freeIncluded: boolean;
  plusIncluded: boolean;
  note?: string;
}

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  "invoice.paid": "Invoice paid",
  "customer.subscription.updated": "Subscription updated",
  "customer.subscription.deleted": "Subscription ended",
};

const FAQS = [
  {
    q: "What happens when I cancel?",
    a: "Your Plus plan stays active until the end of the period you already paid for. You can resume it anytime before then. After that, your account returns to the Free plan.",
  },
  {
    q: "What happens to my saved data if I go back to Free?",
    a: "Nothing is deleted. Your saved items, collections, price alerts, notifications and saved prompts stay in your account. Free limits then apply to new saves and edits: for example, you keep existing wishlist items even above 8, but can't add more until you're under the limit. Notes on saved items can be viewed but not edited, any-drop alerts stop being applied, and Plus personalization and premium accents are turned off.",
  },
  {
    q: "Does DEAL HUNT store my card details?",
    a: "No. Payment details are entered on Stripe's hosted checkout and managed in Stripe's billing portal. DEAL HUNT only stores subscription status and identifiers — never card numbers.",
  },
  {
    q: "What if online upgrades are unavailable?",
    a: "If billing isn't configured on this deployment, Plus upgrades are unavailable and the Free plan keeps working. Nothing is charged and no test subscriptions are created.",
  },
  {
    q: "Are all Plus benefits really available?",
    a: "Yes. Every benefit compared above is implemented and enforced on the server in this app. If an optional AI key isn't configured, Deal Prompt uses the built-in parser on every plan; AI interpretation is only added when an OpenAI-compatible key is set.",
  },
];

export function SubscriptionView({
  plan,
  billing,
  payments,
  checkoutCanceled,
}: {
  plan: PlanInfo;
  billing: BillingInfo;
  payments: PaymentRow[];
  checkoutCanceled: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelInfo, setCancelInfo] = useState<string | null>(null);

  const isPlus = plan.isPlus;
  const price = formatPrice(billing.plusPriceCents);
  const periodEnd = plan.currentPeriodEnd ? formatDate(plan.currentPeriodEnd, { month: "long", day: "numeric", year: "numeric" }) : null;
  const freeAccents = ACCENTS.filter((a) => !a.plusOnly).map((a) => a.label).join(", ");

  const features: FeatureRow[] = [
    {
      label: "Wishlist saves",
      free: `Up to ${LIMITS.FREE.wishlist}`,
      plus: "Unlimited",
      freeIncluded: true,
      plusIncluded: true,
    },
    {
      label: "Collections",
      free: `${LIMITS.FREE.collections} collection`,
      plus: `Up to ${LIMITS.PLUS.collections}`,
      freeIncluded: true,
      plusIncluded: true,
    },
    {
      label: "Price alerts (Price Tracker)",
      free: `Up to ${LIMITS.FREE.tracker}`,
      plus: `Up to ${LIMITS.PLUS.tracker}`,
      freeIncluded: true,
      plusIncluded: true,
    },
    {
      label: "Price history",
      free: `${LIMITS.FREE.historyDays} days`,
      plus: `Up to 12 months (${LIMITS.PLUS.historyDays} days)`,
      freeIncluded: true,
      plusIncluded: true,
    },
    {
      label: "Deal Prompt per conversation",
      free: `${LIMITS.FREE.dealPromptMessages} prompts`,
      plus: `${LIMITS.PLUS.dealPromptMessages} prompts`,
      freeIncluded: true,
      plusIncluded: true,
    },
    {
      label: "Deal Prompt AI interpretation",
      free: "Built-in parser",
      plus: "AI when configured, parser fallback",
      freeIncluded: true,
      plusIncluded: true,
      note: "No AI key is required: the built-in parser works on every plan.",
    },
    {
      label: "Saved prompts & saved searches",
      free: "Not included",
      plus: `Up to ${LIMITS.PLUS.savedPrompts}`,
      freeIncluded: false,
      plusIncluded: true,
    },
    {
      label: "Private notes on saved items",
      free: "Not included",
      plus: "Included",
      freeIncluded: false,
      plusIncluded: true,
    },
    {
      label: "Any-drop alerts on tracked items",
      free: "Not included",
      plus: "Included",
      freeIncluded: false,
      plusIncluded: true,
    },
    {
      label: "Wishlist price-drop notifications",
      free: "Not included",
      plus: "Included",
      freeIncluded: false,
      plusIncluded: true,
    },
    {
      label: "Personalized recommendations",
      free: "Not included",
      plus: "Included",
      freeIncluded: false,
      plusIncluded: true,
      note: "Based on your preferences, saved items and recent views.",
    },
    {
      label: "Accent colors",
      free: `2 (${freeAccents})`,
      plus: `All ${ACCENTS.length} accents`,
      freeIncluded: true,
      plusIncluded: true,
    },
    {
      label: "Cancel anytime",
      free: "—",
      plus: "Included",
      freeIncluded: false,
      plusIncluded: true,
    },
  ];

  async function startUpgrade() {
    setBusy("upgrade");
    try {
      const res = await apiFetch<{ url: string; mode: string }>("/api/subscription/checkout", { method: "POST", json: {} });
      if (res.url.startsWith("/")) {
        router.push(res.url);
      } else {
        window.location.assign(res.url);
      }
    } catch (err) {
      toast(errorMessage(err, "Couldn't start checkout right now. Please try again."), "error");
      if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "ALREADY_PLUS") {
        router.refresh();
      }
      setBusy(null);
    }
  }

  async function cancelPlan() {
    setBusy("cancel");
    try {
      const res = await apiFetch<{ message: string }>("/api/subscription/cancel", { method: "POST", json: {} });
      setCancelOpen(false);
      toast(res.message, "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't cancel your subscription right now."), "error");
    } finally {
      setBusy(null);
    }
  }

  async function resumePlan() {
    setBusy("resume");
    try {
      const res = await apiFetch<{ message: string }>("/api/subscription/resume", { method: "POST", json: {} });
      toast(res.message, "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't resume your subscription right now."), "error");
    } finally {
      setBusy(null);
    }
  }

  async function openPortal() {
    setBusy("portal");
    try {
      const res = await apiFetch<{ url: string }>("/api/subscription/portal", { method: "POST", json: {} });
      window.location.assign(res.url);
    } catch (err) {
      toast(errorMessage(err, "Couldn't open the billing portal right now."), "error");
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <p className="eyebrow">
          <Crown size={13} aria-hidden /> Billing
        </p>
        <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Subscription</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Free stays genuinely useful. DEAL HUNT PLUS is {price}/month and removes limits, unlocks longer history and adds smarter alerts.
          Every benefit below is implemented in this app today.
        </p>
      </div>

      {checkoutCanceled && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-line bg-panel-2 px-4 py-3 text-sm text-muted" role="status">
          <Info size={16} className="mt-0.5 shrink-0 text-faint" aria-hidden />
          Checkout was canceled and no changes were made. You&apos;re still on the {isPlus ? "DEAL HUNT PLUS" : "Free"} plan.
        </div>
      )}

      {/* Current plan */}
      <section
        className={cn(
          "card relative overflow-hidden p-5 sm:p-6",
          isPlus && "border-[color-mix(in_srgb,var(--warning)_35%,var(--line))]"
        )}
      >
        {isPlus && <div className="plus-card-gradient pointer-events-none absolute inset-0 opacity-60" aria-hidden />}
        <div className="relative grid gap-5 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="eyebrow !mb-0">Current plan</span>
              {isPlus ? (
                <span className="badge badge-plus">
                  <Crown size={11} aria-hidden /> DEAL HUNT PLUS
                </span>
              ) : (
                <span className="badge badge-soft">Free</span>
              )}
              <span className={cn("badge", plan.cancelAtPeriodEnd ? "badge-warning" : isPlus ? "badge-success" : "badge-soft")}>{plan.statusLabel}</span>
            </div>
            <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {isPlus ? "DEAL HUNT PLUS" : "Free plan"}
            </h2>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
              {isPlus ? (
                plan.cancelAtPeriodEnd ? (
                  <>
                    Your Plus plan stays active until <strong className="text-ink">{periodEnd ?? "the end of the billing period"}</strong> and will
                    not renew. After that your account returns to Free.
                  </>
                ) : (
                  <>
                    {price}/month{periodEnd ? (
                      <>
                        {" "}
                        · renews on <strong className="text-ink">{periodEnd}</strong>
                      </>
                    ) : null}
                    . All Plus features are unlocked and limits are enforced at the Plus tier.
                  </>
                )
              ) : (
                <>
                  You have 8 wishlist saves, 1 collection, 3 price alerts, 30 days of price history and 3 Deal Prompt prompts per conversation —
                  free, with no trial timer.
                </>
              )}
            </p>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-faint">
              <span className="inline-flex items-center gap-1.5">
                {plan.provider === "stripe" ? <CreditCard size={13} aria-hidden /> : <Info size={13} aria-hidden />}
                {plan.provider === "stripe" ? "Billed through Stripe" : plan.provider === "admin" ? "Granted by an administrator" : "No paid billing on file"}
              </span>
              {plan.lastVerifiedAt && <span>Last verified {formatDateTime(plan.lastVerifiedAt)}</span>}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            {isPlus && plan.cancelAtPeriodEnd && (
              <button type="button" onClick={() => void resumePlan()} disabled={busy !== null} className="btn btn-primary w-full">
                {busy === "resume" ? <Spinner size={15} /> : <Check size={15} aria-hidden />} Resume Plus
              </button>
            )}
            {isPlus && !plan.cancelAtPeriodEnd && (
              <button type="button" onClick={() => setCancelOpen(true)} disabled={busy !== null} className="btn btn-secondary w-full">
                Cancel subscription
              </button>
            )}
            {isPlus && plan.provider === "stripe" && plan.hasBillingProfile && (
              <button type="button" onClick={() => void openPortal()} disabled={busy !== null} className="btn btn-secondary w-full">
                {busy === "portal" ? <Spinner size={15} /> : <CreditCard size={15} aria-hidden />} Manage billing in Stripe
              </button>
            )}
            {!isPlus && billing.mode !== "disabled" && (
              <button type="button" onClick={() => void startUpgrade()} disabled={busy !== null} className="btn btn-primary btn-lg w-full">
                {busy === "upgrade" ? <Spinner size={16} /> : <Crown size={16} aria-hidden />}
                Upgrade to Plus · {price}/mo
              </button>
            )}
            {!isPlus && billing.mode === "disabled" && (
              <div className="rounded-xl border border-dashed border-line bg-panel-2 px-3 py-3 text-center text-xs leading-relaxed text-muted">
                Online upgrades aren&apos;t available on this deployment right now. The Free plan keeps working with no limits changes.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Billing mode notice */}
      {billing.mode === "stripe" && (
        <section className="flex items-start gap-3 rounded-2xl border border-line bg-panel-2 p-4 text-sm leading-relaxed text-muted">
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
          <div>
            <p className="font-display text-base font-bold text-ink">Secure checkout via Stripe</p>
            <p className="mt-0.5">
              Upgrades open Stripe&apos;s hosted checkout and existing subscriptions are managed in Stripe&apos;s billing portal. DEAL HUNT never
              receives or stores raw card details, and plan changes are applied by signature-verified Stripe webhooks.
            </p>
            {!billing.webhookConfigured && (
              <p className="mt-2 rounded-xl border border-dashed border-[var(--warn-line)] bg-[var(--warn-bg)] px-3 py-2 text-xs text-[var(--warn-ink)]">
                Heads up: <code>STRIPE_WEBHOOK_SECRET</code> isn&apos;t set on this deployment, so renewals and cancellations made in Stripe
                won&apos;t sync automatically. Add it to enable webhooks.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Plan comparison */}
      <section aria-labelledby="compare-plans">
        <div className="mb-4">
          <h2 id="compare-plans" className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
            Compare plans
          </h2>
          <p className="mt-1 text-sm text-muted">Limits are enforced on the server for every account.</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Free card */}
          <div className="card flex flex-col p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-bold tracking-tight text-ink">Free</h3>
              {!isPlus && <span className="badge badge-accent">Your plan</span>}
            </div>
            <p className="mt-1 font-display text-3xl font-bold tracking-tight text-ink">
              $0 <span className="text-sm font-semibold text-faint">forever</span>
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">Everything you need to compare prices and track a few items.</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {features.filter((f) => f.freeIncluded).map((f) => (
                <li key={f.label} className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-faint" aria-hidden />
                  <span className="text-muted">
                    <span className="font-semibold text-ink">{f.label}:</span> {f.free}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Plus card */}
          <div className="plus-card-gradient card relative flex flex-col overflow-hidden border-[color-mix(in_srgb,var(--warning)_40%,var(--line))] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-ink">
                <Crown size={19} className="text-[var(--warning)]" aria-hidden /> DEAL HUNT PLUS
              </h3>
              {isPlus && <span className="badge badge-plus">Your plan</span>}
            </div>
            <p className="mt-1 font-display text-3xl font-bold tracking-tight text-ink">
              {price} <span className="text-sm font-semibold text-faint">/ month</span>
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">For serious deal hunters. Cancel anytime — Plus stays on until the period ends.</p>
            <ul className="mt-4 grid gap-2.5 text-sm sm:grid-cols-2">
              {features.filter((f) => f.plusIncluded).map((f) => (
                <li key={f.label} className="flex items-start gap-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
                  <span className="text-muted">
                    <span className="font-semibold text-ink">{f.label}:</span> {f.plus}
                  </span>
                </li>
              ))}
            </ul>
            {!isPlus && (
              <div className="mt-5">
                {billing.mode !== "disabled" ? (
                  <button type="button" onClick={() => void startUpgrade()} disabled={busy !== null} className="btn btn-primary btn-lg w-full">
                    {busy === "upgrade" ? <Spinner size={16} /> : <Crown size={16} aria-hidden />}
                    Upgrade to Plus · {price}/mo
                    <ArrowRight size={16} aria-hidden />
                  </button>
                ) : (
                  <button type="button" disabled className="btn btn-secondary btn-lg w-full">
                    Billing not configured
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Detailed table */}
        <div className="table-wrap card mt-4 hidden sm:block">
          <table className="table-clean min-w-[560px]">
            <caption className="sr-only">Feature comparison between Free and DEAL HUNT PLUS</caption>
            <thead>
              <tr>
                <th scope="col">Feature</th>
                <th scope="col">Free</th>
                <th scope="col" className="text-[var(--warning)]">
                  DEAL HUNT PLUS
                </th>
              </tr>
            </thead>
            <tbody>
              {features.map((f) => (
                <tr key={f.label}>
                  <th scope="row" className="font-semibold normal-case tracking-normal text-ink">
                    {f.label}
                    {f.note && <span className="mt-0.5 block text-[0.72rem] font-normal text-faint">{f.note}</span>}
                  </th>
                  <td className="text-muted">
                    {f.freeIncluded ? (
                      f.free
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-faint">
                        <Minus size={14} aria-hidden /> {f.free}
                      </span>
                    )}
                  </td>
                  <td className="font-semibold text-ink">
                    {f.plusIncluded ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Check size={14} className="text-[var(--warning)]" aria-hidden /> {f.plus}
                      </span>
                    ) : (
                      f.plus
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-[0.72rem] leading-relaxed text-faint">
          Unlimited wishlist saves are capped at 100,000 items to prevent abuse. Price history range options appear automatically as enough price
          points are recorded for a product option, and price history only comes from verified retailer prices.
        </p>
      </section>

      {/* FAQ */}
      <section className="card p-5 sm:p-6">
        <h2 className="font-display text-xl font-bold tracking-tight text-ink">Billing questions</h2>
        <div className="mt-3 divide-y divide-[var(--line)]">
          {FAQS.map((f) => (
            <details key={f.q} className="group py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-ink">
                {f.q}
                <span className="text-faint transition group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Billing history */}
      <section id="billing-history" aria-labelledby="billing-history-heading" className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4 sm:px-5">
          <div>
            <h2 id="billing-history-heading" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
              <ReceiptText size={17} className="text-faint" aria-hidden /> Billing activity
            </h2>
            <p className="mt-0.5 text-xs text-muted">Payment and subscription events recorded for your account.</p>
          </div>
        </div>
        {payments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">No billing activity yet. Your subscription events will appear here.</p>
        ) : (
          <div className="table-wrap">
            <table className="table-clean min-w-[620px]">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Event</th>
                  <th scope="col">Source</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => {
                  return (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap text-muted">{formatDateTime(p.receivedAt)}</td>
                      <td className="font-semibold text-ink">{PAYMENT_TYPE_LABELS[p.type] ?? p.type}</td>
                      <td>
                        <span className="badge badge-soft">{p.provider === "stripe" ? "Stripe" : p.provider === "admin" ? "Admin grant" : "Account"}</span>
                      </td>
                      <td>
                        <span className={cn("badge", p.status === "PROCESSED" ? "badge-success" : p.status === "FAILED" ? "badge-danger" : "badge-soft")}>
                          {p.status.toLowerCase()}
                        </span>
                      </td>
                      <td className="text-right font-semibold text-ink">
                        {p.amount != null ? formatPrice(p.amount) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="card-flat flex items-start gap-3 border-dashed p-4 text-xs leading-relaxed text-muted">
        <Sparkles size={16} className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
        <p>
          Questions about billing or your account? Check the{" "}
          <Link href="/settings" className="link">
            Settings
          </Link>{" "}
          page for invoices, data export, sessions and account deletion, or the{" "}
          <Link href="/profile" className="link">
            Profile
          </Link>{" "}
          page for your saved prompts and plan summary.
        </p>
      </div>

      {/* Cancel confirmation modal */}
      <Modal
        open={cancelOpen}
        onClose={() => {
          if (busy !== "cancel") {
            setCancelOpen(false);
            setCancelInfo(null);
          }
        }}
        title="Cancel DEAL HUNT PLUS?"
        size="sm"
      >
        <div className="space-y-3 text-sm leading-relaxed text-muted">
          <p>
            {periodEnd ? (
              <>
                Your Plus plan will stay active until <strong className="text-ink">{periodEnd}</strong> and will not renew. After that your account
                returns to the Free plan.
              </>
            ) : (
              <>Your Plus plan will not renew and your account will return to the Free plan at the end of the current period.</>
            )}
          </p>
          <p>
            You keep all saved items, collections, alerts and prompts. Plus-only abilities such as notes, any-drop alerts and personalization stop
            applying once the plan ends.
          </p>
          {plan.provider === "stripe" && (
            <p className="rounded-xl border border-dashed border-line bg-panel-2 px-3 py-2 text-xs">
              Billing is handled by Stripe. Canceling here schedules cancellation at the end of the current period in Stripe as well.
            </p>
          )}
          {cancelInfo && <p className="text-xs font-semibold text-[var(--danger)]">{cancelInfo}</p>}
        </div>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setCancelOpen(false);
              setCancelInfo(null);
            }}
            disabled={busy === "cancel"}
            className="btn btn-ghost"
          >
            <X size={15} aria-hidden /> Keep Plus
          </button>
          <button
            type="button"
            onClick={() => {
              setCancelInfo(null);
              void cancelPlan();
            }}
            disabled={busy === "cancel"}
            className="btn btn-danger"
          >
            {busy === "cancel" ? <Spinner size={15} /> : <Crown size={15} aria-hidden />} Cancel renewal
          </button>
        </div>
      </Modal>
    </div>
  );
}
