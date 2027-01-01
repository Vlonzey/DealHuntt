import type { ReactNode } from "react";
import { AppShell, type ShellUser } from "@/components/app-shell";
import { WishlistProvider } from "@/components/providers/wishlist";
import { CompareProvider, RecentlyViewedProvider, ShoppingListProvider } from "@/components/providers/shop-tools";
import { getCurrentUser } from "@/lib/auth";
import { reconcileUserSubscription } from "@/lib/billing";
import { getWishlistIdMap } from "@/lib/wishlist";
import { getUnreadNotificationCount } from "@/lib/alerts";
import { getEntitlements } from "@/lib/entitlements";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  let savedMap: Record<string, string> = {};
  let unreadCount = 0;
  let shellUser: ShellUser | null = null;

  if (user) {
    // Lazily expire a canceled Plus subscription whose paid period has ended.
    let subscription = user.subscription;
    if (subscription?.plan === "PLUS" && subscription.cancelAtPeriodEnd) {
      const updated = await reconcileUserSubscription(user.id);
      if (updated) subscription = updated;
    }
    const ent = getEntitlements(subscription);
    const [map, unread] = await Promise.all([getWishlistIdMap(user.id), getUnreadNotificationCount(user.id)]);
    savedMap = map;
    unreadCount = unread;
    shellUser = {
      id: user.id,
      displayName: user.displayName,
      email: user.email,
      avatarUrl: user.avatarUrl,
      role: user.role,
      plan: ent.plan,
      isPlus: ent.isPlus,
      cancelAtPeriodEnd: ent.activeUntilPeriodEnd,
    };
  }

  return (
    <WishlistProvider initialSaved={savedMap} isLoggedIn={Boolean(user)}>
      <CompareProvider>
        <ShoppingListProvider>
          <RecentlyViewedProvider>
            <AppShell user={shellUser} unreadCount={unreadCount}>
              {children}
            </AppShell>
          </RecentlyViewedProvider>
        </ShoppingListProvider>
      </CompareProvider>
    </WishlistProvider>
  );
}
