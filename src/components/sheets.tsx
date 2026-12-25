import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  type AccountType,
  ASSET_TYPES,
  type Balance,
  CURRENCIES,
  type Currency,
  DEBT_TYPES,
} from "../../shared/model.ts";
import {
  useAddAccount,
  useAddBalance,
  useDeleteAccount,
  useDeleteBalance,
  useEditAccount,
  useEditBalance,
} from "../lib/api.ts";
import { money, shortDate } from "../lib/format.ts";
import { type AccountView, growth } from "../lib/portfolio.ts";
import { usePrefs } from "../lib/prefs.ts";
import { Chart } from "./Chart.tsx";
import { Pill, Sheet } from "./ui.tsx";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const localDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** Today means "now"; another day is recorded at local noon. */
const recordedAtFor = (date: string) =>
  date === today() ? undefined : new Date(`${date}T12:00:00`).toISOString();

/** Accepts 1234.56 and 1,234.56. Rejects ambiguous commas such as 12,50 instead of guessing. */
const parseAmount = (text: string) => {
  const cleaned = text.replace(/[$\s]/g, "").replace(/^−/, "-");
  if (!cleaned) return null;
  if (cleaned.includes(",") && !/^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(cleaned)) return null;
  const n = Number(cleaned.replaceAll(",", ""));
  return Number.isFinite(n) ? n : null;
};

const amountText = (value: number, isDebt: boolean) => String(isDebt ? Math.abs(value) : value);

function AmountField({
  value,
  onChange,
  isDebt,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  isDebt: boolean;
  autoFocus?: boolean;
}) {
  return (
    <label className={`amount-field ${isDebt ? "debt" : ""}`}>
      <span className="amount-prefix">{isDebt ? "−$" : "$"}</span>
      <input
        className="num"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={isDebt ? "Amount owed" : "Balance"}
        value={value}
        style={{ width: `${Math.max(value.length, 1) + 0.6}ch` }}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.target.select()}
      />
    </label>
  );
}

function ErrorLine({ error }: { error: Error | null }) {
  return error ? <p className="form-error">{error.message}</p> : null;
}

