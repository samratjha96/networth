import { type ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { CURRENCIES, type Currency } from "../../shared/model.ts";
import { signOut, useMe, useSetCurrency } from "../lib/api.ts";
import { compactMoney, percent, signedMoney, splitMoney, tone } from "../lib/format.ts";
import { type AccountView, type Growth, RANGES } from "../lib/portfolio.ts";
import { type ChartStyle, setPrefs, usePrefs } from "../lib/prefs.ts";
import { Spark } from "./Chart.tsx";

export function Pill({
  growth,
  currency,
  amount = false,
}: {
  growth: Growth;
  currency: Currency;
  amount?: boolean;
}) {
  const { change, pct } = growth;
  const arrow = change > 0 ? "▲ " : change < 0 ? "▼ " : "";
  return (
    <span className={`pill ${tone(change)}`}>
      {arrow}
      {pct === null ? (change ? "New" : "0%") : percent(pct)}
      {amount && <span className="pill-amount">{signedMoney(change, currency, true)}</span>}
    </span>
  );
}

export function Hero({ value, currency }: { value: number; currency: Currency }) {
  const { whole, cents } = splitMoney(value, currency);
  return (
    <div className="hero num">
      {whole}
      <span className="hero-cents">{cents}</span>
    </div>
  );
}

const STYLE_ICONS: Record<ChartStyle, ReactNode> = {
  area: (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1 13 L5 7 L9 9 L15 3 V14 H1Z" fill="currentColor" opacity=".35" />
      <path
        d="M1 13 L5 7 L9 9 L15 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  ),
  line: (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M1 12 L5 6 L9 9 L15 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="5" cy="6" r="1.6" fill="currentColor" />
      <circle cx="9" cy="9" r="1.6" fill="currentColor" />
    </svg>
  ),
  step: (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M1 13 H5 V8 H10 V4 H15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  ),
};
const STYLE_NAMES: Record<ChartStyle, string> = { area: "Area", line: "Line", step: "Stepped" };

export function ChartControls() {
  const { range, chartStyle } = usePrefs();
  const [open, setOpen] = useState(false);
  return (
    <div className="chart-controls">
      <div className="ranges" role="group" aria-label="Time range">
        {RANGES.map((r) => (
          <button
            type="button"
            key={r.key}
            aria-pressed={r.key === range}
            onClick={() => setPrefs({ range: r.key })}
          >
            {r.key}
          </button>
        ))}
      </div>
      <div className="style-picker">
        <button
          type="button"
          className="style-button"
          aria-label={`Chart style: ${STYLE_NAMES[chartStyle]}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {STYLE_ICONS[chartStyle]}
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2 4l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
        {open && (
          <div className="menu" role="menu">
            {(Object.keys(STYLE_ICONS) as ChartStyle[]).map((s) => (
              <button
                type="button"
                key={s}
                role="menuitemradio"
                aria-checked={s === chartStyle}
                onClick={() => {
                  setPrefs({ chartStyle: s });
                  setOpen(false);
                }}
              >
                {STYLE_ICONS[s]}
                {STYLE_NAMES[s]}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AccountCard({ view }: { view: AccountView }) {
  const { account, growth } = view;
  return (
    <Link href={`/accounts/${account.id}`} className="card account-card">
      <div className="account-card-name">{account.name}</div>
      <div className="account-card-row">
        <span className={`account-card-balance num ${growth.current < 0 ? "loss" : ""}`}>
          {growth.current < 0 ? "−" : ""}
          {compactMoney(Math.abs(growth.current), account.currency)}
        </span>
        <Pill growth={growth} currency={account.currency} />
      </div>
      {!view.inTotal && <div className="account-card-note">Not in total · {account.currency}</div>}
      <div className="account-card-spark">
        <Spark points={view.rangePoints} />
      </div>
    </Link>
  );
}

export function Sheet({
  title,
  onClose,
  action,
  children,
}: {
  title: string;
  onClose: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.classList.add("sheet-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("sheet-open");
    };
  }, [onClose]);
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grabber" />
        <header className="sheet-head">
          <button type="button" className="text-button muted" onClick={onClose}>
            Cancel
          </button>
          <h2>{title}</h2>
          <span className="sheet-action">{action}</span>
        </header>
        {children}
      </section>
    </div>
  );
}

export function Avatar() {
  const { data: me } = useMe();
  const setCurrency = useSetCurrency();
  const [open, setOpen] = useState(false);
  const initials = (me?.name || me?.email || "?")
    .split(/[\s@.]+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  return (
    <div className="avatar-wrap">
      <button
        type="button"
        className="avatar"
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {me?.avatarUrl ? <img src={me.avatarUrl} alt="" referrerPolicy="no-referrer" /> : initials}
      </button>
      {open && (
        <div className="menu menu-right" role="menu">
          <div className="menu-label">{me?.email}</div>
          <label className="menu-row">
            <span>Net worth in</span>
            <select
              value={me?.currency}
              disabled={setCurrency.isPending}
              onChange={(e) => setCurrency.mutate(e.target.value as Currency)}
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <a role="menuitem" href="/api/export">
            Export data
          </a>
          <button type="button" role="menuitem" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function TopBar({ title, back }: { title?: string; back?: boolean }) {
  return (
    <header className="topbar">
      {back ? (
        <Link href="/" className="text-button">
          ‹ Net worth
        </Link>
      ) : title ? (
        <h1 className="page-title">{title}</h1>
      ) : (
        <span className="wordmark">Argos</span>
      )}
      <Avatar />
    </header>
  );
}

export function TabBar({ onUpdate }: { onUpdate: () => void }) {
  const [location] = useLocation();
  return (
    <nav className="tabbar" aria-label="Main">
      <Link href="/" className={`tab ${location === "/" ? "on" : ""}`}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 17l5-6 4 3 8-9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>Net worth</span>
      </Link>
      <button type="button" className="update-button" onClick={onUpdate}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 5v14M5 12h14"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
        Update
      </button>
      <Link href="/months" className={`tab ${location === "/months" ? "on" : ""}`}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M5 20v-6M10 20V8M15 20v-9M20 20V5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
        <span>Months</span>
      </Link>
    </nav>
  );
}
