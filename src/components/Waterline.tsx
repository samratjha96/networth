/**
 * The Waterline: net worth as strata. Each account type is a band stacked above the
 * waterline, debts hang below it, and net worth is the line drawn through the result.
 * Hover (mouse) or scrub (touch) reads every band at that moment.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Currency } from "../../shared/model.ts";
import { compactMoney, money, percent, shortDate, signedMoney, tone } from "../lib/format.ts";
import { typeColor } from "../lib/palette.ts";
import type { Strata } from "../lib/portfolio.ts";
import type { ChartStyle } from "../lib/prefs.ts";

interface Props {
  strata: Strata;
  currency: Currency;
  style: ChartStyle;
  height: number;
  /** Desktop shows each band's name and value at the right edge. */
  labels?: boolean;
  /** Marks the newest point as a value still being typed. */
  pending?: boolean;
}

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

const monthTicks = (t0: number, t1: number) => {
  const months = (t1 - t0) / (30.4 * 86_400_000);
  if (months < 2.5) return null;
  const step = months > 20 ? 6 : months > 12 ? 3 : months > 6 ? 2 : 1;
  const ticks: { t: number; label: string }[] = [];
  const d = new Date(t0);
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  for (; d.getTime() <= t1; d.setMonth(d.getMonth() + step)) {
    const label = d.toLocaleDateString("en-US", { month: "short" });
    ticks.push({
      t: d.getTime(),
      label: d.getMonth() === 0 ? `${label} ’${String(d.getFullYear()).slice(2)}` : label,
    });
  }
  return ticks;
};

