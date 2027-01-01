import { LogoMark } from "@/components/brand";

export default function RootLoading() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center" role="status" aria-live="polite">
      <span className="animate-pulse-soft">
        <LogoMark size={48} />
      </span>
      <div>
        <p className="font-display text-lg font-bold tracking-tight text-ink">
          DEAL<span className="text-accent-text">HUNT</span>
        </p>
        <p className="mt-1 text-xs font-semibold text-faint">Loading the latest prices…</p>
      </div>
      <span className="sr-only">Loading</span>
    </div>
  );
}
