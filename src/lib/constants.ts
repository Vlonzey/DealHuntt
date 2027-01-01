export const APP_NAME = "DEAL HUNT";
export const APP_SLOGAN = "Find the deal. Keep the savings.";
export const PLUS_PRICE_CENTS = 1500;
export const PLUS_PRICE_LABEL = "$15.00";
export const CURRENCY = "USD";

export const SESSION_COOKIE = "dh_session";
export const SESSION_DAYS = 30;
export const ANON_COOKIE = "dh_anon";

export const LIMITS = {
  FREE: {
    wishlist: 8,
    collections: 1,
    tracker: 3,
    historyDays: 30,
    dealPromptMessages: 3,
    savedPrompts: 0,
    notes: false,
    anyDropAlerts: false,
  },
  PLUS: {
    wishlist: 100_000,
    collections: 100,
    tracker: 100,
    historyDays: 365,
    dealPromptMessages: 50,
    savedPrompts: 100,
    notes: true,
    anyDropAlerts: true,
  },
} as const;

export const HISTORY_RANGES = [7, 30, 90, 180, 365] as const;

export const ACCENTS = [
  { id: "green", label: "Electric Green", hex: "#c8ff3d", plusOnly: false },
  { id: "blue", label: "Signal Blue", hex: "#4da3ff", plusOnly: false },
  { id: "violet", label: "Ultra Violet", hex: "#a78bfa", plusOnly: true },
  { id: "amber", label: "Solar Amber", hex: "#ffb23e", plusOnly: true },
  { id: "rose", label: "Hot Rose", hex: "#ff6b8b", plusOnly: true },
] as const;

export type AccentId = (typeof ACCENTS)[number]["id"];

export const AVATAR_OPTIONS = [
  "/avatars/avatar-1.svg",
  "/avatars/avatar-2.svg",
  "/avatars/avatar-3.svg",
  "/avatars/avatar-4.svg",
  "/avatars/avatar-5.svg",
  "/avatars/avatar-6.svg",
] as const;

export const NAV_GROUPS = [
  {
    label: "Shop",
    items: [
      { href: "/", label: "Home", icon: "Home" },
      { href: "/discover", label: "Discover", icon: "Search" },
      { href: "/deal-prompt", label: "Deal Prompt", icon: "Sparkles" },
      { href: "/categories", label: "Categories", icon: "LayoutGrid" },
      { href: "/stores", label: "Stores", icon: "Store" },
    ],
  },
  {
    label: "Saved",
    items: [
      { href: "/wishlist", label: "Wishlist", icon: "Heart" },
      { href: "/compare", label: "Compare", icon: "GitCompareArrows" },
      { href: "/shopping-list", label: "Shopping List", icon: "ClipboardList" },
      { href: "/price-tracker", label: "Price Tracker", icon: "LineChart" },
      { href: "/notifications", label: "Notifications", icon: "Bell" },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/subscription", label: "Subscription", icon: "Crown" },
      { href: "/profile", label: "Profile", icon: "User" },
      { href: "/settings", label: "Settings", icon: "Settings" },
    ],
  },
] as const;

export const AVAILABILITY_LABELS: Record<string, string> = {
  IN_STOCK: "In stock",
  LOW_STOCK: "Low stock",
  OUT_OF_STOCK: "Out of stock",
  UNKNOWN: "Check availability",
};

export const SORT_OPTIONS = [
  { value: "relevance", label: "Most relevant" },
  { value: "price_asc", label: "Lowest price" },
  { value: "discount", label: "Highest discount" },
  { value: "newest", label: "Recently added" },
  { value: "rating", label: "Highest rating" },
] as const;

export type SortOption = (typeof SORT_OPTIONS)[number]["value"];
