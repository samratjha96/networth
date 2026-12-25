import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { api } from "./api.ts";
import { auth, sameOrigin } from "./auth.ts";
import { db } from "./db.ts";

const app = new Hono();

app.use(
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https://lh3.googleusercontent.com"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'"],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
    },
  }),
);

app.get("/api/health", (c) => c.json({ ok: true }));
app.use("/api/*", sameOrigin);
app.route("/api/auth", auth);
app.route("/api", api);
app.all("/api/*", (c) => c.json({ error: "Not found." }, 404));

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: "Something went wrong." }, 500);
});

const clientRoot = process.env.ARGOS_CLIENT_DIR ?? "dist/client";
app.use("/*", serveStatic({ root: clientRoot }));
app.get("/*", serveStatic({ root: clientRoot, path: "index.html" }));

// Consistent daily copy of the database for the host's backup jobs to pick up.
// Written to a temporary file and checked before it takes the dated name.
const backupDir = process.env.ARGOS_BACKUP_DIR;
function snapshot() {
  if (!backupDir) return;
  try {
    mkdirSync(backupDir, { recursive: true });
    const name = `argos-${new Date().toISOString().slice(0, 10)}.db`;
    const files = readdirSync(backupDir).filter((f) => /^argos-\d{4}-\d{2}-\d{2}\.db$/.test(f));
    if (!files.includes(name)) {
      const tmp = join(backupDir, `${name}.tmp`);
      rmSync(tmp, { force: true });
      db.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);
      const check = new DatabaseSync(tmp, { readOnly: true });
      const result = check.prepare("PRAGMA integrity_check").get() as { integrity_check: string };
      check.close();
      if (result.integrity_check !== "ok")
        throw new Error(`Backup failed integrity check: ${result.integrity_check}`);
      renameSync(tmp, join(backupDir, name));
      files.push(name);
      console.log(`Backed up database to ${name}`);
    }
    for (const old of files.sort().slice(0, -30)) rmSync(join(backupDir, old));
  } catch (error) {
    console.error("Backup failed; retrying next hour.", error);
  }
}
snapshot();
setInterval(snapshot, 3_600_000).unref();

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? "127.0.0.1";
serve({ fetch: app.fetch, port, hostname }, () =>
  console.log(`Argos listening on http://${hostname}:${port}`),
);
