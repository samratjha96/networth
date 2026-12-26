import { useMemo, useSyncExternalStore } from "react";
import { Route, Switch } from "wouter";
import { DemoBar } from "./components/DemoBar.tsx";
import { Rail, TabBar } from "./components/Shell.tsx";
import { isDemo, useMe, usePortfolio } from "./lib/api.ts";
import { buildPortfolio } from "./lib/portfolio.ts";
import { usePrefs } from "./lib/prefs.ts";
import { AccountPage } from "./pages/Account.tsx";
import { Home } from "./pages/Home.tsx";
import { Months } from "./pages/Months.tsx";

const useOnline = () =>
  useSyncExternalStore(
    (onChange) => {
      window.addEventListener("online", onChange);
      window.addEventListener("offline", onChange);
      return () => {
        window.removeEventListener("online", onChange);
        window.removeEventListener("offline", onChange);
      };
    },
    () => navigator.onLine,
  );

export function App() {
  const me = useMe();
  const portfolioQuery = usePortfolio(me.data?.id);
  const { range } = usePrefs();
  const online = useOnline();
  const accounts = portfolioQuery.data;
  const currency = me.data?.currency;
  const portfolio = useMemo(
    () => (accounts && currency ? buildPortfolio(accounts, currency, range) : null),
    [accounts, currency, range],
  );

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

  return (
    <div className="app">
      <Rail portfolio={portfolio} />
      <div className="app-main">
        {!online && (
          <div className="notice-bar" role="status">
            You're offline. Changes won't save until you reconnect.
          </div>
        )}
        {isDemo(me.data) && <DemoBar />}
        <Switch>
          <Route path="/">
            <Home portfolio={portfolio} />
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
      </div>
      <TabBar />
    </div>
  );
}
