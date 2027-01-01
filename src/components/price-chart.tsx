"use client";

import { useMemo, useRef, useState } from "react";
import { formatDate, formatPrice, formatPriceCompact } from "@/lib/format";

export interface ChartPoint {
  date: string;
  price: number;
}

const W = 720;
const H = 236;
const PAD = { top: 18, right: 18, bottom: 30, left: 52 };

export function PriceChart({
  points,
  height = 236,
  label = "Price history",
  tone = "accent",
}: {
  points: ChartPoint[];
  height?: number;
  label?: string;
  tone?: "accent" | "muted";
}) {
  const [active, setActive] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const model = useMemo(() => {
    if (points.length === 0) return null;
    const prices = points.map((p) => p.price);
    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const span = Math.max(1, rawMax - rawMin);
    const min = Math.max(0, Math.floor((rawMin - span * 0.12) / 100) * 100);
    const max = Math.ceil((rawMax + span * 0.12) / 100) * 100;
    const innerW = W - PAD.left - PAD.right;
    const innerH = H - PAD.top - PAD.bottom;
    const coords = points.map((p, i) => {
      const x = PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
      const y = PAD.top + innerH - ((p.price - min) / (max - min || 1)) * innerH;
      return { x, y, ...p };
    });
    const line = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
    const area = `${line} L${coords[coords.length - 1].x.toFixed(1)} ${(H - PAD.bottom).toFixed(1)} L${coords[0].x.toFixed(1)} ${(H - PAD.bottom).toFixed(1)} Z`;
    const ticks = Array.from({ length: 4 }, (_, i) => {
      const value = min + ((max - min) * i) / 3;
      const y = PAD.top + innerH - (i / 3) * innerH;
      return { value: Math.round(value), y };
    });
    return { coords, line, area, ticks, min, max, innerW, innerH };
  }, [points]);

  if (!model || points.length === 0) return null;

  const last = model.coords[model.coords.length - 1];
  const activePoint = active != null ? model.coords[active] : null;
  const xLabelIdx = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, arr) => arr.indexOf(v) === i);
  const strokeColor = tone === "accent" ? "var(--accent)" : "var(--faint)";
  const prices = points.map((p) => p.price);

  function handleMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const ratio = (relX - PAD.left) / (W - PAD.left - PAD.right);
    const idx = Math.round(ratio * (points.length - 1));
    setActive(Math.max(0, Math.min(points.length - 1, idx)));
  }

  return (
    <figure className="m-0">
      <div ref={wrapRef} className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ height: "auto", maxHeight: height ? undefined : undefined }}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={`${label}: lowest recorded price from ${formatPrice(prices[0])} to ${formatPrice(prices[prices.length - 1])}. Minimum ${formatPrice(Math.min(...prices))}, maximum ${formatPrice(Math.max(...prices))}.`}
          onPointerMove={handleMove}
          onPointerLeave={() => setActive(null)}
        >
          <defs>
            <linearGradient id="price-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
            </linearGradient>
          </defs>

          {model.ticks.map((t) => (
            <g key={t.value}>
              <line x1={PAD.left} x2={W - PAD.right} y1={t.y} y2={t.y} stroke="var(--line)" strokeDasharray="3 5" strokeWidth="1" />
              <text x={PAD.left - 10} y={t.y + 4} textAnchor="end" fontSize="11" fontWeight="600" fill="var(--faint)">
                {formatPriceCompact(t.value)}
              </text>
            </g>
          ))}

          <path d={model.area} fill="url(#price-area)" />
          <path d={model.line} fill="none" stroke={strokeColor} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />

          {xLabelIdx.map((i) => {
            const c = model.coords[i];
            return (
              <text key={i} x={c.x} y={H - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} fontSize="11" fontWeight="600" fill="var(--faint)">
                {formatDate(c.date, { month: "short", day: "numeric" })}
              </text>
            );
          })}

          {activePoint && (
            <line x1={activePoint.x} x2={activePoint.x} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--line-strong)" strokeWidth="1" strokeDasharray="3 3" />
          )}

          <circle cx={last.x} cy={last.y} r="5.5" fill={strokeColor} stroke="var(--panel)" strokeWidth="2.5" />
          {activePoint && activePoint !== last && (
            <circle cx={activePoint.x} cy={activePoint.y} r="5" fill="var(--panel)" stroke={strokeColor} strokeWidth="2.5" />
          )}
        </svg>

        {activePoint && (
          <div
            className="price-chart-tooltip pointer-events-none"
            style={{
              left: `${(activePoint.x / W) * 100}%`,
              top: `${(activePoint.y / H) * 100}%`,
              transform: `translate(${activePoint.x > W * 0.7 ? "calc(-100% - 12px)" : "12px"}, -50%)`,
            }}
          >
            <div className="text-[0.68rem] font-semibold uppercase tracking-wide text-faint">
              {formatDate(activePoint.date, { month: "short", day: "numeric", year: "numeric" })}
            </div>
            <div className="font-display text-sm font-bold text-ink">{formatPrice(activePoint.price)}</div>
          </div>
        )}
      </div>

      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer select-none font-bold text-muted transition hover:text-ink">Show recorded data table</summary>
        <div className="table-wrap mt-2 max-h-56 overflow-y-auto">
          <table className="table-clean">
            <thead>
              <tr>
                <th>Date</th>
                <th className="text-right">Lowest price</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p) => (
                <tr key={p.date}>
                  <td>{formatDate(p.date, { month: "short", day: "numeric", year: "numeric" })}</td>
                  <td className="text-right font-semibold text-ink">{formatPrice(p.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export function Sparkline({ points, className }: { points: number[]; className?: string }) {
  if (points.length < 2) {
    return (
      <div className="flex h-9 items-center text-[0.7rem] font-semibold text-faint" aria-hidden>
        Not enough history yet
      </div>
    );
  }
  const w = 150;
  const h = 38;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${((i / (points.length - 1)) * w).toFixed(1)} ${(h - 4 - ((p - min) / span) * (h - 8)).toFixed(1)}`)
    .join(" ");
  const lastX = w;
  const lastY = h - 4 - ((points[points.length - 1] - min) / span) * (h - 8);
  const falling = points[points.length - 1] <= points[0];
  const color = falling ? "var(--success)" : "var(--warning)";
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className ?? "h-9 w-full"} role="img" aria-label={`30-day price trend: ${falling ? "down" : "up"} from ${formatPrice(points[0])} to ${formatPrice(points[points.length - 1])}`}>
      <path d={d} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lastX} cy={lastY} r="3" fill={color} />
    </svg>
  );
}
