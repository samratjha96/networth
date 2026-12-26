import { type ReactNode, useState } from "react";
import type { Currency } from "../../shared/model.ts";
import { percent, signedMoney, splitMoney, tone } from "../lib/format.ts";
import { type Growth, RANGES } from "../lib/portfolio.ts";
import { type ChartStyle, setPrefs, usePrefs } from "../lib/prefs.ts";

export function Pill({
  growth,
  currency,
  amount = false,
}: {
  growth: Growth;
  currency: Currency;
  amount?: boolean;
}) {
  const { change, pct } = growth;
  const arrow = change > 0 ? "▲ " : change < 0 ? "▼ " : "";
  return (
    <span className={`pill ${tone(change)}`}>
      {arrow}
      {pct === null ? (change ? "New" : "0%") : percent(pct)}
      {amount && <span className="pill-amount">{signedMoney(change, currency, true)}</span>}
    </span>
  );
}

export function Hero({ value, currency }: { value: number; currency: Currency }) {
  const { whole, cents } = splitMoney(value, currency);
  return (
    <div className="hero num">
      {whole}
      <span className="hero-cents">{cents}</span>
    </div>
  );
}

const STYLE_ICONS: Record<ChartStyle, ReactNode> = {
  area: (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1 13 L5 7 L9 9 L15 3 V14 H1Z" fill="currentColor" opacity=".35" />
      <path
        d="M1 13 L5 7 L9 9 L15 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  ),
  line: (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M1 12 L5 6 L9 9 L15 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="5" cy="6" r="1.6" fill="currentColor" />
      <circle cx="9" cy="9" r="1.6" fill="currentColor" />
    </svg>
  ),
  step: (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M1 13 H5 V8 H10 V4 H15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  ),
};
const STYLE_NAMES: Record<ChartStyle, string> = { area: "Area", line: "Line", step: "Stepped" };

export function ChartControls() {
  const { range, chartStyle } = usePrefs();
  const [open, setOpen] = useState(false);
  return (
    <div className="chart-controls">
      <div className="ranges" role="group" aria-label="Time range">
        {RANGES.map((r) => (
          <button
            type="button"
            key={r.key}
            aria-pressed={r.key === range}
            onClick={() => setPrefs({ range: r.key })}
          >
            {r.key}
          </button>
        ))}
      </div>
      <div className="style-picker">
        <button
          type="button"
          className="style-button"
          aria-label={`Chart style: ${STYLE_NAMES[chartStyle]}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {STYLE_ICONS[chartStyle]}
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2 4l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
        {open && (
          <div className="menu" role="menu">
            {(Object.keys(STYLE_ICONS) as ChartStyle[]).map((s) => (
              <button
                type="button"
                key={s}
                role="menuitemradio"
                aria-checked={s === chartStyle}
                onClick={() => {
                  setPrefs({ chartStyle: s });
                  setOpen(false);
                }}
              >
                {STYLE_ICONS[s]}
                {STYLE_NAMES[s]}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
