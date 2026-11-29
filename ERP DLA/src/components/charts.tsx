"use client";

import { useMemo, useState } from "react";
import { cn, compact, money } from "@/lib/format";

type Pt = { label: string; values: number[] };

/* ------------------------- area + line combo chart ---------------------- */
export function AreaLineChart({
  points, series, height = 260, showGrid = true,
}: {
  points: Pt[];
  series: Array<{ name: string; color: string; type?: "area" | "line" | "bar" }>;
  height?: number;
  showGrid?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760;
  const H = height;
  const pad = { l: 56, r: 16, t: 18, b: 30 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;

  const max = Math.max(1, ...points.flatMap((p) => p.values));
  const nice = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice) * nice;
  const x = (i: number) => pad.l + (points.length <= 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - (v / top) * ih;

  const paths = series.map((s, si) => {
    const coords = points.map((p, i) => [x(i), y(p.values[si] ?? 0)] as const);
    const line = coords.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
    const area = `${line} L${x(points.length - 1).toFixed(1)},${(pad.t + ih).toFixed(1)} L${x(0).toFixed(1)},${(pad.t + ih).toFixed(1)} Z`;
    return { ...s, line, area, coords };
  });

  const ticks = 4;

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} role="img" aria-label="Sales, receipts and expenses trend">
        <defs>
          {paths.map((p, i) => (
            <linearGradient key={i} id={`grad-${i}-${p.color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={p.color} stopOpacity="0.34" />
              <stop offset="100%" stopColor={p.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>

        {showGrid &&
          Array.from({ length: ticks + 1 }, (_, i) => {
            const gy = pad.t + (i / ticks) * ih;
            const val = top - (i / ticks) * top;
            return (
              <g key={i}>
                <line x1={pad.l} x2={W - pad.r} y1={gy} y2={gy} stroke="#e2ddd2" strokeDasharray={i === ticks ? "" : "3 5"} />
                <text x={pad.l - 8} y={gy + 3.5} textAnchor="end" className="tnum" fontSize="10" fill="#8b9aa1">{compact(val)}</text>
              </g>
            );
          })}

        {paths.map((p, i) =>
          (p.type ?? "area") === "area" ? (
            <path key={`a${i}`} d={p.area} fill={`url(#grad-${i}-${p.color.replace("#", "")})`} className="anim-fade" />
          ) : null,
        )}
        {paths.map((p, i) => (
          <path
            key={`l${i}`} d={p.line} fill="none" stroke={p.color} strokeWidth={i === 0 ? 2.6 : 2}
            strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={p.type === "line" ? "5 4" : undefined}
            className="anim-draw" style={{ ["--dash" as string]: "2400", strokeDasharray: p.type === "line" ? "5 4" : 2400, animationDelay: `${i * 90}ms` }}
          />
        ))}
        {paths.map((p, i) =>
          p.coords.map(([px, py], j) => (
            <circle key={`d${i}-${j}`} cx={px} cy={py} r={hover === j ? 4.6 : 2.6} fill="#fff" stroke={p.color} strokeWidth={2.2} className="transition-all" />
          )),
        )}

        {points.map((p, i) => (
          <g key={p.label}>
            <rect
              x={x(i) - iw / (points.length * 2)} y={pad.t} width={iw / points.length} height={ih}
              fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            />
            {hover === i ? <line x1={x(i)} x2={x(i)} y1={pad.t} y2={pad.t + ih} stroke="#0fa8a0" strokeDasharray="3 3" /> : null}
            <text x={x(i)} y={H - 9} textAnchor="middle" fontSize="10.5" fill={hover === i ? "#0b8880" : "#8b9aa1"} fontWeight={hover === i ? 700 : 500}>
              {p.label}
            </text>
          </g>
        ))}
      </svg>

      {hover !== null && points[hover] ? (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-lg border border-line bg-surface/97 px-3 py-2 shadow-[0_18px_40px_-22px_rgba(6,19,24,0.6)] backdrop-blur"
          style={{ left: `calc(${((x(hover) - 0) / W) * 100}% - 5rem)` }}
        >
          <p className="mb-1 text-[11px] font-bold tracking-wide text-text-faint uppercase">{points[hover].label}</p>
          {series.map((s, si) => (
            <p key={s.name} className="flex items-center justify-between gap-3 text-[12px]">
              <span className="flex items-center gap-1.5 text-text-soft">
                <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.name}
              </span>
              <span className="tnum font-semibold text-text">{money(points[hover].values[si] ?? 0, { decimals: 0 })}</span>
            </p>
          ))}
        </div>
      ) : null}

      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 px-2">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-text-soft">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------- bar chart ------------------------------ */
export function BarChart({ points, series, height = 230 }: { points: Pt[]; series: Array<{ name: string; color: string }>; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = height;
  const pad = { l: 56, r: 14, t: 16, b: 30 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const max = Math.max(1, ...points.flatMap((p) => p.values));
  const nice = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice) * nice;
  const band = iw / Math.max(1, points.length);
  const bw = Math.min(26, (band - 10) / series.length);

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} role="img" aria-label="Comparison bars">
        {Array.from({ length: 5 }, (_, i) => {
          const gy = pad.t + (i / 4) * ih;
          return (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={gy} y2={gy} stroke="#e2ddd2" strokeDasharray={i === 4 ? "" : "3 5"} />
              <text x={pad.l - 8} y={gy + 3.5} textAnchor="end" fontSize="10" className="tnum" fill="#8b9aa1">{compact(top - (i / 4) * top)}</text>
            </g>
          );
        })}
        {points.map((p, i) => {
          const cx = pad.l + band * i + band / 2;
          return (
            <g key={p.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill={hover === i ? "rgba(15,168,160,0.06)" : "transparent"} />
              {series.map((s, si) => {
                const v = p.values[si] ?? 0;
                const h = Math.max(1, (v / top) * ih);
                const bx = cx - (series.length * bw + (series.length - 1) * 4) / 2 + si * (bw + 4);
                return (
                  <rect
                    key={s.name} x={bx} y={pad.t + ih - h} width={bw} height={h} rx={3} fill={s.color}
                    className="anim-grow" style={{ animationDelay: `${i * 40 + si * 30}ms` }} opacity={hover === null || hover === i ? 1 : 0.42}
                  />
                );
              })}
              <text x={cx} y={H - 9} textAnchor="middle" fontSize="10.5" fill={hover === i ? "#0b8880" : "#8b9aa1"} fontWeight={hover === i ? 700 : 500}>{p.label}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && points[hover] ? (
        <div className="pointer-events-none absolute top-1 rounded-lg border border-line bg-surface/97 px-3 py-2 text-[12px] shadow-lg" style={{ left: `calc(${((pad.l + band * hover + band / 2) / W) * 100}% - 4.5rem)` }}>
          <p className="mb-1 text-[11px] font-bold text-text-faint uppercase">{points[hover].label}</p>
          {series.map((s, si) => (
            <p key={s.name} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-text-soft"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.name}</span>
              <span className="tnum font-semibold">{money(points[hover].values[si] ?? 0, { decimals: 0 })}</span>
            </p>
          ))}
        </div>
      ) : null}
      <div className="mt-1 flex flex-wrap gap-x-4 px-2">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-text-soft">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------- donut --------------------------------- */
export function Donut({ slices, size = 190, thickness = 26, centerLabel, centerValue }: {
  slices: Array<{ name: string; value: number; color: string }>;
  size?: number; thickness?: number; centerLabel?: string; centerValue?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const arcs = slices.reduce<Array<(typeof slices)[number] & { dash: number; offset: number; frac: number }>>((acc, s) => {
    const frac = s.value / total;
    const dash = frac * c;
    const offset = acc.length ? acc[acc.length - 1].offset + acc[acc.length - 1].dash : 0;
    acc.push({ ...s, dash, offset, frac });
    return acc;
  }, []);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" role="img" aria-label="Breakdown">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#efebe2" strokeWidth={thickness} />
          {arcs.map((a, i) => (
            <circle
              key={a.name} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={a.color}
              strokeWidth={active === i ? thickness + 6 : thickness}
              strokeDasharray={`${a.dash} ${c - a.dash}`} strokeDashoffset={-a.offset}
              onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
              className="cursor-pointer transition-all duration-200"
              opacity={active === null || active === i ? 1 : 0.45}
            />
          ))}
        </g>
        <text x={size / 2} y={size / 2 - 4} textAnchor="middle" fontSize="11" fill="#8b9aa1" fontWeight="700" letterSpacing="0.06em">
          {(centerLabel ?? "TOTAL").toUpperCase()}
        </text>
        <text x={size / 2} y={size / 2 + 16} textAnchor="middle" fontSize="17" fill="#10222b" fontWeight="700" className="tnum">
          {active !== null ? compact(arcs[active].value) : centerValue ?? compact(total)}
        </text>
      </svg>
      <ul className="w-full space-y-1.5">
        {arcs.map((a, i) => (
          <li
            key={a.name} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
            className={cn("flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-[12.5px] transition", active === i ? "bg-brand-50" : "")}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: a.color }} />
              <span className="leading-snug text-text-soft">{a.name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="tnum font-semibold text-text">{money(a.value, { decimals: 0 })}</span>
              <span className="tnum w-10 text-right text-[11px] text-text-faint">{(a.frac * 100).toFixed(1)}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------ horizontal ------------------------------ */
export function HBars({ rows, color = "#0FA8A0" }: { rows: Array<{ name: string; value: number; color?: string }>; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r, i) => (
        <li key={r.name} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="truncate text-[12.5px] font-medium text-text">{r.name}</span>
            <span className="tnum shrink-0 text-[12.5px] font-semibold text-text-soft">{money(r.value, { decimals: 0 })}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-line-soft">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{ width: `${(r.value / max) * 100}%`, background: `linear-gradient(90deg, ${r.color ?? color}, ${r.color ?? color}99)`, transitionDelay: `${i * 45}ms` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------ sparkline ------------------------------- */
export function Sparkline({ values, color = "#0FA8A0", height = 38, width = 120 }: { values: number[]; color?: string; height?: number; width?: number }) {
  const d = useMemo(() => {
    if (!values.length) return "";
    const max = Math.max(...values, 1);
    const min = Math.min(...values, 0);
    const span = max - min || 1;
    return values
      .map((v, i) => {
        const x = (i / Math.max(1, values.length - 1)) * width;
        const y = height - ((v - min) / span) * (height - 6) - 3;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [values, height, width]);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <path d={`${d} L${width},${height} L0,${height} Z`} fill={color} opacity="0.1" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* --------------------------------- gauge -------------------------------- */
export function Gauge({ value, max, label, color = "#0FA8A0" }: { value: number; max: number; label: string; color?: string }) {
  const pct = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  const R = 46, C = Math.PI * R;
  return (
    <div className="flex flex-col items-center">
      <svg width="128" height="76" viewBox="0 0 128 76">
        <path d={`M18,66 A${R},${R} 0 0 1 110,66`} fill="none" stroke="#efebe2" strokeWidth="12" strokeLinecap="round" />
        <path
          d={`M18,66 A${R},${R} 0 0 1 110,66`} fill="none" stroke={color} strokeWidth="12" strokeLinecap="round"
          strokeDasharray={`${pct * C} ${C}`} className="transition-all duration-700"
        />
        <text x="64" y="58" textAnchor="middle" fontSize="18" fontWeight="700" fill="#10222b" className="tnum">{(pct * 100).toFixed(0)}%</text>
      </svg>
      <p className="-mt-1 text-[11.5px] font-semibold tracking-wide text-text-faint uppercase">{label}</p>
    </div>
  );
}