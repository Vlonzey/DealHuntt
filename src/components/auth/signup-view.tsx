"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Check,
  Eye,
  EyeOff,
  FlaskConical,
  Mail,
  MailCheck,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { Spinner } from "@/components/ui/bits";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/format";

interface SignupResult {
  ok: boolean;
  user: { id: string; email: string; displayName: string };
  emailDelivered: boolean;
  devVerifyLink: string | null;
  next: string;
}

const RULES = [
  { id: "length", label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { id: "letter", label: "Contains a letter", test: (p: string) => /[A-Za-z]/.test(p) },
  { id: "number", label: "Contains a number", test: (p: string) => /[0-9]/.test(p) },
];

export function SignupView() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accept, setAccept] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const [result, setResult] = useState<SignupResult | null>(null);

  const passed = useMemo(() => RULES.map((r) => ({ ...r, ok: r.test(password) })), [password]);
  const passwordOk = passed.every((r) => r.ok);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setEmailTaken(false);
    const name = displayName.trim();
    const addr = email.trim().toLowerCase();
    if (name.length < 2) {
      setError("Enter your name (at least 2 characters).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!passwordOk) {
      setError("Your password needs at least 8 characters, including a letter and a number.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords don't match.");
      return;
    }
    if (!accept) {
      setError("Please accept the terms to create an account.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<SignupResult>("/api/auth/signup", {
        method: "POST",
        json: { displayName: name, email: addr, password, acceptTerms: true },
      });
      setResult(res);
    } catch (err) {
      setError(errorMessage(err, "We couldn't create your account. Please try again."));
      const anyErr = err as { code?: string };
      if (anyErr?.code === "EMAIL_TAKEN") setEmailTaken(true);
    } finally {
      setBusy(false);
    }
  }

  // ── Success state ──────────────────────────────────────────
  if (result) {
    const dev = result.devVerifyLink;
    return (
      <div className="card p-6 text-center sm:p-7">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-[var(--success)]">
          <BadgeCheck size={26} aria-hidden />
        </span>
        <h1 className="display-lg mt-4 text-2xl text-ink sm:text-3xl">Welcome to DEAL HUNT, {result.user.displayName.split(" ")[0]}!</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
          Your free account is ready and you&apos;re already signed in. We also created your username from your email — you can change it anytime in
          Profile.
        </p>

        {dev ? (
          <div className="mt-5 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-4 text-left">
            <p className="flex items-start gap-2.5 text-xs leading-relaxed text-muted">
              <FlaskConical size={15} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
              <span>
                <strong className="text-ink">Email delivery isn&apos;t configured on this deployment</strong>, so your verification link is shown here
                instead of being emailed. In production with Resend configured, it arrives in your inbox.
              </span>
            </p>
            <a href={dev} className="btn btn-secondary btn-sm mt-3 w-full">
              <MailCheck size={14} aria-hidden /> Verify my email now
            </a>
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border border-line bg-panel-2 p-4 text-left">
            <p className="flex items-start gap-2.5 text-xs leading-relaxed text-muted">
              <Mail size={15} className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
              <span>
                <strong className="text-ink">Check your inbox.</strong> We sent a verification link to {result.user.email}. You can keep using DEAL
                HUNT right away; verifying just helps secure your account.
              </span>
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              router.replace(result.next || "/");
              router.refresh();
            }}
            className="btn btn-primary w-full"
          >
            Continue to DEAL HUNT <ArrowRight size={15} aria-hidden />
          </button>
          {dev && (
            <button
              type="button"
              onClick={() => {
                router.replace("/");
                router.refresh();
              }}
              className="btn btn-ghost btn-sm w-full text-muted"
            >
              Skip for now — I&apos;ll verify later from Profile
            </button>
          )}
        </div>
      </div>
    );
  }

  // ── Form ───────────────────────────────────────────────────
  return (
    <div>
      <p className="eyebrow">
        <UserPlus size={13} aria-hidden /> Free forever plan
      </p>
      <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Create your account</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Save products across retailers, track up to 3 prices with target alerts and try Deal Prompt. No card required.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="signup-name" className="label">
            Display name
          </label>
          <input
            id="signup-name"
            name="name"
            type="text"
            autoComplete="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Alex Morgan"
            className="input"
            maxLength={60}
            autoFocus
            required
          />
        </div>

        <div>
          <label htmlFor="signup-email" className="label">
            Email address
          </label>
          <input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="input"
            maxLength={160}
            required
          />
        </div>

        <div>
          <label htmlFor="signup-password" className="label">
            Password
          </label>
          <div className="relative">
            <input
              id="signup-password"
              name="new-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a password"
              className="input pr-11"
              maxLength={100}
              aria-describedby="password-rules"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-faint transition hover:bg-panel-3 hover:text-ink"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <ul id="password-rules" className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {passed.map((r) => (
              <li
                key={r.id}
                className={cn(
                  "inline-flex items-center gap-1 text-[0.7rem] font-semibold transition",
                  password.length === 0 ? "text-faint" : r.ok ? "text-[var(--success)]" : "text-muted"
                )}
              >
                {password.length > 0 && r.ok ? <Check size={12} aria-hidden /> : <span className="h-1 w-1 rounded-full bg-current" aria-hidden />}
                {r.label}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <label htmlFor="signup-confirm" className="label">
            Confirm password
          </label>
          <input
            id="signup-confirm"
            name="confirm-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Repeat your password"
            className={cn("input", confirm.length > 0 && confirm !== password && "input-error")}
            maxLength={100}
            required
          />
          {confirm.length > 0 && confirm !== password && (
            <p className="mt-1 text-[0.7rem] font-semibold text-[var(--danger)]">Passwords don&apos;t match yet.</p>
          )}
        </div>

        <div className="flex items-start gap-2.5">
          <input
            id="signup-terms"
            type="checkbox"
            className="check mt-0.5"
            checked={accept}
            onChange={(e) => setAccept(e.target.checked)}
            required
          />
          <label htmlFor="signup-terms" className="text-xs leading-relaxed text-muted">
            I agree to the{" "}
            <button type="button" onClick={() => setTermsOpen(true)} className="link font-bold">
              DEAL HUNT terms
            </button>{" "}
            and the DEAL HUNT terms, including how verified retailer data and optional PLUS billing work.
          </label>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2.5 text-xs font-semibold leading-relaxed text-[var(--danger)]"
          >
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              {error}{" "}
              {emailTaken && (
                <Link href="/login" className="underline underline-offset-2">
                  Sign in instead
                </Link>
              )}
            </span>
          </div>
        )}

        <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full">
          {busy ? <Spinner size={16} /> : <UserPlus size={16} aria-hidden />}
          {busy ? "Creating your account…" : "Create free account"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="link font-bold">
          Sign in
        </Link>
      </p>

      <p className="mt-5 flex items-start gap-2 rounded-xl border border-dashed border-line px-3 py-2.5 text-[0.7rem] leading-relaxed text-faint">
        <ShieldCheck size={13} className="mt-0.5 shrink-0" aria-hidden /> Passwords are hashed with bcrypt and never stored in plain text. We don&apos;t
        ask for a card on signup, and DEAL HUNT PLUS is always optional.
      </p>

      {/* Terms modal */}
      <Modal open={termsOpen} onClose={() => setTermsOpen(false)} title="DEAL HUNT terms — the short version" size="md">
        <div className="space-y-3 text-sm leading-relaxed text-muted">
          <p>
            <strong className="text-ink">1. Verified offers.</strong> DEAL HUNT only displays offers synced from connected retailers and official product
            APIs. Prices, availability and shipping are recorded with the time they were last verified, and anything that has not been synced is shown as
            unavailable rather than estimated.
          </p>
          <p>
            <strong className="text-ink">2. Real integrations only.</strong> Live prices appear only when an administrator connects an authorized, licensed
            retailer feed or an official product API. DEAL HUNT never scrapes retailer websites and never invents discounts.
          </p>
          <p>
            <strong className="text-ink">3. Your account.</strong> Provide accurate details and keep your password private. You can export or delete your
            data anytime from Settings. Verification and password-reset emails are sent when an email provider is configured.
          </p>
          <p>
            <strong className="text-ink">4. Subscriptions.</strong> DEAL HUNT PLUS is $15.00/month when Stripe billing is configured. Where payment keys
            aren&apos;t configured, PLUS is only available when granted by an administrator, no charge is made, and you can cancel anytime.
          </p>
          <p>
            <strong className="text-ink">5. Acceptable use.</strong> Don&apos;t abuse the service, attempt to bypass limits, or use automated tools to
            overload it. Rate limits protect everyone.
          </p>
          <p>
            <strong className="text-ink">6. No warranty.</strong> Price data is provided as-is for comparison. Always confirm the final price on the
            retailer&apos;s site before purchasing.
          </p>
        </div>
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={() => setTermsOpen(false)} className="btn btn-primary btn-sm">
            <Check size={14} aria-hidden /> Got it
          </button>
        </div>
      </Modal>
    </div>
  );
}
