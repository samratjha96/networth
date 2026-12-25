import type { Account, Currency } from "../../shared/model.ts";

export interface Point {
  t: number;
  value: number;
}

export const RANGES = [
  { key: "1D", days: 1, label: "today" },
  { key: "1W", days: 7, label: "this week" },
  { key: "1M", days: 30, label: "this month" },
  { key: "3M", days: 91, label: "in 3 months" },
  { key: "1Y", days: 365, label: "this year" },
  { key: "All", days: 0, label: "all time" },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];

const DAY = 86_400_000;

export function valueAt(points: Point[], t: number): number | null {
  let value: number | null = null;
  for (const p of points) {
    if (p.t > t) break;
    value = p.value;
  }
  return value;
}

export const balancePoints = (account: Account): Point[] =>
  account.balances.map((b) => ({ t: Date.parse(b.recordedAt), value: b.value }));

/** Net worth after every recorded change. Deleted accounts count until they were deleted. */
export function netWorthPoints(accounts: Account[]): Point[] {
  const series = accounts.map((a) => ({
    points: balancePoints(a),
    deletedAt: a.deletedAt ? Date.parse(a.deletedAt) : Infinity,
  }));
  const times = new Set<number>();
  for (const s of series) {
    for (const p of s.points) if (p.t < s.deletedAt) times.add(p.t);
    if (Number.isFinite(s.deletedAt)) times.add(s.deletedAt);
  }
  return [...times]
    .sort((a, b) => a - b)
    .map((t) => ({
      t,
      value: series.reduce(
        (sum, s) => sum + (t >= s.deletedAt ? 0 : (valueAt(s.points, t) ?? 0)),
        0,
      ),
    }));
}

export function rangeStart(range: RangeKey, points: Point[], now = Date.now()) {
  const days = RANGES.find((r) => r.key === range)!.days;
  return days ? now - days * DAY : (points[0]?.t ?? now);
}

/** Points shown for a range: the value carried in at the start, then every change after it. */
export function inRange(points: Point[], start: number): Point[] {
  const base = valueAt(points, start);
  const after = points.filter((p) => p.t > start);
  return base === null ? after : [{ t: start, value: base }, ...after];
}

export interface Growth {
  current: number;
  base: number | null;
  change: number;
  pct: number | null;
}

export function growth(points: Point[], start: number): Growth {
  const current = points.at(-1)?.value ?? 0;
  // Accounts opened inside the range grow from their first recorded balance.
  const base = valueAt(points, start) ?? points[0]?.value ?? null;
  const change = current - (base ?? 0);
  return { current, base, change, pct: base ? (change / Math.abs(base)) * 100 : null };
}

export interface AccountView {
  account: Account;
  points: Point[];
  rangePoints: Point[];
  growth: Growth;
  updatedAt: string | null;
  inTotal: boolean;
}

export interface PortfolioView {
  currency: Currency;
  accounts: AccountView[];
  netWorth: Point[];
  rangeNetWorth: Point[];
  growth: Growth;
  assets: number;
  debts: number;
  lastUpdated: string | null;
}

export function primaryCurrency(accounts: Account[]): Currency {
  const counts = new Map<Currency, number>();
  for (const a of accounts)
    if (!a.deletedAt) counts.set(a.currency, (counts.get(a.currency) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
}

export function buildPortfolio(
  accounts: Account[],
  range: RangeKey,
  now = Date.now(),
): PortfolioView {
  const currency = primaryCurrency(accounts);
  const counted = accounts.filter((a) => a.currency === currency);
  const netWorth = netWorthPoints(counted);
  const start = rangeStart(range, netWorth, now);
  const views = accounts
    .filter((a) => !a.deletedAt)
    .map((account): AccountView => {
      const points = balancePoints(account);
      return {
        account,
        points,
        rangePoints: inRange(points, start),
        growth: growth(points, start),
        updatedAt: account.balances.at(-1)?.recordedAt ?? null,
        inTotal: account.currency === currency,
      };
    });
  const totals = views.filter((v) => v.inTotal);
  return {
    currency,
    accounts: views,
    netWorth,
    rangeNetWorth: inRange(netWorth, start),
    growth: growth(netWorth, start),
    assets: totals.filter((v) => !v.account.isDebt).reduce((s, v) => s + v.growth.current, 0),
    debts: totals.filter((v) => v.account.isDebt).reduce((s, v) => s + v.growth.current, 0),
    lastUpdated:
      views
        .map((v) => v.updatedAt)
        .filter(Boolean)
        .sort()
        .at(-1) ?? null,
  };
}

export interface MonthView {
  ym: string;
  end: number;
  change: number;
  pct: number | null;
  updates: number;
  movers: { id: string; name: string; change: number }[];
}

const monthKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m, 1).getTime() - 1;
};

export function buildMonths(accounts: Account[], now = Date.now()): MonthView[] {
  const currency = primaryCurrency(accounts);
  const counted = accounts.filter((a) => a.currency === currency);
  const netWorth = netWorthPoints(counted);
  if (!netWorth.length) return [];
  const months: string[] = [];
  const [y0, m0] = monthKey(netWorth[0].t).split("-").map(Number);
  for (let d = new Date(y0, m0 - 1, 1); d.getTime() <= now; d.setMonth(d.getMonth() + 1)) {
    months.push(monthKey(d.getTime()));
  }
  const perAccount = counted.map((a) => ({
    a,
    points: balancePoints(a),
    deletedAt: a.deletedAt ? Date.parse(a.deletedAt) : Infinity,
  }));
  const at = (s: (typeof perAccount)[number], t: number) =>
    t >= s.deletedAt ? 0 : (valueAt(s.points, t) ?? 0);
  return months.map((ym, i) => {
    const endT = Math.min(monthEnd(ym), now);
    const prevT = i ? monthEnd(months[i - 1]) : null;
    const end = valueAt(netWorth, endT) ?? 0;
    const startValue = prevT === null ? 0 : (valueAt(netWorth, prevT) ?? 0);
    const change = end - startValue;
    return {
      ym,
      end,
      change,
      pct: startValue ? (change / Math.abs(startValue)) * 100 : null,
      updates: perAccount.reduce(
        (n, s) => n + s.points.filter((p) => monthKey(p.t) === ym).length,
        0,
      ),
      movers: perAccount
        .map((s) => ({
          id: s.a.id,
          name: s.a.name,
          change: at(s, endT) - (prevT === null ? 0 : at(s, prevT)),
        }))
        .filter((m) => Math.abs(m.change) >= 0.005)
        .sort((a, b) => Math.abs(b.change) - Math.abs(a.change)),
    };
  });
}

export const groupByType = (views: AccountView[]) => {
  const groups = new Map<string, AccountView[]>();
  for (const v of [...views].sort(
    (a, b) => Math.abs(b.growth.current) - Math.abs(a.growth.current),
  )) {
    groups.set(v.account.type, [...(groups.get(v.account.type) ?? []), v]);
  }
  return [...groups.entries()]
    .map(([type, list]) => ({
      type,
      list,
      total: list.filter((v) => v.inTotal).reduce((s, v) => s + v.growth.current, 0),
    }))
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
};
