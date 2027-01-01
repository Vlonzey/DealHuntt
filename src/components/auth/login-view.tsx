"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Eye, EyeOff, LogIn } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { Spinner } from "@/components/ui/bits";

export function LoginView({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextLabel = next !== "/" && next !== "/discover" && next !== "/home" ? next.split("?")[0] : null;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError("Enter your email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; next: string; user: { displayName: string; role: string } }>("/api/auth/login", {
        method: "POST",
        json: { email: trimmed, password, next },
      });
      // Re-render server components for the signed-in user, then go to the requested page.
      router.replace(res.next || "/");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "We couldn't sign you in. Please try again."));
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="eyebrow">
        <LogIn size={13} aria-hidden /> Welcome back
      </p>
      <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Sign in to DEAL HUNT</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Pick up where you left off — your wishlist, price alerts, saved prompts and settings are waiting.
      </p>

      {nextLabel && (
        <p className="mt-4 rounded-xl border border-line bg-panel-2 px-3 py-2 text-xs font-semibold text-muted">
          Sign in to continue to <span className="font-mono text-ink">{nextLabel}</span>
        </p>
      )}

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="label">
            Email address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="input"
            maxLength={160}
            autoFocus
            required
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="login-password" className="label">
              Password
            </label>
            <Link
              href={email.trim() ? `/forgot-password?email=${encodeURIComponent(email.trim().toLowerCase())}` : "/forgot-password"}
              className="link text-xs"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              className="input pr-11"
              maxLength={100}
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
        </div>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2.5 text-xs font-semibold leading-relaxed text-[var(--danger)]"
          >
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden /> {error}
          </p>
        )}

        <button type="submit" disabled={busy} className="btn btn-primary btn-lg w-full">
          {busy ? <Spinner size={16} /> : <LogIn size={16} aria-hidden />}
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-muted">
        New to DEAL HUNT?{" "}
        <Link href="/signup" className="link font-bold">
          Create a free account
        </Link>
      </p>

    </div>
  );
}
