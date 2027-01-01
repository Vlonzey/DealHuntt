"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useToast } from "./toast";

/* ── Shared localStorage helpers ─────────────────────────────── */

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private modes — tools degrade gracefully.
  }
}

/* ── Compare list + comparison history ──────────────────────── */

const COMPARE_KEY = "dh_compare_v1";
const COMPARE_HISTORY_KEY = "dh_compare_history_v1";
const COMPARE_LIMIT = 4;

export interface ComparisonHistoryEntry {
  ids: string[];
  at: string;
}

interface CompareContextValue {
  ids: string[];
  history: ComparisonHistoryEntry[];
  isAdded: (slug: string) => boolean;
  toggle: (slug: string, name?: string) => void;
  remove: (slug: string) => void;
  clear: () => void;
  recordComparison: (ids: string[]) => void;
}

const CompareContext = createContext<CompareContextValue | null>(null);

export function CompareProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>([]);
  const [history, setHistory] = useState<ComparisonHistoryEntry[]>([]);
  const { toast } = useToast();

  useEffect(() => {
    setIds(readJson<string[]>(COMPARE_KEY, []).filter((x) => typeof x === "string").slice(0, COMPARE_LIMIT));
    setHistory(readJson<ComparisonHistoryEntry[]>(COMPARE_HISTORY_KEY, []).filter((h) => h && Array.isArray(h.ids)).slice(0, 12));
  }, []);

  const persist = useCallback((next: string[]) => {
    setIds(next);
    writeJson(COMPARE_KEY, next);
  }, []);

  const toggle = useCallback(
    (slug: string, name?: string) => {
      setIds((prev) => {
        if (prev.includes(slug)) {
          const next = prev.filter((x) => x !== slug);
          writeJson(COMPARE_KEY, next);
          toast(name ? `Removed ${name} from compare.` : "Removed from compare.", "info");
          return next;
        }
        if (prev.length >= COMPARE_LIMIT) {
          toast(`You can compare up to ${COMPARE_LIMIT} products at once. Remove one first.`, "info");
          return prev;
        }
        const next = [...prev, slug];
        writeJson(COMPARE_KEY, next);
        toast(name ? `Added ${name} to compare (${next.length}/${COMPARE_LIMIT}).` : `Added to compare (${next.length}/${COMPARE_LIMIT}).`, "success");
        return next;
      });
    },
    [toast]
  );

  const remove = useCallback((slug: string) => {
    setIds((prev) => {
      const next = prev.filter((x) => x !== slug);
      writeJson(COMPARE_KEY, next);
      return next;
    });
  }, []);

  const clear = useCallback(() => persist([]), [persist]);

  const recordComparison = useCallback((compared: string[]) => {
    if (compared.length < 2) return;
    setHistory((prev) => {
      const entry: ComparisonHistoryEntry = { ids: compared.slice(0, COMPARE_LIMIT), at: new Date().toISOString() };
      const key = entry.ids.join(",");
      const next = [entry, ...prev.filter((h) => h.ids.join(",") !== key)].slice(0, 12);
      writeJson(COMPARE_HISTORY_KEY, next);
      return next;
    });
  }, []);

  const value = useMemo<CompareContextValue>(
    () => ({
      ids,
      history,
      isAdded: (slug: string) => ids.includes(slug),
      toggle,
      remove,
      clear,
      recordComparison,
    }),
    [clear, history, ids, recordComparison, remove, toggle]
  );

  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error("useCompare must be used inside CompareProvider");
  return ctx;
}

/* ── Shopping list (device-persistent) ──────────────────────── */

const SHOPPING_KEY = "dh_shopping_list_v1";

export interface ShoppingListItem {
  productId: string;
  slug: string;
  name: string;
  brand: string;
  imageUrl: string;
  price: number | null;
  retailer: string | null;
  quantity: number;
  note: string;
  addedAt: string;
}

interface ShoppingListContextValue {
  items: ShoppingListItem[];
  add: (item: Omit<ShoppingListItem, "quantity" | "note" | "addedAt">) => void;
  remove: (productId: string) => void;
  update: (productId: string, patch: Partial<Pick<ShoppingListItem, "quantity" | "note">>) => void;
  clear: () => void;
  has: (productId: string) => boolean;
  estimatedTotal: number;
}

