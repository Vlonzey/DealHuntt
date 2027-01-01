"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Mail,
  MailCheck,
  RefreshCw,
  Send,
} from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { Spinner } from "@/components/ui/bits";

type State =
  | { kind: "verifying" }
  | { kind: "success"; message: string }
  | { kind: "error"; message: string }
  | { kind: "missing" };

export function VerifyEmailView({
  token,
  signedIn,
  alreadyVerified,
  userEmail,
}: {
  token: string;
  signedIn: boolean;
  alreadyVerified: boolean;
  userEmail: string | null;
}) {
  const [state, setState] = useState<State>(token ? { kind: "verifying" } : { kind: "missing" });
  const started = useRef(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendNotice, setResendNotice] = useState<{ message: string; link: string | null } | null>(null);

  const verify = useCallback(async () => {
    setState({ kind: "verifying" });
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/auth/verify", {
        method: "POST",
        json: { token },
      });
      setState({ kind: "success", message: res.message });
    } catch (err) {
      setState({ kind: "error", message: errorMessage(err, "We couldn't verify that link. Please request a new one.") });
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    if (started.current) return; // guard against React StrictMode double effects consuming the one-time token
    started.current = true;
    void verify();
  }, [token, verify]);

  async function resend() {
    setResendBusy(true);
    setResendNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; alreadyVerified?: boolean; message: string; devLink?: string | null }>(
        "/api/auth/resend-verification",
        { method: "POST", json: {} }
      );
      if (res.alreadyVerified) {
        setState({ kind: "success", message: res.message });
      } else {
        setResendNotice({ message: res.message, link: res.devLink ?? null });
      }
    } catch (err) {
      setResendNotice({ message: errorMessage(err, "Couldn't send a new verification email."), link: null });
    } finally {
      setResendBusy(false);
    }
  }

  // ── Missing token ──────────────────────────────────────────
  if (state.kind === "missing") {
    return (
      <div className="card p-6 text-center sm:p-7">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-panel-3 text-muted">
          <Mail size={24} aria-hidden />
        </span>
        <h1 className="display-lg mt-4 text-2xl text-ink">Verification link missing</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
          {alreadyVerified
            ? "Your email address is already verified — there's nothing else to do."
            : signedIn
              ? "This page needs the verification link from your email. You can send yourself a fresh one below."
              : "Open the verification link from your email to confirm your address. If it expired, sign in and request a new one from Profile."}
        </p>
        {alreadyVerified ? (
          <Link href="/" className="btn btn-primary mt-5 w-full">
            Continue to DEAL HUNT
          </Link>
        ) : signedIn ? (
          <div className="mt-5 space-y-2 text-left">
            {resendNotice && (
              <div className="rounded-2xl border border-line bg-panel-2 p-3.5 text-xs leading-relaxed text-muted">
                <p>{resendNotice.message}</p>
                {resendNotice.link && (
                  <a href={resendNotice.link} className="btn btn-primary btn-sm mt-2.5 w-full">
                    <BadgeCheck size={14} aria-hidden /> Open verification link
                  </a>
                )}
              </div>
            )}
            <button type="button" onClick={() => void resend()} disabled={resendBusy} className="btn btn-primary w-full">
              {resendBusy ? <Spinner size={15} /> : <Send size={15} aria-hidden />} Send verification email
            </button>
            <Link href="/profile" className="btn btn-ghost w-full text-muted">
              <ArrowLeft size={14} aria-hidden /> Back to Profile
            </Link>
          </div>
        ) : (
          <div className="mt-5 flex flex-col gap-2">
            <Link href="/login" className="btn btn-primary w-full">
              Sign in
            </Link>
            <Link href="/" className="btn btn-ghost w-full text-muted">
              <ArrowLeft size={14} aria-hidden /> Back to home
            </Link>
          </div>
        )}
      </div>
    );
  }

  // ── Verifying ──────────────────────────────────────────────
  if (state.kind === "verifying") {
    return (
      <div className="card p-6 text-center sm:p-7" role="status" aria-live="polite">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-panel-3 text-muted">
          <Loader2 size={26} className="animate-spin" aria-hidden />
        </span>
        <h1 className="display-lg mt-4 text-2xl text-ink">Verifying your email…</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">Hang tight — this only takes a second.</p>
      </div>
    );
  }

  // ── Success ────────────────────────────────────────────────
  if (state.kind === "success") {
    return (
      <div className="card p-6 text-center sm:p-7">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-[var(--success)]">
          <BadgeCheck size={28} aria-hidden />
        </span>
        <span className="badge badge-success mt-4">
          <CheckCircle2 size={11} aria-hidden /> Email verified
        </span>
        <h1 className="display-lg mt-3 text-2xl text-ink sm:text-3xl">You&apos;re verified!</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
          {state.message}
          {userEmail ? ` ${userEmail} is now confirmed on your account.` : " Your email address is now confirmed on your account."}
        </p>
        <div className="mt-5 flex flex-col gap-2">
          {signedIn ? (
            <>
              <Link href="/" className="btn btn-primary btn-lg w-full">
                Continue to DEAL HUNT
              </Link>
              <Link href="/profile" className="btn btn-ghost w-full text-muted">
                Back to Profile
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-primary btn-lg w-full">
                Sign in to your account
              </Link>
              <Link href="/" className="btn btn-ghost w-full text-muted">
                <ArrowLeft size={14} aria-hidden /> Back to home
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  // ── Error ──────────────────────────────────────────────────
  return (
    <div className="card p-6 text-center sm:p-7">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] text-[var(--danger)]">
        <AlertTriangle size={26} aria-hidden />
      </span>
      <h1 className="display-lg mt-4 text-2xl text-ink">This link didn&apos;t work</h1>
      <p role="alert" className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
        {state.message}
      </p>

      {signedIn && !alreadyVerified ? (
        <div className="mt-5 space-y-2 text-left">
          {resendNotice && (
            <div className="rounded-2xl border border-line bg-panel-2 p-3.5 text-xs leading-relaxed text-muted">
              <p className="flex items-start gap-2">
                <FlaskConical size={14} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden />
                <span>{resendNotice.message}</span>
              </p>
              {resendNotice.link && (
                <a href={resendNotice.link} className="btn btn-primary btn-sm mt-2.5 w-full">
                  <MailCheck size={14} aria-hidden /> Open new verification link
                </a>
              )}
            </div>
          )}
          <button type="button" onClick={() => void resend()} disabled={resendBusy} className="btn btn-primary w-full">
            {resendBusy ? <Spinner size={15} /> : resendNotice ? <RefreshCw size={15} aria-hidden /> : <Send size={15} aria-hidden />}
            {resendNotice ? "Send another verification email" : "Send me a new verification link"}
          </button>
          <Link href="/profile" className="btn btn-ghost w-full text-muted">
            <ArrowLeft size={14} aria-hidden /> Back to Profile
          </Link>
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-2">
          <Link href={signedIn ? "/profile" : "/login"} className="btn btn-primary w-full">
            {signedIn ? "Go to Profile" : "Sign in"}
          </Link>
          <Link href="/" className="btn btn-ghost w-full text-muted">
            <ArrowLeft size={14} aria-hidden /> Back to home
          </Link>
        </div>
      )}
    </div>
  );
}
