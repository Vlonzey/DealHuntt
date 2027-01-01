"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ClipboardList,
  Crown,
  GitCompareArrows,
  Store,
  Heart,
  Home,
  LayoutGrid,
  LineChart,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  Shield,
  Sparkles,
  SunMoon,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "./brand";
import { Avatar } from "./ui/bits";
import { NAV_GROUPS } from "@/lib/constants";
import { cn } from "@/lib/format";
import { useToast } from "./providers/toast";

export interface ShellUser {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  role: string;
  plan: "FREE" | "PLUS";
  isPlus: boolean;
  cancelAtPeriodEnd: boolean;
}

const ICONS: Record<string, LucideIcon> = {
  Home,
  Search,
  Sparkles,
  LayoutGrid,
  Heart,
  LineChart,
  Bell,
  Crown,
  User,
  Settings,
  Store,
  GitCompareArrows,
  ClipboardList,
};

const MOBILE_PRIMARY = [
  { href: "/", label: "Home", icon: Home },
  { href: "/discover", label: "Discover", icon: Search },
  { href: "/deal-prompt", label: "Prompt", icon: Sparkles, highlight: true },
  { href: "/wishlist", label: "Wishlist", icon: Heart },
];

const MORE_LINKS = [
  { href: "/categories", label: "Categories", icon: LayoutGrid, hint: "Browse all 19 departments" },
  { href: "/stores", label: "Stores", icon: Store, hint: "Retailer directory" },
  { href: "/compare", label: "Compare", icon: GitCompareArrows, hint: "Side-by-side comparisons" },
  { href: "/shopping-list", label: "Shopping List", icon: ClipboardList, hint: "Plan your purchases" },
  { href: "/price-tracker", label: "Price Tracker", icon: LineChart, hint: "Targets and alerts" },
  { href: "/notifications", label: "Notifications", icon: Bell, hint: "Price drops and updates" },
  { href: "/subscription", label: "Subscription", icon: Crown, hint: "Plan and billing" },
  { href: "/profile", label: "Profile", icon: User, hint: "Account and saved searches" },
  { href: "/settings", label: "Settings", icon: Settings, hint: "Theme, notifications, privacy" },
];

function titleForPath(pathname: string): string {
  if (pathname === "/") return "Home";
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(item.href + "/")) {
        return item.label;
      }
    }
  }
  if (pathname.startsWith("/products/")) return "Product details";
  if (pathname.startsWith("/offer/")) return "Offer details";
  if (pathname.startsWith("/stores/")) return "Store";
  if (pathname.startsWith("/compare/")) return "Compare";
  if (pathname.startsWith("/admin")) return "Admin";
  if (pathname.startsWith("/checkout")) return "Checkout";
  return "DEAL HUNT";
}

