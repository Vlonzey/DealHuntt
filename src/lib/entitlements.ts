import { LIMITS } from "./constants";

export type Plan = "FREE" | "PLUS";

export interface SubscriptionLike {
  plan: string;
  status: string;
  provider?: string;
  currentPeriodEnd?: Date | string | null;
  cancelAtPeriodEnd?: boolean;
  canceledAt?: Date | string | null;
}

export interface Entitlements {
  plan: Plan;
  isPlus: boolean;
  limits: (typeof LIMITS)["PLUS"] | (typeof LIMITS)["FREE"];
  /** Plus subscription is still within its paid period even if it will not renew. */
  activeUntilPeriodEnd: boolean;
  endDate: Date | null;
}

const ACTIVE_STATUSES = new Set(["ACTIVE", "TRIALING"]);

/**
 * Single source of truth for premium access. Called on the server for every
 * gated API route and page; frontend values are never trusted.
 */
export function getEntitlements(subscription: SubscriptionLike | null | undefined): Entitlements {
  if (subscription?.plan === "PLUS" && ACTIVE_STATUSES.has(subscription.status)) {
    const end = subscription.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null;
    const expired = Boolean(end && subscription.cancelAtPeriodEnd && end.getTime() <= Date.now());
    if (!expired) {
      return {
        plan: "PLUS",
        isPlus: true,
        limits: LIMITS.PLUS,
        activeUntilPeriodEnd: Boolean(subscription.cancelAtPeriodEnd),
        endDate: end,
      };
    }
  }
  return {
    plan: "FREE",
    isPlus: false,
    limits: LIMITS.FREE,
    activeUntilPeriodEnd: false,
    endDate: null,
  };
}

export function planLabel(plan: string): string {
  return plan === "PLUS" ? "DEAL HUNT PLUS" : "Free";
}

export function subscriptionStatusLabel(status: string, cancelAtPeriodEnd?: boolean, effectivePlan?: Plan): string {
  if (effectivePlan === "PLUS" && cancelAtPeriodEnd) return "Cancels at period end";
  switch (status) {
    case "ACTIVE":
      return "Active";
    case "TRIALING":
      return "Trialing";
    case "PAST_DUE":
      return "Payment past due";
    case "CANCELED":
      return "Canceled";
    case "INCOMPLETE":
      return "Incomplete";
    case "UNPAID":
      return "Unpaid";
    case "PAUSED":
      return "Paused";
    default:
      return status;
  }
}
