import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Compass, Home, Search, Sparkles, Tag } from "lucide-react";
import { LogoMark } from "@/components/brand";

export const metadata: Metadata = {
  title: "Page not found",
};

const SUGGESTIONS = [
  { href: "/", label: "Home", icon: Home, hint: "Featured deals, categories and trending searches" },
  { href: "/discover", label: "Discover", icon: Search, hint: "Search and filter every product in the catalog" },
  { href: "/categories", label: "Categories", icon: Compass, hint: "Browse by category" },
  { href: "/deal-prompt", label: "Deal Prompt", icon: Sparkles, hint: "Describe what you're hunting for in plain English" },
];

export default function NotFound() {
  return (
    <main id="main-content" className="hero-grid-bg relative flex min-h-dvh flex-col items-center justify-center px-5 py-14 text-center">
      <div
        className="pointer-events-none absolute left-1/2 top-1/4 h-[520px] w-[520px] -translate-x-1/2 rounded-full opacity-60 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(var(--accent-rgb), 0.16), transparent 65%)" }}
        aria-hidden
      />
      <div className="relative w-full max-w-2xl">
        <Link href="/" className="inline-flex rounded-xl" aria-label="DEAL HUNT home">
          <LogoMark size={44} />
        </Link>

        <p className="eyebrow mt-8 justify-center">
          <Tag size={13} aria-hidden /> 404 · Page not found
        </p>
        <h1 className="display-xl mt-3 text-4xl text-ink sm:text-6xl">
          This deal slipped <span className="text-accent-text">through the cracks.</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-muted sm:text-base">
          The page you&apos;re looking for doesn&apos;t exist, moved, or the product is no longer active in the catalog. The prices are still out
          there — let&apos;s get you back to the hunt.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <Link href="/" className="btn btn-primary btn-lg">
            <Home size={16} aria-hidden /> Back to home
          </Link>
          <Link href="/discover" className="btn btn-secondary btn-lg">
            <Search size={16} aria-hidden /> Browse deals
          </Link>
        </div>

        <div className="mt-10 grid gap-2.5 text-left sm:grid-cols-2">
          {SUGGESTIONS.map((s) => {
            const Icon = s.icon;
            return (
              <Link key={s.href} href={s.href} className="card-flat card-hover flex items-start gap-3 p-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent-text">
                  <Icon size={16} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink">{s.label}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted">{s.hint}</span>
                </span>
              </Link>
            );
          })}
        </div>

        <p className="mt-8 inline-flex items-center gap-1.5 text-xs text-faint">
          <ArrowLeft size={12} aria-hidden /> Tip: use the sidebar search to jump straight to a product.
        </p>
      </div>
    </main>
  );
}