function isActive(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export function AppShell({
  user,
  unreadCount,
  children,
}: {
  user: ShellUser | null;
  unreadCount: number;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { toast } = useToast();
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [unread, setUnread] = useState(unreadCount);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setUnread(unreadCount);
  }, [unreadCount]);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setUnread(0);
      return;
    }
    fetch("/api/notifications?count=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { unreadCount?: number } | null) => {
        if (!cancelled && d && typeof d.unreadCount === "number") setUnread(d.unreadCount);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pathname, user]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const pageTitle = useMemo(() => titleForPath(pathname), [pathname]);

  function onSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    router.push(q ? `/discover?q=${encodeURIComponent(q)}` : "/discover");
  }

  async function logout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setMoreOpen(false);
      router.push("/");
      router.refresh();
      toast("You're signed out.", "info");
    } catch {
      toast("Couldn't sign out. Please try again.", "error");
    } finally {
      setLoggingOut(false);
    }
  }

  function toggleTheme() {
    const root = document.documentElement;
    const current = root.dataset.theme || "dark";
    let effective = current;
    if (current === "system") {
      effective = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    const next = effective === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    if (user) {
      fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: next }),
      })
        .then((res) => {
          if (res.ok) router.refresh();
        })
        .catch(() => undefined);
    }
  }

  const moreActive = MORE_LINKS.some((l) => isActive(l.href, pathname));

  return (
    <div className="app-shell">
      {/* ── Desktop sidebar ─────────────────────────────────── */}
      <aside className="sidebar-width fixed inset-y-0 left-0 z-50 hidden flex-col border-r border-line bg-panel lg:flex">
        <div className="flex h-[var(--header-h)] shrink-0 items-center border-b border-line px-5">
          <Link href="/" aria-label="DEAL HUNT home" className="rounded-xl focus-visible:outline-offset-4">
            <Logo size={34} />
          </Link>
        </div>

        <div className="sidebar-scroll flex flex-1 flex-col gap-5 px-4 py-5">
          {user?.role === "ADMIN" && (
            <div>
              <p className="mb-1.5 px-3 text-[0.65rem] font-extrabold uppercase tracking-[0.16em] text-faint">Operations</p>
              <Link href="/admin" className="nav-item" data-active={pathname.startsWith("/admin")}>
                <Shield size={17} strokeWidth={2.1} aria-hidden />
                <span className="flex-1">Admin</span>
                <span className="badge badge-accent">Console</span>
              </Link>
            </div>
          )}

          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[0.65rem] font-extrabold uppercase tracking-[0.16em] text-faint">{group.label}</p>
              <nav aria-label={group.label} className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const Icon = ICONS[item.icon] ?? Search;
                  const active = isActive(item.href, pathname);
                  return (
                    <Link key={item.href} href={item.href} className="nav-item" data-active={active} aria-current={active ? "page" : undefined}>
                      <Icon size={17} strokeWidth={2.1} aria-hidden />
                      <span className="flex-1">{item.label}</span>
                      {item.href === "/notifications" && unread > 0 && (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[0.65rem] font-extrabold text-on-accent">
                          {unread > 99 ? "99+" : unread}
                        </span>
                      )}
                      {item.href === "/deal-prompt" && (
                        <span className="badge badge-soft">Ask</span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        <div className="shrink-0 space-y-3 border-t border-line p-4">
          {!user ? (
            <div className="plus-card-gradient rounded-2xl border border-line p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/15 text-accent-text">
                  <Sparkles size={16} aria-hidden />
                </span>
                <p className="font-display text-sm font-bold text-ink">Save what you find</p>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Create a free account to build a wishlist, track prices and get alerts.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link href="/login" className="btn btn-secondary btn-sm">
                  Sign in
                </Link>
                <Link href="/signup" className="btn btn-primary btn-sm">
                  Join free
                </Link>
              </div>
            </div>
          ) : !user.isPlus ? (
            <div className="plus-card-gradient rounded-2xl border border-line p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-ink">
                  <Crown size={15} className="text-[var(--warning)]" aria-hidden /> DEAL HUNT PLUS
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Unlimited wishlist saves, up to 100 price alerts, 12-month price history and saved prompts.
              </p>
              <Link href="/subscription" className="btn btn-primary btn-sm mt-3 w-full">
                Go Plus · $15.00/mo
              </Link>
            </div>
          ) : (
            <div className="plus-card-gradient rounded-2xl border border-line p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-ink">
                  <Crown size={15} className="text-[var(--warning)]" aria-hidden /> DEAL HUNT PLUS
                </span>
                <span className="badge badge-plus">Plus</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {user.cancelAtPeriodEnd
                  ? "Your plan stays active until the end of the current period."
                  : "All Plus features are unlocked on your account."}
              </p>
              <Link href="/subscription" className="btn btn-secondary btn-sm mt-3 w-full">
                Manage plan
              </Link>
            </div>
          )}

          {user && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-panel-2 p-2.5">
              <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl">
                <Avatar src={user.avatarUrl} name={user.displayName} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-ink">{user.displayName}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[0.68rem] font-semibold text-faint">
                    {user.isPlus ? <span className="text-[var(--warning)]">DEAL HUNT PLUS</span> : "Free plan"}
                  </span>
                </span>
              </Link>
              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                className="btn btn-ghost btn-icon btn-sm"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ── Mobile header ───────────────────────────────────── */}
      <header className="glass-header sticky top-0 z-40 border-b border-line lg:hidden">
        <div className="flex h-[60px] items-center justify-between px-4">
          <Link href="/" aria-label="DEAL HUNT home" className="rounded-xl">
            <Logo size={30} />
          </Link>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-ghost btn-icon"
              aria-label="Toggle light or dark theme"
            >
              <SunMoon size={18} />
            </button>
            {user ? (
              <>
                <Link href="/notifications" className="btn btn-ghost btn-icon relative" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
                  <Bell size={19} />
                  {unread > 0 && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[0.6rem] font-extrabold text-on-accent">
                      {unread > 9 ? "9+" : unread}
                    </span>
                  )}
                </Link>
                <Link href="/profile" aria-label="Your profile" className="ml-1 rounded-full">
                  <Avatar src={user.avatarUrl} name={user.displayName} size={32} />
                </Link>
              </>
            ) : (
              <Link href="/login" className="btn btn-primary btn-sm ml-1">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* ── Desktop top bar ─────────────────────────────────── */}
      <div className="hidden lg:block">
        <header className="glass-header sticky top-0 z-40 border-b border-line">
          <div className="flex h-[var(--header-h)] items-center gap-4 px-8">
            <h1 className="min-w-0 truncate font-display text-xl font-bold tracking-tight text-ink">{pageTitle}</h1>
            <span className="hidden text-xs font-semibold text-faint xl:inline">Verified offers from connected retailers · prices include known shipping</span>
            <div className="ml-auto flex items-center gap-2">
              <form onSubmit={onSearchSubmit} className="relative" role="search">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search products, brands, retailers…"
                  aria-label="Search DEAL HUNT"
                  className="input h-10 w-[290px] pl-9 pr-3 text-sm"
                />
              </form>
              <button
                type="button"
                onClick={toggleTheme}
                className="btn btn-secondary btn-icon h-10 w-10"
                aria-label="Toggle light or dark theme"
                title="Toggle theme"
              >
                <SunMoon size={17} />
              </button>
              {user ? (
                <>
                  <Link
                    href="/notifications"
                    className="btn btn-secondary btn-icon relative h-10 w-10"
                    aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
                  >
                    <Bell size={17} />
                    {unread > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[var(--canvas)] bg-accent px-1 text-[0.62rem] font-extrabold text-on-accent">
                        {unread > 99 ? "99+" : unread}
                      </span>
                    )}
                  </Link>
                  <Link
                    href="/profile"
                    className="flex h-10 items-center gap-2.5 rounded-full border border-line bg-panel-2 pl-1.5 pr-3 transition hover:border-[var(--line-strong)]"
                  >
                    <Avatar src={user.avatarUrl} name={user.displayName} size={28} />
                    <span className="max-w-[110px] truncate text-sm font-bold text-ink">{user.displayName.split(" ")[0]}</span>
                    {user.isPlus ? (
                      <span className="badge badge-plus">Plus</span>
                    ) : (
                      <span className="badge badge-soft">Free</span>
                    )}
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/login" className="btn btn-secondary h-10">
                    Sign in
                  </Link>
                  <Link href="/signup" className="btn btn-primary h-10">
                    Join free
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>
      </div>

      {/* ── Main ────────────────────────────────────────────── */}
      <main id="main-content" className="page-container pt-5 sm:pt-6 lg:pt-8">
        {children}
        <footer className="mt-14 border-t border-line pt-6 text-xs leading-relaxed text-faint">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-3xl">
              <span className="font-bold text-muted">About our data:</span> DEAL HUNT only lists offers synced from connected retailers and official
              product APIs. Prices, availability and shipping are recorded with the time they were last verified. Some links are affiliate links that
              support DEAL HUNT at no extra cost to you.
            </p>
            <p className="shrink-0 font-semibold">© {new Date().getFullYear()} DEAL HUNT</p>
          </div>
        </footer>
      </main>

      {/* ── Mobile bottom nav ───────────────────────────────── */}
      <nav
        aria-label="Primary"
        className="glass-header fixed inset-x-0 bottom-0 z-50 border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="grid grid-cols-5 items-end px-2 pb-1.5 pt-1.5">
          {MOBILE_PRIMARY.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href, pathname);
            if (item.highlight) {
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex flex-col items-center gap-0.5"
                  aria-current={active ? "page" : undefined}
                >
                  <span
                    className={cn(
                      "flex h-11 w-11 -translate-y-3 items-center justify-center rounded-2xl border border-transparent bg-accent text-on-accent shadow-[0_10px_24px_-8px_rgba(var(--accent-rgb),0.8)] transition",
                      active && "ring-2 ring-[var(--canvas)] ring-offset-2 ring-offset-[var(--accent)]"
                    )}
                  >
                    <Icon size={20} strokeWidth={2.3} aria-hidden />
                  </span>
                  <span className={cn("-mt-2.5 text-[0.64rem] font-bold", active ? "text-accent-text" : "text-muted")}>{item.label}</span>
                </Link>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl py-1.5 text-[0.64rem] font-bold transition",
                  active ? "text-accent-text" : "text-muted"
                )}
                aria-current={active ? "page" : undefined}
              >
                <span className="relative">
                  <Icon size={20} strokeWidth={active ? 2.4 : 2} aria-hidden />
                  {item.href === "/wishlist" && user && unread > 0 && null}
                </span>
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-xl py-1.5 text-[0.64rem] font-bold transition",
              moreActive || moreOpen ? "text-accent-text" : "text-muted"
            )}
            aria-label="More navigation"
            aria-expanded={moreOpen}
          >
            <Menu size={20} strokeWidth={moreActive ? 2.4 : 2} aria-hidden />
            More
          </button>
        </div>
      </nav>

      {/* ── Mobile "More" sheet ─────────────────────────────── */}
      {moreOpen && (
        <div className="fixed inset-0 z-[65] lg:hidden" role="dialog" aria-modal="true" aria-label="More navigation">
          <button
            type="button"
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setMoreOpen(false)}
            aria-label="Close menu"
          />
          <div className="animate-slide-up absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t border-line-strong bg-panel px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl">
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-panel-3" />
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {user ? (
                  <>
                    <Avatar src={user.avatarUrl} name={user.displayName} size={40} />
                    <div>
                      <p className="text-sm font-bold text-ink">{user.displayName}</p>
                      <p className="text-xs text-muted">{user.isPlus ? "DEAL HUNT PLUS" : "Free plan"} · {user.email}</p>
                    </div>
                  </>
                ) : (
                  <p className="font-display text-base font-bold text-ink">More on DEAL HUNT</p>
                )}
              </div>
              <button type="button" onClick={() => setMoreOpen(false)} className="btn btn-ghost btn-icon btn-sm" aria-label="Close menu">
                <X size={18} />
              </button>
            </div>
            <div className="grid gap-1.5">
              {MORE_LINKS.map((link) => {
                const Icon = link.icon;
                const active = isActive(link.href, pathname);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border px-3.5 py-3 transition",
                      active ? "border-[color-mix(in_srgb,var(--accent)_35%,transparent)] bg-accent/10" : "border-line bg-panel-2"
                    )}
                  >
                    <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl", active ? "bg-accent text-on-accent" : "bg-panel-3 text-muted")}>
                      <Icon size={17} aria-hidden />
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-bold text-ink">{link.label}</span>
                      <span className="block text-xs text-muted">{link.hint}</span>
                    </span>
                    {link.href === "/notifications" && unread > 0 && (
                      <span className="badge badge-accent">{unread} new</span>
                    )}
                  </Link>
                );
              })}
              {user?.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className="flex items-center gap-3 rounded-2xl border border-line bg-panel-2 px-3.5 py-3"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-panel-3 text-muted">
                    <Shield size={17} aria-hidden />
                  </span>
                  <span className="flex-1">
                    <span className="block text-sm font-bold text-ink">Admin</span>
                    <span className="block text-xs text-muted">Catalog, users, integrations</span>
                  </span>
                </Link>
              )}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {user ? (
                <button type="button" onClick={logout} disabled={loggingOut} className="btn btn-secondary col-span-2">
                  <LogOut size={16} aria-hidden /> {loggingOut ? "Signing out…" : "Sign out"}
                </button>
              ) : (
                <>
                  <Link href="/login" className="btn btn-secondary">
                    <LogIn size={16} aria-hidden /> Sign in
                  </Link>
                  <Link href="/signup" className="btn btn-primary">
                    Join free
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
