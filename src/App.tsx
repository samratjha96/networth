import { useEffect, useMemo, useSyncExternalStore } from "react";
import { Route, Switch, useLocation } from "wouter";
import { Accounts } from "./components/Accounts.tsx";
import { DemoBar } from "./components/DemoBar.tsx";
import { TabBar, TopBar } from "./components/Shell.tsx";
import { isDemo, useMe, usePortfolio } from "./lib/api.ts";
import { useIsDesktop } from "./lib/media.ts";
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
  const desktop = useIsDesktop();
  const [location] = useLocation();
  // A new page starts at its top, as a native app's would.
  // Braces matter: newer browsers return a Promise from scrollTo, and an effect that
  // returns a non-function makes React throw on the next navigation.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location]);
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
      {!online && (
        <div className="notice-bar" role="status">
          You're offline. Changes won't save until you reconnect.
        </div>
      )}
      {isDemo(me.data) && <DemoBar />}
      <TopBar />
      <div className="layout">
        <div className="content">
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
        {/* Desktop keeps every account beside the page; phones show them on the overview. */}
        {desktop && (
          <aside className="side">
            <Accounts portfolio={portfolio} />
          </aside>
        )}
      </div>
      <TabBar />
    </div>
  );
}
