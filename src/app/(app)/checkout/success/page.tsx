import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Info } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getBillingConfig } from "@/lib/billing";
import { CheckoutSuccessView } from "@/components/checkout/checkout-success-view";

export const metadata: Metadata = {
  title: "Checkout complete",
  description: "Confirming your DEAL HUNT PLUS subscription.",
};

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  const sp = await searchParams;
  const sessionId = typeof sp.session_id === "string" ? sp.session_id.slice(0, 200) : "";
  const next = sessionId ? `/checkout/success?session_id=${encodeURIComponent(sessionId)}` : "/checkout/success";
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);

  const billing = getBillingConfig();

  if (!sessionId) {
    return (
      <div className="mx-auto max-w-xl">
        <div className="card p-6 text-center sm:p-8">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-3 text-muted">
            <Info size={22} aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink">No checkout session found</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            This page confirms a Stripe checkout after payment. If you completed a payment, your plan also updates automatically via webhook — check
            the Subscription page for your current plan.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/subscription" className="btn btn-primary">
              View subscription
            </Link>
            <Link href="/" className="btn btn-secondary">
              Back to home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (billing.mode !== "stripe") {
    return (
      <div className="mx-auto max-w-xl">
        <div className="card p-6 text-center sm:p-8">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-[var(--success)]">
            <CheckCircle2 size={24} aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink">Stripe isn&apos;t configured here</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            Stripe billing isn&apos;t configured on this deployment, so there is no checkout session to verify. Check the Subscription page to see your
            current plan.
          </p>
          <Link href="/subscription" className="btn btn-primary mt-5">
            Go to Subscription
          </Link>
        </div>
      </div>
    );
  }

  return <CheckoutSuccessView sessionId={sessionId} />;
}
