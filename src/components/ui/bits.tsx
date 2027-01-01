import { Star } from "lucide-react";
import { cn } from "@/lib/format";

export function Stars({ rating, reviewCount, className }: { rating: number | null; reviewCount?: number | null; className?: string }) {
  if (rating == null) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-semibold text-muted", className)}>
      <Star size={13} className="fill-[var(--warning)] text-[var(--warning)]" aria-hidden />
      <span className="text-ink">{rating.toFixed(1)}</span>
      {reviewCount != null && <span className="text-faint">({reviewCount.toLocaleString("en-US")})</span>}
      <span className="sr-only">out of 5 stars</span>
    </span>
  );
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cn("animate-spin", className)} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Avatar({
  src,
  name,
  size = 36,
  className,
}: {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  const fallback = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-panel-2 font-display text-xs font-bold text-ink", className)}
      style={{ width: size, height: size }}
    >
      {src ? (
        <img src={src} alt="" width={size} height={size} className="h-full w-full object-cover" />
      ) : (
        fallback || "DH"
      )}
    </span>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h2 className="font-display text-[1.35rem] font-bold tracking-tight text-ink sm:text-2xl">{title}</h2>
        {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
