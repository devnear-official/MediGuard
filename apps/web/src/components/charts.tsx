"use client";

import { fmtDate } from "./ui";

export interface Point { x: number; y: number; y2?: number; label?: string }

/** Dependency-free responsive SVG line chart with accessible summary. Supports a second series (e.g. diastolic). */
export function LineChart({ points, unit, refLow, refHigh, height = 220 }: { points: Point[]; unit?: string; refLow?: number | null; refHigh?: number | null; height?: number }) {
  if (!points.length) return null;
  const W = 640, H = height, P = { l: 44, r: 14, t: 14, b: 28 };
  const ys = points.flatMap((p) => [p.y, ...(p.y2 != null ? [p.y2] : [])]).concat(refLow != null ? [refLow] : [], refHigh != null ? [refHigh] : []);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const xs = points.map((p) => p.x);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const sx = (x: number) => P.l + (x1 === x0 ? (W - P.l - P.r) / 2 : ((x - x0) / (x1 - x0)) * (W - P.l - P.r));
  const sy = (y: number) => P.t + (1 - (y - lo) / (hi - lo)) * (H - P.t - P.b);
  const line = (key: "y" | "y2") => points.filter((p) => p[key] != null).map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p[key]!).toFixed(1)}`).join(" ");
  const ticks = [0, 0.5, 1].map((t) => lo + (hi - lo) * t);
  const last = points[points.length - 1]!;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chart of ${points.length} readings. Latest ${last.y}${last.y2 != null ? `/${last.y2}` : ""} ${unit ?? ""}`} className="w-full">
        {refLow != null && refHigh != null && <rect x={P.l} width={W - P.l - P.r} y={sy(refHigh)} height={Math.max(0, sy(refLow) - sy(refHigh))} fill="#e6f5ed" />}
        {ticks.map((t) => (<g key={t}><line x1={P.l} x2={W - P.r} y1={sy(t)} y2={sy(t)} stroke="#e6e3da" /><text x={P.l - 6} y={sy(t) + 4} textAnchor="end" fontSize="11" fill="#6b7882">{Math.round(t * 10) / 10}</text></g>))}
        {points.some((p) => p.y2 != null) && <path d={line("y2")} fill="none" stroke="#e9a23b" strokeWidth="2.5" strokeLinejoin="round" />}
        <path d={line("y")} fill="none" stroke="#0b7a6b" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map((p, i) => (<g key={i}><circle cx={sx(p.x)} cy={sy(p.y)} r="4" fill="#0b7a6b"><title>{`${p.label ?? fmtDate(new Date(p.x))}: ${p.y}${p.y2 != null ? `/${p.y2}` : ""} ${unit ?? ""}`}</title></circle>{p.y2 != null && <circle cx={sx(p.x)} cy={sy(p.y2)} r="3.5" fill="#e9a23b" />}</g>))}
        <text x={P.l} y={H - 8} fontSize="11" fill="#6b7882">{fmtDate(new Date(x0))}</text>
        <text x={W - P.r} y={H - 8} textAnchor="end" fontSize="11" fill="#6b7882">{fmtDate(new Date(x1))}</text>
      </svg>
    </figure>
  );
}

export function BarChart({ data, format }: { data: { label: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-2.5" aria-label="Bar chart">
      {data.map((d) => (
        <li key={d.label} className="grid grid-cols-[88px_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate capitalize text-ink-soft">{d.label}</span>
          <span className="h-3 rounded-full bg-[#eceae2]"><span className="block h-3 rounded-full bg-teal-600" style={{ width: `${Math.max(2, (d.value / max) * 100)}%` }} /></span>
          <span className="tabular-nums font-medium">{format(d.value)}</span>
        </li>
      ))}
    </ul>
  );
}
