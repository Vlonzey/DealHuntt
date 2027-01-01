"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Crown, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";

type State =
  | { kind: "loading" }
  | { kind: "active"; message: string }
  | { kind: "pending"; message: string }
  | { kind: "error"; message: string };

export function CheckoutSuccessView({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempts, setAttempts] = useState(0);

  const sync = useCallback(async () => {
    setAttempts((n) => n + 1);
    setState({ kind: "loading" });
    try {
      const res = await apiFetch<{ ok: boolean; plan: string; status: string; message: string }>("/api/subscription/sync", {
        method: "POST",
        json: { sessionId },
      });
      router.refresh();
      if (res.plan === "PLUS") {
        setState({ kind: "active", message: res.message });
      } else {
        setState({ kind: "pending", message: res.message });
      }
    } catch (err) {
      setState({ kind: "error", message: errorMessage(err, "We couldn't verify that checkout session. If you were charged, your plan will update via webhook shortly.") });
    }
  }, [router, sessionId]);

  useEffect(() => {
    void sync();
  }, [sync]);

  return (
    <div className="mx-auto max-w-xl">
      <div className="plus-card-gradient card p-6 text-center sm:p-8">
        {state.kind === "loading" && (
          <>
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-panel-3 text-muted">
              <Loader2 size={26} className="animate-spin" aria-hidden />
            </span>
            <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink">Confirming your payment…</h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              We&apos;re verifying your checkout with Stripe and unlocking your Plus features. This usually takes a few seconds.
            </p>
          </>
        )}

        {state.kind === "active" && (
          <>
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--plus-grad)] text-[#251600]">
              <Crown size={26} aria-hidden />
            </span>
            <span className="badge badge-success mt-4">
              <CheckCircle2 size={11} aria-hidden /> Payment confirmed
            </span>
            <h1 className="display-lg mt-3 text-3xl text-ink sm:text-4xl">Welcome to DEAL HUNT PLUS</h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              {state.message} Your subscription is linked to your account and you can manage or cancel it anytime from the Subscription page.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link href="/subscription" className="btn btn-primary">
                View your plan
              </Link>
              <Link href="/discover" className="btn btn-secondary">
                Start hunting
              </Link>
            </div>
          </>
        )}

        {state.kind === "pending" && (
          <>
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--warning)_16%,transparent)] text-[var(--warning)]">
              <ShieldCheck size={26} aria-hidden />
            </span>
            <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink">Payment processing</h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              {state.message} Stripe sometimes takes a moment to confirm subscriptions. You can check again, or your plan will update
              automatically as soon as the webhook arrives.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => void sync()} className="btn btn-primary">
                <RefreshCw size={15} aria-hidden /> Check again
              </button>
              <Link href="/subscription" className="btn btn-secondary">
                Go to Subscription
              </Link>
            </div>
          </>
        )}

        {state.kind === "error" && (
          <>
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] text-[var(--danger)]">
              <AlertTriangle size={26} aria-hidden />
            </span>
            <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink">We couldn&apos;t confirm it yet</h1>
            <p role="alert" className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              {state.message}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => void sync()} disabled={attempts > 8} className="btn btn-primary">
                {renderRetryIcon()}
                Try again
              </button>
              <Link href="/subscription" className="btn btn-secondary">
                Go to Subscription
              </Link>
            </div>
            <p className="mt-4 text-xs leading-relaxed text-faint">
              If you were charged and Plus isn&apos;t showing, your plan will be upgraded automatically by the Stripe webhook. Your payment
              confirmation email from Stripe is your receipt.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function renderRetryIcon() {
  return <RefreshCw size={15} aria-hidden />;
}
