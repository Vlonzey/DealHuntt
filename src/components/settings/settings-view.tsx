"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Check,
  Crown,
  Database,
  Download,
  KeyRound,
  Laptop,
  Lock,
  Monitor,
  Moon,
  Palette,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  UserCog,
} from "lucide-react";
import { ACCENTS } from "@/lib/constants";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDateTime, pluralize, timeAgo } from "@/lib/format";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/bits";
import { useToast } from "@/components/providers/toast";

type Theme = "dark" | "light" | "system";
type Density = "comfortable" | "compact";

export interface SettingsPrefs {
  theme: Theme;
  accent: string;
  density: Density;
  reducedMotion: boolean;
  notifyPriceAlerts: boolean;
  notifyWishlist: boolean;
  notifyRecommendations: boolean;
  notifySubscription: boolean;
  saveSearchHistory: boolean;
  personalization: boolean;
  preferredCategories: string[];
  preferredBrands: string[];
  preferredRetailers: string[];
  minPrice: number | null;
  maxPrice: number | null;
}

export interface SettingsData {
  profile: { displayName: string; email: string; username: string; isAdmin: boolean };
  plan: { effectivePlan: "FREE" | "PLUS"; isPlus: boolean; provider: string };
  preferences: SettingsPrefs;
  options: {
    categories: { slug: string; name: string }[];
    brands: string[];
    retailers: { slug: string; name: string }[];
  };
}

interface SessionRow {
  id: string;
  device: string;
  current: boolean;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
}

const SECTIONS = [
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "shopping", label: "Shopping preferences", icon: SlidersHorizontal },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "data", label: "Data & account", icon: Database },
] as const;

function applyDom(patch: Partial<{ theme: Theme; accent: string; density: Density; reducedMotion: boolean }>) {
  const root = document.documentElement;
  if (patch.theme !== undefined) root.dataset.theme = patch.theme;
  if (patch.accent !== undefined) root.dataset.accent = patch.accent;
  if (patch.density !== undefined) root.dataset.density = patch.density;
  if (patch.reducedMotion !== undefined) root.dataset.reducedMotion = patch.reducedMotion ? "true" : "false";
}

function Toggle({
  id,
  checked,
  onChange,
  disabled,
  label,
}: {
  id: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="switch mt-0.5 shrink-0"
    />
  );
}

function SwitchRow({
  id,
  title,
  description,
  checked,
  onChange,
  badge,
  disabled,
}: {
  id: string;
  title: React.ReactNode;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  badge?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <label htmlFor={id} className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-ink">
          {title}
          {badge}
        </label>
        <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">{description}</p>
      </div>
      <Toggle id={id} checked={checked} onChange={onChange} disabled={disabled} label={typeof title === "string" ? title : id} />
    </div>
  );
}

function dollarsToCents(value: string): number | null | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[^0-9.]/g, "");
  if (!cleaned) return "invalid";
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return "invalid";
  return Math.round(num * 100);
}

