import { prisma } from "./prisma";
import { logError } from "./errors";

export type AnalyticsType =
  | "SEARCH"
  | "PRODUCT_VIEW"
  | "DEAL_CLICK"
  | "WISHLIST_ADD"
  | "PRICE_ALERT_SET"
  | "SUBSCRIPTION_START"
  | "SUBSCRIPTION_CANCEL"
  | "SIGNUP"
  | "LOGIN";

export async function trackEvent(input: {
  type: AnalyticsType;
  userId?: string | null;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  path?: string;
}): Promise<void> {
  try {
    await prisma.analyticsEvent.create({
      data: {
        type: input.type,
        userId: input.userId ?? undefined,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: JSON.stringify(input.metadata ?? {}),
        path: input.path,
      },
    });
  } catch (err) {
    await logError({ message: "Failed to record analytics event", context: { type: input.type, err: String(err) }, level: "warn" });
  }
}
