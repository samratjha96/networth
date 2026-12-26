import { useState } from "react";
import { Link } from "wouter";
import { Accounts } from "../components/Accounts.tsx";
import { DotChart, type Scrub } from "../components/DotChart.tsx";
import { Change, ChartControls, Hero } from "../components/ui.tsx";
import { money, shortDate, signedMoney } from "../lib/format.ts";
import { useIsDesktop } from "../lib/media.ts";
import { type PortfolioView, RANGES } from "../lib/portfolio.ts";
import { usePrefs } from "../lib/prefs.ts";

export function Home({ portfolio }: { portfolio: PortfolioView }) {
  const desktop = useIsDesktop();
  return (
    <main className="page overview">
      <NetWorth portfolio={portfolio} desktop={desktop} />
      {!desktop && <Accounts portfolio={portfolio} />}
    </main>
  );
}

/** The figure and its chart. Scrub state lives here so scrubbing never re-renders the accounts. */
function NetWorth({ portfolio, desktop }: { portfolio: PortfolioView; desktop: boolean }) {
  const { range, chartStyle } = usePrefs();
  const [scrub, setScrub] = useState<Scrub | null>(null);
  const { currency, growth } = portfolio;
  const label = RANGES.find((r) => r.key === range)?.label;
  const start = portfolio.rangeNetWorth[0];
  const best = portfolio.accounts
    .filter((v) => v.inTotal && !v.account.isDebt && v.growth.change > 0)
    .sort((a, b) => b.growth.change - a.growth.change)[0];

  // Scrubbing the chart turns the figure into its readout.
  const shown = scrub
    ? {
        ...growth,
        current: scrub.value,
        change: scrub.value - (growth.base ?? 0),
        pct: growth.base ? ((scrub.value - growth.base) / Math.abs(growth.base)) * 100 : null,
      }
    : growth;

  return (
    <>
      <div className="lead">
        <div className="eyebrow">
          {scrub ? shortDate(new Date(scrub.t).toISOString(), true) : "Net worth"}
        </div>
        <Hero value={shown.current} currency={currency} />
        <div className="delta">
          <Change growth={shown} currency={currency} amount />
          <span className="muted">
            {scrub && start ? `since ${shortDate(new Date(start.t).toISOString(), true)}` : label}
          </span>
          {!scrub && portfolio.lastUpdated && (
            <span className="muted">· Updated {shortDate(portfolio.lastUpdated)}</span>
          )}
        </div>
        {best && (
          <Link href={`/accounts/${best.account.id}`} className="best">
            Best performer <b>{best.account.name}</b>
            <span className="gain num">
              {signedMoney(best.growth.change, best.account.currency, true)}
            </span>
          </Link>
        )}
      </div>

      <section className="chart">
        <DotChart
          points={portfolio.rangeNetWorth}
          style={chartStyle}
          height={desktop ? 430 : 250}
          label={`Net worth ${label}`}
          describe={(s) =>
            `${shortDate(new Date(s.t).toISOString(), true)}: ${money(s.value, currency)}`
          }
          onScrub={setScrub}
        />
        <ChartControls />
      </section>
    </>
  );
}
