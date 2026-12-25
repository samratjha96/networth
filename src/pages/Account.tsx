import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  ACCOUNT_TYPES,
  type AccountType,
  CURRENCIES,
  type Currency,
  DEBT_TYPES,
} from "../../shared/model.ts";
import { Chart } from "../components/Chart.tsx";
import {
  AmountInput,
  ConfirmButton,
  DateInput,
  SelectInput,
  TextInput,
  useSaveBalance,
} from "../components/inline.tsx";
import { ChartControls, Pill, TopBar } from "../components/ui.tsx";
import { useDeleteAccount, useDeleteBalance, useEditAccount, useEditBalance } from "../lib/api.ts";
import { useIsDesktop } from "../lib/media.ts";
import { growth as growthOf, type PortfolioView, RANGES } from "../lib/portfolio.ts";
import { usePrefs } from "../lib/prefs.ts";

const isDebtType = (type: AccountType) => (DEBT_TYPES as readonly string[]).includes(type);

export function AccountPage({ portfolio, id }: { portfolio: PortfolioView; id: string }) {
  const { range, chartStyle } = usePrefs();
  const desktop = useIsDesktop();
  const [, navigate] = useLocation();
  const [draft, setDraft] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const view = portfolio.accounts.find((v) => v.account.id === id);
  const edit = useEditAccount();
  const remove = useDeleteAccount();
  const editBalance = useEditBalance();
  const removeBalance = useDeleteBalance();
  const saveBalance = useSaveBalance(view);

  // While a new balance is typed, the chart and growth show it as the latest point.
  const points = useMemo(
    () =>
      view && draft !== null
        ? [...view.rangePoints, { t: Date.now(), value: draft }]
        : (view?.rangePoints ?? []),
    [view, draft],
  );

  if (!view) {
    return (
      <main className="page">
        <TopBar back />
        <p className="muted">This account doesn't exist anymore.</p>
      </main>
    );
  }

  const { account } = view;
  const growth = draft === null ? view.growth : growthOf(points, points[0]?.t ?? 0);
  const label = RANGES.find((r) => r.key === range)?.label;
  const history = [...account.balances].reverse();
  const share =
    view.inTotal && portfolio.growth.current > 0 && !account.isDebt
      ? view.growth.current / portfolio.growth.current
      : null;
  const saveAccount = (patch: Partial<{ name: string; type: AccountType; currency: Currency }>) => {
    const type = patch.type ?? account.type;
    return edit.mutateAsync({
      id: account.id,
      name: patch.name ?? account.name,
      type,
      isDebt: isDebtType(type),
      currency: patch.currency ?? account.currency,
    });
  };

  return (
    <main className="page">
      <TopBar back />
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
      <AmountInput
        className="hero-input"
        value={view.growth.current}
        currency={account.currency}
        isDebt={account.isDebt}
        label={`${account.name} balance`}
        onDraft={setDraft}
        onCommit={saveBalance}
      />
      <div className="growth-line">
        <Pill growth={growth} currency={account.currency} amount />
        <span className="muted">
          {label}
          {share !== null && ` · ${Math.round(share * 100)}% of net worth`}
        </span>
      </div>
      <div className="chart-frame">
        <Chart
          points={points}
          currency={account.currency}
          style={chartStyle}
          height={desktop ? 380 : 230}
          pending={draft !== null}
        />
      </div>
      <ChartControls />

      <h2 className="section-title">History</h2>
      <div className="history">
        {(showAll ? history : history.slice(0, 10)).map((b, i) => {
          const previous = history[i + 1];
          const change = previous ? b.value - previous.value : 0;
          return (
            <div key={b.id} className="history-row">
              <DateInput
                value={b.recordedAt}
                label="Date"
                onCommit={(recordedAt) =>
                  editBalance.mutateAsync({
                    id: b.id,
                    value: account.isDebt ? Math.abs(b.value) : b.value,
                    recordedAt,
                  })
                }
              />
              <AmountInput
                value={b.value}
                currency={account.currency}
                isDebt={account.isDebt}
                label={`Balance on ${b.recordedAt.slice(0, 10)}`}
                onCommit={(value) =>
                  editBalance.mutateAsync({ id: b.id, value, recordedAt: b.recordedAt })
                }
              />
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
              <ConfirmButton
                label="×"
                confirm="Delete"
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