export function Waterline({
  strata,
  currency,
  style,
  height,
  labels = false,
  pending = false,
}: Props) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const { times, layers, totals } = strata;

  const geo = useMemo(() => {
    if (!width || times.length < 2) return null;
    const pad = { top: 22, bottom: 30, left: labels ? 4 : 16, right: labels ? 150 : 16 };
    const t0 = times[0];
    const t1 = times.at(-1) ?? t0;
    // Stack assets upward and debts downward from the waterline.
    const up = times.map(() => 0);
    const down = times.map(() => 0);
    const bands = layers.map((layer) => {
      const base = layer.isDebt ? [...down] : [...up];
      const top = layer.values.map((v, i) => {
        if (layer.isDebt) down[i] += v;
        else up[i] += v;
        return layer.isDebt ? down[i] : up[i];
      });
      return { layer, base, top };
    });
    const hi = Math.max(...up, ...totals, 0);
    const lo = Math.min(...down, ...totals, 0);
    const span = hi - lo || 1;
    const top = hi + span * 0.06;
    const bottom = lo - (lo < 0 ? span * 0.06 : span * 0.015);
    const x = (t: number) =>
      pad.left + ((t - t0) / (t1 - t0 || 1)) * (width - pad.left - pad.right);
    const y = (v: number) =>
      pad.top + (1 - (v - bottom) / (top - bottom)) * (height - pad.top - pad.bottom);
    const step = style === "step";
    const edge = (vals: number[]) =>
      vals.flatMap((v, i) => {
        const pt = [x(times[i]), y(v)] as const;
        if (!step || i === 0) return [pt];
        return [[x(times[i]), y(vals[i - 1])] as const, pt];
      });
    const paths = bands.map(({ layer, base, top: upper }) => {
      const a = edge(upper);
      const b = edge(base).reverse();
      const d = `M${a.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join("L")}L${b
        .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
        .join("L")}Z`;
      const last = times.length - 1;
      return {
        layer,
        d,
        mid: (y(base[last]) + y(upper[last])) / 2,
        thickness: Math.abs(y(base[last]) - y(upper[last])),
      };
    });
    const line = edge(totals)
      .map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`)
      .join("");
    return {
      pad,
      x,
      y,
      paths,
      line,
      zero: y(0),
      plotRight: width - pad.right,
      ticks: monthTicks(t0, t1),
      points: times.map((t, i) => [x(t), y(totals[i])] as const),
    };
  }, [width, height, times, layers, totals, style, labels]);

  const pick = (clientX: number) => {
    if (!geo || !ref.current) return;
    const px = clientX - ref.current.getBoundingClientRect().left;
    let best = 0;
    for (const [i, [cx]] of geo.points.entries()) {
      if (Math.abs(cx - px) < Math.abs(geo.points[best][0] - px)) best = i;
    }
    setHover(best);
  };

  const start = totals[0] ?? 0;
  const at = hover ?? null;
  const change = at === null ? 0 : totals[at] - start;
  const pct = start ? (change / Math.abs(start)) * 100 : null;
  const last = totals.length - 1;

  return (
    <div
      ref={ref}
      className="waterline"
      style={{ height }}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerLeave={() => setHover(null)}
      onPointerCancel={() => setHover(null)}
    >
      {geo && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label="Net worth by account type over time"
        >
          {style !== "line" &&
            geo.paths.map((p) => (
              <path
                key={p.layer.type}
                d={p.d}
                fill={typeColor(p.layer.type)}
                className={`stratum ${hover !== null ? "dimmed" : ""}`}
              />
            ))}
          <line
            x1={geo.pad.left}
            x2={geo.plotRight}
            y1={geo.zero}
            y2={geo.zero}
            className="waterline-zero"
          />
          <path d={geo.line} className="waterline-total" />
          {style === "line" &&
            geo.points.map(([cx, cy]) => (
              <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={2.6} className="waterline-dot" />
            ))}
          <circle
            cx={geo.points[last][0]}
            cy={geo.points[last][1]}
            r={pending ? 6 : 4}
            className={`waterline-end ${pending ? "pending" : ""}`}
          />
          {labels &&
            style !== "line" &&
            geo.paths
              .filter((p) => p.thickness >= 16)
              .map((p) => (
                <g key={p.layer.type} className="band-label">
                  <text x={geo.plotRight + 12} y={p.mid - 2} fill={typeColor(p.layer.type)}>
                    {p.layer.type}
                  </text>
                  <text x={geo.plotRight + 12} y={p.mid + 13} className="band-value">
                    {compactMoney(p.layer.values[last], currency)}
                  </text>
                </g>
              ))}
          {(geo.ticks ?? []).map((t) => (
            <text
              key={t.t}
              x={geo.x(t.t)}
              y={height - 9}
              textAnchor="middle"
              className="waterline-tick"
            >
              {t.label}
            </text>
          ))}
          {!geo.ticks && (
            <>
              <text x={geo.pad.left} y={height - 9} className="waterline-tick">
                {shortDate(new Date(times[0]).toISOString())}
              </text>
              <text x={geo.plotRight} y={height - 9} textAnchor="end" className="waterline-tick">
                Today
              </text>
            </>
          )}
          {at !== null && (
            <g>
              <line
                x1={geo.points[at][0]}
                x2={geo.points[at][0]}
                y1={geo.pad.top - 10}
                y2={height - geo.pad.bottom}
                className="waterline-cursor"
              />
              <circle
                cx={geo.points[at][0]}
                cy={geo.points[at][1]}
                r={5}
                className="waterline-end"
              />
            </g>
          )}
        </svg>
      )}
      {geo && at !== null && (
        <div
          className={`readout ${geo.points[at][0] > width / 2 ? "left" : "right"}`}
          style={{ left: geo.points[at][0] }}
        >
          <div className="readout-date">{shortDate(new Date(times[at]).toISOString(), true)}</div>
          <div className="readout-total num">{money(totals[at], currency)}</div>
          <div className={`readout-change num ${tone(change)}`}>
            {at === 0
              ? "Start of range"
              : `${signedMoney(change, currency, true)}${pct === null ? "" : ` · ${change >= 0 ? "+" : "−"}${percent(pct)}`}`}
          </div>
          {layers.length > 1 && (
            <ul className="readout-layers">
              {layers.map((l) => (
                <li key={l.type}>
                  <span className="swatch" style={{ background: typeColor(l.type) }} />
                  <span>{l.type}</span>
                  <span className="num">{compactMoney(l.values[at], currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {times.length < 2 && <div className="waterline-empty">No history yet</div>}
    </div>
  );
}
