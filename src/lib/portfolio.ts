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

/** Recorded balances up to now. The API rejects future dates; this keeps totals honest regardless. */
export const balancePoints = (account: Account, now = Date.now()): Point[] =>
  account.balances
    .map((b) => ({ t: Date.parse(b.recordedAt), value: b.value }))
    .filter((p) => p.t <= now);

/** Net worth after every recorded change. Deleted accounts count until they were deleted. */
export function netWorthPoints(accounts: Account[], now = Date.now()): Point[] {
  const series = accounts.map((a) => ({
    points: balancePoints(a, now),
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

/** Totals use the user's reporting currency; accounts in other currencies are shown but not summed. */
export function buildPortfolio(
  accounts: Account[],
  currency: Currency,
  range: RangeKey,
  now = Date.now(),
): PortfolioView {
  const counted = accounts.filter((a) => a.currency === currency);
  const netWorth = netWorthPoints(counted, now);
  const start = rangeStart(range, netWorth, now);
  const views = accounts
    .filter((a) => !a.deletedAt)
    .map((account): AccountView => {
      const points = balancePoints(account, now);
      return {
        account,
        points,
        rangePoints: inRange(points, start),
        growth: growth(points, start),
        updatedAt: points.length ? new Date(points[points.length - 1].t).toISOString() : null,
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
  movers: { id: string; name: string; deleted: boolean; change: number }[];
}

const monthKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const monthEnd = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m, 1).getTime() - 1;
};

export function buildMonths(
  accounts: Account[],
  currency: Currency,
  now = Date.now(),
): MonthView[] {
  const counted = accounts.filter((a) => a.currency === currency);
  const netWorth = netWorthPoints(counted, now);
  if (!netWorth.length) return [];
  const months: string[] = [];
  const [y0, m0] = monthKey(netWorth[0].t).split("-").map(Number);
  for (let d = new Date(y0, m0 - 1, 1); d.getTime() <= now; d.setMonth(d.getMonth() + 1)) {
    months.push(monthKey(d.getTime()));
  }
  const perAccount = counted.map((a) => ({
    a,
    points: balancePoints(a, now),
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
          deleted: s.a.deletedAt !== null,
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

export interface Stratum {
  type: string;
  isDebt: boolean;
  values: number[];
}

export interface Strata {
  times: number[];
  /** Assets from the largest at the waterline upward, then debts from the largest downward. */
  layers: Stratum[];
  totals: number[];
}

/**
 * Net worth split by account type at every recorded change in the range: what the
 * Waterline chart draws. Deleted accounts count until they were deleted.
 */
export function buildStrata(
  accounts: Account[],
  currency: Currency,
  start: number,
  now = Date.now(),
): Strata {
  const counted = accounts
    .filter((a) => a.currency === currency)
    .map((a) => ({
      a,
      points: balancePoints(a, now),
      deletedAt: a.deletedAt ? Date.parse(a.deletedAt) : Number.POSITIVE_INFINITY,
    }));
  const times = new Set<number>([start, now]);
  for (const s of counted) {
    for (const p of s.points) if (p.t > start && p.t < s.deletedAt) times.add(p.t);
    if (s.deletedAt > start && s.deletedAt < now) times.add(s.deletedAt);
  }
  const sorted = [...times].sort((x, y) => x - y);
  const at = (s: (typeof counted)[number], t: number) =>
    t >= s.deletedAt ? 0 : (valueAt(s.points, t) ?? 0);
  const byType = new Map<string, Stratum>();
  for (const s of counted) {
    const key = s.a.type;
    if (!byType.has(key))
      byType.set(key, { type: key, isDebt: s.a.isDebt, values: sorted.map(() => 0) });
    const layer = byType.get(key);
    if (!layer) continue;
    sorted.forEach((t, i) => {
      layer.values[i] += at(s, t);
    });
  }
  const layers = [...byType.values()].filter((l) => l.values.some((v) => Math.abs(v) >= 0.005));
  const size = (l: Stratum) => Math.abs(l.values.at(-1) ?? 0);
  const assets = layers.filter((l) => !l.isDebt).sort((x, y) => size(y) - size(x));
  const debts = layers.filter((l) => l.isDebt).sort((x, y) => size(y) - size(x));
  return {
    times: sorted,
    layers: [...assets, ...debts],
    totals: sorted.map((_, i) => layers.reduce((sum, l) => sum + l.values[i], 0)),
  };
}
