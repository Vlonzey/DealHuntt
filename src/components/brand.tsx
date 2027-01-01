import { cn } from "@/lib/format";

export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn("shrink-0", className)}
      role="img"
      aria-label="DEAL HUNT logo"
    >
      <rect width="64" height="64" rx="16" fill="#c8ff3d" />
      <path
        d="M37 9.5h12.5a5 5 0 0 1 5 5V27L30 51.5a5 5 0 0 1-7.07 0L9.5 38.07a5 5 0 0 1 0-7.07L30.5 10a5 5 0 0 1 3.54-1.5Z"
        transform="translate(1 1.5) scale(0.93)"
        fill="#0a0f0c"
      />
      <circle cx="44.2" cy="20.8" r="3.4" fill="#c8ff3d" />
      <path d="M31.5 25.5 22 37.5h6.2L26 47.5l10.4-13.4h-6.1l1.2-8.6Z" fill="#c8ff3d" />
    </svg>
  );
}

export function Logo({
  size = 36,
  className,
  showSlogan = false,
  compact = false,
}: {
  size?: number;
  className?: string;
  showSlogan?: boolean;
  compact?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className="font-display font-bold tracking-[-0.04em] text-ink"
            style={{ fontSize: size * 0.52 }}
          >
            DEAL<span className="text-accent-text">HUNT</span>
          </span>
          {showSlogan && (
            <span className="mt-1 text-[0.62rem] font-semibold uppercase tracking-[0.18em] text-faint">
              Find the deal
            </span>
          )}
        </span>
      )}
    </span>
  );
}
