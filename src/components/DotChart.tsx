/**
 * The dot field: net worth drawn on a grid of LED dots. Each column is a moment in
 * the range; its top lit dot is the value, green at or above where the range started
 * and red below it. Area glows the dots beneath the value; line and stepped light
 * only the path. Hover or scrub reports the moment under the pointer.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { type Point, valueAt } from "../lib/portfolio.ts";
import type { ChartStyle } from "../lib/prefs.ts";

export interface Scrub {
  t: number;
  value: number;
}

interface Props {
  points: Point[];
  style: ChartStyle;
  height: number;
  label: string;
  /** Spoken while scrubbing with the keyboard, for example "Aug 8, 2026: $1.9M". */
  describe: (scrub: Scrub) => string;
  /** Marks the newest value as one still being typed. */
  pending?: boolean;
  onScrub: (scrub: Scrub | null) => void;
}

const DAY = 86_400_000;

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

/** Straight lines between recorded values, for the area and line styles. */
function interpolate(points: Point[], t: number) {
  const next = points.findIndex((p) => p.t > t);
  if (next <= 0) return next === 0 ? points[0].value : (points.at(-1)?.value ?? 0);
  const a = points[next - 1];
  const b = points[next];
  return a.value + ((b.value - a.value) * (t - a.t)) / (b.t - a.t || 1);
}

function ticks(t0: number, t1: number) {
  const months = (t1 - t0) / (30.4 * DAY);
  if (months < 2.5) return null;
  const step = months > 20 ? 6 : months > 12 ? 3 : months > 6 ? 2 : 1;
  const out: { t: number; label: string }[] = [];
  const d = new Date(t0);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() + 1);
  for (; d.getTime() <= t1; d.setMonth(d.getMonth() + step)) {
    const month = d.toLocaleDateString("en-US", { month: "short" }).toLowerCase();
    out.push({
      t: d.getTime(),
      label: d.getMonth() === 0 ? `${month} ${String(d.getFullYear()).slice(2)}` : month,
    });
  }
  return out;
}

const shortDay = (t: number) =>
  new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toLowerCase();

