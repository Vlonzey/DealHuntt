"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Save,
} from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { cn } from "@/lib/format";
import { Spinner } from "@/components/ui/bits";

const RULES = [
  { id: "length", label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { id: "letter", label: "Contains a letter", test: (p: string) => /[A-Za-z]/.test(p) },
  { id: "number", label: "Contains a number", test: (p: string) => /[0-9]/.test(p) },
];

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="card p-6 sm:p-7">{children}</div>;
}

export function ResetPasswordView({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const passed = useMemo(() => RULES.map((r) => ({ ...r, ok: r.test(password) })), [password]);
  const passwordOk = passed.every((r) => r.ok);

  if (!token) {
    return (
      <Shell>
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-panel-3 text-muted">
          <Link2 size={24} aria-hidden />
        </span>
        <h1 className="display-lg mt-4 text-center text-2xl text-ink">This reset link is incomplete</h1>
        <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-relaxed text-muted">
          The link is missing its reset token. Request a fresh reset email and open the link from there.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Link href="/forgot-password" className="btn btn-primary w-full">
            Request a new reset link
          </Link>
          <Link href="/login" className="btn btn-ghost w-full text-muted">
            <ArrowLeft size={14} aria-hidden /> Back to sign in
          </Link>
        </div>
      </Shell>
    );
  }

  if (done) {
    return (
      <Shell>
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--success)_14%,transparent)] text-[var(--success)]">
          <CheckCircle2 size={26} aria-hidden />
        </span>
        <h1 className="display-lg mt-4 text-center text-2xl text-ink sm:text-3xl">Password updated</h1>
        <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-relaxed text-muted">{done}</p>
        <p className="mx-auto mt-3 max-w-sm text-center text-[0.72rem] leading-relaxed text-faint">
          For your security, every existing session was signed out. Sign in again with your new password.
        </p>
        <Link href="/login" className="btn btn-primary btn-lg mt-5 w-full">
          <KeyRound size={16} aria-hidden /> Sign in with your new password
        </Link>
      </Shell>
    );
  }

  if (invalid) {
    return (
      <Shell>
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] text-[var(--danger)]">
          <AlertTriangle size={26} aria-hidden />
        </span>
        <h1 className="display-lg mt-4 text-center text-2xl text-ink">This reset link has expired</h1>
        <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-relaxed text-muted">
          Reset links are valid for 1 hour and can only be used once. Request a new one and we&apos;ll email you a fresh link.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Link href="/forgot-password" className="btn btn-primary w-full">
            Request a new reset link
          </Link>
          <Link href="/login" className="btn btn-ghost w-full text-muted">
            <ArrowLeft size={14} aria-hidden /> Back to sign in
          </Link>
        </div>
      </Shell>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!passwordOk) {
      setError("Your new password needs at least 8 characters, including a letter and a number.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/auth/reset", {
        method: "POST",
        json: { token, password },
      });
      setDone(res.message);
    } catch (err) {
      const anyErr = err as { code?: string };
      if (anyErr?.code === "INVALID_TOKEN") {
        setInvalid(true);
      } else {
        setError(errorMessage(err, "We couldn't update your password. Please try again."));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="eyebrow">
        <KeyRound size={13} aria-hidden /> Account recovery
      </p>
      <h1 className="display-lg mt-2 text-3xl text-ink sm:text-4xl">Choose a new password</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Pick a strong password you haven&apos;t used before. You&apos;ll be signed out of every device once it&apos;s saved.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="reset-password" className="label">
            New password
          </label>
          <div className="relative">
            <input
              id="reset-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="input pr-11"
              maxLength={100}
              autoFocus
              required
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? "Hide password" : "Show password"}
              aria-pressed={show}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-faint transition hover:bg-panel-3 hover:text-ink"
            >
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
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
          <label htmlFor="reset-confirm" className="label">
            Confirm new password
          </label>
          <input
            id="reset-confirm"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Repeat your new password"
            className={cn("input", confirm.length > 0 && confirm !== password && "input-error")}
            maxLength={100}
            required
          />
          {confirm.length > 0 && confirm !== password && (
            <p className="mt-1 text-[0.7rem] font-semibold text-[var(--danger)]">Passwords don&apos;t match yet.</p>
          )}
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
          {busy ? <Spinner size={16} /> : <Save size={16} aria-hidden />}
          {busy ? "Updating password…" : "Update password"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-muted">
        <Link href="/login" className="link font-bold">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