const ShoppingListContext = createContext<ShoppingListContextValue | null>(null);

export function ShoppingListProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ShoppingListItem[]>([]);
  const { toast } = useToast();

  useEffect(() => {
    const raw = readJson<ShoppingListItem[]>(SHOPPING_KEY, []);
    setItems(Array.isArray(raw) ? raw.filter((i) => i && typeof i.productId === "string" && typeof i.slug === "string") : []);
  }, []);

  const persist = useCallback((next: ShoppingListItem[]) => {
    setItems(next);
    writeJson(SHOPPING_KEY, next);
  }, []);

  const add: ShoppingListContextValue["add"] = useCallback(
    (item) => {
      setItems((prev) => {
        const existing = prev.find((i) => i.productId === item.productId);
        const next = existing
          ? prev.map((i) => (i.productId === item.productId ? { ...i, ...item, quantity: i.quantity + 1 } : i))
          : [...prev, { ...item, quantity: 1, note: "", addedAt: new Date().toISOString() }];
        writeJson(SHOPPING_KEY, next);
        toast(existing ? `Increased ${item.name} quantity.` : `Added ${item.name} to your shopping list.`, "success");
        return next;
      });
    },
    [toast]
  );

  const remove = useCallback((productId: string) => {
    setItems((prev) => {
      const next = prev.filter((i) => i.productId !== productId);
      writeJson(SHOPPING_KEY, next);
      return next;
    });
  }, []);

  const update = useCallback((productId: string, patch: Partial<Pick<ShoppingListItem, "quantity" | "note">>) => {
    setItems((prev) => {
      const next = prev.map((i) => (i.productId === productId ? { ...i, ...patch } : i));
      writeJson(SHOPPING_KEY, next);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    persist([]);
    toast("Shopping list cleared.", "info");
  }, [persist, toast]);

  const estimatedTotal = items.reduce((sum, i) => sum + (i.price ?? 0) * Math.max(1, i.quantity), 0);

  const value = useMemo<ShoppingListContextValue>(
    () => ({
      items,
      add,
      remove,
      update,
      clear,
      has: (productId: string) => items.some((i) => i.productId === productId),
      estimatedTotal,
    }),
    [add, clear, estimatedTotal, items, remove, update]
  );

  return <ShoppingListContext.Provider value={value}>{children}</ShoppingListContext.Provider>;
}

export function useShoppingList(): ShoppingListContextValue {
  const ctx = useContext(ShoppingListContext);
  if (!ctx) throw new Error("useShoppingList must be used inside ShoppingListProvider");
  return ctx;
}

/* ── Recently viewed (device-persistent) ────────────────────── */

const RECENT_KEY = "dh_recently_viewed_v1";

export interface RecentProduct {
  slug: string;
  name: string;
  brand: string;
  imageUrl: string;
  price: number | null;
  viewedAt: string;
}

interface RecentlyViewedContextValue {
  items: RecentProduct[];
  track: (item: Omit<RecentProduct, "viewedAt">) => void;
  clear: () => void;
}

const RecentlyViewedContext = createContext<RecentlyViewedContextValue | null>(null);

export function RecentlyViewedProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<RecentProduct[]>([]);

  useEffect(() => {
    const raw = readJson<RecentProduct[]>(RECENT_KEY, []);
    setItems(Array.isArray(raw) ? raw.filter((i) => i && typeof i.slug === "string").slice(0, 16) : []);
  }, []);

  const track = useCallback((item: Omit<RecentProduct, "viewedAt">) => {
    setItems((prev) => {
      const next = [{ ...item, viewedAt: new Date().toISOString() }, ...prev.filter((i) => i.slug !== item.slug)].slice(0, 16);
      writeJson(RECENT_KEY, next);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setItems([]);
    writeJson(RECENT_KEY, []);
  }, []);

  const value = useMemo<RecentlyViewedContextValue>(() => ({ items, track, clear }), [clear, items, track]);

  return <RecentlyViewedContext.Provider value={value}>{children}</RecentlyViewedContext.Provider>;
}

export function useRecentlyViewed(): RecentlyViewedContextValue {
  const ctx = useContext(RecentlyViewedContext);
  if (!ctx) throw new Error("useRecentlyViewed must be used inside RecentlyViewedProvider");
  return ctx;
}