export function DotChart({
  points,
  style,
  height,
  label,
  describe,
  pending = false,
  onScrub,
}: Props) {
  const [ref, width] = useWidth();
  const [col, setCol] = useState<number | null>(null);

  const field = useMemo(() => {
    if (!width || !points.length) return null;
    const pitch = width < 600 ? 7 : 9;
    const r = pitch * 0.21;
    const base = height - 30;
    const cols = Math.max(2, Math.floor(width / pitch));
    const rows = Math.max(4, Math.floor(base / pitch));
    const t1 = Math.max(Date.now(), points.at(-1)?.t ?? 0);
    const t0 = Math.min(points[0].t, t1 - DAY);
    const times = Array.from({ length: cols }, (_, c) => t0 + ((t1 - t0) * c) / (cols - 1));
    const values = times.map((t) =>
      style === "step" ? (valueAt(points, t) ?? points[0].value) : interpolate(points, t),
    );
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    const span = hi - lo || Math.abs(hi) * 0.1 || 1;
    lo -= span * 0.15;
    hi += span * 0.1;
    const levels = values.map((v) =>
      Math.min(rows, Math.max(1, Math.round(((v - lo) / (hi - lo)) * rows))),
    );
    const start = values[0];
    const dot = (c: number, k: number) => {
      const x = (c + 0.5) * pitch;
      const y = base - (k + 0.5) * pitch;
      return `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
    };
    const paths = { dark: "", glowUp: "", glowDown: "", up: "", down: "" };
    for (let c = 0; c < cols; c++) {
      const lv = levels[c];
      const up = values[c] >= start;
      // Line and stepped join neighbours so the path reads unbroken: a rise is drawn up
      // to this column's value, a fall hangs from this column down to the next one, so
      // every column's top dot is its own value. Area lights the value and glows below.
      const joined = style !== "area";
      const prev = joined && c ? levels[c - 1] : lv;
      const next = joined && c < cols - 1 ? levels[c + 1] : lv;
      const low = Math.min(lv, prev, next + 1) - 1;
      const high = lv - 1;
      for (let k = 0; k < rows; k++) {
        const d = dot(c, k);
        if (k >= low && k <= high) paths[up ? "up" : "down"] += d;
        else if (style === "area" && k < low) paths[up ? "glowUp" : "glowDown"] += d;
        else paths.dark += d;
      }
    }
    const column = (c: number) => {
      let d = "";
      for (let k = 0; k < levels[c]; k++) d += dot(c, k);
      return d;
    };
    const tickList = ticks(t0, t1);
    return { pitch, cols, base, times, values, levels, paths, column, dot, tickList, t0, t1 };
  }, [width, height, points, style]);

  // Reports only when the column changes, so a moving pointer costs one render per dot.
  const show = (c: number | null) => {
    if (c === active) return;
    setCol(c);
    onScrub(c === null || !field ? null : { t: field.times[c], value: field.values[c] });
  };
  // A resize or new data can leave the scrubbed column past the field's edge.
  const active = col !== null && field && col < field.cols ? col : null;
  useEffect(() => {
    setCol(null);
    onScrub(null);
  }, [field]);

  const pick = (clientX: number) => {
    if (!field || !ref.current) return;
    const x = clientX - ref.current.getBoundingClientRect().left;
    show(Math.min(field.cols - 1, Math.max(0, Math.floor(x / field.pitch))));
  };
  const release = () => show(null);
  // Desktop: arrow keys walk the chart a dot at a time (Shift for ten), Escape leaves.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!field) return;
    const step = e.shiftKey ? 10 : 1;
    const from = active ?? field.cols - 1;
    if (e.key === "ArrowLeft") show(Math.max(0, from - step));
    else if (e.key === "ArrowRight") show(Math.min(field.cols - 1, from + step));
    else if (e.key === "Home") show(0);
    else if (e.key === "End") show(field.cols - 1);
    else if (e.key === "Escape") show(null);
    else return;
    e.preventDefault();
  };

  const last = field ? field.cols - 1 : 0;
  return (
    <div
      ref={ref}
      className="dots"
      style={{ height }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={field ? field.cols - 1 : 0}
      aria-valuenow={active ?? last}
      aria-valuetext={
        field
          ? describe({ t: field.times[active ?? last], value: field.values[active ?? last] })
          : ""
      }
      onKeyDown={onKeyDown}
      onBlur={release}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerUp={(e) => e.pointerType !== "mouse" && release()}
      onPointerLeave={release}
      onPointerCancel={release}
    >
      {field && (
        <svg
          key={`${style}:${points[0]?.t}`}
          width={width}
          height={height}
          aria-hidden="true"
          aria-label={label}
        >
          <path d={field.paths.dark} className="dot-off" />
          <path d={field.paths.glowUp} className="dot-glow gain" />
          <path d={field.paths.glowDown} className="dot-glow loss" />
          <path d={field.paths.up} className="dot-on gain" />
          <path d={field.paths.down} className="dot-on loss" />
          {pending && <path d={field.dot(last, field.levels[last] - 1)} className="dot-pending" />}
          {active !== null && <path d={field.column(active)} className="dot-cursor" />}
          {(field.tickList ?? []).map((t) => (
            <text
              key={t.t}
              x={
                Math.floor(((t.t - field.t0) / (field.t1 - field.t0)) * (field.cols - 1)) *
                  field.pitch +
                1
              }
              y={height - 8}
              className="dot-tick"
            >
              {t.label}
            </text>
          ))}
          {!field.tickList && (
            <>
              <text x={1} y={height - 8} className="dot-tick">
                {shortDay(field.t0)}
              </text>
              <text x={width - 1} y={height - 8} textAnchor="end" className="dot-tick">
                today
              </text>
            </>
          )}
        </svg>
      )}
      {!points.length && <div className="dots-empty">No history yet</div>}
    </div>
  );
}
