"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, FlaskConical, KeyRound, Mail, MailCheck, Send } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { Spinner } from "@/components/ui/bits";

interface ForgotResult {
  ok: boolean;
  message: string;
  emailDelivered?: boolean;
  devLink?: string | null;
}

export function ForgotPasswordView({ initialEmail }: { initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ForgotResult | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const addr = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<ForgotResult>("/api/auth/forgot", { method: "POST", json: { email: addr } });
      setResult(res);
    } catch (err) {
      setError(errorMessage(err, "We couldn't process that request. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div>
        <div className="card p-6 text-center sm:p-7">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/12 text-accent-text">
            <MailCheck size={26} aria-hidden />
          </span>
          <h1 className="display-lg mt-4 text-2xl text-ink sm:text-3xl">Check your email</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">{result.message}</p>

          {result.devLink ? (
            <div className="mt-5 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-4 text-left">
              <p className="flex items-start gap-2.5 text-xs leading-relaxed text-muted">
                <FlaskConical size={15} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
                <span>
                  <strong className="text-ink">Email delivery isn&apos;t configured on this deployment</strong>, so your reset link is shown here
                  instead. It expires in 1 hour.
                </span>
              </p>
              <a href={result.devLink} className="btn btn-primary btn-sm mt-3 w-full">
                <KeyRound size={14} aria-hidden /> Open reset link
              </a>
            </div>
          ) : (
            <p className="mx-auto mt-4 max-w-sm rounded-xl border border-dashed border-line px-3 py-2.5 text-[0.72rem] leading-relaxed text-faint">
              The link expires in 1 hour. If you don&apos;t see an email, check spam or try again in a few minutes. For privacy we show the same message
              whether or not an account exists for that address.
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setError(null);
              }}
              className="btn btn-secondary w-full"
            >
              <Send size={14} aria-hidden /> Use a different email
            </button>
            <Link href="/login" className="btn btn-ghost w-full text-muted">
              <ArrowLeft size={14} aria-hidden /> Back to sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="eyebrow">
        <KeyRound size={13} aria-hidden /> Account recovery
      </p>
      <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Forgot your password?</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Enter the email address on your account and we&apos;ll send you a link to choose a new password. The link expires after 1 hour.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="forgot-email" className="label">
            Email address
          </label>
          <div className="relative">
            <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
            <input
              id="forgot-email"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="input pl-9"
              maxLength={160}
              autoFocus
              required
            />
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
          {busy ? <Spinner size={16} /> : <Send size={16} aria-hidden />}
          {busy ? "Sending reset link…" : "Send reset link"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-muted">
        Remembered it?{" "}
        <Link href="/login" className="link font-bold">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
