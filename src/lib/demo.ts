/**
 * Demo mode for signed-out visitors: a realistic sample portfolio kept in memory.
 * It answers the same API paths with the same rules as the server, so every screen
 * and edit works without touching real data. A reload starts over.
 */
import {
  type Account,
  type AccountType,
  type Currency,
  DEBT_TYPES,
  type Me,
} from "../../shared/model.ts";

export const DEMO_ME: Me = { id: "demo", email: "", name: "Demo", avatarUrl: "", currency: "USD" };

const DAY = 86_400_000;

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SAMPLE: { name: string; type: AccountType; start: number; end: number; noise: number }[] = [
  { name: "Everyday Checking", type: "Checking", start: 6200, end: 8412.37, noise: 0.18 },
  { name: "High-Yield Savings", type: "Savings", start: 24000, end: 33519.84, noise: 0.02 },
  { name: "Brokerage", type: "Brokerage", start: 84000, end: 120963.52, noise: 0.05 },
  { name: "401K", type: "401K", start: 141000, end: 187941.06, noise: 0.03 },
  { name: "Roth IRA", type: "Retirement", start: 47000, end: 61488.29, noise: 0.04 },
  { name: "Credit Card", type: "Credit Card", start: -2100, end: -1462.18, noise: 0.35 },
  { name: "Car Loan", type: "Loan", start: -24500, end: -15813.4, noise: 0 },
];

function samplePortfolio(now: number): Account[] {
  const rand = random(42);
  const months = 18;
  return SAMPLE.map((s, i) => {
    const id = `demo-${i}`;
    const balances: Account["balances"] = [];
    let t = now - months * 30 * DAY + rand() * 10 * DAY;
    const last = now - (2 + rand() * 4) * DAY;
    const span = last - t;
    for (let n = 0; t <= last; n++) {
      const progress = (t - (last - span)) / span;
      const trend = s.start + (s.end - s.start) * progress;
      const value = t === last || progress >= 1 ? s.end : trend * (1 + (rand() - 0.5) * s.noise);
      balances.push({
        id: `${id}-${n}`,
        recordedAt: new Date(t).toISOString(),
        value: Math.round(value * 100) / 100,
      });
      const next = t + (12 + rand() * 18) * DAY;
      t = next > last && t < last ? last : next;
    }
    return {
      id,
      name: s.name,
      type: s.type,
      isDebt: (DEBT_TYPES as readonly string[]).includes(s.type),
      currency: "USD",
      createdAt: balances[0].recordedAt,
      deletedAt: null,
      balances,
    };
  });
}

let accounts = samplePortfolio(Date.now());
let me = DEMO_ME;
let nextId = 1;

class DemoError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Same validation, rounding and signing as the server.
function signed(input: unknown, isDebt: boolean) {
  const amount = typeof input === "number" ? input : Number.NaN;
  if (!Number.isFinite(amount) || Math.abs(amount) > 1e12)
    throw new DemoError("Enter a valid amount.", 400);
  const rounded = Math.round(amount * 100) / 100;
  return isDebt ? -Math.abs(rounded) : rounded;
}

function recordedAt(value: unknown) {
  if (value === undefined || value === null) return new Date().toISOString();
  const time = Date.parse(String(value));
  if (!Number.isFinite(time)) throw new DemoError("Enter a valid date.", 400);
  if (time > Date.now() + 60_000) throw new DemoError("The date can't be in the future.", 400);
  return new Date(Math.min(time, Date.now())).toISOString();
}

function active(id: string) {
  const account = accounts.find((a) => a.id === id && !a.deletedAt);
  if (!account) throw new DemoError("Not found.", 404);
  return account;
}

function insertBalance(account: Account, at: string, value: number) {
  if (account.balances.some((b) => b.recordedAt === at)) {
    throw new DemoError("There's already an update at that time. Edit it from the history.", 409);
  }
  account.balances = [...account.balances, { id: `demo-b${nextId++}`, recordedAt: at, value }].sort(
    (a, b) => a.recordedAt.localeCompare(b.recordedAt),
  );
}

