/**
 * One-time import of the PocketBase Argos data into the Argos database.
 *
 *   npm run import:pocketbase -- <pocketbase data.db>
 *
 * The PocketBase file is opened read-only. Cleanup applied:
 *  - Duplicate balances at the same account and time keep the last written row.
 *  - Balance rows for accounts that no longer exist are dropped (each one duplicates
 *    a row on a real account).
 *  - Duplicate net worth snapshots collapse to one row.
 */
import { DatabaseSync } from "node:sqlite";
import { db, transaction } from "./db.ts";

const source = process.argv[2];
if (!source) throw new Error("Pass the path to the PocketBase data.db.");

const existing = db.prepare("SELECT count(*) AS n FROM accounts").get() as { n: number };
if (existing.n > 0)
  throw new Error("The Argos database already has accounts; refusing to import over them.");

const pb = new DatabaseSync(source, { readOnly: true });
const iso = (value: string) => new Date(value.replace(" ", "T")).toISOString();
const now = new Date().toISOString();

const users = pb.prepare("SELECT id, email, name, created FROM users WHERE email != ''").all() as {
  id: string;
  email: string;
  name: string;
  created: string;
}[];
const accounts = pb
  .prepare("SELECT id, user_id, name, type, is_debt, currency FROM argos_accounts")
  .all() as {
  id: string;
  user_id: string;
  name: string;
  type: string;
  is_debt: number;
  currency: string;
}[];
const balances = pb
  .prepare(
    `SELECT v.account_id, v.hour_start, v.value FROM argos_hourly_account_values v
     WHERE v.rowid IN (SELECT max(rowid) FROM argos_hourly_account_values GROUP BY account_id, hour_start)
       AND v.account_id IN (SELECT id FROM argos_accounts)`,
  )
  .all() as { account_id: string; hour_start: string; value: number }[];
const snapshots = pb
  .prepare(
    `SELECT id, user_id, date, value FROM argos_networth_history
     WHERE rowid IN (SELECT max(rowid) FROM argos_networth_history GROUP BY user_id, date)`,
  )
  .all() as { id: string; user_id: string; date: string; value: number }[];

const firstBalance = new Map<string, string>();
for (const b of balances) {
  const at = iso(b.hour_start);
  if (!firstBalance.has(b.account_id) || at < firstBalance.get(b.account_id)!)
    firstBalance.set(b.account_id, at);
}

transaction(() => {
  const insertUser = db.prepare(
    "INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)",
  );
  for (const u of users) insertUser.run(u.id, u.email, u.name, u.created ? iso(u.created) : now);

  const insertAccount = db.prepare(
    `INSERT INTO accounts (id, user_id, name, type, is_debt, currency, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const a of accounts) {
    insertAccount.run(
      a.id,
      a.user_id,
      a.name,
      a.type,
      a.is_debt ? 1 : 0,
      a.currency || "USD",
      firstBalance.get(a.id) ?? now,
    );
  }

  const insertBalance = db.prepare(
    "INSERT INTO balances (id, account_id, recorded_at, value) VALUES (?, ?, ?, ?)",
  );
  for (const b of balances)
    insertBalance.run(crypto.randomUUID(), b.account_id, iso(b.hour_start), Number(b.value));

  const insertSnapshot = db.prepare(
    "INSERT INTO legacy_snapshots (id, user_id, recorded_at, value) VALUES (?, ?, ?, ?)",
  );
  for (const s of snapshots) insertSnapshot.run(s.id, s.user_id, iso(s.date), Number(s.value));
});

console.log(
  `Imported ${users.length} users, ${accounts.length} accounts, ${balances.length} balances, ${snapshots.length} legacy snapshots.`,
);
const totals = db
  .prepare(
    `SELECT u.email, round(sum((SELECT value FROM balances b WHERE b.account_id = a.id ORDER BY recorded_at DESC LIMIT 1)), 2) AS net
     FROM accounts a JOIN users u ON u.id = a.user_id GROUP BY u.id ORDER BY net DESC`,
  )
  .all() as { email: string; net: number }[];
for (const t of totals) console.log(`  ${t.email.replace(/^(.{3}).*@/, "$1…@")}: ${t.net}`);
