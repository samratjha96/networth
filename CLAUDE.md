# CLAUDE.md

Argos is a phone-first personal net worth tracker. See `README.md` for setup, deploy, backups and restore.

## Layout

- `server/`: Node service run directly as TypeScript (no build step). `index.ts` wires Hono, static files and daily backups; `auth.ts` does Google sign-in and sessions; `api.ts` is the JSON API; `db.ts` holds the SQLite schema.
- `shared/model.ts`: types and constants used by both server and app.
- `src/`: React app. `lib/portfolio.ts` derives net worth history, range growth and months from balance entries; `components/Chart.tsx` is the interactive chart; `components/inline.tsx` holds the standing inputs every edit uses; `lib/demo.ts` serves the signed-out demo.

## Rules

- Balances are the source of truth. Never store derived net worth.
- Debts are stored negative. The API takes the amount owed and signs it.
- Deleting an account sets `deleted_at`; its history keeps counting before that time.
- Server code must stay erasable TypeScript (no enums, namespaces or parameter properties) so Node can run it directly.
- Keep every existing capability when redesigning; signed-out demo mode and in-place editing are required.
- Run `npm run check` and `npm run build` before committing, and drive the real app in a browser for UI changes.
