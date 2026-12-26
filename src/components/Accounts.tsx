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
import { money, shortDate } from "../lib/format.ts";
import { type AccountView, groupByType, type PortfolioView } from "../lib/portfolio.ts";
import { AmountInput, parseAmount, SelectInput, useSaveBalance } from "./inline.tsx";
import { Change } from "./ui.tsx";

/** Every account by type, each balance typed over in place. */
export function Accounts({ portfolio }: { portfolio: PortfolioView }) {
  const { currency } = portfolio;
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
      <Groups views={portfolio.accounts.filter((v) => !v.account.isDebt)} currency={currency} />
      <NewAccountRow isDebt={false} currency={currency} />
      <Groups views={portfolio.accounts.filter((v) => v.account.isDebt)} currency={currency} />
      <NewAccountRow isDebt currency={currency} />
    </section>
  );
}

function Groups({ views, currency }: { views: AccountView[]; currency: Currency }) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return groupByType(views).map((g) => {
    const shut = collapsed.includes(g.type);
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
          <span>{g.type}</span>
          <span className="num">{money(g.total, currency)}</span>
          <svg
            className={`chevron ${shut ? "closed" : ""}`}
            width="10"
            height="10"
            viewBox="0 0 14 14"
            aria-hidden="true"
          >
            <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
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
  return (
    <div className={`row ${location === href ? "on" : ""}`}>
      <Link href={href} className="row-name">
        <span>{account.name}</span>
        {!view.inTotal && <small>{account.currency}, not in total</small>}
        {view.inTotal && stale && view.updatedAt && (
          <small>Updated {shortDate(view.updatedAt, true)}</small>
        )}
      </Link>
      <Change growth={growth} currency={account.currency} isDebt={account.isDebt} />
      <AmountInput
        className="row-balance"
        value={growth.current}
        currency={account.currency}
        isDebt={account.isDebt}
        label={`${account.name} balance`}
        onCommit={save}
      />
    </div>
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
