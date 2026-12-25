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
      `SELECT b.id, b.account_id, b.value, a.is_debt FROM balances b
       JOIN accounts a ON a.id = b.account_id
       WHERE b.id = ? AND a.user_id = ? AND a.deleted_at IS NULL`,
    )
    .get(id, userId) as
    | { id: string; account_id: string; value: number; is_debt: number }
    | undefined;
  if (!row) throw notFound();
  return row;
}

async function body(c: { req: { json: () => Promise<unknown> } }) {
  try {
    const value = await c.req.json();
    if (value && typeof value === "object") return value as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw bad("Send a JSON object.");
}

function parseAccount(input: Record<string, unknown>, partial: boolean): Partial<AccountInput> {
  const out: Partial<AccountInput> = {};
  if (input.name !== undefined || !partial) {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 100) throw bad("Give the account a name up to 100 characters.");
    out.name = name;
  }
  if (input.type !== undefined || !partial) {
    if (!ACCOUNT_TYPES.includes(input.type as AccountType)) throw bad("Choose an account type.");
    out.type = input.type as AccountType;
  }
  if (input.currency !== undefined || !partial) {
    if (!CURRENCIES.includes(input.currency as Currency)) throw bad("Choose a supported currency.");
    out.currency = input.currency as Currency;
  }
  if (input.isDebt !== undefined || !partial) {
    if (typeof input.isDebt !== "boolean") throw bad("Say whether the account is a debt.");
    out.isDebt = input.isDebt;
  }
  return out;
}

function parseAmount(value: unknown) {
  const amount = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(amount) || Math.abs(amount) > 1e12) throw bad("Enter a valid amount.");
  return Math.round(amount * 100) / 100;
}

function parseRecordedAt(value: unknown) {
  if (value === undefined || value === null) return new Date().toISOString();
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time)) throw bad("Enter a valid date.");
  if (time > Date.now() + 86_400_000) throw bad("The date can't be in the future.");
  return new Date(time).toISOString();
}

// Debts are stored negative so that sums are net worth. Users type the amount owed.
const signedFor = (amount: number, isDebt: boolean) => (isDebt ? -Math.abs(amount) : amount);

function upsertBalance(accountId: string, recordedAt: string, value: number) {
  db.prepare(
    `INSERT INTO balances (id, account_id, recorded_at, value) VALUES (?, ?, ?, ?)
     ON CONFLICT (account_id, recorded_at) DO UPDATE SET value = excluded.value`,
  ).run(newId(), accountId, recordedAt, value);
}

api.get("/me", (c) => {
  const row = db
    .prepare("SELECT id, email, name, avatar_url FROM users WHERE id = ?")
    .get(c.get("userId")) as { id: string; email: string; name: string; avatar_url: string };
  return c.json({
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
  } satisfies Me);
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
  const account = parseAccount(input, false) as AccountInput;
  if (account.isDebt !== (DEBT_TYPES as readonly string[]).includes(account.type)) {
    throw bad("That type doesn't match asset or debt.");
  }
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
    upsertBalance(id, recordedAt, signedFor(amount, account.isDebt));
  });
  return c.json({ id }, 201);
});

api.patch("/accounts/:id", async (c) => {
  const current = ownedAccount(c.get("userId"), c.req.param("id"));
  const changes = parseAccount(await body(c), true);
  const isDebt = changes.isDebt ?? Boolean(current.is_debt);
  const type = changes.type ?? current.type;
  if (isDebt !== (DEBT_TYPES as readonly string[]).includes(type)) {
    throw bad("That type doesn't match asset or debt.");
  }
  transaction(() => {
    db.prepare(
      "UPDATE accounts SET name = ?, type = ?, is_debt = ?, currency = ? WHERE id = ?",
    ).run(
      changes.name ?? current.name,
      type,
      isDebt ? 1 : 0,
      changes.currency ?? current.currency,
      current.id,
    );
    // Moving between asset and debt flips the sign of the recorded history.
    if (isDebt !== Boolean(current.is_debt)) {
      db.prepare("UPDATE balances SET value = -value WHERE account_id = ?").run(current.id);
    }
  });
  return c.body(null, 204);
});

// Deleting keeps the history, so past net worth does not change.
api.delete("/accounts/:id", (c) => {
  const current = ownedAccount(c.get("userId"), c.req.param("id"));
  db.prepare("UPDATE accounts SET deleted_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    current.id,
  );
  return c.body(null, 204);
});

api.post("/accounts/:id/balances", async (c) => {
  const account = ownedAccount(c.get("userId"), c.req.param("id"));
  const input = await body(c);
  const amount = parseAmount(input.value);
  upsertBalance(
    account.id,
    parseRecordedAt(input.recordedAt),
    signedFor(amount, Boolean(account.is_debt)),
  );
  return c.body(null, 204);
});

api.patch("/balances/:id", async (c) => {
  const current = ownedBalance(c.get("userId"), c.req.param("id"));
  const input = await body(c);
  const value =
    input.value === undefined
      ? current.value
      : signedFor(parseAmount(input.value), Boolean(current.is_debt));
  const recordedAt = input.recordedAt === undefined ? undefined : parseRecordedAt(input.recordedAt);
  try {
    if (recordedAt) {
      db.prepare("UPDATE balances SET value = ?, recorded_at = ? WHERE id = ?").run(
        value,
        recordedAt,
        current.id,
      );
    } else {
      db.prepare("UPDATE balances SET value = ? WHERE id = ?").run(value, current.id);
    }
  } catch (error) {
    if (String(error).includes("UNIQUE")) throw bad("There's already an update at that time.");
    throw error;
  }
  return c.body(null, 204);
});

api.delete("/balances/:id", (c) => {
  const current = ownedBalance(c.get("userId"), c.req.param("id"));
  db.prepare("DELETE FROM balances WHERE id = ?").run(current.id);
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
