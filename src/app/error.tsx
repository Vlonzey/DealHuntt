"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RefreshCw, Search } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface the error in the browser console for debugging; server-side errors are logged to the admin error log.
    console.error("DEAL HUNT error boundary:", error);
  }, [error]);

  return (
    <main id="main-content" className="flex min-h-dvh flex-col items-center justify-center px-5 py-14 text-center">
      <div className="card w-full max-w-lg p-7 sm:p-8">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] text-[var(--danger)]">
          <AlertTriangle size={26} aria-hidden />
        </span>
        <p className="eyebrow mt-5 justify-center">Something went wrong</p>
        <h1 className="display-lg mt-2 text-2xl text-ink sm:text-3xl">We hit a snag loading this page</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
          It&apos;s on us, not you. Try again — if it keeps happening, head back home and we&apos;ll get you hunting again. Nothing in your wishlist,
          alerts or account was changed by this error.
        </p>
        {error.digest && (
          <p className="mx-auto mt-3 inline-block rounded-lg border border-line bg-panel-2 px-2.5 py-1 font-mono text-[0.68rem] text-faint">
            Reference: {error.digest}
          </p>
        )}
        <div className="mt-6 flex flex-col-reverse justify-center gap-2 sm:flex-row">
          <Link href="/" className="btn btn-secondary">
            <Home size={15} aria-hidden /> Back to home
          </Link>
          <Link href="/discover" className="btn btn-secondary">
            <Search size={15} aria-hidden /> Browse deals
          </Link>
          <button type="button" onClick={() => reset()} className="btn btn-primary">
            <RefreshCw size={15} aria-hidden /> Try again
          </button>
        </div>
      </div>
    </main>
  );
}
