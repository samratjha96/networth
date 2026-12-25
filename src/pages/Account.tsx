import { useState } from "react";
import type { Balance } from "../../shared/model.ts";
import { Chart } from "../components/Chart.tsx";
import { AccountFormSheet, EntrySheet, UpdateBalanceSheet } from "../components/sheets.tsx";
import { ChartControls, Hero, Pill, TopBar } from "../components/ui.tsx";
import { money, shortDate } from "../lib/format.ts";
import { useIsDesktop } from "../lib/media.ts";
import { type PortfolioView, RANGES } from "../lib/portfolio.ts";
import { usePrefs } from "../lib/prefs.ts";

type Open = { kind: "update" } | { kind: "edit" } | { kind: "entry"; balance: Balance } | null;

export function AccountPage({ portfolio, id }: { portfolio: PortfolioView; id: string }) {
  const { range, chartStyle } = usePrefs();
  const desktop = useIsDesktop();
  const [open, setOpen] = useState<Open>(null);
  const [showAll, setShowAll] = useState(false);
  const view = portfolio.accounts.find((v) => v.account.id === id);

  if (!view) {
    return (
      <main className="page">
        <TopBar back />
        <p className="muted">This account doesn't exist anymore.</p>
      </main>
    );
  }

  const { account, growth } = view;
  const label = RANGES.find((r) => r.key === range)!.label;
  const history = [...account.balances].reverse();
  const share =
    view.inTotal && portfolio.growth.current > 0 && !account.isDebt
      ? growth.current / portfolio.growth.current
      : null;

  return (
    <main className="page">
      <TopBar back />
      <div className="account-head">
        <div>
          <h1 className="account-title">
            {account.name}
            <span className="muted">{account.type}</span>
          </h1>
          <Hero value={growth.current} currency={account.currency} />
          <div className="growth-line">
            <Pill growth={growth} currency={account.currency} amount />
            <span className="muted">
              {label}
              {share !== null && ` · ${Math.round(share * 100)}% of net worth`}
            </span>
          </div>
        </div>
        <button type="button" className="chip-button" onClick={() => setOpen({ kind: "edit" })}>
          Edit
        </button>
      </div>
      <div className="chart-frame">
        <Chart
          points={view.rangePoints}
          currency={account.currency}
          style={chartStyle}
          height={desktop ? 340 : 230}
        />
      </div>
      <ChartControls />
      <button type="button" className="button wide" onClick={() => setOpen({ kind: "update" })}>
        Update balance
      </button>

      <h2 className="section-title">Updates</h2>
      <div className="history">
        {(showAll ? history : history.slice(0, 8)).map((b, i) => {
          const previous = history[i + 1];
          const change = previous ? b.value - previous.value : 0;
          return (
            <button
              type="button"
              key={b.id}
              className="history-row"
              onClick={() => setOpen({ kind: "entry", balance: b })}
            >
              <span>{shortDate(b.recordedAt, true)}</span>
              <span className="num">{money(b.value, account.currency)}</span>
              {previous ? (
                <Pill
                  growth={{
                    current: b.value,
                    base: previous.value,
                    change,
                    pct: previous.value ? (change / Math.abs(previous.value)) * 100 : null,
                  }}
                  currency={account.currency}
                />
              ) : (
                <span className="pill flat">First</span>
              )}
            </button>
          );
        })}
      </div>
      {history.length > 8 && !showAll && (
        <button type="button" className="text-button more" onClick={() => setShowAll(true)}>
          Show all {history.length} updates
        </button>
      )}

      {open?.kind === "update" && (
        <UpdateBalanceSheet queue={[view]} onClose={() => setOpen(null)} />
      )}
      {open?.kind === "edit" && <AccountFormSheet view={view} onClose={() => setOpen(null)} />}
      {open?.kind === "entry" && (
        <EntrySheet view={view} balance={open.balance} onClose={() => setOpen(null)} />
      )}
    </main>
  );
}
