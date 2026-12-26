import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { ACCOUNT_TYPES, type AccountType, CURRENCIES, type Currency } from "../../shared/model.ts";
import { DotChart, type Scrub } from "../components/DotChart.tsx";
import {
  AmountInput,
  ConfirmButton,
  DateInput,
  dateLabel,
  localDate,
  parseAmount,
  recordedAtFor,
  SelectInput,
  TextInput,
  useSaveBalance,
} from "../components/inline.tsx";
import { Change, ChartControls, Hero } from "../components/ui.tsx";
import {
  useAddBalance,
  useDeleteAccount,
  useDeleteBalance,
  useEditAccount,
  useEditBalance,
} from "../lib/api.ts";
import { money, shortDate } from "../lib/format.ts";
import { useIsDesktop } from "../lib/media.ts";
import {
  type AccountView,
  growth as growthOf,
  type PortfolioView,
  RANGES,
} from "../lib/portfolio.ts";
import { usePrefs } from "../lib/prefs.ts";

/** Date and time, so same-day entries have distinct names for screen readers. */
const entryLabel = (iso: string) =>
  `${dateLabel(iso)} ${new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;

export function AccountPage({ portfolio, id }: { portfolio: PortfolioView; id: string }) {
  const [, navigate] = useLocation();
  const [showAll, setShowAll] = useState(false);
  const view = portfolio.accounts.find((v) => v.account.id === id);
  const edit = useEditAccount();
  const remove = useDeleteAccount();
  const editBalance = useEditBalance();
  const removeBalance = useDeleteBalance();

  if (!view) {
    return (
      <main className="page">
        <p className="muted">This account doesn't exist anymore.</p>
      </main>
    );
  }

  const { account } = view;
  const history = [...account.balances].reverse();
  // Sends only the changed field; the server merges it and derives asset or debt from the type.
  const saveAccount = (patch: Partial<{ name: string; type: AccountType; currency: Currency }>) =>
    edit.mutateAsync({ id: account.id, ...patch });

  return (
    <main className="page">
      <div className="account-title">
        <TextInput
          value={account.name}
          label="Account name"
          className="account-name"
          onCommit={(name) => saveAccount({ name })}
        />
        <SelectInput
          value={account.type}
          options={ACCOUNT_TYPES}
          label="Account type"
          onChange={(type) => void saveAccount({ type })}
        />
        <SelectInput
          value={account.currency}
          options={CURRENCIES}
          label="Currency"
          onChange={(currency) => void saveAccount({ currency })}
        />
      </div>
      <Balance view={view} netWorth={portfolio.growth.current} />

      <h2 className="section-title">History</h2>
      <div className="history">
        <NewEntryRow accountId={account.id} isDebt={account.isDebt} />
        {(showAll ? history : history.slice(0, 10)).map((b, i) => {
          const previous = history[i + 1];
          const change = previous ? b.value - previous.value : 0;
          return (
            <div key={b.id} className="history-row">
              <DateInput
                value={b.recordedAt}
                label={`Date of the ${entryLabel(b.recordedAt)} update`}
                onCommit={(recordedAt) => editBalance.mutateAsync({ id: b.id, recordedAt })}
              />
              <AmountInput
                value={b.value}
                currency={account.currency}
                isDebt={account.isDebt}
                label={`Balance on ${entryLabel(b.recordedAt)}`}
                onCommit={(value) => editBalance.mutateAsync({ id: b.id, value })}
              />
              {previous ? (
                <Change
                  growth={{
                    current: b.value,
                    base: previous.value,
                    change,
                    pct: previous.value ? (change / Math.abs(previous.value)) * 100 : null,
                  }}
                  currency={account.currency}
                  isDebt={account.isDebt}
                />
              ) : (
                <span className="change flat">First</span>
              )}
              <ConfirmButton
                label="×"
                confirm="Delete"
                accessibleLabel={`Delete the ${entryLabel(b.recordedAt)} update`}
                className="row-delete"
                onConfirm={() => removeBalance.mutateAsync(b.id)}
              />
            </div>
          );
        })}
      </div>
      {history.length > 10 && !showAll && (
        <button type="button" className="text-button more" onClick={() => setShowAll(true)}>
          Show all {history.length} updates
        </button>
      )}
      {(editBalance.error || removeBalance.error || edit.error) && (
        <p className="form-error">
          {(editBalance.error ?? removeBalance.error ?? edit.error)?.message}
        </p>
      )}

      <ConfirmButton
        label="Delete account"
        confirm="Tap again to delete. Its history stays in past net worth."
        className="delete-account"
        onConfirm={async () => {
          await remove.mutateAsync(account.id);
          navigate("/");
        }}
      />
    </main>
  );
}

/** A blank row at the top of the history for recording a balance on any past day. */
function NewEntryRow({ accountId, isDebt }: { accountId: string; isDebt: boolean }) {
  const today = localDate(new Date().toISOString());
  const [date, setDate] = useState(today);
  const [text, setText] = useState("");
  const add = useAddBalance();
  const save = async () => {
    const amount = parseAmount(text);
    if (amount === null || add.isPending) return;
    await add.mutateAsync({ accountId, value: amount, recordedAt: recordedAtFor(date) });
    setText("");
    setDate(today);
  };
  return (
    <form
      className="history-row new-entry"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <span className="inline-field inline-date">
        <span className="inline-date-text">
          {date === today ? "Today" : dateLabel(`${date}T12:00:00`)}
        </span>
        <input
          type="date"
          aria-label="Date of a new update"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value || today)}
        />
      </span>
      <span className={`inline-field ${isDebt ? "loss" : ""}`}>
        <input
          className="inline-input num new-amount"
          inputMode="decimal"
          placeholder={isDebt ? "Add amount owed" : "Add a balance"}
          aria-label="New update amount"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {add.error && <span className="inline-status loss">{add.error.message}</span>}
      </span>
      <span />
      {/* Explicit, because the phone's number pad has no Enter key and the date picker
          takes focus, so saving on blur would record the wrong day. */}
      {parseAmount(text) !== null ? (
        <button type="submit" className="add-button" disabled={add.isPending}>
          Add
        </button>
      ) : (
        <span />
      )}
    </form>
  );
}

/**
 * The balance and its chart. The figure is the balance itself: type over it to record
 * today's value. Draft and scrub state live here so neither re-renders the history.
 */
function Balance({ view, netWorth }: { view: AccountView; netWorth: number }) {
  const { range, chartStyle } = usePrefs();
  const desktop = useIsDesktop();
  const [draft, setDraft] = useState<number | null>(null);
  const [scrub, setScrub] = useState<Scrub | null>(null);
  // While the balance is being edited the chart cannot take over the figure, which
  // would unmount the field and lose what was typed.
  const [editing, setEditing] = useState(false);
  const saveBalance = useSaveBalance(view.account.id);
  const { account } = view;

  // While a new balance is typed, the chart and growth show it as the latest point.
  const points = useMemo(
    () =>
      draft !== null ? [...view.rangePoints, { t: Date.now(), value: draft }] : view.rangePoints,
    [view, draft],
  );
  const reading = editing ? null : scrub;
  const typed = draft === null ? view.growth : growthOf(points, points[0]?.t ?? 0);
  const growth = reading
    ? {
        ...typed,
        current: reading.value,
        change: reading.value - (typed.base ?? 0),
        pct: typed.base ? ((reading.value - typed.base) / Math.abs(typed.base)) * 100 : null,
      }
    : typed;
  const label = RANGES.find((r) => r.key === range)?.label;
  const share =
    view.inTotal && netWorth > 0 && !account.isDebt ? view.growth.current / netWorth : null;

  return (
    <>
      <div className="lead">
        <div className="eyebrow">
          {reading ? shortDate(new Date(reading.t).toISOString(), true) : "Balance"}
        </div>
        {/* The figure is the balance itself: type over it to record today's value. */}
        {reading ? (
          <Hero value={reading.value} currency={account.currency} />
        ) : (
          <AmountInput
            className="hero hero-input"
            value={view.growth.current}
            currency={account.currency}
            isDebt={account.isDebt}
            label={`${account.name} balance`}
            onDraft={setDraft}
            onEditing={setEditing}
            onCommit={saveBalance}
          />
        )}
        <div className="delta">
          <Change growth={growth} currency={account.currency} isDebt={account.isDebt} amount />
          <span className="muted">
            {reading && points[0]
              ? `since ${shortDate(new Date(points[0].t).toISOString(), true)}`
              : label}
            {!reading && share !== null && ` · ${Math.round(share * 100)}% of net worth`}
          </span>
        </div>
      </div>
      <section className="chart">
        <DotChart
          points={points}
          style={chartStyle}
          height={desktop ? 380 : 230}
          label={`${account.name} ${label}`}
          pending={draft !== null}
          describe={(s) =>
            `${shortDate(new Date(s.t).toISOString(), true)}: ${money(s.value, account.currency)}`
          }
          onScrub={setScrub}
        />
        <ChartControls />
      </section>
    </>
  );
}
