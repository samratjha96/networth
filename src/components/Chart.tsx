import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Currency } from "../../shared/model.ts";
import { money, percent, shortDate, signedMoney, tone } from "../lib/format.ts";
import type { Point } from "../lib/portfolio.ts";
import type { ChartStyle } from "../lib/prefs.ts";

interface Props {
  points: Point[];
  currency: Currency;
  style: ChartStyle;
  height: number;
  ticks?: boolean;
  /** Draws the newest point as a pending edit. */
  pending?: boolean;
}

const PAD = { top: 18, right: 14, left: 14 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function Chart({ points, currency, style, height, ticks = true, pending = false }: Props) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useId().replaceAll(":", "");
  const now = Date.now();

  const geo = useMemo(() => {
    if (!width || !points.length) return null;
    const series = points.length === 1 ? [points[0], { t: now, value: points[0].value }] : points;
    const t0 = series[0].t;
    const t1 = Math.max(now, series.at(-1)!.t);
    const values = series.map((p) => p.value);
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    const span = hi - lo || Math.abs(hi) * 0.1 || 1;
    lo -= span * 0.12;
    hi += span * 0.14;
    const bottom = ticks ? 28 : 6;
    const xOf = (t: number) =>
      PAD.left + ((t - t0) / (t1 - t0 || 1)) * (width - PAD.left - PAD.right);
    const yOf = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (height - PAD.top - bottom);
    const xy = points.map((p) => [xOf(p.t), yOf(p.value)] as const);
    const path =
      style === "step"
        ? xy.map(([x, y], i) => (i ? `H${x}V${y}` : `M${x},${y}`)).join("")
        : xy.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join("");
    const base = height - bottom;
    const last = xy.at(-1)!;
    const tickMarks: { x: number; label: string }[] = [];
    if (ticks) {
      const months = (t1 - t0) / (30.4 * 86_400_000);
      if (months > 2.5) {
        const step = months > 20 ? 6 : months > 12 ? 3 : months > 6 ? 2 : 1;
        const d = new Date(t0);
        d.setDate(1);
        d.setMonth(d.getMonth() + 1);
        for (; d.getTime() <= t1; d.setMonth(d.getMonth() + step)) {
          const label = d.toLocaleDateString("en-US", { month: "short" });
          tickMarks.push({
            x: xOf(d.getTime()),
            label: d.getMonth() === 0 ? `${label} ’${String(d.getFullYear()).slice(2)}` : label,
          });
        }
      } else {
        tickMarks.push(
          { x: PAD.left, label: shortDate(new Date(t0).toISOString()) },
          { x: width - PAD.right, label: "Today" },
        );
      }
    }
    return {
      xy,
      path,
      area: `${path}L${last[0]},${base}L${xy[0][0]},${base}Z`,
      base,
      last,
      nowX: xOf(now),
      startY: yOf(points[0].value),
      tickMarks,
      up: points.at(-1)!.value >= points[0].value,
    };
  }, [points, width, height, style, ticks, now]);

  const pick = (clientX: number) => {
    if (!geo || !ref.current) return;
    const x = clientX - ref.current.getBoundingClientRect().left;
    let best = 0;
    for (const [i, [px]] of geo.xy.entries()) {
      if (Math.abs(px - x) < Math.abs(geo.xy[best][0] - x)) best = i;
    }
    setHover(best);
  };

  const color = geo?.up ? "var(--gain)" : "var(--loss)";
  const h = hover !== null && geo ? geo.xy[hover] : null;
  const hp = hover !== null ? points[hover] : null;
  const change = hp ? hp.value - points[0].value : 0;
  const pct = points[0]?.value ? (change / Math.abs(points[0].value)) * 100 : null;

  return (
    <div
      ref={ref}
      className="chart"
      style={{ height }}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerLeave={() => setHover(null)}
      onPointerCancel={() => setHover(null)}
    >
      {geo && (
        <svg width={width} height={height} role="img" aria-label="Balance over time">
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.32} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={geo.startY}
            y2={geo.startY}
            className="chart-start"
          />
          {style !== "line" && <path d={geo.area} fill={`url(#${gradient})`} />}
          <path
            d={geo.path}
            fill="none"
            stroke={color}
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {style === "line" &&
            geo.xy.map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r={2.4} fill={color} />)}
          {geo.nowX - geo.last[0] > 4 && (
            <line
              x1={geo.last[0]}
              y1={geo.last[1]}
              x2={geo.nowX}
              y2={geo.last[1]}
              className="chart-stale"
            />
          )}
          <circle
            cx={geo.last[0]}
            cy={geo.last[1]}
            r={pending ? 6 : 4}
            fill={color}
            className={pending ? "chart-pending" : undefined}
          />
          {geo.tickMarks.map((t, i) => (
            <text
              key={t.label}
              x={t.x}
              y={height - 8}
              textAnchor={
                i === 0 && t.x === PAD.left ? "start" : t.label === "Today" ? "end" : "middle"
              }
              className="chart-tick"
            >
              {t.label}
            </text>
          ))}
          {h && (
            <g>
              <line x1={h[0]} x2={h[0]} y1={PAD.top - 8} y2={geo.base} className="chart-cursor" />
              <circle
                cx={h[0]}
                cy={h[1]}
                r={5.5}
                fill={color}
                stroke="var(--bg)"
                strokeWidth={2.5}
              />
            </g>
          )}
        </svg>
      )}
      {h && hp && (
        <div
          className="tip"
          style={{ left: Math.min(Math.max(h[0], 84), width - 84), top: Math.max(h[1] - 82, 0) }}
        >
          <div className="tip-date">{shortDate(new Date(hp.t).toISOString(), true)}</div>
          <div className="tip-value num">{money(hp.value, currency)}</div>
          <div className={`tip-change num ${tone(change)}`}>
            {hover === 0
              ? "Start"
              : `${signedMoney(change, currency, true)}${pct === null ? "" : ` · ${change >= 0 ? "+" : "−"}${percent(pct)}`}`}
          </div>
        </div>
      )}
      {!points.length && <div className="chart-empty">No history yet</div>}
    </div>
  );
}

export function Spark({ points }: { points: Point[] }) {
  const id = useId().replaceAll(":", "");
  const w = 140;
  const h = 40;
  if (points.length < 1) return <svg className="spark" viewBox={`0 0 ${w} ${h}`} />;
  const now = Date.now();
  const series = points.length === 1 ? [points[0], { t: now, value: points[0].value }] : points;
  const vals = series.map((p) => p.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const t0 = series[0].t;
  const t1 = Math.max(now, series.at(-1)!.t);
  const xOf = (t: number) => 2 + ((t - t0) / (t1 - t0 || 1)) * (w - 4);
  const yOf = (v: number) => 4 + (1 - (v - lo) / (hi - lo || 1)) * (h - 8);
  const xy = points.map((p) => [xOf(p.t), yOf(p.value)]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join("");
  const up = points.at(-1)!.value >= points[0].value;
  const color = up ? "var(--gain)" : "var(--loss)";
  const last = xy.at(-1)!;
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity={0.28} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line}L${last[0]},${h}L${xy[0][0]},${h}Z`} fill={`url(#${id})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        vectorEffect="non-scaling-stroke"
      />
      <line
        x1={last[0]}
        x2={w - 2}
        y1={last[1]}
        y2={last[1]}
        className="chart-stale"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
