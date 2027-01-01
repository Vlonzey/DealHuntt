import type { ReactNode } from "react";
import Link from "next/link";
import { Bell, History, Search, ShieldCheck, Sparkles } from "lucide-react";
import { Logo } from "@/components/brand";

const POINTS = [
  {
    icon: Search,
    title: "Compare every verified offer in one place",
    text: "Offers are matched to the exact variant you want — size, color, edition — and ranked by total cost including known shipping.",
  },
  {
    icon: History,
    title: "See what a product really costs over time",
    text: "Price history charts built only from price points recorded from connected retailer feeds, never estimated or padded with fake data.",
  },
  {
    icon: Bell,
    title: "Hear from us only when the price is right",
    text: "Target-price, any-drop and restock alerts fire on real catalog changes synced from connected retailers.",
  },
  {
    icon: Sparkles,
    title: "Ask Deal Prompt in plain English",
    text: "Every answer is retrieved from the DEAL HUNT catalog. Verified facts are separated from suggestions, and nothing is invented.",
  },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      {/* ── Brand panel (desktop) ────────────────────────────── */}
      <aside className="relative hidden overflow-hidden border-r border-line bg-panel lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-12">
        <div className="hero-grid-bg pointer-events-none absolute inset-0" aria-hidden />
        <div
          className="pointer-events-none absolute -left-24 top-1/3 h-[420px] w-[420px] rounded-full opacity-60 blur-3xl"
          style={{ background: "radial-gradient(circle, rgba(var(--accent-rgb), 0.2), transparent 65%)" }}
          aria-hidden
        />
        <div className="relative">
          <Link href="/" className="inline-flex rounded-xl" aria-label="DEAL HUNT home">
            <Logo size={40} />
          </Link>
          <p className="eyebrow mt-12">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" aria-hidden /> Find the deal. Keep the savings.
          </p>
          <h2 className="display-xl mt-4 max-w-md text-4xl text-ink xl:text-[2.75rem]">
            Never overpay for the things you <span className="text-accent-text">actually want.</span>
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">
            DEAL HUNT brings verified offers from connected retailers into one clean view, tracks price history per variant and tells you when the price
            hits your target.
          </p>

          <ul className="mt-9 max-w-md space-y-4">
            {POINTS.map((p) => {
              const Icon = p.icon;
              return (
                <li key={p.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-panel-2 text-accent-text">
                    <Icon size={16} aria-hidden />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">{p.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{p.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="relative mt-10 space-y-3">
          <div className="flex items-start gap-2.5 rounded-2xl border border-dashed border-line bg-panel-2/70 p-4 text-xs leading-relaxed text-muted">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
            <p>
              <strong className="text-ink">Verified data only.</strong> DEAL HUNT only shows offers synced from connected retailers and official product
              APIs. Departments without a connected source say so plainly instead of showing made-up products or prices.
            </p>
          </div>
          <p className="flex items-center gap-2 text-[0.7rem] font-semibold text-faint">
            <ShieldCheck size={13} aria-hidden /> Passwords hashed with bcrypt · sessions stored server-side · no card details stored
          </p>
        </div>
      </aside>

      {/* ── Form column ──────────────────────────────────────── */}
      <main id="main-content" className="flex min-h-dvh flex-col px-5 py-6 sm:px-8 lg:h-dvh lg:overflow-y-auto lg:px-12 lg:py-10">
        <div className="mb-8 flex items-center justify-between lg:hidden">
          <Link href="/" className="inline-flex rounded-xl" aria-label="DEAL HUNT home">
            <Logo size={32} />
          </Link>
          <Link href="/discover" className="text-xs font-bold text-muted transition hover:text-ink">
            Browse deals
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center">
          <div className="animate-fade-up">{children}</div>
        </div>

        <footer className="mx-auto mt-8 flex w-full max-w-[420px] flex-wrap items-center justify-between gap-2 text-[0.7rem] text-faint">
          <span>© {new Date().getFullYear()} DEAL HUNT · Verified offers from connected retailers</span>
          <Link href="/" className="font-bold transition hover:text-ink">
            Back to home
          </Link>
        </footer>
      </main>
    </div>
  );
}
