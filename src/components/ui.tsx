import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Currency } from "../../shared/model.ts";
import { percent, signedMoney, splitMoney, tone } from "../lib/format.ts";
import { type Growth, RANGES } from "../lib/portfolio.ts";
import { type ChartStyle, setPrefs, usePrefs } from "../lib/prefs.ts";

/** Closes a popover on Escape or a press outside it, as native menus do. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

/**
 * Growth as an arrow and a percentage, green when it helped net worth. The arrow
 * follows the balance itself, so a debt being paid down points down in green.
 */
export function Change({
  growth,
  currency,
  isDebt = false,
  amount = false,
}: {
  growth: Growth;
  currency: Currency;
  isDebt?: boolean;
  amount?: boolean;
}) {
  const { change, pct } = growth;
  const rising = isDebt ? change < 0 : change > 0;
  const arrow = Math.abs(change) < 0.005 ? "" : rising ? "▲ " : "▼ ";
  return (
    <span className={`change num ${tone(change)}`}>
      {arrow}
      {pct === null ? (change ? "New" : "0%") : percent(pct)}
      {amount && <span className="change-amount"> {signedMoney(change, currency, true)}</span>}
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
const STYLES = Object.keys(STYLE_NAMES) as ChartStyle[];

export function ChartControls() {
  const { range, chartStyle } = usePrefs();
  const [open, setOpen] = useState(false);
  const picker = useDismiss(open, () => setOpen(false));
  return (
    <div className="chart-controls">
      <div className="segmented" role="group" aria-label="Time range">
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
      {/* Desktop shows every style; phones fold them into one button to save the row. */}
      <div className="segmented styles-wide" role="group" aria-label="Chart style">
        {STYLES.map((s) => (
          <button
            type="button"
            key={s}
            aria-pressed={s === chartStyle}
            onClick={() => setPrefs({ chartStyle: s })}
          >
            {STYLE_NAMES[s]}
          </button>
        ))}
      </div>
      <div className="style-picker" ref={picker}>
        <button
          type="button"
          className="style-button"
          aria-label={`Chart style: ${STYLE_NAMES[chartStyle]}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {STYLE_ICONS[chartStyle]}
        </button>
        {open && (
          <div className="menu" role="menu">
            {STYLES.map((s) => (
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
