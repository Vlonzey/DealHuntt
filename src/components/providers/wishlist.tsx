"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "./toast";

interface WishlistContextValue {
  saved: Record<string, string>;
  isLoggedIn: boolean;
  isSaved: (productId: string) => boolean;
  isPending: (productId: string) => boolean;
  toggle: (productId: string, productName?: string) => Promise<boolean>;
  add: (productId: string) => Promise<boolean>;
  remove: (productId: string) => Promise<boolean>;
}

const GUEST_KEY = "dh_guest_wishlist_v1";

function readGuest(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(GUEST_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeGuest(map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GUEST_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage failures (private mode).
  }
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

export function WishlistProvider({
  initialSaved,
  isLoggedIn,
  children,
}: {
  initialSaved: Record<string, string>;
  isLoggedIn: boolean;
  children: ReactNode;
}) {
  const [saved, setSaved] = useState<Record<string, string>>(initialSaved);
  const [guestSaved, setGuestSaved] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const router = useRouter();
  const { toast } = useToast();

  // Keep in sync after server refreshes (wishlist page edits, login/logout, etc.)
  useEffect(() => {
    setSaved(initialSaved);
  }, [initialSaved]);

  // Guests get a temporary wishlist stored on this device only.
  useEffect(() => {
    if (!isLoggedIn) setGuestSaved(readGuest());
  }, [isLoggedIn]);

  const effectiveSaved = isLoggedIn ? saved : guestSaved;

  const markPending = useCallback((productId: string, value: boolean) => {
    setPending((prev) => {
      const next = { ...prev };
      if (value) next[productId] = true;
      else delete next[productId];
      return next;
    });
  }, []);

  const add = useCallback(
    async (productId: string, productName?: string): Promise<boolean> => {
      if (!isLoggedIn) {
        setGuestSaved((prev) => {
          if (prev[productId]) return prev;
          const next = { ...prev, [productId]: "guest" };
          writeGuest(next);
          toast(productName ? `Saved ${productName} on this device. Sign in to sync it.` : "Saved on this device. Sign in to sync your wishlist.", "success");
          return next;
        });
        return true;
      }
      markPending(productId, true);
      try {
        const res = await fetch("/api/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          item?: { id: string; productId: string };
          alreadySaved?: boolean;
          error?: string;
          code?: string;
        };
        if (!res.ok || !data.item) {
          toast(data.error || "Couldn't save that item. Please try again.", "error");
          return false;
        }
        setSaved((prev) => ({ ...prev, [productId]: data.item!.id }));
        toast(data.alreadySaved ? "Already in your wishlist." : "Saved to your wishlist.", "success");
        router.refresh();
        return true;
      } catch {
        toast("Network error. Please try again.", "error");
        return false;
      } finally {
        markPending(productId, false);
      }
    },
    [isLoggedIn, markPending, router, toast]
  );

  const remove = useCallback(
    async (productId: string): Promise<boolean> => {
      if (!isLoggedIn) {
        setGuestSaved((prev) => {
          const next = { ...prev };
          delete next[productId];
          writeGuest(next);
          return next;
        });
        toast("Removed from your device wishlist.", "success");
        return true;
      }
      const itemId = saved[productId];
      if (!itemId) return false;
      markPending(productId, true);
      try {
        const res = await fetch(`/api/wishlist/${itemId}`, { method: "DELETE" });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          toast(data.error || "Couldn't remove that item. Please try again.", "error");
          return false;
        }
        setSaved((prev) => {
          const next = { ...prev };
          delete next[productId];
          return next;
        });
        toast("Removed from wishlist.", "success");
        router.refresh();
        return true;
      } catch {
        toast("Network error. Please try again.", "error");
        return false;
      } finally {
        markPending(productId, false);
      }
    },
    [isLoggedIn, markPending, router, saved, toast]
  );

  const toggle = useCallback(
    async (productId: string, productName?: string): Promise<boolean> => {
      if (effectiveSaved[productId]) return remove(productId);
      return add(productId, productName);
    },
    [add, effectiveSaved, remove]
  );

  const value = useMemo<WishlistContextValue>(
    () => ({
      saved: effectiveSaved,
      isLoggedIn,
      isSaved: (productId: string) => Boolean(effectiveSaved[productId]),
      isPending: (productId: string) => Boolean(pending[productId]),
      toggle,
      add,
      remove,
    }),
    [add, effectiveSaved, isLoggedIn, pending, remove, toggle]
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error("useWishlist must be used inside WishlistProvider");
  return ctx;
}
