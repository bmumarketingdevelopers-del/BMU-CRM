"use client";
// Advanced chart kit (v9): line/area with forecast bands, funnel, heatmap, waterfall, cohort grid, donut,
// plus a period picker and CSV export. Same quiet palette as dash.tsx: charcoal for data, green for the one
// thing to notice, grey for comparison, amber/red only for problems. Pure SVG, no chart library.
import { useCallback, useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Empty } from "@/components/dash";

export const chartColors = { dark: "#121F2F", green: "#8BB72C", grey: "#B9BDC4", muted: "#DCDDD8", amber: "#D9A400", red: "#C4553D", blue: "#4C6A92" } as const;
export type ChartColor = keyof typeof chartColors;

// ---------------------------------------------------------------------------
// Line / area chart

export type LineSeries = { key: string; label: string; values: (number | null)[]; color?: ChartColor; dashed?: boolean; area?: boolean };

/**
 * Multi-series line chart over shared x labels. Optional `band` (low/high per point) draws a shaded range,
 * e.g. a forecast's best and worst case. `target` draws a dotted horizontal line. Hover shows every value.
 */
export function LineChart({
  labels,
  series,
  band,
  target,
  format = (n) => String(Math.round(n)),
  height = 200,
  splitAt,
  splitLabel = "Still to come",
}: {
  labels: string[];
  series: LineSeries[];
  band?: { low: (number | null)[]; high: (number | null)[]; label?: string };
  target?: { value: number; label: string };
  format?: (n: number) => string;
  height?: number;
  /** Index from which the x axis is "future" (shaded background), e.g. forecast months. */
  splitAt?: number;
  /** New design only: the small tag on the shaded "future" part (e.g. "Planned"). */
  splitLabel?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const gradId = useId().replace(/:/g, "");
  const W = 640;
  const H = height;
  const pad = { l: 8, r: 8, t: 12, b: 8 };
  const all = [...series.flatMap((s) => s.values), ...(band ? [...band.low, ...band.high] : []), target?.value ?? null].filter((v): v is number => v !== null && Number.isFinite(v));
  if (!labels.length || !all.length) return <Empty>No data yet.</Empty>;
  const max = Math.max(...all, 1) * 1.08;
  const min = Math.min(0, ...all);
  const x = (i: number) => pad.l + (labels.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (labels.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min || 1)) * (H - pad.t - pad.b);
  const path = (vals: (number | null)[]) => {
    let d = "";
    let pen = false;
    vals.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  // New design only (Hari's pick A): the same values as a smooth curve (monotone, never overshoots), split at gaps.
  const segments = (vals: (number | null)[]) => {
    const out: { x: number; y: number }[][] = [];
    let cur: { x: number; y: number }[] = [];
    vals.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) {
        if (cur.length) out.push(cur);
        cur = [];
        return;
      }
      cur.push({ x: x(i), y: y(v) });
    });
    if (cur.length) out.push(cur);
    return out;
  };
  const smoothLine = (vals: (number | null)[]) => segments(vals).map(smoothPath).join("");
  const smoothArea = (vals: (number | null)[]) =>
    segments(vals)
      .filter((seg) => seg.length > 1)
      .map((seg) => `${smoothPath(seg)}L${seg[seg.length - 1].x.toFixed(1)},${y(min).toFixed(1)}L${seg[0].x.toFixed(1)},${y(min).toFixed(1)}Z`)
      .join("");
  const bandPath = band
    ? (() => {
        const idx = labels.map((_, i) => i).filter((i) => band.low[i] !== null && band.high[i] !== null);
        if (idx.length < 2) return "";
        const top = idx.map((i, k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(band.high[i]!).toFixed(1)}`).join("");
        const bottom = [...idx].reverse().map((i) => `L${x(i).toFixed(1)},${y(band.low[i]!).toFixed(1)}`).join("");
        return `${top}${bottom}Z`;
      })()
    : "";
  const step = labels.length > 1 ? (W - pad.l - pad.r) / (labels.length - 1) : W;
  const tickEvery = Math.max(1, Math.ceil(labels.length / 8));
  const future = splitAt !== undefined && splitAt < labels.length;
  return (
    <div>
      <div className="relative">
        {/* New design only: the "future" part is a soft striped band behind the lines, with a small tag (globals.css,
            section 25). The classic look keeps its plain shade (the rect in the chart below). */}
        {future && (
          <div aria-hidden className="chart-future-shade" style={{ left: `${(Math.max(0, x(splitAt) - step / 2) / W) * 100}%` }} data-testid="chart-future-shade">
            <span className="chart-future-shade-label">{splitLabel}</span>
          </div>
        )}
        <svg viewBox={`0 0 ${W} ${H}`} className="relative w-full" style={{ height }} preserveAspectRatio="none" role="img" aria-label={series.map((s) => s.label).join(", ")} onMouseLeave={() => setHover(null)}>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={pad.l} x2={W - pad.r} y1={pad.t + f * (H - pad.t - pad.b)} y2={pad.t + f * (H - pad.t - pad.b)} stroke="#ebeae6" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {future && <rect className="chart-future-shade-classic" x={x(splitAt) - step / 2} y={0} width={W - x(splitAt) + step / 2} height={H} fill="#f6f5f1" />}
          {bandPath && <path d={bandPath} fill={chartColors.green} opacity={0.14} />}
          {target && <line x1={pad.l} x2={W - pad.r} y1={y(target.value)} y2={y(target.value)} stroke={chartColors.amber} strokeDasharray="4 4" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${gradId}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={chartColors[s.color ?? "dark"]} stopOpacity="0.22" />
                <stop offset="1" stopColor={chartColors[s.color ?? "dark"]} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {series.map((s) => (s.dashed ? null : <path key={`${s.key}-sa`} className="line-chart-smooth" d={smoothArea(s.values)} fill={`url(#${gradId}-${s.key})`} />))}
          {series.map((s) => (
            <path key={`${s.key}-s`} className="line-chart-smooth line-chart-smooth-line" d={smoothLine(s.values)} fill="none" stroke={chartColors[s.color ?? "dark"]} strokeWidth="2.75" strokeDasharray={s.dashed ? "6 5" : undefined} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {series.map((s) =>
            s.area ? <path className="line-chart-classic" key={`${s.key}-a`} d={`${path(s.values)}L${x(lastIdx(s.values))},${y(min)}L${x(firstIdx(s.values))},${y(min)}Z`} fill={chartColors[s.color ?? "dark"]} opacity={0.08} /> : null,
          )}
          {series.map((s) => (
            <path className="line-chart-classic" key={s.key} d={path(s.values)} fill="none" stroke={chartColors[s.color ?? "dark"]} strokeWidth="2" strokeDasharray={s.dashed ? "5 4" : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke={chartColors.grey} strokeWidth="1" vectorEffect="non-scaling-stroke" />}
          {labels.map((_, i) => (
            <rect key={i} x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
        <div aria-hidden className="line-chart-dots pointer-events-none absolute inset-0">
          {series.map((s) =>
            s.values.map((v, i) =>
              v === null || v === undefined || !Number.isFinite(v) ? null : (
                <span
                  key={`${s.key}-${i}`}
                  className={`line-chart-dot ${hover === i ? "line-chart-dot-on" : ""}`}
                  style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(v) / H) * 100}%`, borderColor: chartColors[s.color ?? "dark"] }}
                />
              ),
            ),
          )}
        </div>
        {hover !== null && (
          <div className="pointer-events-none absolute top-0 z-10 min-w-36 border border-border bg-surface-raised px-3 py-2 text-xs shadow-sm" style={{ left: `min(calc(${(x(hover) / W) * 100}% + 8px), calc(100% - 10rem))` }}>
            <p className="mb-1 font-medium">{labels[hover]}</p>
            {series.map((s) =>
              s.values[hover] === null || s.values[hover] === undefined ? null : (
                <p key={s.key} className="flex justify-between gap-3 text-ink-muted">
                  <span>{s.label}</span>
                  <span className="tabular-nums text-ink">{format(s.values[hover]!)}</span>
                </p>
              ),
            )}
            {band && band.low[hover] !== null && band.high[hover] !== null && (
              <p className="flex justify-between gap-3 text-ink-muted">
                <span>{band.label ?? "Range"}</span>
                <span className="tabular-nums text-ink">
                  {format(band.low[hover]!)} – {format(band.high[hover]!)}
                </span>
              </p>
            )}
          </div>
        )}
      </div>
      <div className="mt-2 flex border-t border-border pt-2">
        {labels.map((l, i) => (
          <span key={i} className="flex-1 truncate text-center text-[11px] text-ink-muted">
            {i % tickEvery === 0 ? l : ""}
          </span>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-muted">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4" style={{ background: chartColors[s.color ?? "dark"], borderTop: s.dashed ? "2px dashed" : undefined }} />
            {s.label}
          </li>
        ))}
        {band && (
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4" style={{ background: chartColors.green, opacity: 0.25 }} />
            {band.label ?? "Range"}
          </li>
        )}
        {target && (
          <li className="flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: chartColors.amber }} />
            {target.label}
          </li>
        )}
      </ul>
    </div>
  );
}
const firstIdx = (v: (number | null)[]) => Math.max(0, v.findIndex((n) => n !== null));
const lastIdx = (v: (number | null)[]) => {
  for (let i = v.length - 1; i >= 0; i--) if (v[i] !== null) return i;
  return 0;
};

// ---------------------------------------------------------------------------
// Funnel

/** Stage-by-stage funnel with conversion from the previous step and from the top. */
export function FunnelChart({ steps, format = (n) => String(n) }: { steps: { label: string; value: number; note?: ReactNode; href?: string }[]; format?: (n: number) => string }) {
  if (!steps.length) return <Empty>No data yet.</Empty>;
  const top = Math.max(1, steps[0].value);
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1].value : s.value;
        const conv = prev ? (s.value / prev) * 100 : 0;
        const width = Math.max(2, (s.value / top) * 100);
        const row = (
          <div className="grid grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate">{s.label}</span>
            <div className="funnel-track h-7 bg-canvas">
              <div className={`funnel-bar flex h-full items-center px-2 text-xs font-medium tabular-nums ${i === steps.length - 1 ? "funnel-bar-last bg-green text-charcoal" : "bg-charcoal text-ivory"}`} style={{ width: `${width}%` }}>
                {width > 12 ? format(s.value) : ""}
              </div>
            </div>
            <span className="w-28 text-right text-xs tabular-nums text-ink-muted">
              {width <= 12 && <span className="mr-1 text-ink">{format(s.value)}</span>}
              {i === 0 ? "start" : `${conv.toFixed(conv < 10 ? 1 : 0)}% of prev`}
              {s.note && <span className="block">{s.note}</span>}
            </span>
          </div>
        );
        return <li key={s.label}>{s.href ? <a href={s.href} className="block hover:opacity-85">{row}</a> : row}</li>;
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Heatmap

/** Grid of cells shaded by value (e.g. requests by weekday × hour). Null cells are blank. */
/** A smooth line through the points that never overshoots (monotone cubic, Fritsch–Carlson): no dips below zero. */
function smoothPath(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (!n) return "";
  const f = (v: number) => v.toFixed(1);
  if (n === 1) return `M${f(pts[0].x)},${f(pts[0].y)}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    m[i] = (pts[i + 1].y - pts[i].y) / (dx[i] || 1);
  }
  const t: number[] = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${f(pts[i].x + h)},${f(pts[i].y + t[i] * h)} ${f(pts[i + 1].x - h)},${f(pts[i + 1].y - t[i + 1] * h)} ${f(pts[i + 1].x)},${f(pts[i + 1].y)}`;
  }
  return d;
}

/** A round top for an axis: 1, 2, 2.5 or 5 × a power of ten. */
function niceTop(v: number) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const r = v / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
}

/**
 * Weekly smooth curves (new design; Hari's sample after the pill bars): each series is a smooth line with a colour
 * fade (e.g. BMU green into sky blue) and a soft glow; the first one has a faint area under it. `lines` are thin light
 * sky blue lines from the bottom, one per week (like the sample's vertical lines): either the curve's own figures
 * (no label: they rise to the curve) or another figure with its own label (e.g. tasks due under a tasks finished curve). A light grid with values on the left; weeks from
 * `splitAt` on sit in a striped "still to come" band with a tag. Hovering a week shows a glowing dot and its numbers.
 * Drawn at the real width (measured), so lines and glows stay crisp. Styles: globals.css, section 27.
 */
export function CurveWeekChart({
  labels,
  series,
  splitAt,
  splitLabel = "Still to come",
  format = (n) => String(Math.round(n)),
  height = 220,
  lines,
}: {
  labels: string[];
  series: { key: string; label: string; values: (number | null)[]; from: string; to: string }[];
  splitAt?: number;
  splitLabel?: string;
  format?: (n: number) => string;
  height?: number;
  /** Thin vertical lines per week; with a label they are their own figure (shown in the tip and the legend). */
  lines?: { label?: string; values: (number | null)[] };
}) {
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  // Measures the chart's real width whenever its box appears or resizes (React 19 ref callback with a cleanup).
  const box = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isNum = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);
  const nums = [...series.flatMap((s) => s.values), ...(lines?.values ?? [])].filter(isNum);
  if (!labels.length || !nums.length) return <Empty>No data yet.</Empty>;

  const n = labels.length;
  const ints = nums.every((v) => Number.isInteger(v));
  let top = niceTop(Math.max(...nums, 0) * 1.1);
  if (ints) top = Math.max(2, Math.ceil(top / 2) * 2);
  const H = height;
  const pad = { l: 44, r: 12, t: 18, b: 10 };
  const colW = width > 0 ? (width - pad.l - pad.r) / n : 0;
  const x = (i: number) => pad.l + (i + 0.5) * colW;
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const split = splitAt !== undefined && splitAt >= 0 && splitAt < n ? splitAt : n;
  const tickEvery = Math.max(1, Math.ceil(n / 8));
  const ticks = [0, top / 2, top];
  // Runs of weeks that have a figure (a week with none breaks the line).
  const runs = (vals: (number | null)[]) => {
    const out: { x: number; y: number }[][] = [];
    let cur: { x: number; y: number }[] = [];
    vals.forEach((v, i) => {
      if (isNum(v)) {
        cur.push({ x: x(i), y: y(v) });
      } else if (cur.length) {
        out.push(cur);
        cur = [];
      }
    });
    if (cur.length) out.push(cur);
    return out;
  };
  const main = series[0];
  const tipLeft = hover === null ? 0 : Math.min(Math.max(x(hover) - 80, 0), Math.max(0, width - 160));

  return (
    <div className="curve-week-chart-wrap">
      <div ref={box} className="curve-week-chart" style={{ height: H }} role="img" aria-label={`${[...series.map((s) => s.label), ...(lines?.label ? [lines.label] : [])].join(" and ")} per week. ${labels.map((l, i) => `${l}: ${[...series.map((s) => s.values[i]), ...(lines?.label ? [lines.values[i]] : [])].map((v) => (isNum(v) ? format(v) : "—")).join(" / ")}`).join(", ")}`} data-testid="curve-week-chart" onMouseLeave={() => setHover(null)}>
        {width > 0 && (
          <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} className="block">
            <defs>
              {series.map((s) => (
                <linearGradient key={s.key} id={`${uid}-${s.key}`} gradientUnits="userSpaceOnUse" x1={pad.l} y1="0" x2={width - pad.r} y2="0">
                  <stop offset="0" stopColor={s.from} />
                  <stop offset="1" stopColor={s.to} />
                </linearGradient>
              ))}
              <linearGradient id={`${uid}-area`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={main.to} stopOpacity="0.22" />
                <stop offset="1" stopColor={main.to} stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`${uid}-stem`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#5aa8ee" stopOpacity="0.9" />
                <stop offset="1" stopColor="#7cc4ff" stopOpacity="0.08" />
              </linearGradient>
              <filter id={`${uid}-glow`} x="-20%" y="-50%" width="140%" height="200%">
                <feGaussianBlur stdDeviation="5" />
              </filter>
              <pattern id={`${uid}-stripes`} width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="12" height="12" className="curve-week-stripe-light" />
                <rect width="6" height="12" className="curve-week-stripe-dark" />
              </pattern>
            </defs>
            {split < n && <rect className="curve-week-planned" x={pad.l + split * colW + 2} y={2} width={Math.max(0, (n - split) * colW - 4)} height={H - 4} rx={14} fill={`url(#${uid}-stripes)`} />}
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <line key={f} className="curve-week-grid" x1={pad.l} x2={width - pad.r} y1={y(top * f)} y2={y(top * f)} />
            ))}
            <line className="curve-week-baseline" x1={pad.l} x2={width - pad.r} y1={y(0)} y2={y(0)} />
            {labels.map((_, i) => (i % tickEvery === 0 ? <line key={i} className="curve-week-grid curve-week-grid-v" x1={x(i)} x2={x(i)} y1={pad.t} y2={y(0)} /> : null))}
            {ticks.map((v) => (
              <text key={v} className="curve-week-axis" x={pad.l - 10} y={y(v)} textAnchor="end" dominantBaseline="middle">
                {format(v)}
              </text>
            ))}
            {lines?.values.map((v, i) =>
              isNum(v) && v > 0 ? <rect key={i} className="curve-week-stem" x={x(i) - 1.5} y={y(v)} width={3} height={Math.max(0, y(0) - y(v))} rx={1.5} fill={`url(#${uid}-stem)`} data-value={v} /> : null,
            )}
            {runs(main.values).map((r, k) =>
              r.length > 1 ? <path key={`a${k}`} d={`${smoothPath(r)}L${r[r.length - 1].x.toFixed(1)},${y(0).toFixed(1)}L${r[0].x.toFixed(1)},${y(0).toFixed(1)}Z`} fill={`url(#${uid}-area)`} /> : null,
            )}
            {series.map((s) =>
              runs(s.values).map((r, k) => (
                <g key={`${s.key}-${k}`}>
                  <path d={smoothPath(r)} fill="none" stroke={`url(#${uid}-${s.key})`} strokeWidth="7" strokeLinecap="round" opacity="0.35" filter={`url(#${uid}-glow)`} />
                  <path className="curve-week-line" d={smoothPath(r)} fill="none" stroke={`url(#${uid}-${s.key})`} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  {r.length === 1 && <circle cx={r[0].x} cy={r[0].y} r="3.5" fill={`url(#${uid}-${s.key})`} />}
                </g>
              )),
            )}
            {hover !== null && <line className="curve-week-guide" x1={x(hover)} x2={x(hover)} y1={pad.t} y2={y(0)} />}
            {hover !== null && lines?.label && isNum(lines.values[hover]) && lines.values[hover]! > 0 && <circle className="curve-week-stem-dot" cx={x(hover)} cy={y(lines.values[hover] as number)} r="3.5" />}
            {hover !== null &&
              series.map((s) =>
                isNum(s.values[hover]) ? (
                  <g key={`dot-${s.key}`}>
                    <circle cx={x(hover)} cy={y(s.values[hover] as number)} r="9" fill={s.to} opacity="0.22" />
                    <circle className="curve-week-dot" cx={x(hover)} cy={y(s.values[hover] as number)} r="5" stroke={s.to} />
                  </g>
                ) : null,
              )}
            {labels.map((_, i) => (
              <rect key={`hit-${i}`} x={pad.l + i * colW} y={0} width={colW} height={H} fill="transparent" onMouseEnter={() => setHover(i)} data-week={labels[i]} />
            ))}
          </svg>
        )}
        {width > 0 && split < n && (
          <span className="curve-week-tag" style={{ right: Math.max(0, width - (pad.l + n * colW) + 10) }}>
            {splitLabel}
          </span>
        )}
        {hover !== null && width > 0 && (
          <div className="curve-week-tip" style={{ left: tipLeft }}>
            <span className="curve-week-tip-week">{labels[hover]}</span>
            {series.map((s) => (
              <span key={s.key} className="curve-week-tip-row">
                <span className="curve-week-tip-swatch" style={{ background: `linear-gradient(90deg, ${s.from}, ${s.to})` }} />
                {s.label}: {isNum(s.values[hover]) ? format(s.values[hover] as number) : "—"}
              </span>
            ))}
            {lines?.label && (
              <span className="curve-week-tip-row">
                <span className="curve-week-tip-swatch curve-week-tip-swatch-line" />
                {lines.label}: {isNum(lines.values[hover]) ? format(lines.values[hover] as number) : "—"}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="curve-week-labels" aria-hidden>
        {width > 0 &&
          labels.map((l, i) =>
            i % tickEvery === 0 ? (
              <span key={i} className="curve-week-label" style={{ left: x(i) }}>
                {l}
              </span>
            ) : null,
          )}
      </div>
      <ul className="curve-week-legend">
        {series.map((s) => (
          <li key={s.key}>
            <span className="curve-week-swatch" style={{ background: `linear-gradient(90deg, ${s.from}, ${s.to})` }} />
            {s.label}
          </li>
        ))}
        {lines?.label && (
          <li>
            <span className="curve-week-swatch-line" />
            {lines.label}
          </li>
        )}
        {split < n && (
          <li>
            <span className="curve-week-swatch curve-week-swatch-planned" />
            {splitLabel}
          </li>
        )}
      </ul>
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_OFFSET: Record<string, number> = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** "12 Oct" (a week's Monday, no year) → that date, in the latest year that is not more than a week ahead of today. */
function weekStartDate(label: string, today: Date): Date | null {
  const m = label.trim().match(/^(\d{1,2})\s+([A-Za-z]{3})/);
  if (!m) return null;
  const month = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  if (month < 0) return null;
  const d = new Date(today.getFullYear(), month, Number(m[1]));
  if (d.getTime() > today.getTime() + 7 * 86_400_000) d.setFullYear(d.getFullYear() - 1);
  return d;
}

/**
 * "By day" as month calendars (new design; Hari's calendar sample): a frosted card per month, Sun → Sat, rounded day
 * tiles with the date at the top; days with finished tasks get a BMU green tint (stronger for more) and the count with
 * a small tick at the bottom; today has a sky blue ring. Wide panels show two months side by side, narrow ones one month;
 * ‹ › move between the months that have data. Built from the same week × weekday figures as the classic grid.
 * Styles: globals.css, section 29.
 */
export function MonthDayCalendar({ rows, cols, values, noun = "task finished", nounPlural = "tasks finished" }: { rows: string[]; cols: string[]; values: (number | null)[][]; noun?: string; nounPlural?: string }) {
  const [width, setWidth] = useState(0);
  const box = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [shift, setShift] = useState(0);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const counts = new Map<string, number>();
  const starts = cols.map((c) => weekStartDate(c, today));
  starts.forEach((s, ci) => {
    if (!s) return;
    rows.forEach((r, ri) => {
      const off = WEEKDAY_OFFSET[r.trim().slice(0, 3).toLowerCase()];
      const v = values[ri]?.[ci];
      if (off === undefined || v === null || v === undefined) return;
      const d = new Date(s);
      d.setDate(d.getDate() + off);
      counts.set(dayKey(d), (counts.get(dayKey(d)) ?? 0) + v);
    });
  });
  const known = starts.filter((s): s is Date => !!s);
  if (!known.length) return <Empty>No data yet.</Empty>;
  const first = new Date(Math.min(...known.map((s) => s.getTime())));
  const lastWeek = new Date(Math.max(...known.map((s) => s.getTime())));
  const last = new Date(Math.min(lastWeek.getTime() + 6 * 86_400_000, today.getTime()));
  // Months that have days with data, oldest first.
  const months: { y: number; m: number }[] = [];
  let my = first.getFullYear();
  let mm = first.getMonth();
  while (my < last.getFullYear() || (my === last.getFullYear() && mm <= last.getMonth())) {
    months.push({ y: my, m: mm });
    mm += 1;
    if (mm === 12) {
      mm = 0;
      my += 1;
    }
  }
  const perView = width >= 860 ? 2 : 1;
  const maxShift = Math.max(0, months.length - perView);
  const at = Math.min(shift, maxShift);
  const shown = months.slice(Math.max(0, months.length - perView - at), months.length - at);
  const level = (n: number) => (n >= 4 ? 4 : n);

  const card = ({ y, m }: { y: number; m: number }) => {
    const lead = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const cells: (number | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: days }, (_, i) => i + 1)];
    const monthTotal = Array.from({ length: days }, (_, i) => counts.get(dayKey(new Date(y, m, i + 1))) ?? 0).reduce((s, n) => s + n, 0);
    return (
      <section key={`${y}-${m}`} className="day-calendar-card" aria-label={`${MONTH_NAMES[m]} ${y}`} data-month={`${MONTH_NAMES[m]} ${y}`}>
        <header className="day-calendar-head">
          <h4 className="day-calendar-title">
            {MONTH_NAMES[m]} {y}
          </h4>
          <span className="day-calendar-total">
            {monthTotal} {monthTotal === 1 ? noun : nounPlural}
          </span>
        </header>
        <div className="day-calendar-weekdays" aria-hidden>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="day-calendar-grid" role="grid">
          {cells.map((day, i) => {
            if (day === null) return <span key={`b${i}`} className="day-tile day-tile-blank" aria-hidden />;
            const date = new Date(y, m, day);
            const n = counts.get(dayKey(date)) ?? 0;
            const inRange = date >= first && date <= last;
            const isToday = date.getTime() === today.getTime();
            const future = date > today;
            const label = `${date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })} · ${n} ${n === 1 ? noun : nounPlural}`;
            return (
              <span
                key={day}
                role="gridcell"
                className={`day-tile${n > 0 ? ` day-tile-level-${level(n)}` : ""}${isToday ? " day-tile-today" : ""}${future ? " day-tile-future" : ""}${!inRange ? " day-tile-outside" : ""}`}
                title={inRange || n > 0 ? label : undefined}
                aria-label={label}
                data-date={dayKey(date)}
                data-count={n}
              >
                <span className="day-tile-number">{day}</span>
                {n > 0 && (
                  <span className="day-tile-count">
                    {n}
                    <svg aria-hidden viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="m2.5 6.5 2.2 2.2L9.5 3.8" />
                    </svg>
                  </span>
                )}
              </span>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="day-calendar-wrap" ref={box} data-testid="day-calendar">
      {months.length > perView && (
        <div className="day-calendar-nav">
          <button type="button" className="day-calendar-arrow" onClick={() => setShift((s) => Math.min(maxShift, s + 1))} disabled={at >= maxShift} aria-label="Earlier month">
            ‹
          </button>
          <button type="button" className="day-calendar-arrow" onClick={() => setShift((s) => Math.max(0, s - 1))} disabled={at <= 0} aria-label="Later month">
            ›
          </button>
        </div>
      )}
      {width > 0 && <div className="day-calendar-months" style={{ "--day-calendar-months": shown.length } as CSSProperties}>{shown.map(card)}</div>}
      <div className="day-calendar-legend" aria-hidden>
        <span>Fewer</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className={`day-tile day-tile-legend${l ? ` day-tile-level-${l}` : ""}`} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}

/** A round step for an axis of whole numbers: 1, 2 or 5 × a power of ten. */
function niceIntStep(v: number) {
  if (!(v > 1)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const r = v / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * p;
}

/**
 * Weekly 3D layered ridges (new design; Hari picked this from his 3D sample for the Tasks tab): smooth ridges in
 * perspective, the first layer at the back (up and to the right), the last at the front, on a floor with depth lines,
 * a slanted week axis, round values on the right and a soft reflection under the front ridge. Weeks from `splitAt` on
 * are "still to come" (striped floor + tag). Hovering a week shows a guide, a dot on each ridge and the numbers.
 * Colours follow light/dark through CSS names (globals.css, section 28). Drawn at the real width (measured).
 */
export function RidgeWeekChart({
  labels,
  layers,
  splitAt,
  splitLabel = "Still to come",
  unit,
  format = (n) => String(Math.round(n)),
  height = 330,
}: {
  labels: string[];
  /** Back to front. */
  layers: { key: string; label: string; values: (number | null)[]; tone: "sky" | "green" }[];
  splitAt?: number;
  splitLabel?: string;
  /** The small heading on the value axis (e.g. "Tasks"). */
  unit?: string;
  format?: (n: number) => string;
  height?: number;
}) {
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const box = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isNum = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);
  const nums = layers.flatMap((l) => l.values).filter(isNum);
  if (!labels.length || !layers.length || !nums.length) return <Empty>No data yet.</Empty>;

  const n = labels.length;
  const L = layers.length;
  const ints = nums.every((v) => Number.isInteger(v));
  const peak = Math.max(...nums, 0) * 1.08;
  const step = ints ? niceIntStep(peak / 4) : niceTop(peak / 4);
  const top = Math.max(step, step * Math.ceil(peak / step));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, k) => k * step);
  const H = height;
  const pad = { l: 24, r: 70, t: 58, b: 46 };
  const dx = Math.min(34, width * 0.028);
  const dy = 22;
  // No tilt (Hari): the floor, week axis and value lines stay straight; the depth (dx, dy) still gives the 3D look.
  const rise = 0;
  // Floor depth: one step per layer behind the front one, and at least one, so a single ridge still stands on a floor.
  const D = Math.max(1, L - 1);
  const plotW = Math.max(1, width - pad.l - pad.r - D * dx);
  const yBase = H - pad.b;
  const colW = plotW / Math.max(1, n - 1);
  const baseY = (i: number) => yBase - (i / Math.max(1, n - 1)) * rise;
  const hAvail = Math.max(10, yBase - pad.t - D * dy - rise);
  /** Week i, depth d (0 = front), value v → screen point. */
  const P = (i: number, d: number, v: number) => ({ x: pad.l + i * colW + d * dx, y: baseY(i) - d * dy - (v / top) * hAvail });
  const front = (i: number) => P(i, 0, 0);
  const back = (i: number) => P(i, D, 0);
  const pt = (q: { x: number; y: number }) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
  const split = splitAt !== undefined && splitAt > 0 && splitAt < n ? splitAt : n;
  const tickEvery = Math.max(1, Math.ceil(n / (width < 520 ? 4 : 10)));
  const angle = (Math.atan2(-rise, plotW) * 180) / Math.PI;
  const axisX = back(n - 1).x + 22;
  /** Height of value v on the front plane at screen x (the front floor line rises to the right). */
  const frontY = (xx: number, v: number) => yBase - ((xx - pad.l) / plotW) * rise - (v / top) * hAvail;
  const val = (v: number | null | undefined) => (isNum(v) ? v : 0);
  const tipLeft = hover === null ? 0 : Math.min(Math.max(front(hover).x - 80, 0), Math.max(0, width - 170));

  return (
    <div className="ridge-week-chart-wrap" data-testid="ridge-week-chart">
      <ul className="ridge-week-legend">
        {layers.map((l) => (
          <li key={l.key}>
            <span className={`ridge-week-swatch ridge-week-swatch-${l.tone}`} />
            {l.label}
          </li>
        ))}
        {split < n && (
          <li>
            <span className="ridge-week-swatch ridge-week-swatch-planned" />
            {splitLabel}
          </li>
        )}
      </ul>
      <div
        ref={box}
        className="ridge-week-chart"
        style={{ height: H }}
        role="img"
        aria-label={`${layers.map((l) => l.label).join(" and ")} per week. ${labels.map((lb, i) => `${lb}: ${layers.map((l) => (isNum(l.values[i]) ? format(l.values[i] as number) : "—")).join(" / ")}`).join(", ")}`}
        onMouseLeave={() => setHover(null)}
      >
        {width > 0 && (
          <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} className="block">
            <defs>
              {layers.map((l) => (
                <linearGradient key={l.key} id={`${uid}-${l.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" style={{ stopColor: `var(--ridge-${l.tone}-top)` }} />
                  <stop offset="1" style={{ stopColor: `var(--ridge-${l.tone}-bottom)` }} />
                </linearGradient>
              ))}
              <linearGradient id={`${uid}-refl`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style={{ stopColor: `var(--ridge-${layers[L - 1].tone}-bottom)`, stopOpacity: 0.14 }} />
                <stop offset="1" style={{ stopColor: `var(--ridge-${layers[L - 1].tone}-bottom)`, stopOpacity: 0 }} />
              </linearGradient>
              <linearGradient id={`${uid}-floor`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" style={{ stopColor: "var(--ridge-floor-a)" }} />
                <stop offset="1" style={{ stopColor: "var(--ridge-floor-b)" }} />
              </linearGradient>
              <pattern id={`${uid}-stripes`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="10" height="10" className="ridge-week-stripe-light" />
                <rect width="5" height="10" className="ridge-week-stripe-dark" />
              </pattern>
              <filter id={`${uid}-soft`} x="-5%" y="-20%" width="110%" height="140%">
                <feGaussianBlur stdDeviation="6" />
              </filter>
            </defs>

            {/* Floor, the striped planned weeks, depth lines */}
            <path d={`M${pt(front(0))} L${pt(front(n - 1))} L${pt(back(n - 1))} L${pt(back(0))} Z`} fill={`url(#${uid}-floor)`} />
            {split < n && (
              <path
                className="ridge-week-planned"
                d={`M${pt({ x: pad.l + (split - 0.5) * colW, y: baseY(split - 0.5) })} L${pt({ x: front(n - 1).x + colW * 0.45, y: front(n - 1).y })} L${pt({ x: back(n - 1).x + colW * 0.45, y: back(n - 1).y })} L${pt({ x: pad.l + (split - 0.5) * colW + D * dx, y: baseY(split - 0.5) - D * dy })} Z`}
                fill={`url(#${uid}-stripes)`}
              />
            )}
            {labels.map((_, i) => (
              <line key={`depth-${i}`} className="ridge-week-faint" x1={front(i).x} y1={front(i).y} x2={back(i).x} y2={back(i).y} />
            ))}

            {/* Value axis on the right, round numbers. Its guide lines run across the FRONT plane, slanted like the
                floor, so a front ridge's peak sits exactly on its number (reading straight across a 3D chart misleads). */}
            <line className="ridge-week-faint ridge-week-axis-line" x1={axisX} y1={frontY(axisX, 0)} x2={axisX} y2={frontY(axisX, top)} />
            {ticks.map((v) => (
              <g key={v}>
                {v > 0 && <line className="ridge-week-level" x1={front(0).x} y1={frontY(front(0).x, v)} x2={axisX} y2={frontY(axisX, v)} />}
                <line className="ridge-week-tick" x1={axisX - 4} y1={frontY(axisX - 4, v)} x2={axisX} y2={frontY(axisX, v)} />
                {v > 0 && (
                  <text className="ridge-week-text" x={axisX + 6} y={frontY(axisX + 6, v)} dominantBaseline="middle">
                    {format(v)}
                  </text>
                )}
              </g>
            ))}
            {unit && (
              <text className="ridge-week-text ridge-week-unit" x={axisX + 2} y={frontY(axisX + 2, top) - 14}>
                {unit}
              </text>
            )}

            {/* Ridges, back to front; a soft reflection under the front one */}
            {layers.map((l, k) => {
              const d = L - 1 - k;
              const tops = labels.map((_, i) => P(i, d, val(l.values[i])));
              const crest = smoothPath(tops);
              const bottom = labels
                .map((_, i) => P(i, d, 0))
                .reverse()
                .map((q) => `L${pt(q)}`)
                .join("");
              const reflection =
                k === L - 1
                  ? smoothPath(labels.map((_, i) => ({ x: P(i, d, 0).x, y: P(i, d, 0).y + (val(l.values[i]) / top) * hAvail * 0.16 })))
                  : "";
              return (
                <g key={l.key}>
                  {reflection && <path d={`${reflection}${bottom}Z`} fill={`url(#${uid}-refl)`} />}
                  <path d={`${crest}${bottom}Z`} style={{ fill: `var(--ridge-${l.tone}-top)` }} opacity={0.35} filter={`url(#${uid}-soft)`} transform="translate(4,6)" />
                  <path d={`${crest}${bottom}Z`} fill={`url(#${uid}-${l.key})`} opacity={0.86 + 0.14 * (k / Math.max(1, L - 1))} />
                  <path className="ridge-week-crest" d={crest} fill="none" />
                </g>
              );
            })}

            {/* Week axis (slanted) */}
            <line className="ridge-week-axis" x1={front(0).x} y1={front(0).y} x2={front(n - 1).x} y2={front(n - 1).y} />
            {labels.map((lb, i) => {
              const q = front(i);
              return (
                <g key={`label-${i}`}>
                  <line className="ridge-week-axis" x1={q.x} y1={q.y} x2={q.x} y2={q.y + 5} />
                  {i % tickEvery === 0 && (
                    <text className="ridge-week-text ridge-week-label" x={q.x} y={q.y + 18} textAnchor="middle" transform={`rotate(${angle.toFixed(2)} ${q.x} ${q.y + 18})`}>
                      {lb}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Hover: a guide across the depth and a dot on each ridge */}
            {hover !== null && <line className="ridge-week-guide" x1={front(hover).x} y1={front(hover).y} x2={front(hover).x} y2={frontY(front(hover).x, top)} />}
            {hover !== null &&
              layers.map((l, k) => {
                const q = P(hover, L - 1 - k, val(l.values[hover]));
                return <circle key={`dot-${l.key}`} className={`ridge-week-dot ridge-week-dot-${l.tone}`} cx={q.x} cy={q.y} r={5} />;
              })}
            {labels.map((lb, i) => {
              const f = front(i);
              const b = back(i);
              const half = colW / 2;
              return (
                <polygon
                  key={`hit-${i}`}
                  points={`${pt({ x: f.x - half, y: f.y + 24 })} ${pt({ x: f.x + half, y: f.y + 24 })} ${pt({ x: b.x + half, y: b.y - hAvail })} ${pt({ x: b.x - half, y: b.y - hAvail })}`}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  data-week={lb}
                />
              );
            })}
          </svg>
        )}
        {/* The floating tag only where there is room (on phones it would sit on a ridge; the legend names it). */}
        {width >= 520 && split < n && (
          <span className="ridge-week-tag" style={{ left: back(n - 1).x - 66, top: back(n - 1).y - hAvail * 0.06 - 30 }}>
            {splitLabel}
          </span>
        )}
        {hover !== null && width > 0 && (
          <div className="curve-week-tip ridge-week-tip" style={{ left: tipLeft }}>
            <span className="curve-week-tip-week">{labels[hover]}</span>
            {[...layers].reverse().map((l) => (
              <span key={l.key} className="curve-week-tip-row">
                <span className={`ridge-week-swatch ridge-week-swatch-${l.tone}`} />
                {l.label}: {isNum(l.values[hover]) ? format(l.values[hover] as number) : "—"}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Weekly pill bars (new design; Hari picked this from three samples). One rounded pill per week on a faint pill track:
 * `up` grows from the bottom in BMU green; with `down`, a second series grows down from a middle line in sky blue
 * (e.g. tasks finished up, tasks due down). The latest week that has happened glows. Weeks from `splitAt` on are still
 * to come: they sit in a striped band with a small tag (e.g. "Planned"). Hovering a week shows its numbers.
 * A zero shows as a small dot; a week with no figure shows only its track. Styles: globals.css, section 26.
 */
export function PillWeekChart({
  labels,
  up,
  down,
  splitAt,
  splitLabel = "Still to come",
  format = (n) => String(Math.round(n)),
  height = 200,
}: {
  labels: string[];
  up: { label: string; values: (number | null)[] };
  down?: { label: string; values: (number | null)[] };
  splitAt?: number;
  splitLabel?: string;
  format?: (n: number) => string;
  height?: number;
}) {
  const nums = [...up.values, ...(down?.values ?? [])].filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
  if (!labels.length || !nums.length) return <Empty>No data yet.</Empty>;
  const max = Math.max(1, ...nums);
  const split = splitAt !== undefined && splitAt >= 0 && splitAt < labels.length ? splitAt : labels.length;
  const tickEvery = Math.max(1, Math.ceil(labels.length / 8));
  const share = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.max(0, Math.min(100, (v / max) * 100)));
  const weeks = labels.map((_, i) => i);
  const past = weeks.slice(0, split);
  const ahead = weeks.slice(split);
  const edge = (i: number) => (i < 2 ? " pill-week-tip-start" : i > labels.length - 3 ? " pill-week-tip-end" : "");

  const half = (side: "up" | "down", v: number | null | undefined) => {
    const h = share(v);
    return (
      <div className={`pill-week-half pill-week-half-${side}`}>
        <span className="pill-week-track" />
        {h === 0 ? (
          <span className={`pill-week-bar pill-week-bar-${side} pill-week-bar-zero`} />
        ) : h !== null ? (
          <span className={`pill-week-bar pill-week-bar-${side}`} style={{ height: `max(var(--pill-week-width), ${h}%)` }} />
        ) : null}
      </div>
    );
  };
  const column = (i: number) => {
    const u = up.values[i];
    const d = down?.values[i];
    return (
      <div key={i} className={`pill-week${i >= split ? " pill-week-future" : ""}${i === split - 1 ? " pill-week-current" : ""}`} data-week={labels[i]}>
        {half("up", u)}
        {down && half("down", d)}
        <span className={`pill-week-tip${edge(i)}`}>
          <span className="pill-week-tip-week">{labels[i]}</span>
          <span>
            {up.label}: {u === null || u === undefined ? "—" : format(u)}
          </span>
          {down && (
            <span>
              {down.label}: {d === null || d === undefined ? "—" : format(d)}
            </span>
          )}
        </span>
      </div>
    );
  };
  const label = (i: number) => (
    <span key={i} className="pill-week-label">
      {i % tickEvery === 0 ? labels[i] : ""}
    </span>
  );
  const summary = labels.map((l, i) => `${l}: ${[up.values[i], down?.values[i]].filter((v): v is number => v !== null && v !== undefined).map(format).join(" / ") || "—"}`).join(", ");

  return (
    <div className="pill-week-chart-wrap">
      <div className={`pill-week-chart${down ? " pill-week-chart-diverging" : ""}`} style={{ height }} role="img" aria-label={`${up.label}${down ? ` and ${down.label}` : ""} per week. ${summary}`} data-testid="pill-week-chart">
        <div className="pill-week-group" style={{ flexGrow: past.length }}>
          {past.map(column)}
        </div>
        {ahead.length > 0 && (
          <div className="pill-week-group pill-week-planned" style={{ flexGrow: ahead.length }}>
            <span className="pill-week-planned-tag">{splitLabel}</span>
            {ahead.map(column)}
          </div>
        )}
      </div>
      <div className="pill-week-labels" aria-hidden>
        <div className="pill-week-group" style={{ flexGrow: past.length }}>
          {past.map(label)}
        </div>
        {ahead.length > 0 && (
          <div className="pill-week-group pill-week-planned-labels" style={{ flexGrow: ahead.length }}>
            {ahead.map(label)}
          </div>
        )}
      </div>
      <ul className="pill-week-legend">
        <li>
          <span className="pill-week-swatch pill-week-swatch-up" />
          {up.label}
        </li>
        {down && (
          <li>
            <span className="pill-week-swatch pill-week-swatch-down" />
            {down.label}
          </li>
        )}
        {ahead.length > 0 && (
          <li>
            <span className="pill-week-swatch pill-week-swatch-planned" />
            {splitLabel}
          </li>
        )}
      </ul>
    </div>
  );
}

export function Heatmap({ rows, cols, values, format = (n) => String(n), tone = "dark", cellTitle }: { rows: string[]; cols: string[]; values: (number | null)[][]; format?: (n: number) => string; tone?: "dark" | "green" | "red"; cellTitle?: (r: number, c: number, v: number | null) => string }) {
  const flat = values.flat().filter((v): v is number => v !== null);
  if (!flat.length) return <Empty>No data yet.</Empty>;
  const max = Math.max(...flat, 1);
  const base = { dark: "18,31,47", green: "139,183,44", red: "196,85,61" }[tone];
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-[11px]">
        <thead>
          <tr>
            <th />
            {cols.map((c) => (
              <th key={c} className="px-0.5 pb-1 font-normal text-ink-muted">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={r}>
              <th className="pr-2 text-right font-normal whitespace-nowrap text-ink-muted">{r}</th>
              {cols.map((c, ci) => {
                const v = values[ri]?.[ci] ?? null;
                const a = v === null ? 0 : 0.08 + (v / max) * 0.92;
                return (
                  <td key={c} title={cellTitle ? cellTitle(ri, ci, v) : `${r} ${c}: ${v === null ? "—" : format(v)}`} className="h-7 min-w-7 text-center tabular-nums" style={{ background: v === null ? "#f6f5f1" : `rgba(${base},${a})`, color: a > 0.55 ? "#FBFAF5" : "#121F2F" }}>
                    {v ? format(v) : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Waterfall

/** Start value, then positive/negative moves, ending in a total (e.g. MRR: start + new + expansion − churn = end). */
export function Waterfall({ start, steps, format = (n) => String(n), height = 180 }: { start: { label: string; value: number }; steps: { label: string; value: number }[]; format?: (n: number) => string; height?: number }) {
  const bars: { label: string; from: number; to: number; kind: "total" | "up" | "down" }[] = [];
  let run = start.value;
  bars.push({ label: start.label, from: 0, to: run, kind: "total" });
  for (const s of steps) {
    bars.push({ label: s.label, from: run, to: run + s.value, kind: s.value >= 0 ? "up" : "down" });
    run += s.value;
  }
  bars.push({ label: "End", from: 0, to: run, kind: "total" });
  const max = Math.max(1, ...bars.map((b) => Math.max(b.from, b.to)));
  const min = Math.min(0, ...bars.map((b) => Math.min(b.from, b.to)));
  const pct = (v: number) => ((v - min) / (max - min || 1)) * 100;
  return (
    <div>
      <div className="flex items-stretch gap-2" style={{ height }}>
        {bars.map((b, i) => {
          const lo = Math.min(b.from, b.to);
          const hi = Math.max(b.from, b.to);
          return (
            <div key={i} className="relative flex-1" title={`${b.label}: ${b.kind === "total" ? format(b.to) : `${b.to >= b.from ? "+" : "−"}${format(Math.abs(b.to - b.from))}`}`}>
              <div className={`waterfall-bar waterfall-bar-${b.kind} absolute inset-x-0 ${b.kind === "total" ? "bg-charcoal" : b.kind === "up" ? "bg-green" : "bg-red"}`} style={{ bottom: `${pct(lo)}%`, height: `${Math.max(0.8, pct(hi) - pct(lo))}%` }} />
              <span className="absolute inset-x-0 text-center text-[11px] tabular-nums text-ink" style={{ bottom: `calc(${pct(hi)}% + 2px)` }}>
                {b.kind === "total" ? format(b.to) : `${b.to >= b.from ? "+" : "−"}${format(Math.abs(b.to - b.from))}`}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2 border-t border-border pt-2">
        {bars.map((b, i) => (
          <span key={i} className="flex-1 truncate text-center text-[11px] text-ink-muted">
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cohort grid

/** Retention triangle: one row per cohort, one column per period since start, values in % (0–100). */
export function CohortGrid({ cohorts, periods, format = (n) => `${Math.round(n)}%` }: { cohorts: { label: string; size: number; values: (number | null)[] }[]; periods: string[]; format?: (n: number) => string }) {
  if (!cohorts.length) return <Empty>No cohorts yet.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0.5 text-xs">
        <thead>
          <tr className="text-ink-muted">
            <th className="pr-3 text-left font-normal">Cohort</th>
            <th className="pr-3 text-right font-normal">Size</th>
            {periods.map((p) => (
              <th key={p} className="px-1 font-normal">
                {p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((c) => (
            <tr key={c.label}>
              <td className="pr-3 whitespace-nowrap">{c.label}</td>
              <td className="pr-3 text-right tabular-nums text-ink-muted">{c.size}</td>
              {periods.map((p, i) => {
                const v = c.values[i] ?? null;
                return (
                  <td key={p} className="h-8 min-w-12 text-center tabular-nums" style={{ background: v === null ? "transparent" : `rgba(139,183,44,${0.1 + (v / 100) * 0.75})` }}>
                    {v === null ? "" : format(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Donut

export function Donut({ parts, format = (n) => String(n), center, size = 140 }: { parts: { label: string; value: number; color?: ChartColor }[]; format?: (n: number) => string; center?: ReactNode; size?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <Empty>No data yet.</Empty>;
  const r = 42;
  const c = 2 * Math.PI * r;
  const offsets = parts.map((_, i) => parts.slice(0, i).reduce((s, p) => s + (p.value / total) * c, 0));
  const palette: ChartColor[] = ["dark", "green", "grey", "blue", "amber", "muted", "red"];
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="#f1f0ec" strokeWidth="12" />
          {parts.map((p, i) => {
            const len = (p.value / total) * c;
            const el = <circle key={p.label} cx="50" cy="50" r={r} fill="none" stroke={chartColors[p.color ?? palette[i % palette.length]]} strokeWidth="12" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offsets[i]} />;
            return el;
          })}
        </svg>
        {center && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>}
      </div>
      <ul className="space-y-1.5 text-xs">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5" style={{ background: chartColors[p.color ?? palette[i % palette.length]] }} />
            <span className="text-ink-muted">{p.label}</span>
            <span className="font-medium tabular-nums">{format(p.value)}</span>
            <span className="text-ink-muted tabular-nums">{Math.round((p.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Period picker

export const PERIOD_PRESETS = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "6m", label: "6 months" },
  { value: "12m", label: "12 months" },
  { value: "fy", label: "This FY" },
  { value: "custom", label: "Custom" },
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number]["value"];
export type Period = { preset: PeriodPreset; from: string; to: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Resolve a preset to ISO from/to dates (to = today in India, so work done after midnight IST still counts). Indian FY starts 1 April. */
export function resolvePeriod(preset: PeriodPreset, custom?: { from: string; to: string }, today = new Date()): Period {
  // Shift to IST and read the UTC fields, so the dates match the server's IST day whatever the browser's time zone.
  const ist = new Date(today.getTime() + 330 * 60_000);
  const to = iso(ist);
  const d = new Date(ist);
  if (preset === "custom" && custom) return { preset, ...custom };
  if (preset === "30d") d.setUTCDate(d.getUTCDate() - 29);
  else if (preset === "90d") d.setUTCDate(d.getUTCDate() - 89);
  else if (preset === "6m") d.setUTCMonth(d.getUTCMonth() - 6);
  else if (preset === "12m") d.setUTCMonth(d.getUTCMonth() - 12);
  else if (preset === "fy") {
    const y = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
    return { preset, from: `${y}-04-01`, to };
  }
  return { preset, from: iso(d), to };
}

/** State hook for a period picker. Pass `period.from` / `period.to` to API calls as query params. */
export function usePeriod(initial: PeriodPreset = "90d") {
  const [period, setPeriod] = useState<Period>(() => resolvePeriod(initial));
  return { period, setPeriod };
}

/** Segmented presets plus from/to inputs for Custom. Also shows "vs previous period" context. */
export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex flex-wrap border border-border text-sm">
        {PERIOD_PRESETS.map((p) => (
          <button key={p.value} type="button" onClick={() => onChange(resolvePeriod(p.value, { from: value.from, to: value.to }))} className={`px-2.5 py-1.5 ${value.preset === p.value ? "bg-charcoal text-ivory" : "text-ink-muted hover:text-ink"}`}>
            {p.label}
          </button>
        ))}
      </div>
      {value.preset === "custom" && (
        <span className="flex items-center gap-1 text-sm">
          <input type="date" aria-label="From" value={value.from} max={value.to} onChange={(e) => onChange({ ...value, from: e.target.value })} className="border border-border bg-surface px-2 py-1" />
          <span className="text-ink-muted">to</span>
          <input type="date" aria-label="To" value={value.to} min={value.from} onChange={(e) => onChange({ ...value, to: e.target.value })} className="border border-border bg-surface px-2 py-1" />
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// CSV export

/** Download rows as a CSV file (opens in Excel / Google Sheets). Values are written as shown. */
/** v71: `className` replaces the default look (e.g. the bulk bar's light-on-dark button). */
export function CsvButton<T>({ rows, columns, filename, label = "Export CSV", className }: { rows: T[]; columns: { header: string; value: (row: T) => string | number | null | undefined }[]; filename: string; label?: string; className?: string }) {
  const csv = useMemo(() => {
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [columns.map((c) => esc(c.header)).join(","), ...rows.map((r) => columns.map((c) => esc(c.value(r))).join(","))].join("\n");
  }, [rows, columns]);
  return (
    <button
      type="button"
      disabled={!rows.length}
      onClick={() => {
        const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }}
      className={`csv-button ${className ?? "border border-border px-3 py-1.5 text-sm text-ink-muted hover:text-ink disabled:opacity-40"}`}
    >
      {/* New design only: a green download icon so it reads as "download this table" (globals.css, section 24). */}
      <span aria-hidden className="csv-button-icon">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2.5v7.25M5 6.75 8 9.75l3-3" />
          <path d="M3 10.5v1.75A1.75 1.75 0 0 0 4.75 14h6.5A1.75 1.75 0 0 0 13 12.25V10.5" />
        </svg>
      </span>
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Small helpers

/** "▲ 12% vs previous" style delta for StatTile, or undefined when there is no comparison. */
export function deltaVs(current: number, previous: number | null | undefined, opts: { lowerIsBetter?: boolean } = {}) {
  if (previous === null || previous === undefined || previous === 0) return undefined;
  const change = ((current - previous) / Math.abs(previous)) * 100;
  const up = change >= 0;
  return { value: `${Math.abs(Math.round(change))}% vs previous`, up, good: opts.lowerIsBetter ? !up : up };
}

/** A plain-English insight line ("What this means"), shown under charts. */
export function Insight({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "good" | "warn" }) {
  const bar = { default: "border-charcoal", good: "border-green", warn: "border-amber" }[tone];
  return <p className={`mt-4 border-l-2 ${bar} bg-canvas/50 px-3 py-2 text-sm text-ink`}>{children}</p>;
}