/** Answers an API call from the in-memory demo portfolio. */
export function demoRequest(method: string, path: string, body?: Record<string, unknown>): unknown {
  const parts = path.split("/").filter(Boolean);
  const route = `${method} /${parts[0]}${parts.length > 1 ? "/:id" : ""}${parts[2] ? `/${parts[2]}` : ""}`;
  const id = parts[1];
  switch (route) {
    case "GET /me":
      return me;
    case "PATCH /me":
      me = { ...me, currency: body?.currency as Currency };
      return me;
    case "GET /portfolio":
      return { accounts: structuredClone(accounts) };
    case "POST /accounts": {
      const isDebt = Boolean(body?.isDebt);
      const at = recordedAt(body?.recordedAt);
      const account: Account = {
        id: `demo-a${nextId++}`,
        name: String(body?.name),
        type: body?.type as AccountType,
        isDebt,
        currency: body?.currency as Currency,
        createdAt: at,
        deletedAt: null,
        balances: [],
      };
      insertBalance(account, at, signed(body?.balance, isDebt));
      accounts = [...accounts, account];
      return { id: account.id };
    }
    case "PATCH /accounts/:id": {
      const account = active(id);
      const type = (body?.type ?? account.type) as AccountType;
      const isDebt = (DEBT_TYPES as readonly string[]).includes(type);
      if (isDebt !== account.isDebt) {
        account.balances = account.balances.map((b) => ({
          ...b,
          value: isDebt ? -Math.abs(b.value) : Math.abs(b.value),
        }));
      }
      Object.assign(account, {
        name: body?.name ?? account.name,
        type,
        currency: body?.currency ?? account.currency,
        isDebt,
      });
      return undefined;
    }
    case "DELETE /accounts/:id":
      active(id).deletedAt = new Date().toISOString();
      return undefined;
    case "POST /accounts/:id/balances": {
      const account = active(id);
      const value = signed(body?.value, account.isDebt);
      // Same as the server: correct the entry inside the given local day, or add one.
      const replacing = body?.replaceSince !== undefined || body?.replaceUntil !== undefined;
      if (replacing && (body?.replaceSince === undefined || body?.replaceUntil === undefined)) {
        throw new DemoError("Send both replaceSince and replaceUntil.", 400);
      }
      if (replacing && body?.recordedAt !== undefined) {
        throw new DemoError("Send either a date or a day to correct, not both.", 400);
      }
      const sinceTime = replacing ? Date.parse(String(body?.replaceSince)) : Number.NaN;
      const untilTime = replacing ? Date.parse(String(body?.replaceUntil)) : Number.NaN;
      if (
        replacing &&
        !(Number.isFinite(sinceTime) && Number.isFinite(untilTime) && untilTime > sinceTime)
      ) {
        throw new DemoError("Send a valid day to correct.", 400);
      }
      const since = replacing ? new Date(sinceTime).toISOString() : null;
      const until = replacing ? new Date(untilTime).toISOString() : null;
      const today =
        since && until && Date.now() < Date.parse(until)
          ? account.balances.filter((b) => b.recordedAt >= since && b.recordedAt < until).at(-1)
          : undefined;
      if (today) {
        account.balances = account.balances.map((b) => (b.id === today.id ? { ...b, value } : b));
      } else {
        insertBalance(account, recordedAt(body?.recordedAt), value);
      }
      return undefined;
    }
    case "PATCH /balances/:id":
    case "DELETE /balances/:id": {
      const account = accounts.find((a) => !a.deletedAt && a.balances.some((b) => b.id === id));
      if (!account) throw new DemoError("Not found.", 404);
      if (method === "DELETE") {
        account.balances = account.balances.filter((b) => b.id !== id);
        return undefined;
      }
      // Partial update, like the server: unsent fields keep their stored value.
      const current = account.balances.find((b) => b.id === id);
      if (!current) throw new DemoError("Not found.", 404);
      const at = body?.recordedAt === undefined ? current.recordedAt : recordedAt(body.recordedAt);
      const value = body?.value === undefined ? current.value : signed(body.value, account.isDebt);
      if (account.balances.some((b) => b.recordedAt === at && b.id !== id)) {
        throw new DemoError("There's already an update at that time.", 409);
      }
      account.balances = account.balances
        .map((b) => (b.id === id ? { ...b, recordedAt: at, value } : b))
        .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
      return undefined;
    }
    default:
      throw new DemoError("Sign in to do that.", 401);
  }
}
