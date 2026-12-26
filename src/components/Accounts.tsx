import { useState } from "react";
import { Link, useLocation } from "wouter";
import {
  type AccountType,
  ASSET_TYPES,
  CURRENCIES,
  type Currency,
  DEBT_TYPES,
} from "../../shared/model.ts";
import { useAddAccount } from "../lib/api.ts";
import { compactMoney, money, shortDate, tone } from "../lib/format.ts";
import { type AccountView, groupByType, type Point, type PortfolioView } from "../lib/portfolio.ts";
import { AmountInput, parseAmount, SelectInput, useSaveBalance } from "./inline.tsx";
import { Change } from "./ui.tsx";

/** Shades of the ink for allocation: brightest is the largest type. */
const SHADES = ["#f1f0ec", "#b4b3ae", "#85847f", "#5f5e5b", "#454442"];

/** Every account by type, each balance typed over in place. */
export function Accounts({ portfolio }: { portfolio: PortfolioView }) {
  const { currency } = portfolio;
  const assetGroups = groupByType(
    portfolio.accounts.filter((v) => !v.account.isDebt && v.inTotal),
  ).filter((g) => g.total > 0);
  return (
    <section className="accounts" aria-label="Accounts">
      <div className="sums">
        <div>
          <span>Assets</span>
          <b className="num">{money(portfolio.assets, currency)}</b>
        </div>
        <div>
          <span>Debts</span>
          <b className="num">{money(portfolio.debts, currency)}</b>
        </div>
      </div>
      {assetGroups.length > 1 && portfolio.assets > 0 && (
        <div
          className="allocation"
          role="img"
          aria-label={`Assets by type: ${assetGroups
            .map((g) => `${g.type} ${Math.round((g.total / portfolio.assets) * 100)}%`)
            .join(", ")}`}
        >
          {assetGroups.map((g, i) => (
            <span
              key={g.type}
              title={`${g.type} · ${compactMoney(g.total, currency)}`}
              style={{ flexGrow: g.total, color: SHADES[i % SHADES.length] }}
            />
          ))}
        </div>
      )}
      <Groups
        views={portfolio.accounts.filter((v) => !v.account.isDebt)}
        currency={currency}
        assets={portfolio.assets}
      />
      <NewAccountRow isDebt={false} currency={currency} />
      <Groups views={portfolio.accounts.filter((v) => v.account.isDebt)} currency={currency} />
      <NewAccountRow isDebt currency={currency} />
    </section>
  );
}

function Groups({
  views,
  currency,
  assets,
}: {
  views: AccountView[];
  currency: Currency;
  /** Total assets, for each asset type's share; debts pass nothing. */
  assets?: number;
}) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return groupByType(views).map((g, i) => {
    const shut = collapsed.includes(g.type);
    const share = assets && g.total > 0 ? Math.round((g.total / assets) * 100) : null;
    return (
      <div key={g.type} className="group">
        <button
          type="button"
          className="group-head"
          aria-expanded={!shut}
          onClick={() =>
            setCollapsed(shut ? collapsed.filter((t) => t !== g.type) : [...collapsed, g.type])
          }
        >
          {/* The arrow sits with the name so the total lines up with the balances below. */}
          <span className="group-name">
            {share !== null && (
              <i className="shade" style={{ background: SHADES[i % SHADES.length] }} />
            )}
            <span>{g.type}</span>
            {share !== null && <span className="share">{share}%</span>}
            <svg
              className={`chevron ${shut ? "closed" : ""}`}
              width="10"
              height="10"
              viewBox="0 0 14 14"
              aria-hidden="true"
            >
              <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </span>
          <span className="num">{money(g.total, currency)}</span>
        </button>
        {!shut && g.list.map((v) => <Row key={v.account.id} view={v} />)}
      </div>
    );
  });
}

function Row({ view }: { view: AccountView }) {
  const { account, growth } = view;
  const [location] = useLocation();
  const save = useSaveBalance(account.id);
  const href = `/accounts/${account.id}`;
  const stale = view.updatedAt ? Date.now() - Date.parse(view.updatedAt) > 90 * 86_400_000 : false;
  const note = !view.inTotal
    ? `${account.currency}, not in total`
    : stale && view.updatedAt
      ? `Updated ${shortDate(view.updatedAt, true)}`
      : "";
  // Two lines on every row: name over its trend on the left, balance over any note
  // on the right, so every column lines up down the list.
  return (
    <div className={`row ${location === href ? "on" : ""}`}>
      <Link href={href} className="row-name" title={account.name}>
        {account.name}
      </Link>
      <AmountInput
        className="row-balance"
        value={growth.current}
        currency={account.currency}
        isDebt={account.isDebt}
        label={`${account.name} balance`}
        onCommit={save}
      />
      <span className="row-trend">
        <Spark points={view.rangePoints} change={growth.change} />
        <Change growth={growth} currency={account.currency} isDebt={account.isDebt} />
      </span>
      <span className="row-note">{note}</span>
    </div>
  );
}

/** A small dotted trend of one account over the range, green when it helped. */
function Spark({ points, change }: { points: Point[]; change: number }) {
  const w = 44;
  const h = 18;
  if (!points.length) return <span className="spark" />;
  const line = [...points, { t: Date.now(), value: points[points.length - 1].value }];
  const t0 = line[0].t;
  const t1 = line[line.length - 1].t;
  const values = line.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const d = line
    .map((p, i) => {
      const x = 2 + ((p.t - t0) / (t1 - t0 || 1)) * (w - 4);
      const y = hi === lo ? h / 2 : 2 + (1 - (p.value - lo) / (hi - lo)) * (h - 4);
      return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join("");
  return (
    <svg className={`spark ${tone(change)}`} width={w} height={h} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The last row of assets and of debts: type a name to add an account in place. */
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
      className={`new-row ${name ? "open" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        className="new-name"
        placeholder={isDebt ? "+ Add a debt" : "+ Add an account"}
        aria-label={isDebt ? "New debt name" : "New account name"}
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
      />
      {name && (
        <>
          <span className="inline-field">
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
