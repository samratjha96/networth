import { useMemo, useState } from "react";
import { Route, Switch } from "wouter";
import { AccountFormSheet, UpdateBalanceSheet } from "./components/sheets.tsx";
import { TabBar } from "./components/ui.tsx";
import { ApiError, useMe, usePortfolio } from "./lib/api.ts";
import { buildPortfolio, groupByType } from "./lib/portfolio.ts";
import { usePrefs } from "./lib/prefs.ts";
import { AccountPage } from "./pages/Account.tsx";
import { Home } from "./pages/Home.tsx";
import { Months } from "./pages/Months.tsx";
import { SignIn } from "./pages/SignIn.tsx";

type Open = { kind: "add"; debt: boolean } | { kind: "update-all"; ids: string[] } | null;

export function App() {
  const me = useMe();
  const portfolioQuery = usePortfolio();
  const { range } = usePrefs();
  const [open, setOpen] = useState<Open>(null);
  const accounts = portfolioQuery.data;
  const currency = me.data?.currency;
  const portfolio = useMemo(
    () => (accounts && currency ? buildPortfolio(accounts, currency, range) : null),
    [accounts, currency, range],
  );

  if (me.error instanceof ApiError && me.error.status === 401) return <SignIn />;
  const error = me.error ?? portfolioQuery.error;
  if (error) {
    return (
      <main className="page center">
        <p>{error.message}</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          Try again
        </button>
      </main>
    );
  }
  if (!portfolio || !accounts) return <main className="page center muted">Loading…</main>;

  // Update all walks through every account in the order shown on the home screen,
  // fixed when it opens so saving a balance can't reorder the walk.
  const homeOrder = () =>
    [
      ...groupByType(portfolio.accounts.filter((v) => !v.account.isDebt)),
      ...groupByType(portfolio.accounts.filter((v) => v.account.isDebt)),
    ].flatMap((g) => g.list.map((v) => v.account.id));
  const updateAll = () => {
    const ids = homeOrder();
    setOpen(ids.length ? { kind: "update-all", ids } : { kind: "add", debt: false });
  };
  const queue =
    open?.kind === "update-all"
      ? open.ids.flatMap((id) => portfolio.accounts.filter((v) => v.account.id === id))
      : [];

  return (
    <>
      <Switch>
        <Route path="/">
          <Home
            portfolio={portfolio}
            onAddAccount={(debt) => setOpen({ kind: "add", debt })}
            onUpdateAll={updateAll}
          />
        </Route>
        <Route path="/accounts/:id">
          {({ id }) => <AccountPage key={id} portfolio={portfolio} id={id} />}
        </Route>
        <Route path="/months">
          <Months key={portfolio.currency} accounts={accounts} currency={portfolio.currency} />
        </Route>
        <Route>
          <main className="page center muted">Page not found.</main>
        </Route>
      </Switch>
      <TabBar onUpdate={updateAll} />
      {open?.kind === "add" && (
        <AccountFormSheet defaultDebt={open.debt} onClose={() => setOpen(null)} />
      )}
      {open?.kind === "update-all" && queue.length > 0 && (
        <UpdateBalanceSheet queue={queue} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