export function SettingsView({ data }: { data: SettingsData }) {
  const router = useRouter();
  const { toast } = useToast();
  const { profile, plan, options } = data;
  const isPlus = plan.isPlus;
  const [prefs, setPrefs] = useState<SettingsPrefs>(data.preferences);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Section highlight (scroll-spy lite)
  const [activeSection, setActiveSection] = useState<string>("appearance");
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActiveSection(visible[0].target.id);
      },
      { rootMargin: "-96px 0px -65% 0px", threshold: 0 }
    );
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  // ── Generic preference saving ────────────────────────────────
  async function savePrefs(patch: Partial<SettingsPrefs>, key: string, successMessage?: string): Promise<boolean> {
    setBusyKey(key);
    try {
      await apiFetch<{ ok: boolean }>("/api/preferences", { method: "PATCH", json: patch });
      if (successMessage) toast(successMessage, "success");
      return true;
    } catch (err) {
      toast(errorMessage(err, "Couldn't save that preference."), "error");
      return false;
    } finally {
      setBusyKey(null);
    }
  }

  // ── Appearance ───────────────────────────────────────────────
  async function chooseTheme(theme: Theme) {
    if (theme === prefs.theme) return;
    const before = prefs.theme;
    setPrefs((p) => ({ ...p, theme }));
    applyDom({ theme });
    const ok = await savePrefs({ theme }, "theme");
    if (!ok) {
      setPrefs((p) => ({ ...p, theme: before }));
      applyDom({ theme: before });
    }
  }

  async function chooseAccent(accentId: string) {
    const accent = ACCENTS.find((a) => a.id === accentId);
    if (!accent) return;
    if (accent.plusOnly && !isPlus) {
      toast(`${accent.label} is a DEAL HUNT PLUS accent. Upgrade to unlock every accent color.`, "info");
      return;
    }
    if (accentId === prefs.accent) return;
    const before = prefs.accent;
    setPrefs((p) => ({ ...p, accent: accentId }));
    applyDom({ accent: accentId });
    const ok = await savePrefs({ accent: accentId }, "accent", `${accent.label} accent applied.`);
    if (!ok) {
      setPrefs((p) => ({ ...p, accent: before }));
      applyDom({ accent: before });
    }
  }

  async function chooseDensity(density: Density) {
    if (density === prefs.density) return;
    const before = prefs.density;
    setPrefs((p) => ({ ...p, density }));
    applyDom({ density });
    const ok = await savePrefs({ density }, "density");
    if (!ok) {
      setPrefs((p) => ({ ...p, density: before }));
      applyDom({ density: before });
    }
  }

  async function toggleReducedMotion(next: boolean) {
    setPrefs((p) => ({ ...p, reducedMotion: next }));
    applyDom({ reducedMotion: next });
    const ok = await savePrefs({ reducedMotion: next }, "reducedMotion", next ? "Reduced motion on." : "Reduced motion off.");
    if (!ok) {
      setPrefs((p) => ({ ...p, reducedMotion: !next }));
      applyDom({ reducedMotion: !next });
    }
  }

  // ── Notification & privacy switches ─────────────────────────
  type BoolPrefKey = "notifyPriceAlerts" | "notifyWishlist" | "notifySubscription" | "saveSearchHistory";
  async function toggleBool(key: BoolPrefKey, next: boolean, message: string) {
    setPrefs((p) => ({ ...p, [key]: next }));
    const ok = await savePrefs({ [key]: next }, key, message);
    if (!ok) setPrefs((p) => ({ ...p, [key]: !next }));
  }

  // ── Search history ───────────────────────────────────────────
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);
  const [clearHistoryBusy, setClearHistoryBusy] = useState(false);
  async function clearSearchHistory() {
    setClearHistoryBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; deleted: number }>("/api/search-history", { method: "DELETE" });
      toast(
        res.deleted > 0 ? `Cleared ${pluralize(res.deleted, "search history entry", "search history entries")}.` : "Your search history was already empty.",
        "success"
      );
      setClearHistoryOpen(false);
    } catch (err) {
      toast(errorMessage(err, "Couldn't clear your search history."), "error");
    } finally {
      setClearHistoryBusy(false);
    }
  }

  // ── Shopping preferences (Plus) ──────────────────────────────
  const [draft, setDraft] = useState({
    personalization: data.preferences.personalization,
    preferredCategories: data.preferences.preferredCategories,
    preferredBrands: data.preferences.preferredBrands,
    preferredRetailers: data.preferences.preferredRetailers,
    minPrice: data.preferences.minPrice != null ? (data.preferences.minPrice / 100).toFixed(2).replace(/\.00$/, "") : "",
    maxPrice: data.preferences.maxPrice != null ? (data.preferences.maxPrice / 100).toFixed(2).replace(/\.00$/, "") : "",
  });
  const [shoppingError, setShoppingError] = useState<string | null>(null);
  const [savingShopping, setSavingShopping] = useState(false);

  function toggleFromList(list: string[], value: string, max: number): string[] {
    if (list.includes(value)) return list.filter((v) => v !== value);
    if (list.length >= max) {
      toast(`You can choose up to ${max}. Remove one to add another.`, "info");
      return list;
    }
    return [...list, value];
  }

  async function saveShopping(e: React.FormEvent) {
    e.preventDefault();
    setShoppingError(null);
    const min = dollarsToCents(draft.minPrice);
    const max = dollarsToCents(draft.maxPrice);
    if (min === "invalid" || max === "invalid") {
      setShoppingError("Enter price limits as numbers, or leave them blank.");
      return;
    }
    if (min != null && max != null && min > max) {
      setShoppingError("Minimum price can't be higher than maximum price.");
      return;
    }
    setSavingShopping(true);
    try {
      await apiFetch<{ ok: boolean }>("/api/preferences", {
        method: "PATCH",
        json: {
          personalization: draft.personalization,
          preferredCategories: draft.preferredCategories,
          preferredBrands: draft.preferredBrands,
          preferredRetailers: draft.preferredRetailers,
          minPrice: min,
          maxPrice: max,
        },
      });
      setPrefs((p) => ({
        ...p,
        personalization: draft.personalization,
        preferredCategories: draft.preferredCategories,
        preferredBrands: draft.preferredBrands,
        preferredRetailers: draft.preferredRetailers,
        minPrice: min,
        maxPrice: max,
      }));
      toast("Shopping preferences saved. They shape your Home recommendations while Plus is active.", "success");
      router.refresh();
    } catch (err) {
      setShoppingError(errorMessage(err, "Couldn't save your shopping preferences."));
    } finally {
      setSavingShopping(false);
    }
  }

  const shoppingDirty =
    draft.personalization !== prefs.personalization ||
    draft.preferredCategories.join("|") !== prefs.preferredCategories.join("|") ||
    draft.preferredBrands.join("|") !== prefs.preferredBrands.join("|") ||
    draft.preferredRetailers.join("|") !== prefs.preferredRetailers.join("|") ||
    draft.minPrice !== (prefs.minPrice != null ? (prefs.minPrice / 100).toFixed(2).replace(/\.00$/, "") : "") ||
    draft.maxPrice !== (prefs.maxPrice != null ? (prefs.maxPrice / 100).toFixed(2).replace(/\.00$/, "") : "");

  // ── Security: password ───────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);
    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPasswordError("New password must include at least one letter and one number.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords don't match.");
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/password", {
        method: "PATCH",
        json: { currentPassword, newPassword },
      });
      setPasswordMessage(res.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast("Password updated. Other sessions were signed out.", "success");
      void loadSessions();
    } catch (err) {
      setPasswordError(errorMessage(err, "Couldn't update your password."));
    } finally {
      setPasswordBusy(false);
    }
  }

  // ── Security: sessions ───────────────────────────────────────
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  const [signOutAllOpen, setSignOutAllOpen] = useState(false);

  async function loadSessions() {
    try {
      const res = await apiFetch<{ sessions: SessionRow[] }>("/api/sessions");
      setSessions(res.sessions);
      setSessionsError(null);
    } catch (err) {
      setSessionsError(errorMessage(err, "Couldn't load your sessions."));
    }
  }

  useEffect(() => {
    void loadSessions();
    // Load once on mount; retries and post-password-change refreshes call loadSessions directly.
  }, []);

  async function revokeSession(s: SessionRow) {
    setSessionBusy(s.id);
    try {
      const res = await apiFetch<{ ok: boolean; current?: boolean }>(`/api/sessions?id=${encodeURIComponent(s.id)}`, { method: "DELETE" });
      if (res.current) {
        toast("You signed out of this device.", "info");
        router.push("/login");
        router.refresh();
        return;
      }
      setSessions((prev) => (prev ? prev.filter((x) => x.id !== s.id) : prev));
      toast("Device signed out.", "success");
    } catch (err) {
      toast(errorMessage(err, "Couldn't sign out that device."), "error");
    } finally {
      setSessionBusy(null);
    }
  }

  async function signOutOtherSessions() {
    setSessionBusy("others");
    try {
      const res = await apiFetch<{ ok: boolean; removed: number }>("/api/sessions?scope=others", { method: "DELETE" });
      setSessions((prev) => (prev ? prev.filter((s) => s.current) : prev));
      toast(
        res.removed > 0 ? `Signed out ${pluralize(res.removed, "other session")}.` : "There were no other active sessions.",
        "success"
      );
      setSignOutAllOpen(false);
    } catch (err) {
      toast(errorMessage(err, "Couldn't sign out other sessions."), "error");
    } finally {
      setSessionBusy(null);
    }
  }

  async function signOutEverywhere() {
    setSessionBusy("all");
    try {
      await apiFetch("/api/sessions?scope=all", { method: "DELETE" });
      toast("Signed out of all devices.", "info");
      router.push("/login");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err, "Couldn't sign out everywhere."), "error");
      setSessionBusy(null);
    }
  }

  // ── Data: export + delete ────────────────────────────────────
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function deleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDeleteError(null);
    if (!deletePassword) {
      setDeleteError("Enter your password to confirm.");
      return;
    }
    if (deleteConfirm !== "DELETE") {
      setDeleteError('Type DELETE exactly to confirm.');
      return;
    }
    setDeleteBusy(true);
    try {
      await apiFetch<{ ok: boolean; message: string }>("/api/account/delete", {
        method: "POST",
        json: { password: deletePassword, confirm: "DELETE" },
      });
      toast("Your account has been deleted.", "info");
      router.push("/");
      router.refresh();
    } catch (err) {
      setDeleteError(errorMessage(err, "Couldn't delete your account."));
      setDeleteBusy(false);
    }
  }

  const otherSessions = (sessions ?? []).filter((s) => !s.current).length;
  const accentSaving = busyKey === "accent" || busyKey === "theme" || busyKey === "density" || busyKey === "reducedMotion";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <p className="eyebrow">
          <UserCog size={13} aria-hidden /> Preferences
        </p>
        <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Settings</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Appearance, notifications, shopping preferences, security and account data. Changes save automatically unless a section has a Save
          button.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start">
        {/* Section nav */}
        <nav aria-label="Settings sections" className="lg:sticky lg:top-[84px]">
          <ul className="scrollbar-none flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              return (
                <li key={s.id} className="shrink-0">
                  <a
                    href={`#${s.id}`}
                    onClick={() => setActiveSection(s.id)}
                    aria-current={activeSection === s.id ? "true" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition",
                      activeSection === s.id
                        ? "border-[color-mix(in_srgb,var(--accent)_35%,transparent)] bg-accent/10 text-accent-text"
                        : "border-transparent text-muted hover:bg-panel-2 hover:text-ink"
                    )}
                  >
                    <Icon size={15} aria-hidden /> {s.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0 space-y-5">
          {/* ── Appearance ─────────────────────────────────────── */}
          <section id="appearance" aria-labelledby="appearance-heading" className="card scroll-mt-24 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 id="appearance-heading" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
                  <Palette size={17} className="text-accent-text" aria-hidden /> Appearance
                </h2>
                <p className="mt-1 text-sm text-muted">Theme, accent color, spacing and motion. Saved to your account and applied instantly.</p>
              </div>
              {accentSaving && <Spinner size={16} className="text-faint" />}
            </div>

            {/* Theme */}
            <div className="mt-5">
              <p className="label">Theme</p>
              <div className="grid grid-cols-3 gap-2 sm:max-w-md" role="group" aria-label="Theme">
                {(
                  [
                    { id: "dark", label: "Dark", icon: Moon },
                    { id: "light", label: "Light", icon: Sun },
                    { id: "system", label: "System", icon: Monitor },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = prefs.theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void chooseTheme(t.id)}
                      aria-pressed={active}
                      disabled={busyKey !== null && busyKey !== "theme"}
                      className={cn(
                        "flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-bold transition",
                        active
                          ? "border-[color-mix(in_srgb,var(--accent)_55%,transparent)] bg-accent/10 text-accent-text"
                          : "border-line bg-panel-2 text-muted hover:border-[var(--line-strong)] hover:text-ink"
                      )}
                    >
                      <Icon size={15} aria-hidden /> {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Accent */}
            <div className="mt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="label !mb-0">Accent color</p>
                {!isPlus && (
                  <Link href="/subscription" className="link inline-flex items-center gap-1 text-xs">
                    <Crown size={12} aria-hidden /> Unlock all 5 accents with Plus
                  </Link>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {ACCENTS.map((a) => {
                  const active = prefs.accent === a.id;
                  const locked = a.plusOnly && !isPlus;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => void chooseAccent(a.id)}
                      aria-pressed={active}
                      aria-label={`${a.label} accent${locked ? " (DEAL HUNT PLUS)" : ""}`}
                      title={locked ? `${a.label} — DEAL HUNT PLUS accent` : a.label}
                      className={cn(
                        "group relative flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition",
                        active
                          ? "border-[color-mix(in_srgb,var(--accent)_55%,transparent)] bg-accent/10"
                          : "border-line bg-panel-2 hover:border-[var(--line-strong)]",
                        locked && "opacity-70"
                      )}
                    >
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/20"
                        style={{ backgroundColor: a.hex }}
                      >
                        {active && <Check size={13} strokeWidth={3} className="text-black/80" aria-hidden />}
                        {!active && locked && <Lock size={11} className="text-black/60" aria-hidden />}
                      </span>
                      <span className="min-w-0">
                        <span className={cn("block truncate text-xs font-bold", active ? "text-accent-text" : "text-ink")}>{a.label}</span>
                        <span className="flex items-center gap-1 text-[0.62rem] font-bold text-faint">
                          {a.plusOnly ? (
                            <>
                              <Crown size={9} className="text-[var(--warning)]" aria-hidden /> Plus
                            </>
                          ) : (
                            "Free"
                          )}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {!isPlus && (
                <p className="mt-2 text-[0.72rem] leading-relaxed text-faint">
                  Free includes Electric Green and Signal Blue. If you cancel Plus, your accent returns to Electric Green.
                </p>
              )}
            </div>

            {/* Density */}
            <div className="mt-5">
              <p className="label">Density</p>
              <div className="grid grid-cols-2 gap-2 sm:max-w-xs" role="group" aria-label="Density">
                {(
                  [
                    { id: "comfortable", label: "Comfortable" },
                    { id: "compact", label: "Compact" },
                  ] as const
                ).map((d) => {
                  const active = prefs.density === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => void chooseDensity(d.id)}
                      aria-pressed={active}
                      className={cn(
                        "rounded-xl border px-3 py-2.5 text-sm font-bold transition",
                        active
                          ? "border-[color-mix(in_srgb,var(--accent)_55%,transparent)] bg-accent/10 text-accent-text"
                          : "border-line bg-panel-2 text-muted hover:border-[var(--line-strong)] hover:text-ink"
                      )}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[0.72rem] text-faint">Compact tightens card padding and spacing on product grids.</p>
            </div>

            {/* Reduced motion */}
            <div className="mt-5 divide-y divide-[var(--line)] border-t border-line">
              <SwitchRow
                id="reduced-motion"
                title="Reduce motion"
                description="Minimize animations and transitions across the app. Your system's reduced-motion setting is always respected as well."
                checked={prefs.reducedMotion}
                onChange={(next) => void toggleReducedMotion(next)}
              />
            </div>
          </section>

          {/* ── Notifications ──────────────────────────────────── */}
          <section id="notifications" aria-labelledby="notifications-heading" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 id="notifications-heading" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
              <Bell size={17} className="text-accent-text" aria-hidden /> Notifications
            </h2>
            <p className="mt-1 text-sm text-muted">
              Choose which alerts land in your{" "}
              <Link href="/notifications" className="link">
                DEAL HUNT inbox
              </Link>
              . We don&apos;t send marketing email.
            </p>
            <div className="mt-2 divide-y divide-[var(--line)]">
              <SwitchRow
                id="notify-price-alerts"
                title="Price alerts"
                description="Notify me when a tracked product option's lowest listed price reaches my target — and, on Plus, whenever the lowest price falls further with any-drop alerts turned on."
                checked={prefs.notifyPriceAlerts}
                onChange={(next) =>
                  void toggleBool("notifyPriceAlerts", next, next ? "Price alert notifications on." : "Price alert notifications off.")
                }
              />
              <SwitchRow
                id="notify-wishlist"
                title={
                  <>
                    Wishlist price drops
                    {!isPlus && (
                      <span className="badge badge-plus">
                        <Crown size={10} aria-hidden /> Plus
                      </span>
                    )}
                  </>
                }
                description={
                  isPlus
                    ? "Notify me when a product in my wishlist drops in price at any retailer. Sent only when the product is also on your wishlist and nobody has already been alerted for it."
                    : "Wishlist price-drop notifications are delivered while DEAL HUNT PLUS is active. Your preference is saved either way."
                }
                checked={prefs.notifyWishlist}
                onChange={(next) =>
                  void toggleBool("notifyWishlist", next, next ? "Wishlist drop notifications on." : "Wishlist drop notifications off.")
                }
              />
              <SwitchRow
                id="notify-subscription"
                title="Subscription updates"
                description="Receipt-style notices in your inbox when Plus is activated, canceled, resumed or has a payment issue."
                checked={prefs.notifySubscription}
                onChange={(next) =>
                  void toggleBool("notifySubscription", next, next ? "Subscription notifications on." : "Subscription notifications off.")
                }
              />
            </div>
            <p className="mt-2 flex items-start gap-2 rounded-xl border border-dashed border-line bg-panel-2/60 px-3 py-2.5 text-[0.72rem] leading-relaxed text-faint">
              <Sparkles size={13} className="mt-0.5 shrink-0" aria-hidden />
              Alerts are only sent for real price changes in the catalog. Seeded products use sample demo prices, and those notifications say so.
            </p>
          </section>

          {/* ── Shopping preferences / privacy ─────────────────── */}
          <section id="shopping" aria-labelledby="shopping-heading" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 id="shopping-heading" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
              <SlidersHorizontal size={17} className="text-accent-text" aria-hidden /> Shopping preferences & privacy
            </h2>
            <p className="mt-1 text-sm text-muted">Control your search history and how DEAL HUNT personalizes your Home page.</p>

            <div className="mt-2 divide-y divide-[var(--line)]">
              <SwitchRow
                id="save-search-history"
                title="Save my search history"
                description="When on, searches you run from Discover are stored to your account and help power Trending searches. Turn off to stop recording your searches (anonymous, non-identifying analytics still count searches)."
                checked={prefs.saveSearchHistory}
                onChange={(next) =>
                  void toggleBool("saveSearchHistory", next, next ? "Search history on." : "Search history off — new searches won't be saved.")
                }
              />
              <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div>
                  <p className="text-sm font-bold text-ink">Clear search history</p>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">Permanently delete every search saved to your account.</p>
                </div>
                <button type="button" onClick={() => setClearHistoryOpen(true)} className="btn btn-secondary btn-sm shrink-0">
                  <Trash2 size={14} aria-hidden /> Clear history
                </button>
              </div>
            </div>

            <div className="divider my-5" />

            {!isPlus ? (
              <div className="rounded-2xl border border-dashed border-line bg-panel-2/60 p-5 text-center">
                <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--warning)_15%,transparent)] text-[var(--warning)]">
                  <Crown size={18} aria-hidden />
                </span>
                <h3 className="mt-3 font-display text-base font-bold text-ink">Personalized recommendations are a Plus feature</h3>
                <p className="mx-auto mt-1 max-w-lg text-sm leading-relaxed text-muted">
                  On Plus, Home includes a “Picked for you” section built from your preferred categories, brands, retailers, price range, saved
                  items and recent views. You can turn it off or edit it anytime.
                </p>
                <Link href="/subscription" className="btn btn-primary btn-sm mt-4">
                  <Crown size={13} aria-hidden /> Explore Plus · $15/mo
                </Link>
              </div>
            ) : (
              <form onSubmit={saveShopping} className="space-y-5">
                <SwitchRow
                  id="personalization"
                  title="Personalized recommendations"
                  description="Use my preferences, saved items and recent product views to choose the “Picked for you” products on Home. Turn off to stop personalization immediately."
                  checked={draft.personalization}
                  onChange={(next) => setDraft((d) => ({ ...d, personalization: next }))}
                  badge={<span className="badge badge-plus">Plus</span>}
                />

                <fieldset className={cn(!draft.personalization && "opacity-60")}>
                  <legend className="text-sm font-bold text-ink">Preferred categories</legend>
                  <p className="mt-0.5 text-xs text-muted">Choose up to 12 categories you shop most.</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {options.categories.map((c) => {
                      const on = draft.preferredCategories.includes(c.slug);
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          aria-pressed={on}
                          disabled={!draft.personalization}
                          onClick={() =>
                            setDraft((d) => ({ ...d, preferredCategories: toggleFromList(d.preferredCategories, c.slug, 12) }))
                          }
                          className={cn("chip", on && "chip-accent")}
                        >
                          {on && <Check size={12} aria-hidden />} {c.name}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className={cn(!draft.personalization && "opacity-60")}>
                  <legend className="text-sm font-bold text-ink">Preferred brands</legend>
                  <p className="mt-0.5 text-xs text-muted">Pick up to 20 brands from the catalog.</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {options.brands.map((b) => {
                      const on = draft.preferredBrands.includes(b);
                      return (
                        <button
                          key={b}
                          type="button"
                          aria-pressed={on}
                          disabled={!draft.personalization}
                          onClick={() => setDraft((d) => ({ ...d, preferredBrands: toggleFromList(d.preferredBrands, b, 20) }))}
                          className={cn("chip", on && "chip-accent")}
                        >
                          {on && <Check size={12} aria-hidden />} {b}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className={cn(!draft.personalization && "opacity-60")}>
                  <legend className="text-sm font-bold text-ink">Preferred retailers</legend>
                  <p className="mt-0.5 text-xs text-muted">Pick up to 20 retailers whose offers you prefer to see.</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {options.retailers.map((r) => {
                      const on = draft.preferredRetailers.includes(r.slug);
                      return (
                        <button
                          key={r.slug}
                          type="button"
                          aria-pressed={on}
                          disabled={!draft.personalization}
                          onClick={() =>
                            setDraft((d) => ({ ...d, preferredRetailers: toggleFromList(d.preferredRetailers, r.slug, 20) }))
                          }
                          className={cn("chip", on && "chip-accent")}
                        >
                          {on && <Check size={12} aria-hidden />} {r.name}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className={cn(!draft.personalization && "opacity-60")}>
                  <legend className="text-sm font-bold text-ink">Budget range</legend>
                  <p className="mt-0.5 text-xs text-muted">Optional. Leave blank for any price.</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <div className="relative w-[140px]">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-faint">$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={draft.minPrice}
                        disabled={!draft.personalization}
                        onChange={(e) => setDraft((d) => ({ ...d, minPrice: e.target.value }))}
                        className="input pl-7"
                        placeholder="Min"
                        aria-label="Minimum price in US dollars"
                      />
                    </div>
                    <span className="text-faint">to</span>
                    <div className="relative w-[140px]">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-faint">$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={draft.maxPrice}
                        disabled={!draft.personalization}
                        onChange={(e) => setDraft((d) => ({ ...d, maxPrice: e.target.value }))}
                        className="input pl-7"
                        placeholder="Max"
                        aria-label="Maximum price in US dollars"
                      />
                    </div>
                  </div>
                </fieldset>

                {shoppingError && (
                  <p role="alert" className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
                    {shoppingError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[0.72rem] text-faint">
                    {shoppingDirty ? "You have unsaved changes." : "Shopping preferences are saved to your account."}
                  </p>
                  <div className="flex items-center gap-2">
                    {shoppingDirty && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            personalization: prefs.personalization,
                            preferredCategories: prefs.preferredCategories,
                            preferredBrands: prefs.preferredBrands,
                            preferredRetailers: prefs.preferredRetailers,
                            minPrice: prefs.minPrice != null ? (prefs.minPrice / 100).toFixed(2).replace(/\.00$/, "") : "",
                            maxPrice: prefs.maxPrice != null ? (prefs.maxPrice / 100).toFixed(2).replace(/\.00$/, "") : "",
                          })
                        }
                        disabled={savingShopping}
                        className="btn btn-ghost"
                      >
                        Reset
                      </button>
                    )}
                    <button type="submit" disabled={!shoppingDirty || savingShopping} className="btn btn-primary">
                      {savingShopping ? <Spinner size={15} /> : <Save size={15} aria-hidden />} Save preferences
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>

          {/* ── Security ───────────────────────────────────────── */}
          <section id="security" aria-labelledby="security-heading" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 id="security-heading" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
              <ShieldCheck size={17} className="text-accent-text" aria-hidden /> Security
            </h2>
            <p className="mt-1 text-sm text-muted">
              Signed in as <strong className="text-ink">{profile.email}</strong>. Passwords are hashed with bcrypt and never stored in plain text.
            </p>

            {/* Password */}
            <form onSubmit={changePassword} className="mt-5 rounded-2xl border border-line bg-panel-2/50 p-4">
              <h3 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
                <KeyRound size={15} className="text-faint" aria-hidden /> Change password
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Use at least 8 characters with a letter and a number. Changing your password signs out every other device.
              </p>
              <div className="mt-3.5 grid gap-3.5 sm:grid-cols-3">
                <div>
                  <label htmlFor="current-password" className="label">
                    Current password
                  </label>
                  <input
                    id="current-password"
                    type={showPasswords ? "text" : "password"}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="input"
                    autoComplete="current-password"
                    maxLength={100}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="new-password" className="label">
                    New password
                  </label>
                  <input
                    id="new-password"
                    type={showPasswords ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="input"
                    autoComplete="new-password"
                    maxLength={100}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="confirm-password" className="label">
                    Confirm new password
                  </label>
                  <input
                    id="confirm-password"
                    type={showPasswords ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="input"
                    autoComplete="new-password"
                    maxLength={100}
                    required
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-muted">
                  <input
                    type="checkbox"
                    className="check"
                    checked={showPasswords}
                    onChange={(e) => setShowPasswords(e.target.checked)}
                  />
                  Show passwords
                </label>
                <button type="submit" disabled={passwordBusy} className="btn btn-primary btn-sm">
                  {passwordBusy ? <Spinner size={14} /> : <KeyRound size={14} aria-hidden />} Update password
                </button>
              </div>
              {passwordError && (
                <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden /> {passwordError}
                </p>
              )}
              {passwordMessage && (
                <p role="status" className="mt-3 rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--success)]">
                  {passwordMessage}
                </p>
              )}
            </form>

            {/* Sessions */}
            <div className="mt-5 rounded-2xl border border-line bg-panel-2/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-base font-bold tracking-tight text-ink">
                    <Laptop size={15} className="text-faint" aria-hidden /> Active sessions
                  </h3>
                  <p className="mt-1 text-xs text-muted">Devices currently signed in to your account. Sessions expire automatically after 30 days.</p>
                </div>
                <button
                  type="button"
                  onClick={() => void signOutOtherSessions()}
                  disabled={sessionBusy !== null || otherSessions === 0}
                  className="btn btn-secondary btn-sm"
                  title={otherSessions === 0 ? "No other active sessions" : "Sign out every device except this one"}
                >
                  {sessionBusy === "others" ? <Spinner size={14} /> : <ShieldAlert size={14} aria-hidden />} Sign out other devices
                </button>
              </div>

              {sessionsError && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
                  <span>{sessionsError}</span>
                  <button type="button" onClick={() => void loadSessions()} className="link text-xs">
                    Retry
                  </button>
                </div>
              )}

              {!sessions && !sessionsError && (
                <div className="mt-3 space-y-2">
                  <div className="skeleton h-14 w-full" />
                  <div className="skeleton h-14 w-full" />
                </div>
              )}

              {sessions && sessions.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {sessions.map((s) => {
                    const isMobile = /Android|iOS|iPhone|iPad/.test(s.device);
                    const Icon = isMobile ? Smartphone : Laptop;
                    const busy = sessionBusy === s.id;
                    return (
                      <li
                        key={s.id}
                        className={cn(
                          "flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5",
                          s.current ? "border-[color-mix(in_srgb,var(--accent)_30%,var(--line))] bg-accent/5" : "border-line bg-panel"
                        )}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-panel-3 text-muted">
                          <Icon size={16} aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-ink">
                            {s.device}
                            {s.current && <span className="badge badge-accent">This device</span>}
                          </p>
                          <p className="mt-0.5 text-[0.7rem] leading-relaxed text-faint">
                            Signed in {formatDateTime(s.createdAt)} · last active {timeAgo(s.lastSeenAt)} · expires{" "}
                            {formatDateTime(s.expiresAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void revokeSession(s)}
                          disabled={sessionBusy !== null}
                          className="btn btn-ghost btn-sm text-faint hover:text-[var(--danger)]"
                          aria-label={`Sign out ${s.device}${s.current ? " (this device)" : ""}`}
                        >
                          {busy ? <Spinner size={14} /> : <Trash2 size={14} aria-hidden />} Sign out
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {sessions && sessions.length > 0 && (
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSignOutAllOpen(true)}
                    disabled={sessionBusy !== null}
                    className="btn btn-ghost btn-sm text-faint hover:text-[var(--danger)]"
                  >
                    Sign out of all devices, including this one
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* ── Data & account ─────────────────────────────────── */}
          <section id="data" aria-labelledby="data-heading" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 id="data-heading" className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
              <Download size={17} className="text-accent-text" aria-hidden /> Data & account
            </h2>
            <p className="mt-1 text-sm text-muted">Take your data with you, or close your account. You stay in control.</p>

            <div className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-panel-2/50 p-4">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-ink">Export your data</h3>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
                  Download a JSON file with your profile, preferences, subscription summary, wishlist, collections, price alerts, notifications,
                  search history, saved prompts and payment events. Secrets like password hashes are never included.
                </p>
              </div>
              <a href="/api/account/export" download className="btn btn-secondary btn-sm shrink-0">
                <Download size={14} aria-hidden /> Download JSON
              </a>
            </div>

            <div className="mt-4 rounded-2xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_6%,transparent)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--danger)]">
                    <ShieldAlert size={15} aria-hidden /> Delete account
                  </h3>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
                    Permanently deletes your profile, wishlist, collections, alerts, notifications, saved prompts, search history, sessions and
                    prompt conversations. This cannot be undone.
                  </p>
                  {profile.isAdmin && (
                    <p className="mt-2 rounded-xl border border-dashed border-[var(--warn-line)] bg-[var(--warn-bg)] px-3 py-2 text-[0.72rem] leading-relaxed text-[var(--warn-ink)]">
                      You&apos;re signed in as an administrator. If you&apos;re the only admin, promote another account first or account deletion
                      will be blocked. {profile.email === "admin@dealhunt.demo" ? "This is the seeded demo admin account." : ""}
                    </p>
                  )}
                </div>
                <button type="button" onClick={() => setDeleteOpen(true)} className="btn btn-danger btn-sm shrink-0">
                  <Trash2 size={14} aria-hidden /> Delete account…
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Clear search history modal */}
      <Modal
        open={clearHistoryOpen}
        onClose={() => {
          if (!clearHistoryBusy) setClearHistoryOpen(false);
        }}
        title="Clear search history?"
        size="sm"
      >
        <p className="text-sm leading-relaxed text-muted">
          This deletes every search saved to your account. Trending searches are based on aggregated counts and aren&apos;t affected. This
          can&apos;t be undone.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setClearHistoryOpen(false)} disabled={clearHistoryBusy} className="btn btn-ghost">
            Cancel
          </button>
          <button type="button" onClick={() => void clearSearchHistory()} disabled={clearHistoryBusy} className="btn btn-danger">
            {clearHistoryBusy ? <Spinner size={15} /> : <Trash2 size={15} aria-hidden />} Clear history
          </button>
        </div>
      </Modal>

      {/* Sign out everywhere modal */}
      <Modal
        open={signOutAllOpen}
        onClose={() => {
          if (sessionBusy === null) setSignOutAllOpen(false);
        }}
        title="Sign out of all devices?"
        size="sm"
      >
        <p className="text-sm leading-relaxed text-muted">
          Every active session, including this one, will be signed out. You&apos;ll need to sign in again with your password.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setSignOutAllOpen(false)} disabled={sessionBusy !== null} className="btn btn-ghost">
            Cancel
          </button>
          <button type="button" onClick={() => void signOutEverywhere()} disabled={sessionBusy !== null} className="btn btn-danger">
            {sessionBusy === "all" ? <Spinner size={15} /> : <ShieldAlert size={15} aria-hidden />} Sign out everywhere
          </button>
        </div>
      </Modal>

      {/* Delete account modal */}
      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleteBusy) {
            setDeleteOpen(false);
            setDeleteError(null);
            setDeletePassword("");
            setDeleteConfirm("");
          }
        }}
        title="Delete your DEAL HUNT account?"
        description="This is permanent. All your saved items, alerts, notifications, prompts and history will be erased."
        size="sm"
      >
        <form onSubmit={deleteAccount} className="space-y-4">
          <div className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] px-3 py-2.5 text-xs leading-relaxed text-muted">
            {plan.provider === "stripe" && isPlus ? (
              <>
                You have an active Stripe subscription. Deleting your account does <strong className="text-ink">not</strong> automatically cancel
                billing in Stripe — cancel Plus first from the Subscription page.
              </>
            ) : (
              <>
                This immediately removes your account and personal data. It can&apos;t be undone or recovered.
              </>
            )}
          </div>
          <div>
            <label htmlFor="delete-password" className="label">
              Your password
            </label>
            <input
              id="delete-password"
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              className="input"
              autoComplete="current-password"
              maxLength={100}
              required
            />
          </div>
          <div>
            <label htmlFor="delete-confirm" className="label">
              Type <span className="font-extrabold text-ink">DELETE</span> to confirm
            </label>
            <input
              id="delete-confirm"
              type="text"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              className="input"
              placeholder="DELETE"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
            />
          </div>
          {deleteError && (
            <p role="alert" className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
              {deleteError}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDeleteOpen(false);
                setDeleteError(null);
                setDeletePassword("");
                setDeleteConfirm("");
              }}
              disabled={deleteBusy}
              className="btn btn-ghost"
            >
              Keep my account
            </button>
            <button
              type="submit"
              disabled={deleteBusy || deleteConfirm !== "DELETE" || !deletePassword}
              className="btn btn-danger"
            >
              {deleteBusy ? <Spinner size={15} /> : <Trash2 size={15} aria-hidden />} Permanently delete account
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
