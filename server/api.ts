import type { Context } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  ACCOUNT_TYPES,
  type Account,
  type AccountInput,
  type AccountType,
  CURRENCIES,
  type Currency,
  DEBT_TYPES,
  type Me,
} from "../shared/model.ts";
import { type AuthEnv, requireUser } from "./auth.ts";
import { db, newId, transaction } from "./db.ts";

export const api = new Hono<AuthEnv>();
api.use(requireUser);

const bad = (message: string) => new HTTPException(400, { message });
const conflict = (message: string) => new HTTPException(409, { message });
const notFound = () => new HTTPException(404, { message: "Not found." });

interface AccountRow {
  id: string;
  name: string;
  type: AccountType;
  is_debt: number;
  currency: Currency;
  created_at: string;
  deleted_at: string | null;
}

// Every write reads the request body first, then checks ownership and writes inside
// one synchronous transaction, so concurrent requests never act on stale state.

function ownedAccount(userId: string, id: string) {
  const row = db
    .prepare("SELECT * FROM accounts WHERE id = ? AND user_id = ? AND deleted_at IS NULL")
    .get(id, userId) as AccountRow | undefined;
  if (!row) throw notFound();
  return row;
}

function ownedBalance(userId: string, id: string) {
  const row = db
    .prepare(
      `SELECT b.id, b.account_id, b.value, b.recorded_at, a.is_debt FROM balances b
       JOIN accounts a ON a.id = b.account_id
       WHERE b.id = ? AND a.user_id = ? AND a.deleted_at IS NULL`,
    )
    .get(id, userId) as
    | { id: string; account_id: string; value: number; recorded_at: string; is_debt: number }
    | undefined;
  if (!row) throw notFound();
  return row;
}

async function body(c: Context) {
  if (!c.req.header("content-type")?.startsWith("application/json")) {
    throw new HTTPException(415, { message: "Send JSON." });
  }
  try {
    const value = await c.req.json();
    if (value && typeof value === "object") return value as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw bad("Send a JSON object.");
}

function parseAccount(input: Record<string, unknown>): AccountInput {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 100) throw bad("Give the account a name up to 100 characters.");
  if (!ACCOUNT_TYPES.includes(input.type as AccountType)) throw bad("Choose an account type.");
  if (!CURRENCIES.includes(input.currency as Currency)) throw bad("Choose a supported currency.");
  if (typeof input.isDebt !== "boolean") throw bad("Say whether the account is a debt.");
  const isDebt = input.isDebt;
  const type = input.type as AccountType;
  if (isDebt !== (DEBT_TYPES as readonly string[]).includes(type)) {
    throw bad("That type doesn't match asset or debt.");
  }
  return { name, type, isDebt, currency: input.currency as Currency };
}

function parseAmount(value: unknown) {
  const amount = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(amount) || Math.abs(amount) > 1e12) throw bad("Enter a valid amount.");
  return Math.round(amount * 100) / 100;
}

const CLOCK_SKEW_MS = 60_000;

function parseRecordedAt(value: unknown) {
  if (value === undefined || value === null) return new Date().toISOString();
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time)) throw bad("Enter a valid date.");
  if (time > Date.now() + CLOCK_SKEW_MS) throw bad("The date can't be in the future.");
  // Within the allowed clock skew, record it as now so nothing is ever stored in the future.
  return new Date(Math.min(time, Date.now())).toISOString();
}

// Debts are stored negative and assets as entered, so sums are net worth.
const signedFor = (amount: number, isDebt: boolean) => (isDebt ? -Math.abs(amount) : amount);

function insertBalance(accountId: string, recordedAt: string, value: number) {
  const taken = db
    .prepare("SELECT 1 FROM balances WHERE account_id = ? AND recorded_at = ?")
    .get(accountId, recordedAt);
  if (taken) throw conflict("There's already an update at that time. Edit it from the history.");
  db.prepare("INSERT INTO balances (id, account_id, recorded_at, value) VALUES (?, ?, ?, ?)").run(
    newId(),
    accountId,
    recordedAt,
    value,
  );
}

