import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getEntitlements, subscriptionStatusLabel } from "@/lib/entitlements";
import { getBillingConfig } from "@/lib/billing";
import { prisma } from "@/lib/prisma";
import { SubscriptionView } from "@/components/subscription/subscription-view";

export const metadata: Metadata = {
  title: "Subscription",
  description: "Compare the Free and DEAL HUNT PLUS plans and manage your subscription.",
};

export default async function SubscriptionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/subscription");

  const sp = await searchParams;
  const ent = getEntitlements(user.subscription);
  const billing = getBillingConfig();
  const sub = user.subscription;

  const payments = await prisma.paymentEvent.findMany({
    where: { userId: user.id },
    orderBy: { receivedAt: "desc" },
    take: 10,
  });

  return (
    <SubscriptionView
      checkoutCanceled={sp.checkout === "cancel"}
      plan={{
        effectivePlan: ent.plan,
        isPlus: ent.isPlus,
        statusLabel: subscriptionStatusLabel(sub?.status ?? "ACTIVE", sub?.cancelAtPeriodEnd, ent.plan),
        status: sub?.status ?? "ACTIVE",
        provider: sub?.provider ?? "none",
        currentPeriodEnd: sub?.currentPeriodEnd ? sub.currentPeriodEnd.toISOString() : null,
        cancelAtPeriodEnd: Boolean(sub?.cancelAtPeriodEnd),
        canceledAt: sub?.canceledAt ? sub.canceledAt.toISOString() : null,
        lastVerifiedAt: sub?.lastVerifiedAt ? sub.lastVerifiedAt.toISOString() : null,
        hasBillingProfile: Boolean(sub?.providerCustomerId),
      }}
      billing={billing}
      payments={payments.map((p) => ({
        id: p.id,
        provider: p.provider,
        type: p.type,
        status: p.status,
        amount: p.amount,
        currency: p.currency,
        receivedAt: p.receivedAt.toISOString(),
      }))}
    />
  );
}
