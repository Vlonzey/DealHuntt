"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  AtSign,
  BadgeCheck,
  Bell,
  Bookmark,
  Check,
  Crown,
  ExternalLink,
  Heart,
  LineChart,
  Mail,
  MailWarning,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { AVATAR_OPTIONS } from "@/lib/constants";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn, formatDate, formatDateTime, pluralize, timeAgo } from "@/lib/format";
import { buildDiscoverUrlFromSavedFilters } from "@/lib/prompt-links";
import { Avatar, Spinner } from "@/components/ui/bits";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/empty-state";
import { useToast } from "@/components/providers/toast";

export interface SavedPromptRow {
  id: string;
  kind: string;
  title: string;
  prompt: string;
  filters: Record<string, unknown>;
  createdAt: string;
  lastRunAt: string | null;
}

export interface ProfileData {
  profile: {
    displayName: string;
    username: string;
    email: string;
    avatarUrl: string | null;
    role: string;
    emailVerified: boolean;
    createdAt: string;
  };
  plan: {
    effectivePlan: "FREE" | "PLUS";
    isPlus: boolean;
    statusLabel: string;
    provider: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  };
  limits: {
    savedPrompts: number;
    wishlist: number;
    collections: number;
    tracker: number;
    dealPromptMessages: number;
    historyDays: number;
    isPlus: boolean;
  };
  counts: {
    wishlist: number;
    alerts: number;
    collections: number;
    notifications: number;
    savedPrompts: number;
  };
  savedPrompts: SavedPromptRow[];
}

