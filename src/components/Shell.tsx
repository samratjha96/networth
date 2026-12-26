import { useState } from "react";
import { Link, useLocation } from "wouter";
import { CURRENCIES, type Currency } from "../../shared/model.ts";
import { isDemo, signOut, useMe, useSetCurrency } from "../lib/api.ts";
import { compactMoney } from "../lib/format.ts";
import { typeColor } from "../lib/palette.ts";
import { groupByType, type PortfolioView } from "../lib/portfolio.ts";
import { GoogleIcon } from "./DemoBar.tsx";

/** A peacock-feather eye: the mark of Argos, the watchman with a hundred of them. */
export function Ocellus({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size * 1.25}
      viewBox="0 0 40 50"
      aria-hidden="true"
      className="ocellus"
    >
      <ellipse cx="20" cy="27" rx="18" ry="22" fill="#1fa89a" />
      <ellipse cx="20" cy="29" rx="13" ry="16" fill="#c9a243" />
      <ellipse cx="20" cy="31" rx="9" ry="11" fill="#3f7fd8" />
      <ellipse cx="20" cy="32.5" rx="5.2" ry="6.4" fill="#0a1416" />
      <path d="M20 2 C 22 10, 22 16, 20 5" stroke="#57b86a" strokeWidth="2" fill="none" />
    </svg>
  );
}

function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Argos, overview">
      <Ocellus />
      <span className="brand-name">Argos</span>
    </Link>
  );
}

function AccountMenu({ placement }: { placement: "up" | "down" }) {
  const { data: me } = useMe();
  const setCurrency = useSetCurrency();
  const [open, setOpen] = useState(false);
  if (isDemo(me)) {
    return (
      <a className="signin-link" href="/api/auth/google">
        <GoogleIcon />
        Sign in
      </a>
    );
  }
  const initials = (me?.name || me?.email || "?")
    .split(/[\s@.]+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  return (
    <div className={`account-menu ${placement}`}>
      <button
        type="button"
        className="account-button"
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="avatar">
          {me?.avatarUrl ? (
            <img src={me.avatarUrl} alt="" referrerPolicy="no-referrer" />
          ) : (
            initials
          )}
        </span>
        <span className="account-name-label">{me?.name || me?.email}</span>
      </button>
      {open && (
        <div className="menu" role="menu">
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

/** Desktop navigation: overview, months, and every account by type. */
export function Rail({ portfolio }: { portfolio: PortfolioView }) {
  const [location] = useLocation();
  const groups = [
    ...groupByType(portfolio.accounts.filter((v) => !v.account.isDebt)),
    ...groupByType(portfolio.accounts.filter((v) => v.account.isDebt)),
  ];
  return (
    <aside className="rail">
      <Brand />
      <nav className="rail-nav" aria-label="Main">
        <Link href="/" className={location === "/" ? "on" : ""}>
          Overview
        </Link>
        <Link href="/months" className={location === "/months" ? "on" : ""}>
          Months
        </Link>
      </nav>
      <div className="rail-accounts">
        {groups.map((g) => (
          <section key={g.type}>
            <h2>
              <span className="swatch" style={{ background: typeColor(g.type) }} />
              {g.type}
            </h2>
            {g.list.map((v) => (
              <Link
                key={v.account.id}
                href={`/accounts/${v.account.id}`}
                className={location === `/accounts/${v.account.id}` ? "on" : ""}
              >
                <span>{v.account.name}</span>
                <span className="num">{compactMoney(v.growth.current, v.account.currency)}</span>
              </Link>
            ))}
          </section>
        ))}
      </div>
      <AccountMenu placement="up" />
    </aside>
  );
}

/** Phone header: the mark and the account menu. */
export function TopBar({ back }: { back?: boolean }) {
  return (
    <header className="topbar">
      {back ? (
        <Link href="/" className="back-link">
          ‹ Overview
        </Link>
      ) : (
        <Brand />
      )}
      <AccountMenu placement="down" />
    </header>
  );
}

/** Phone navigation. */
export function TabBar() {
  const [location] = useLocation();
  return (
    <nav className="tabbar" aria-label="Main">
      <Link href="/" className={`tab ${location === "/" ? "on" : ""}`}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 18h18M5 15c3-1 4-5 7-5s4 3 7 1"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <span>Overview</span>
      </Link>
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