function me(userId: string): Me {
  const row = db
    .prepare("SELECT id, email, name, avatar_url, currency FROM users WHERE id = ?")
    .get(userId) as {
    id: string;
    email: string;
    name: string;
    avatar_url: string;
    currency: Currency;
  };
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    currency: row.currency,
  };
}

api.get("/me", (c) => c.json(me(c.get("userId"))));

api.patch("/me", async (c) => {
  const input = await body(c);
  if (!CURRENCIES.includes(input.currency as Currency)) throw bad("Choose a supported currency.");
  db.prepare("UPDATE users SET currency = ? WHERE id = ?").run(
    input.currency as string,
    c.get("userId"),
  );
  return c.json(me(c.get("userId")));
});

api.get("/portfolio", (c) => {
  const userId = c.get("userId");
  const accounts = db
    .prepare("SELECT * FROM accounts WHERE user_id = ? ORDER BY created_at, id")
    .all(userId) as unknown as AccountRow[];
  const balances = db
    .prepare(
      `SELECT b.id, b.account_id, b.recorded_at, b.value FROM balances b
       JOIN accounts a ON a.id = b.account_id
       WHERE a.user_id = ? ORDER BY b.recorded_at, b.id`,
    )
    .all(userId) as unknown as {
    id: string;
    account_id: string;
    recorded_at: string;
    value: number;
  }[];
  const byAccount = new Map<string, Account["balances"]>();
  for (const b of balances) {
    const list = byAccount.get(b.account_id) ?? [];
    list.push({ id: b.id, recordedAt: b.recorded_at, value: b.value });
    byAccount.set(b.account_id, list);
  }
  return c.json({
    accounts: accounts.map(
      (a): Account => ({
        id: a.id,
        name: a.name,
        type: a.type,
        isDebt: Boolean(a.is_debt),
        currency: a.currency,
        createdAt: a.created_at,
        deletedAt: a.deleted_at,
        balances: byAccount.get(a.id) ?? [],
      }),
    ),
  });
});

