# Argos

A personal net worth tracker built for the phone. Record account balances in a few taps and see how each account, and your total, grew by range and by month.

## How it works

One Node service serves the React app and a small JSON API. Data lives in a single SQLite file.

- **Accounts and balances.** Each update stores one balance entry. Debts are stored as negative values, so net worth is a sum.
- **Net worth history is calculated, not stored.** The chart is built from balance entries. Deleting an account keeps its history, so past net worth never changes.
- **Sign-in is Google only.** Only email addresses already in the `users` table can sign in.
- **Signed-out visitors get a demo.** A sample portfolio lives in the browser (`src/lib/demo.ts`) and answers the same API calls with the same rules, so every screen and edit works. Nothing reaches the server.
- **Values are edited where they are shown.** Balances, names, types, currencies and history dates are standing inputs that save when focus leaves. A second balance change on the same day corrects that day's entry.

| Part    | Tool                                                         |
| ------- | ------------------------------------------------------------ |
| Server  | Node 26 running TypeScript directly, Hono, `node:sqlite`     |
| Sign-in | Google OAuth through Arctic, hashed session tokens in SQLite |
| App     | React 19, Vite 8, TanStack Query, wouter                     |
| Checks  | TypeScript 7 and Biome                                       |

## Develop

```bash
npm install
cp .env.example .env   # fill in the Google client, or use the dev sign-in below
npm run dev            # API on :3000, app on http://127.0.0.1:5173
```

To work without Google, set `ARGOS_DEV_LOGIN_EMAIL` to a user's email and open `/api/auth/dev`. The server refuses to start with it set when `NODE_ENV=production`.

```bash
npm run check   # Biome and TypeScript
npm run build   # app bundle into dist/client
```

## Deploy

The host runs `scripts/deploy.sh`, which pulls the repo and rebuilds the container:

```bash
ssh homelab-cloud 'cd ~/Github/networth && bash scripts/deploy.sh'
```

`.env` on the host holds `ARGOS_ORIGIN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ARGOS_DATA_DIR`. Google must allow the redirect URL `<ARGOS_ORIGIN>/api/auth/callback`.

## Backups and restore

The server writes a consistent copy of the database to `<ARGOS_DATA_DIR>/backups/argos-YYYY-MM-DD.db` every day and keeps 30. The host's nightly jobs archive the data directory and sync it to R2.

To restore a backup:

```bash
docker compose stop argos
cp /home/ubuntu/data-backup/argos/backups/argos-2026-12-25.db /home/ubuntu/data-backup/argos/argos.db
rm -f /home/ubuntu/data-backup/argos/argos.db-wal /home/ubuntu/data-backup/argos/argos.db-shm
docker compose start argos
```

Signed-in users can also download all of their data as JSON from the account menu.

## Importing from PocketBase

The previous version stored data in PocketBase. `server/import-pocketbase.ts` copies it into an empty Argos database. It removes duplicate balance rows and orphaned rows, and keeps the old net worth snapshots in `legacy_snapshots`. Run it against a copy of PocketBase's `data.db`, never the live file:

```bash
docker compose run --rm -v /path/to/copy:/pb argos node server/import-pocketbase.ts /pb/data.db
```

## Credits

The app icon is "Six eyes" by Lorc from [game-icons.net](https://game-icons.net), licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
