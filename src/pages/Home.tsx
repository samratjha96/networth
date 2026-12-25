import { useState } from "react";
import { Chart } from "../components/Chart.tsx";
import { AccountCard, ChartControls, Hero, Pill, TopBar } from "../components/ui.tsx";
import { compactMoney, shortDate } from "../lib/format.ts";
import { useIsDesktop } from "../lib/media.ts";
import { groupByType, type PortfolioView, RANGES } from "../lib/portfolio.ts";
import { usePrefs } from "../lib/prefs.ts";

const ALLOCATION_COLORS = ["#45d98b", "#2f9c63", "#246f49", "#3f5249", "#2a3430"];

interface Props {
  portfolio: PortfolioView;
  onAddAccount: (debt: boolean) => void;
  onUpdateAll: () => void;
}

export function Home({ portfolio, onAddAccount, onUpdateAll }: Props) {
  const { range, chartStyle } = usePrefs();
  const desktop = useIsDesktop();
  const [showDebts, setShowDebts] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const { currency, growth } = portfolio;
  const label = RANGES.find((r) => r.key === range)!.label;
  const shown = portfolio.accounts.filter((v) => v.account.isDebt === showDebts);
  const assetGroups = groupByType(portfolio.accounts.filter((v) => !v.account.isDebt && v.inTotal));
  const staleDays = portfolio.lastUpdated
    ? Math.floor((Date.now() - Date.parse(portfolio.lastUpdated)) / 86_400_000)
    : null;

  if (!portfolio.accounts.length) {
    return (
      <main className="page">
        <TopBar />
        <div className="empty">
          <Hero value={0} currency={currency} />
          <button type="button" className="button" onClick={() => onAddAccount(false)}>
            Add your first account
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <TopBar />
      <div className="home-grid">
        <section className="home-main">
          <Hero value={growth.current} currency={currency} />
          <div className="growth-line">
            <Pill growth={growth} currency={currency} amount />
            <span className="muted">{label}</span>
          </div>
          <div className="chart-frame">
            <Chart
              points={portfolio.rangeNetWorth}
              currency={currency}
              style={chartStyle}
              height={desktop ? 340 : 230}
            />
          </div>
          <ChartControls />
        </section>
        <aside className="home-side">
          <button type="button" className="button update-all" onClick={onUpdateAll}>
            Update balances
          </button>
          {staleDays !== null && (
            <div className={`last-update ${staleDays > 30 ? "stale" : "muted"}`}>
              <span className="dot" />
              Last update {shortDate(portfolio.lastUpdated!)}
              {staleDays > 0 && `, ${staleDays} day${staleDays === 1 ? "" : "s"} ago`}
            </div>
          )}
          <div className="allocation" role="img" aria-label="Allocation by account type">
            {assetGroups.map((g, i) => (
              <span
                key={g.type}
                style={{
                  flex: g.total,
                  background: ALLOCATION_COLORS[i % ALLOCATION_COLORS.length],
                }}
                title={`${g.type} · ${compactMoney(g.total, currency)} · ${Math.round((g.total / portfolio.assets) * 100)}%`}
              />
            ))}
          </div>
        </aside>
      </div>

      <div className="accounts-bar">
        <div className="kind-toggle totals" role="radiogroup" aria-label="Assets or debts">
          <button
            type="button"
            role="radio"
            aria-checked={!showDebts}
            onClick={() => setShowDebts(false)}
          >
            <span>Assets</span>
            <span className="num">{compactMoney(portfolio.assets, currency)}</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={showDebts}
            className="debt"
            onClick={() => setShowDebts(true)}
          >
            <span>Debts</span>
            <span className="num">{compactMoney(Math.abs(portfolio.debts), currency)}</span>
          </button>
        </div>
        <button type="button" className="chip-button" onClick={() => onAddAccount(showDebts)}>
          + Add
        </button>
      </div>

      {groupByType(shown).map((g) => {
        const isCollapsed = collapsed.includes(g.type);
        return (
          <section key={g.type} className="type-group">
            <button
              type="button"
              className="type-head"
              aria-expanded={!isCollapsed}
              onClick={() =>
                setCollapsed(
                  isCollapsed ? collapsed.filter((t) => t !== g.type) : [...collapsed, g.type],
                )
              }
            >
              <span>{g.type}</span>
              <span className="num muted">{compactMoney(Math.abs(g.total), currency)}</span>
              <svg
                className={`chevron ${isCollapsed ? "closed" : ""}`}
                width="14"
                height="14"
                viewBox="0 0 14 14"
                aria-hidden="true"
              >
                <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
            </button>
            {!isCollapsed && (
              <div className="cards">
                {g.list.map((v) => (
                  <AccountCard key={v.account.id} view={v} />
                ))}
              </div>
            )}
          </section>
        );
      })}
      {!shown.length && (
        <button type="button" className="empty-add" onClick={() => onAddAccount(showDebts)}>
          Add {showDebts ? "a debt" : "an asset"}
        </button>
      )}
    </main>
  );
}
