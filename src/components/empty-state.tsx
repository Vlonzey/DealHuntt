import type { ReactNode } from "react";
import { cn } from "@/lib/format";

type IllustrationKind = "search" | "wishlist" | "tracker" | "bell" | "prompt" | "general";

function Illustration({ kind }: { kind: IllustrationKind }) {
  const stroke = "var(--line-strong)";
  const accent = "var(--accent)";
  return (
    <svg width="168" height="128" viewBox="0 0 168 128" fill="none" aria-hidden="true" className="mx-auto">
      <ellipse cx="84" cy="114" rx="58" ry="8" fill="var(--panel-3)" />
      {/* price tag card */}
      <rect x="44" y="22" width="80" height="76" rx="16" fill="var(--panel-2)" stroke={stroke} strokeWidth="1.5" transform="rotate(-4 84 60)" />
      <path d="M62 44h20M62 55h30M62 66h14" stroke={stroke} strokeWidth="4" strokeLinecap="round" />
      <rect x="62" y="78" width="26" height="9" rx="4.5" fill={accent} opacity="0.85" />
      <circle cx="112" cy="84" r="20" fill="var(--panel)" stroke={accent} strokeWidth="3" />
      {kind === "search" && (
        <>
          <circle cx="108" cy="80" r="6" stroke={accent} strokeWidth="2.5" />
          <path d="m113 85 5 5" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      {kind === "wishlist" && (
        <path d="M112 90c-7-4.5-9-8-9-11a4.6 4.6 0 0 1 9-1 4.6 4.6 0 0 1 9 1c0 3-2 6.5-9 11Z" fill={accent} />
      )}
      {kind === "tracker" && <path d="M102 86h5l3-8 4 13 3-6h5" stroke={accent} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
      {kind === "bell" && (
        <>
          <path d="M107 86v-5a5 5 0 0 1 10 0v5l2 3h-14l2-3Z" stroke={accent} strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="112" cy="92" r="1.8" fill={accent} />
        </>
      )}
      {kind === "prompt" && <path d="m108 79 2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z" fill={accent} />}
      {kind === "general" && <path d="M112 79v10M107 84h10" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />}
    </svg>
  );
}

export function EmptyState({
  kind = "general",
  title,
  description,
  action,
  className,
}: {
  kind?: IllustrationKind;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("card flex flex-col items-center px-6 py-10 text-center", className)}>
      <Illustration kind={kind} />
      <h3 className="mt-3 font-display text-lg font-bold tracking-tight text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}