api.post("/accounts", async (c) => {
  const input = await body(c);
  const account = parseAccount(input);
  const amount = parseAmount(input.balance);
  const recordedAt = parseRecordedAt(input.recordedAt);
  const id = newId();
  transaction(() => {
    db.prepare(
      `INSERT INTO accounts (id, user_id, name, type, is_debt, currency, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      c.get("userId"),
      account.name,
      account.type,
      account.isDebt ? 1 : 0,
      account.currency,
      recordedAt,
    );
    insertBalance(id, recordedAt, signedFor(amount, account.isDebt));
  });
  return c.json({ id }, 201);
});

// Partial update: only the fields sent change, merged with the current row inside the
// transaction, so quick edits to different fields can't undo each other. A type change
// decides asset or debt.
api.patch("/accounts/:id", async (c) => {
  const input = await body(c);
  transaction(() => {
    const current = ownedAccount(c.get("userId"), c.req.param("id"));
    const next = parseAccount({
      name: input.name ?? current.name,
      type: input.type ?? current.type,
      currency: input.currency ?? current.currency,
      isDebt: (DEBT_TYPES as readonly string[]).includes((input.type ?? current.type) as string),
    });
    db.prepare(
      "UPDATE accounts SET name = ?, type = ?, is_debt = ?, currency = ? WHERE id = ?",
    ).run(next.name, next.type, next.isDebt ? 1 : 0, next.currency, current.id);
    // Reclassifying keeps each balance's size: debts become negative, assets positive.
    if (next.isDebt !== Boolean(current.is_debt)) {
      db.prepare(
        `UPDATE balances SET value = ${next.isDebt ? "-ABS(value)" : "ABS(value)"} WHERE account_id = ?`,
      ).run(current.id);
    }
  });
  return c.body(null, 204);
});

// Deleting keeps the history, so past net worth does not change.
api.delete("/accounts/:id", (c) => {
  transaction(() => {
    const current = ownedAccount(c.get("userId"), c.req.param("id"));
    db.prepare("UPDATE accounts SET deleted_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      current.id,
    );
  });
  return c.body(null, 204);
});

// With `replaceSince` and `replaceUntil` (the start and end of the user's local day), a
// balance already recorded in that window is corrected instead of adding another. Deciding
// inside the transaction means repeated saves never duplicate the day's entry, and the
// end bound keeps a request delayed past midnight from touching the next day.
api.post("/accounts/:id/balances", async (c) => {
  const input = await body(c);
  const amount = parseAmount(input.value);
  const replacing = input.replaceSince !== undefined || input.replaceUntil !== undefined;
  if (replacing && (input.replaceSince === undefined || input.replaceUntil === undefined)) {
    throw bad("Send both replaceSince and replaceUntil.");
  }
  if (replacing && input.recordedAt !== undefined) {
    throw bad("Send either a date or a day to correct, not both.");
  }
  const recordedAt = parseRecordedAt(input.recordedAt);
  const since = replacing ? new Date(Date.parse(String(input.replaceSince))) : null;
  const until = replacing ? new Date(Date.parse(String(input.replaceUntil))) : null;
  if (since && until && !(Number.isFinite(since.getTime()) && until > since)) {
    throw bad("Send a valid day to correct.");
  }
  transaction(() => {
    const account = ownedAccount(c.get("userId"), c.req.param("id"));
    const value = signedFor(amount, Boolean(account.is_debt));
    const today =
      since && until && Date.now() < until.getTime()
        ? (db
            .prepare(
              `SELECT id FROM balances WHERE account_id = ? AND recorded_at >= ? AND recorded_at < ?
               ORDER BY recorded_at DESC LIMIT 1`,
            )
            .get(account.id, since.toISOString(), until.toISOString()) as
            | { id: string }
            | undefined)
        : undefined;
    if (today) db.prepare("UPDATE balances SET value = ? WHERE id = ?").run(value, today.id);
    else insertBalance(account.id, recordedAt, value);
  });
  return c.body(null, 204);
});

// Partial update: send the value, the time, or both. Unsent fields keep their stored value.
api.patch("/balances/:id", async (c) => {
  const input = await body(c);
  const amount = input.value === undefined ? undefined : parseAmount(input.value);
  const recordedAt = input.recordedAt === undefined ? undefined : parseRecordedAt(input.recordedAt);
  if (amount === undefined && recordedAt === undefined) throw bad("Send a value or a date.");
  transaction(() => {
    const current = ownedBalance(c.get("userId"), c.req.param("id"));
    const at = recordedAt ?? current.recorded_at;
    const taken = db
      .prepare("SELECT 1 FROM balances WHERE account_id = ? AND recorded_at = ? AND id != ?")
      .get(current.account_id, at, current.id);
    if (taken) throw conflict("There's already an update at that time.");
    db.prepare("UPDATE balances SET value = ?, recorded_at = ? WHERE id = ?").run(
      amount === undefined ? current.value : signedFor(amount, Boolean(current.is_debt)),
      at,
      current.id,
    );
  });
  return c.body(null, 204);
});

api.delete("/balances/:id", (c) => {
  transaction(() => {
    const current = ownedBalance(c.get("userId"), c.req.param("id"));
    db.prepare("DELETE FROM balances WHERE id = ?").run(current.id);
  });
  return c.body(null, 204);
});

api.get("/export", (c) => {
  const userId = c.get("userId");
  const accounts = db.prepare("SELECT * FROM accounts WHERE user_id = ?").all(userId);
  const balances = db
    .prepare(
      `SELECT b.* FROM balances b JOIN accounts a ON a.id = b.account_id
       WHERE a.user_id = ? ORDER BY b.recorded_at`,
    )
    .all(userId);
  const legacySnapshots = db
    .prepare(
      "SELECT recorded_at, value FROM legacy_snapshots WHERE user_id = ? ORDER BY recorded_at",
    )
    .all(userId);
  c.header(
    "Content-Disposition",
    `attachment; filename="argos-export-${new Date().toISOString().slice(0, 10)}.json"`,
  );
  return c.json({ exportedAt: new Date().toISOString(), accounts, balances, legacySnapshots });
});
