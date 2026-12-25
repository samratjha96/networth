import { useState } from "react";
import { Link } from "wouter";
import {
  type AccountType,
  ASSET_TYPES,
  CURRENCIES,
  type Currency,
  DEBT_TYPES,
} from "../../shared/model.ts";
import { Chart } from "../components/Chart.tsx";
import { parseAmount, SelectInput } from "../components/inline.tsx";
import { AccountCard, ChartControls, Hero, Pill, TopBar } from "../components/ui.tsx";
import { useAddAccount } from "../lib/api.ts";
import { compactMoney, shortDate } from "../lib/format.ts";
import { useIsDesktop } from "../lib/media.ts";
import { groupByType, type PortfolioView, RANGES } from "../lib/portfolio.ts";
import { usePrefs } from "../lib/prefs.ts";

const ALLOCATION_COLORS = ["#45d98b", "#2f9c63", "#246f49", "#3f5249", "#2a3430"];

export function Home({ portfolio }: { portfolio: PortfolioView }) {
  const { range, chartStyle } = usePrefs();
  const desktop = useIsDesktop();
  const [showDebts, setShowDebts] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const { currency, growth } = portfolio;
  const label = RANGES.find((r) => r.key === range)?.label;
  const shown = portfolio.accounts.filter((v) => v.account.isDebt === showDebts);
  const assetGroups = groupByType(portfolio.accounts.filter((v) => !v.account.isDebt && v.inTotal));
  const best = portfolio.accounts
    .filter((v) => v.inTotal && !v.account.isDebt && v.growth.change > 0)
    .sort((a, b) => b.growth.change - a.growth.change)[0];
  const staleDays = portfolio.lastUpdated
    ? Math.floor((Date.now() - Date.parse(portfolio.lastUpdated)) / 86_400_000)
    : null;

  return (
    <main className="page">
      <TopBar />
      <Hero value={growth.current} currency={currency} />
      <div className="growth-line">
        <Pill growth={growth} currency={currency} amount />
        <span className="muted">{label}</span>
        {portfolio.lastUpdated && (
          <span
            className={`last-update ${staleDays !== null && staleDays > 30 ? "stale" : "muted"}`}
          >
            <span className="dot" />
            Updated {shortDate(portfolio.lastUpdated)}
          </span>
        )}
      </div>
      {best && (
        <Link href={`/accounts/${best.account.id}`} className="best-line">
          <span className="muted">Best performer</span>
          <span>{best.account.name}</span>
          <Pill growth={best.growth} currency={best.account.currency} amount />
        </Link>
      )}
      <div className="chart-frame">
        <Chart
          points={portfolio.rangeNetWorth}
          currency={currency}
          style={chartStyle}
          height={desktop ? 380 : 230}
        />
      </div>
      <ChartControls />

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

      {!showDebts && assetGroups.length > 1 && (
        <div className="allocation" role="img" aria-label="Allocation by account type">
          {assetGroups.map((g, i) => (
            <span
              key={g.type}
              style={{ flex: g.total, background: ALLOCATION_COLORS[i % ALLOCATION_COLORS.length] }}
              title={`${g.type} · ${compactMoney(g.total, currency)} · ${Math.round((g.total / portfolio.assets) * 100)}%`}
            />
          ))}
        </div>
      )}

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
      <div className="cards add-row">
        <NewAccountCard key={String(showDebts)} isDebt={showDebts} currency={currency} />
      </div>
    </main>
  );
}

/** An empty card you fill in place to add an account. */
function NewAccountCard({ isDebt, currency: reporting }: { isDebt: boolean; currency: Currency }) {
  const types: readonly AccountType[] = isDebt ? DEBT_TYPES : ASSET_TYPES;
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>(types[0]);
  const [text, setText] = useState("");
  const [currency, setCurrency] = useState<Currency>(reporting);
  const add = useAddAccount();
  const amount = parseAmount(text);
  const ready = name.trim().length > 0 && amount !== null;

  const save = async () => {
    if (!ready || add.isPending) return;
    await add.mutateAsync({ name: name.trim(), type, isDebt, currency, balance: amount });
    setName("");
    setText("");
  };

  return (
    <form
      className="card account-card new-account"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        className="new-name"
        placeholder={isDebt ? "Add a debt" : "Add an account"}
        aria-label="New account name"
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
      />
      {name && (
        <>
          <div className="account-card-row">
            <span className={`inline-field ${isDebt ? "loss" : ""}`}>
              <input
                className="inline-input num new-amount"
                inputMode="decimal"
                placeholder={isDebt ? "Owed" : "Balance"}
                aria-label={isDebt ? "Amount owed" : "Balance"}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </span>
            <SelectInput value={type} options={types} label="Account type" onChange={setType} />
            <SelectInput
              value={currency}
              options={CURRENCIES}
              label="Currency"
              onChange={setCurrency}
            />
          </div>
          <button type="submit" className="add-button" disabled={!ready || add.isPending}>
            {add.isPending ? "Adding…" : "Add"}
          </button>
          {add.error && <span className="inline-status loss">{add.error.message}</span>}
        </>
      )}
    </form>
  );
}
