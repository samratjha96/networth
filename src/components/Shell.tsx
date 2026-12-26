import { useState } from "react";
import { Link, useLocation } from "wouter";
import { CURRENCIES, type Currency } from "../../shared/model.ts";
import { isDemo, signOut, useMe, useSetCurrency } from "../lib/api.ts";
import { useDismiss } from "./ui.tsx";

function AccountMenu() {
  const { data: me } = useMe();
  const setCurrency = useSetCurrency();
  const [open, setOpen] = useState(false);
  const menu = useDismiss(open, () => setOpen(false));
  if (isDemo(me)) {
    return (
      <div className="demo-actions">
        <span className="demo-pill" title="You're looking at demo data">
          <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" fill="currentColor" />
          </svg>
          demo
        </span>
        <a className="signin-link" href="/api/auth/google">
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Sign in
        </a>
      </div>
    );
  }
  const initials = (me?.name || me?.email || "?")
    .split(/[\s@.]+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  return (
    <div className="account-menu" ref={menu}>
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

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/months", label: "Months" },
];

/** The top bar: the mark, desktop navigation and the account menu. Phones get a back link on account pages. */
export function TopBar() {
  const [location] = useLocation();
  const inAccount = location.startsWith("/accounts/");
  return (
    <header className="topbar">
      <Link
        href="/"
        className={`brand ${inAccount ? "has-back" : ""}`}
        aria-label="Argos, overview"
      >
        argos
      </Link>
      {inAccount && (
        <Link href="/" className="back-link">
          ‹ Overview
        </Link>
      )}
      <nav className="topnav" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={location === n.href ? "on" : ""}>
            {n.label}
          </Link>
        ))}
      </nav>
      <AccountMenu />
    </header>
  );
}

/** Phone navigation. */
export function TabBar() {
  const [location] = useLocation();
  return (
    <nav className="tabbar" aria-label="Main">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} className={`tab ${location === n.href ? "on" : ""}`}>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