export function UpdateBalanceSheet({
  queue,
  startIndex = 0,
  onClose,
}: {
  queue: AccountView[];
  startIndex?: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(startIndex);
  const view = queue[index];
  const { account } = view;
  const [text, setText] = useState(() => amountText(view.growth.current, account.isDebt));
  const [date, setDate] = useState(today);
  const { chartStyle } = usePrefs();
  const add = useAddBalance();
  const multi = queue.length > 1;

  const amount = parseAmount(text);
  const signed = amount === null ? null : account.isDebt ? -Math.abs(amount) : amount;
  const last = view.points.at(-1);
  const preview = useMemo(() => {
    const recent = view.points.filter((p) => p.t > Date.now() - 365 * 86_400_000);
    const base = recent.length ? recent : view.points.slice(-1);
    return signed === null ? base : [...base, { t: Date.now(), value: signed }];
  }, [view.points, signed]);
  const delta = growth(
    last ? [last, { t: Date.now(), value: signed ?? last.value }] : [],
    last?.t ?? 0,
  );

  const next = () => {
    if (index + 1 >= queue.length) return onClose();
    const following = queue[index + 1];
    setIndex(index + 1);
    setText(amountText(following.growth.current, following.account.isDebt));
    add.reset();
  };

  const save = async () => {
    if (amount === null || add.isPending) return;
    await add.mutateAsync({
      accountId: account.id,
      value: amount,
      recordedAt: recordedAtFor(date),
    });
    next();
  };

  return (
    <Sheet
      title={multi ? `${index + 1} of ${queue.length}` : account.name}
      onClose={onClose}
      action={
        <button
          type="button"
          className="text-button gain"
          disabled={amount === null || add.isPending}
          onClick={() => void save()}
        >
          {multi ? "Next" : "Save"}
        </button>
      }
    >
      {multi && (
        <div className="progress">
          <span style={{ width: `${((index + 1) / queue.length) * 100}%` }} />
        </div>
      )}
      <div className="update-head">
        <div className="update-name">{account.name}</div>
        <div className="muted">
          {last
            ? `${money(last.value, account.currency)} on ${shortDate(new Date(last.t).toISOString())}`
            : "No balance yet"}
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <AmountField
          key={account.id}
          value={text}
          onChange={setText}
          isDebt={account.isDebt}
          autoFocus
        />
        <div className="update-delta">
          {last && signed !== null && <Pill growth={delta} currency={account.currency} amount />}
        </div>
        <Chart
          points={preview}
          currency={account.currency}
          style={chartStyle}
          height={130}
          ticks={false}
          pending={signed !== null}
        />
        <label className="form-row">
          <span className="muted">Date</span>
          <input
            type="date"
            value={date}
            max={today()}
            onChange={(e) => setDate(e.target.value || today())}
          />
        </label>
        <ErrorLine error={add.error} />
        <div className="sheet-buttons">
          {multi && (
            <button
              type="button"
              className="button secondary"
              disabled={add.isPending}
              onClick={next}
            >
              No change
            </button>
          )}
          <button type="submit" className="button" disabled={amount === null || add.isPending}>
            {add.isPending
              ? "Saving…"
              : multi
                ? index + 1 === queue.length
                  ? "Save and finish"
                  : "Save and next"
                : "Save"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

export function AccountFormSheet({
  view,
  defaultDebt = false,
  onClose,
}: {
  view?: AccountView;
  defaultDebt?: boolean;
  onClose: () => void;
}) {
  const editing = view?.account;
  const [isDebt, setIsDebt] = useState(editing?.isDebt ?? defaultDebt);
  const [name, setName] = useState(editing?.name ?? "");
  const [type, setType] = useState<AccountType>(
    editing?.type ?? (defaultDebt ? "Credit Card" : "Checking"),
  );
  const [currency, setCurrency] = useState<Currency>(editing?.currency ?? "USD");
  const [text, setText] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [, navigate] = useLocation();
  const add = useAddAccount();
  const edit = useEditAccount();
  const remove = useDeleteAccount();
  const types: readonly AccountType[] = isDebt ? DEBT_TYPES : ASSET_TYPES;
  const amount = parseAmount(text);
  const valid = name.trim().length > 0 && types.includes(type) && (editing || amount !== null);
  const pending = add.isPending || edit.isPending || remove.isPending;

  const switchKind = (debt: boolean) => {
    setIsDebt(debt);
    setType(debt ? "Credit Card" : "Checking");
  };

  const save = async () => {
    if (!valid) return;
    const input = { name: name.trim(), type, isDebt, currency };
    if (editing) {
      await edit.mutateAsync({ id: editing.id, ...input });
      onClose();
    } else {
      const { id } = await add.mutateAsync({ ...input, balance: amount! });
      onClose();
      navigate(`/accounts/${id}`);
    }
  };

  const destroy = async () => {
    if (!editing) return;
    if (!confirmDelete) return setConfirmDelete(true);
    await remove.mutateAsync(editing.id);
    onClose();
    navigate("/");
  };

  return (
    <Sheet
      title={editing ? "Edit account" : "New account"}
      onClose={onClose}
      action={
        <button
          type="button"
          className="text-button gain"
          disabled={!valid || pending}
          onClick={() => void save()}
        >
          {editing ? "Save" : "Add"}
        </button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="kind-toggle" role="radiogroup" aria-label="Asset or debt">
          <button
            type="button"
            role="radio"
            aria-checked={!isDebt}
            onClick={() => switchKind(false)}
          >
            Asset
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={isDebt}
            className="debt"
            onClick={() => switchKind(true)}
          >
            Debt
          </button>
        </div>
        <div className="form-group">
          <label className="form-row">
            <span className="muted">Name</span>
            <input
              value={name}
              placeholder={isDebt ? "Amex Gold" : "Chase Checking"}
              autoFocus={!editing}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="form-row">
            <span className="muted">Currency</span>
            <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {!editing && (
            <div className="form-row">
              <span className="muted">{isDebt ? "Owed" : "Balance"}</span>
              <AmountField value={text} onChange={setText} isDebt={isDebt} />
            </div>
          )}
        </div>
        <div className="form-label muted">Type</div>
        <div className="type-grid" role="radiogroup" aria-label="Account type">
          {types.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={t === type}
              className={isDebt ? "debt" : ""}
              onClick={() => setType(t)}
            >
              {t}
            </button>
          ))}
        </div>
        {editing && isDebt !== editing.isDebt && (
          <p className="form-note muted">
            Its past balances move to {isDebt ? "debts" : "assets"} too.
          </p>
        )}
        <ErrorLine error={add.error ?? edit.error ?? remove.error} />
        <button type="submit" className="button wide" disabled={!valid || pending}>
          {pending ? "Saving…" : editing ? "Save" : "Add account"}
        </button>
        {editing && (
          <button
            type="button"
            className="button danger wide"
            disabled={pending}
            onClick={() => void destroy()}
          >
            {confirmDelete ? "Tap again to delete" : "Delete account"}
          </button>
        )}
      </form>
    </Sheet>
  );
}

export function EntrySheet({
  view,
  balance,
  onClose,
}: {
  view: AccountView;
  balance: Balance;
  onClose: () => void;
}) {
  const { account } = view;
  const [text, setText] = useState(amountText(balance.value, account.isDebt));
  const [date, setDate] = useState(localDate(balance.recordedAt));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const edit = useEditBalance();
  const remove = useDeleteBalance();
  const amount = parseAmount(text);
  const pending = edit.isPending || remove.isPending;

  const save = async () => {
    if (amount === null) return;
    // Keep the original time when the day is unchanged; moving to today means now.
    const recordedAt =
      date === localDate(balance.recordedAt)
        ? balance.recordedAt
        : date === today()
          ? new Date().toISOString()
          : new Date(`${date}T12:00:00`).toISOString();
    await edit.mutateAsync({ id: balance.id, value: amount, recordedAt });
    onClose();
  };
  const destroy = async () => {
    if (!confirmDelete) return setConfirmDelete(true);
    await remove.mutateAsync(balance.id);
    onClose();
  };

  return (
    <Sheet
      title={shortDate(balance.recordedAt, true)}
      onClose={onClose}
      action={
        <button
          type="button"
          className="text-button gain"
          disabled={amount === null || pending}
          onClick={() => void save()}
        >
          Save
        </button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="update-head">
          <div className="update-name">{account.name}</div>
        </div>
        <AmountField value={text} onChange={setText} isDebt={account.isDebt} autoFocus />
        <label className="form-row">
          <span className="muted">Date</span>
          <input
            type="date"
            value={date}
            max={today()}
            onChange={(e) => setDate(e.target.value || date)}
          />
        </label>
        <ErrorLine error={edit.error ?? remove.error} />
        <button type="submit" className="button wide" disabled={amount === null || pending}>
          Save
        </button>
        <button
          type="button"
          className="button danger wide"
          disabled={pending}
          onClick={() => void destroy()}
        >
          {confirmDelete ? "Tap again to delete" : "Delete this update"}
        </button>
      </form>
    </Sheet>
  );
}
