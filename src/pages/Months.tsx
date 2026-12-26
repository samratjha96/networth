import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import type { Account, Currency } from "../../shared/model.ts";
import { compactMoney, monthLabel, percent, signedMoney, tone } from "../lib/format.ts";
import { buildMonths } from "../lib/portfolio.ts";

const WINDOW = 12;

export function Months({ accounts, currency }: { accounts: Account[]; currency: Currency }) {
  const months = useMemo(() => buildMonths(accounts, currency), [accounts, currency]);
  const latestWithChange = Math.max(
    0,
    months.findLastIndex((m) => Math.abs(m.change) >= 0.005),
  );
  const [selected, setSelected] = useState(latestWithChange);
  const [end, setEnd] = useState(months.length);
  const visible = months.slice(Math.max(0, end - WINDOW), end);
  const offset = Math.max(0, end - WINDOW);
  // Paging moves the selection to the newest month in the new window.
  const page = (nextEnd: number) => {
    setEnd(nextEnd);
    setSelected(nextEnd - 1);
  };
  const strip = useRef<HTMLDivElement>(null);
  // On phones the strip scrolls; keep the selected month in view, as a native picker does.
  useEffect(() => {
    const box = strip.current;
    const bar = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!box || !bar) return;
    const left = bar.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + bar.offsetWidth > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = left + bar.offsetWidth - box.clientWidth;
    }
  }, [selected, end]);
  const month = months[selected];
  const max = Math.max(1, ...visible.map((m) => Math.abs(m.change)));
  const moverMax = Math.max(1, ...(month?.movers.map((m) => Math.abs(m.change)) ?? []));

  if (!month) {
    return (
      <main className="page">
        <h1 className="page-title">Months</h1>
        <p className="muted">Months appear after your first balance.</p>
      </main>
    );
  }

  return (
    <main className="page">
      <h1 className="page-title">Months</h1>
      <section className="month-chart">
        <div className="month-summary">
          <div className="muted">{monthLabel(month.ym)}</div>
          <div className={`month-change num ${tone(month.change)}`}>
            {signedMoney(month.change, currency, true)}
          </div>
          <div className="muted num">
            {month.pct !== null && (
              <span className={tone(month.change)}>
                {Math.abs(month.change) < 0.005 ? "" : month.change > 0 ? "▲ " : "▼ "}
                {percent(month.pct)}
              </span>
            )}{" "}
            · ended at {compactMoney(month.end, currency)}
          </div>
        </div>
        <div className="month-nav">
          <button
            type="button"
            className="text-button"
            disabled={offset === 0}
            aria-label="Earlier months"
            onClick={() => page(Math.max(Math.min(WINDOW, months.length), end - WINDOW))}
          >
            ‹
          </button>
          <div className="month-bars" role="listbox" aria-label="Months" ref={strip}>
            {visible.map((m, i) => {
              const index = offset + i;
              // Bars are columns of dots, so heights snap to the dot pitch.
              const dots = Math.round((Math.abs(m.change) / max) * 15);
              return (
                <button
                  type="button"
                  key={m.ym}
                  role="option"
                  aria-selected={index === selected}
                  aria-label={`${monthLabel(m.ym)}: ${signedMoney(m.change, currency)}`}
                  className={`month-bar ${index === selected ? "selected" : ""}`}
                  onClick={() => setSelected(index)}
                >
                  <span className="month-bar-track">
                    <span
                      className={`month-bar-fill ${m.change >= 0 ? "up" : "down"}`}
                      style={{ height: Math.max(dots, Math.abs(m.change) >= 0.005 ? 1 : 0) * 8 }}
                    />
                  </span>
                  <span className="month-bar-label">{monthLabel(m.ym, "narrow")}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="text-button"
            disabled={end >= months.length}
            aria-label="Later months"
            onClick={() => page(Math.min(months.length, end + WINDOW))}
          >
            ›
          </button>
        </div>
      </section>

      <h2 className="section-title">What moved in {monthLabel(month.ym, "long").split(" ")[0]}</h2>
      {month.movers.length ? (
        <div className="movers">
          {month.movers.map((m) => {
            const content = (
              <>
                <span className="mover-top">
                  <span>
                    {m.name}
                    {m.deleted && <span className="muted"> · deleted</span>}
                  </span>
                  <span className={`num ${tone(m.change)}`}>
                    {signedMoney(m.change, currency, true)}
                  </span>
                </span>
                <span className="mover-track">
                  <span
                    className={m.change >= 0 ? "up" : "down"}
                    style={{
                      width: `max(8px, round(down, ${(Math.abs(m.change) / moverMax) * 100}%, 8px))`,
                    }}
                  />
                </span>
              </>
            );
            return m.deleted ? (
              <div key={m.id} className="mover">
                {content}
              </div>
            ) : (
              <Link key={m.id} href={`/accounts/${m.id}`} className="mover">
                {content}
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="muted">No balances changed this month.</p>
      )}
    </main>
  );
}