export function ProfileView({ data }: { data: ProfileData }) {
  const { toast } = useToast();
  const { profile, plan, limits, counts } = data;

  // ── Profile editing ──────────────────────────────────────────
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savedProfile, setSavedProfile] = useState({
    displayName: profile.displayName,
    username: profile.username,
    avatarUrl: profile.avatarUrl,
  });

  const profileDirty =
    displayName.trim() !== savedProfile.displayName ||
    username.trim().toLowerCase() !== savedProfile.username ||
    avatarUrl !== savedProfile.avatarUrl;

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const name = displayName.trim();
    const handle = username.trim().toLowerCase();
    if (name.length < 2) {
      setProfileError("Enter your name (at least 2 characters).");
      return;
    }
    if (!/^[a-z0-9_]{3,24}$/.test(handle)) {
      setProfileError("Username must be 3–24 characters using lowercase letters, numbers and underscores.");
      return;
    }
    setSavingProfile(true);
    setProfileError(null);
    try {
      const res = await apiFetch<{ ok: boolean; user: { displayName: string; username: string; avatarUrl: string | null } }>("/api/profile", {
        method: "PATCH",
        json: { displayName: name, username: handle, avatarUrl },
      });
      setSavedProfile(res.user);
      setDisplayName(res.user.displayName);
      setUsername(res.user.username);
      setAvatarUrl(res.user.avatarUrl);
      toast("Profile updated.", "success");
    } catch (err) {
      setProfileError(errorMessage(err, "Couldn't update your profile."));
    } finally {
      setSavingProfile(false);
    }
  }

  // ── Email verification ───────────────────────────────────────
  const [verified, setVerified] = useState(profile.emailVerified);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<{ message: string; link: string | null } | null>(null);

  async function resendVerification() {
    setVerifyBusy(true);
    setVerifyNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; alreadyVerified?: boolean; message: string; devLink?: string | null }>(
        "/api/auth/resend-verification",
        { method: "POST", json: {} }
      );
      if (res.alreadyVerified) {
        setVerified(true);
        toast(res.message, "success");
      } else {
        setVerifyNotice({ message: res.message, link: res.devLink ?? null });
        toast(res.devLink ? "Verification link ready below." : "Verification email sent.", "success");
      }
    } catch (err) {
      toast(errorMessage(err, "Couldn't send the verification email."), "error");
    } finally {
      setVerifyBusy(false);
    }
  }

  // ── Saved prompts ────────────────────────────────────────────
  const [prompts, setPrompts] = useState<SavedPromptRow[]>(data.savedPrompts);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SavedPromptRow | null>(null);
  const canSave = limits.savedPrompts > 0 && plan.isPlus;

  async function deletePrompt(p: SavedPromptRow) {
    setDeleting(p.id);
    try {
      await apiFetch(`/api/saved-prompts/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      setPrompts((prev) => prev.filter((x) => x.id !== p.id));
      toast("Saved prompt removed.", "success");
      setConfirmDelete(null);
    } catch (err) {
      toast(errorMessage(err, "Couldn't remove that saved item."), "error");
    } finally {
      setDeleting(null);
    }
  }

  function markRun(p: SavedPromptRow) {
    fetch(`/api/saved-prompts/${encodeURIComponent(p.id)}`, { method: "PATCH" }).catch(() => undefined);
  }

  const periodEnd = plan.currentPeriodEnd
    ? formatDate(plan.currentPeriodEnd, { month: "long", day: "numeric", year: "numeric" })
    : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">
            <UserIcon size={13} aria-hidden /> Account
          </p>
          <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Your profile</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Manage how you appear on DEAL HUNT and revisit the prompts and searches you&apos;ve saved.
          </p>
        </div>
        <Link href="/settings" className="btn btn-secondary">
          Settings & security <ArrowRight size={15} aria-hidden />
        </Link>
      </div>

      {/* Identity banner */}
      <section className="card relative overflow-hidden p-5 sm:p-6">
        {plan.isPlus && <div className="plus-card-gradient pointer-events-none absolute inset-0 opacity-70" aria-hidden />}
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar src={avatarUrl} name={displayName || savedProfile.displayName} size={80} className="!text-2xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl font-bold tracking-tight text-ink">{savedProfile.displayName}</h2>
              {plan.isPlus ? (
                <span className="badge badge-plus">
                  <Crown size={11} aria-hidden /> DEAL HUNT PLUS
                </span>
              ) : (
                <span className="badge badge-soft">Free plan</span>
              )}
              {profile.role === "ADMIN" && <span className="badge badge-accent">Administrator</span>}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <span className="inline-flex items-center gap-1 font-semibold">
                <AtSign size={13} className="text-faint" aria-hidden />
                {savedProfile.username}
              </span>
              <span className="inline-flex items-center gap-1">
                <Mail size={13} className="text-faint" aria-hidden />
                {profile.email}
              </span>
              {verified ? (
                <span className="badge badge-success">
                  <BadgeCheck size={11} aria-hidden /> Verified
                </span>
              ) : (
                <span className="badge badge-demo">
                  <MailWarning size={11} aria-hidden /> Email unverified
                </span>
              )}
            </p>
            <p className="mt-2 text-xs text-faint">
              Member since {formatDate(profile.createdAt, { month: "long", day: "numeric", year: "numeric" })}
              {profile.role === "ADMIN" && (
                <>
                  {" · "}
                  <Link href="/admin" className="link">
                    Open admin console
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="shrink-0">
            {plan.isPlus ? (
              <Link href="/subscription" className="btn btn-secondary btn-sm">
                Manage Plus
              </Link>
            ) : (
              <Link href="/subscription" className="btn btn-primary btn-sm">
                <Crown size={13} aria-hidden /> Go Plus · $15/mo
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Verify email banner */}
      {!verified && (
        <section className="flex flex-col gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <MailWarning size={18} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
            <div className="text-sm leading-relaxed">
              <p className="font-display text-sm font-bold text-ink">Verify your email address</p>
              <p className="mt-0.5 text-xs text-muted">
                {verifyNotice
                  ? verifyNotice.message
                  : "We sent a verification link when you signed up. Verifying helps secure your account and recover it if you forget your password."}
              </p>
              {verifyNotice?.link && (
                <a href={verifyNotice.link} className="btn btn-primary btn-sm mt-2.5">
                  <BadgeCheck size={14} aria-hidden /> Open verification link
                </a>
              )}
            </div>
          </div>
          <button type="button" onClick={() => void resendVerification()} disabled={verifyBusy} className="btn btn-secondary btn-sm shrink-0">
            {verifyBusy ? <Spinner size={14} /> : <Mail size={14} aria-hidden />} {verifyNotice ? "Send again" : "Resend verification email"}
          </button>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        {/* Edit profile + saved prompts */}
        <div className="min-w-0 space-y-5">
          <form onSubmit={saveProfile} className="card p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold tracking-tight text-ink">Edit profile</h2>
            <p className="mt-1 text-sm text-muted">Your email address is used to sign in and can&apos;t be changed here.</p>

            <div className="mt-5">
              <p className="label">Avatar</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setAvatarUrl(null)}
                  aria-pressed={avatarUrl === null}
                  aria-label="Use my initials as avatar"
                  title="Initials"
                  className={cn(
                    "flex h-14 w-14 items-center justify-center rounded-full border-2 bg-panel-2 font-display text-sm font-bold text-muted transition",
                    avatarUrl === null ? "border-[var(--accent)] ring-2 ring-[color-mix(in_srgb,var(--accent)_25%,transparent)]" : "border-line hover:border-[var(--line-strong)]"
                  )}
                >
                  {savedProfile.displayName
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() ?? "")
                    .join("") || "DH"}
                </button>
                {AVATAR_OPTIONS.map((url, i) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setAvatarUrl(url)}
                    aria-pressed={avatarUrl === url}
                    aria-label={`Choose avatar ${i + 1}`}
                    className={cn(
                      "relative h-14 w-14 overflow-hidden rounded-full border-2 transition",
                      avatarUrl === url ? "border-[var(--accent)] ring-2 ring-[color-mix(in_srgb,var(--accent)_25%,transparent)]" : "border-line hover:border-[var(--line-strong)]"
                    )}
                  >
                    <img src={url} alt="" width={56} height={56} className="h-full w-full object-cover" />
                    {avatarUrl === url && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                        <Check size={18} className="text-white" aria-hidden />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-name" className="label">
                  Display name
                </label>
                <input
                  id="profile-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  className="input"
                  autoComplete="name"
                  required
                />
              </div>
              <div>
                <label htmlFor="profile-username" className="label">
                  Username
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-faint">@</span>
                  <input
                    id="profile-username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase())}
                    maxLength={24}
                    className="input pl-7"
                    autoComplete="username"
                    pattern="[a-z0-9_]{3,24}"
                    required
                  />
                </div>
                <p className="mt-1 text-[0.7rem] text-faint">3–24 characters · lowercase letters, numbers, underscores</p>
              </div>
            </div>

            <div className="mt-5">
              <label htmlFor="profile-email" className="label">
                Email address
              </label>
              <input id="profile-email" value={profile.email} readOnly disabled className="input" />
            </div>

            {profileError && (
              <p role="alert" className="mt-4 rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
                {profileError}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              {profileDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setDisplayName(savedProfile.displayName);
                    setUsername(savedProfile.username);
                    setAvatarUrl(savedProfile.avatarUrl);
                    setProfileError(null);
                  }}
                  disabled={savingProfile}
                  className="btn btn-ghost"
                >
                  Reset
                </button>
              )}
              <button type="submit" disabled={!profileDirty || savingProfile} className="btn btn-primary">
                {savingProfile ? <Spinner size={15} /> : <Save size={15} aria-hidden />} Save changes
              </button>
            </div>
          </form>

          {/* Saved prompts */}
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
                  <Bookmark size={17} className="text-accent-text" aria-hidden /> Saved prompts & searches
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {canSave
                    ? `${pluralize(prompts.length, "saved item")} · ${counts.savedPrompts} of ${limits.savedPrompts} used on Plus`
                    : "Saved prompts and saved searches are a DEAL HUNT PLUS feature."}
                </p>
              </div>
              {canSave && (
                <Link href="/deal-prompt" className="btn btn-secondary btn-sm">
                  <Sparkles size={14} aria-hidden /> New prompt
                </Link>
              )}
            </div>

            {!canSave ? (
              <div className="mt-4 rounded-2xl border border-dashed border-line bg-panel-2/60 px-4 py-6 text-center">
                <Crown size={22} className="mx-auto text-[var(--warning)]" aria-hidden />
                <p className="mt-2 font-display text-base font-bold text-ink">Keep your best searches one click away</p>
                <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted">
                  Plus includes up to 100 saved prompts and saved searches, so you can re-run a Deal Prompt conversation or reopen a Discover
                  search whenever you like.
                </p>
                <Link href="/subscription" className="btn btn-primary btn-sm mt-4">
                  <Crown size={13} aria-hidden /> Explore Plus · $15/mo
                </Link>
              </div>
            ) : prompts.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  kind="prompt"
                  title="No saved prompts yet"
                  description="Ask Deal Prompt something useful, then choose “Save prompt” on the answer. Saved Discover searches appear here too."
                  action={
                    <Link href="/deal-prompt" className="btn btn-primary">
                      <Sparkles size={15} aria-hidden /> Open Deal Prompt
                    </Link>
                  }
                />
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {prompts.map((p) => (
                  <li key={p.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-panel-2 p-3.5 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="badge badge-soft">{p.kind === "SEARCH" ? "Discover search" : "Deal Prompt"}</span>
                        <span className="text-[0.68rem] font-semibold text-faint">
                          {p.lastRunAt ? `Last run ${timeAgo(p.lastRunAt)}` : `Saved ${timeAgo(p.createdAt)}`} ·{" "}
                          {formatDateTime(p.lastRunAt ?? p.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 break-words text-sm font-bold text-ink">{p.title}</p>
                      <p className="mt-0.5 break-words text-xs leading-relaxed text-muted">{p.prompt}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {p.kind === "SEARCH" || !("query" in p.filters) ? (
                        <Link
                          href={buildDiscoverUrlFromSavedFilters(p.filters)}
                          onClick={() => markRun(p)}
                          className="btn btn-primary btn-sm"
                        >
                          <ExternalLink size={13} aria-hidden /> Open search
                        </Link>
                      ) : (
                        <Link
                          href={`/deal-prompt?q=${encodeURIComponent(p.prompt)}`}
                          onClick={() => markRun(p)}
                          className="btn btn-primary btn-sm"
                        >
                          <Play size={13} aria-hidden /> Run prompt
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(p)}
                        disabled={deleting === p.id}
                        className="btn btn-ghost btn-icon btn-sm text-faint hover:text-[var(--danger)]"
                        aria-label={`Delete saved prompt ${p.title}`}
                        title="Delete"
                      >
                        {deleting === p.id ? <Spinner size={14} /> : <Trash2 size={15} />}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {canSave && prompts.length > 0 && (
              <p className="mt-3 text-[0.72rem] leading-relaxed text-faint">
                Running a saved prompt always searches the connected retailer catalog again, so results reflect the latest synced offers.
              </p>
            )}
          </section>
        </div>

        {/* Sidebar: plan + activity */}
        <aside className="space-y-4 lg:sticky lg:top-[84px]">
          <section className={cn("card p-4", plan.isPlus && "plus-card-gradient")}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold tracking-tight text-ink">Your plan</h2>
              {plan.isPlus ? <span className="badge badge-plus">Plus</span> : <span className="badge badge-soft">Free</span>}
            </div>
            <p className="mt-2 text-sm font-bold text-ink">{plan.isPlus ? "DEAL HUNT PLUS · $15.00/month" : "Free · $0 forever"}</p>
            <p className="mt-0.5 text-xs text-muted">
              {plan.isPlus
                ? plan.cancelAtPeriodEnd
                  ? `Canceled · Plus active until ${periodEnd ?? "the end of the period"}`
                  : periodEnd
                    ? `Renews ${periodEnd} · ${plan.statusLabel}`
                    : plan.statusLabel
                : "No trial timer. Limits reset only when you change plan."}
            </p>
            <p className="mt-1 text-[0.7rem] text-faint">
              {plan.provider === "stripe" ? "Billed via Stripe" : plan.provider === "admin" ? "Granted by an administrator" : "No paid billing on this account"}
            </p>
            <Link href="/subscription" className="btn btn-secondary btn-sm mt-3 w-full">
              {plan.isPlus ? "Manage subscription" : "Compare plans"} <ArrowRight size={13} aria-hidden />
            </Link>
          </section>

          <section className="card p-4">
            <h2 className="font-display text-base font-bold tracking-tight text-ink">At a glance</h2>
            <ul className="mt-3 space-y-2.5 text-sm">
              <li className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-muted">
                  <Heart size={15} className="text-faint" aria-hidden /> Wishlist saves
                </span>
                <span className="font-bold text-ink">
                  {counts.wishlist}
                  <span className="text-xs font-semibold text-faint"> / {limits.wishlist >= 10_000 ? "∞" : limits.wishlist}</span>
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-muted">
                  <LineChart size={15} className="text-faint" aria-hidden /> Price alerts
                </span>
                <span className="font-bold text-ink">
                  {counts.alerts}
                  <span className="text-xs font-semibold text-faint"> / {limits.tracker}</span>
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-muted">
                  <Bell size={15} className="text-faint" aria-hidden /> Notifications
                </span>
                <span className="font-bold text-ink">{counts.notifications}</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-muted">
                  <RotateCcw size={15} className="text-faint" aria-hidden /> Prompt length
                </span>
                <span className="font-bold text-ink">{limits.dealPromptMessages} / conversation</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-muted">
                  <Sparkles size={15} className="text-faint" aria-hidden /> Price history
                </span>
                <span className="font-bold text-ink">{limits.historyDays} days</span>
              </li>
            </ul>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link href="/wishlist" className="btn btn-secondary btn-sm">
                Wishlist
              </Link>
              <Link href="/price-tracker" className="btn btn-secondary btn-sm">
                Tracker
              </Link>
            </div>
          </section>

          <section className="card-flat p-4 text-xs leading-relaxed text-muted">
            <h2 className="font-display text-sm font-bold text-ink">Privacy & data</h2>
            <p className="mt-1.5">
              Export or delete your data, manage active sessions and change your password from Settings.
            </p>
            <Link href="/settings#data" className="link mt-2 inline-flex items-center gap-1 font-bold">
              Go to Settings <ArrowRight size={12} aria-hidden />
            </Link>
          </section>
        </aside>
      </div>

      {/* Delete saved prompt confirm */}
      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        title="Delete this saved prompt?"
        size="sm"
      >
        <p className="text-sm leading-relaxed text-muted">
          <strong className="text-ink">{confirmDelete?.title}</strong> will be removed from your saved prompts. This can&apos;t be undone.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button type="button" onClick={() => setConfirmDelete(null)} disabled={deleting !== null} className="btn btn-ghost">
            Keep it
          </button>
          <button
            type="button"
            onClick={() => confirmDelete && void deletePrompt(confirmDelete)}
            disabled={deleting !== null}
            className="btn btn-danger"
          >
            {deleting ? <Spinner size={15} /> : <Trash2 size={15} aria-hidden />} Delete prompt
          </button>
        </div>
      </Modal>
    </div>
  );
}
