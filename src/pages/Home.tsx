import { useMemo, useState } from "react";
import { Link } from "wouter";
import {
  type AccountType,
  ASSET_TYPES,
  CURRENCIES,
  type Currency,
  DEBT_TYPES,
} from "../../shared/model.ts";
import { AmountInput, parseAmount, SelectInput, useSaveBalance } from "../components/inline.tsx";
import { TopBar } from "../components/Shell.tsx";
import { ChartControls, Hero, Pill } from "../components/ui.tsx";
import { Waterline } from "../components/Waterline.tsx";
import { useAddAccount, useMe, usePortfolio } from "../lib/api.ts";
import { money, shortDate, signedMoney, tone } from "../lib/format.ts";
import { useIsDesktop } from "../lib/media.ts";
import { typeColor } from "../lib/palette.ts";
import {
  type AccountView,
  buildStrata,
  groupByType,
  type PortfolioView,
  RANGES,
  rangeStart,
} from "../lib/portfolio.ts";
import { usePrefs } from "../lib/prefs.ts";

export function Home({ portfolio }: { portfolio: PortfolioView }) {
  const { range, chartStyle } = usePrefs();
  const desktop = useIsDesktop();
  const me = useMe();
  const { data: accounts = [] } = usePortfolio(me.data?.id);
  const { currency, growth } = portfolio;
  const label = RANGES.find((r) => r.key === range)?.label;
  const strata = useMemo(
    () => buildStrata(accounts, currency, rangeStart(range, portfolio.netWorth)),
    [accounts, currency, range, portfolio.netWorth],
  );
  const best = portfolio.accounts
    .filter((v) => v.inTotal && !v.account.isDebt && v.growth.change > 0)
    .sort((a, b) => b.growth.change - a.growth.change)[0];
  const staleDays = portfolio.lastUpdated
    ? Math.floor((Date.now() - Date.parse(portfolio.lastUpdated)) / 86_400_000)
    : null;

  return (
    <main className="page overview">
      <TopBar />
      <header className="overview-head">
        <div>
          <Hero value={growth.current} currency={currency} />
          <div className="growth-line">
            <Pill growth={growth} currency={currency} amount />
            <span className="muted">{label}</span>
            {portfolio.lastUpdated && (
              <span className={staleDays !== null && staleDays > 30 ? "stale" : "muted"}>
                · Updated {shortDate(portfolio.lastUpdated)}
              </span>
            )}
          </div>
          {best && (
            <Link href={`/accounts/${best.account.id}`} className="best-line">
              Best performer <strong>{best.account.name}</strong>
              <span className="gain num">
                {signedMoney(best.growth.change, best.account.currency, true)}
              </span>
            </Link>
          )}
        </div>
        <div className="totals">
          <div>
            <span className="muted">Assets</span>
            <span className="num">{money(portfolio.assets, currency)}</span>
          </div>
          <div>
            <span className="muted">Debts</span>
            <span className="num loss">{money(portfolio.debts, currency)}</span>
          </div>
        </div>
      </header>

      <section className="chart-panel">
        <Waterline
          strata={strata}
          currency={currency}
          style={chartStyle}
          height={desktop ? 440 : 270}
          labels={desktop}
        />
        <ChartControls />
      </section>

      <Ledger
        title="Assets"
        views={portfolio.accounts.filter((v) => !v.account.isDebt)}
        isDebt={false}
        currency={currency}
      />
      <Ledger
        title="Debts"
        views={portfolio.accounts.filter((v) => v.account.isDebt)}
        isDebt
        currency={currency}
      />
    </main>
  );
}

/** Accounts as a ledger: grouped by type, each balance typed over in place. */
function Ledger({
  title,
  views,
  isDebt,
  currency,
}: {
  title: string;
  views: AccountView[];
  isDebt: boolean;
  currency: Currency;
}) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const { range } = usePrefs();
  const label = RANGES.find((r) => r.key === range)?.label;
  return (
    <section className="ledger">
      <div className="ledger-head">
        <h2>{title}</h2>
        <span className="ledger-cols">
          <span>Balance</span>
          <span>{label}</span>
          <span>Updated</span>
        </span>
      </div>
      {groupByType(views).map((g) => {
        const shut = collapsed.includes(g.type);
        const change = g.list.filter((v) => v.inTotal).reduce((s, v) => s + v.growth.change, 0);
        return (
          <div
            key={g.type}
            className="ledger-group"
            style={{ "--type": typeColor(g.type) } as React.CSSProperties}
          >
            <button
              type="button"
              className="ledger-type"
              aria-expanded={!shut}
              onClick={() =>
                setCollapsed(shut ? collapsed.filter((t) => t !== g.type) : [...collapsed, g.type])
              }
            >
              <span className="swatch" />
              <span className="ledger-type-name">{g.type}</span>
              <span className="num ledger-type-total">{money(g.total, currency)}</span>
              <span className={`num ledger-type-change ${tone(change)}`}>
                {signedMoney(change, currency, true)}
              </span>
              <svg
                className={`chevron ${shut ? "closed" : ""}`}
                width="12"
                height="12"
                viewBox="0 0 14 14"
                aria-hidden="true"
              >
                <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
            </button>
            {!shut && g.list.map((v) => <LedgerRow key={v.account.id} view={v} />)}
          </div>
        );
      })}
      <NewAccountRow isDebt={isDebt} currency={currency} />
    </section>
  );
}

function LedgerRow({ view }: { view: AccountView }) {
  const { account, growth } = view;
  const save = useSaveBalance(account.id);
  const stale = view.updatedAt ? Date.now() - Date.parse(view.updatedAt) > 90 * 86_400_000 : false;
  return (
    <div className="ledger-row">
      <Link href={`/accounts/${account.id}`} className="ledger-name">
        {account.name}
        {!view.inTotal && <span className="stale"> · {account.currency}, not in total</span>}
      </Link>
      <AmountInput
        className="ledger-balance"
        value={growth.current}
        currency={account.currency}
        isDebt={account.isDebt}
        label={`${account.name} balance`}
        onCommit={save}
      />
      <span className="ledger-change">
        <Pill growth={growth} currency={account.currency} amount />
      </span>
      <span className={`ledger-updated ${stale ? "stale" : "muted"}`}>
        {view.updatedAt
          ? shortDate(
              view.updatedAt,
              new Date(view.updatedAt).getFullYear() !== new Date().getFullYear(),
            )
          : "—"}
      </span>
    </div>
  );
}

/** The last row of each ledger section: type a name to add an account in place. */
function NewAccountRow({ isDebt, currency: reporting }: { isDebt: boolean; currency: Currency }) {
  const types: readonly AccountType[] = isDebt ? DEBT_TYPES : ASSET_TYPES;
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>(types[0]);
  const [currency, setCurrency] = useState<Currency>(reporting);
  const [text, setText] = useState("");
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
      className={`ledger-row new-row ${name ? "open" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        className="new-name"
        placeholder={isDebt ? "Add a debt" : "Add an account"}
        aria-label={isDebt ? "New debt name" : "New account name"}
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
      />
      {name && (
        <>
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
          <span className="new-choices">
            <SelectInput value={type} options={types} label="Account type" onChange={setType} />
            <SelectInput
              value={currency}
              options={CURRENCIES}
              label="Currency"
              onChange={setCurrency}
            />
          </span>
          <button type="submit" className="add-button" disabled={!ready || add.isPending}>
            {add.isPending ? "Adding…" : "Add"}
          </button>
          {add.error && <span className="inline-status loss">{add.error.message}</span>}
        </>
      )}
    </form>
  );
}
