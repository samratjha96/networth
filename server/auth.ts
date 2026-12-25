import { createHash, randomBytes } from "node:crypto";
import { decodeIdToken, Google, generateCodeVerifier, generateState } from "arctic";
import type { Context, MiddlewareHandler } from "hono";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { db } from "./db.ts";

const SESSION_COOKIE = "argos_session";
const SESSION_DAYS = 90;
const DAY_MS = 86_400_000;

const origin = process.env.ARGOS_ORIGIN ?? "http://127.0.0.1:5173";
const secure = origin.startsWith("https://");
const devLoginEmail = process.env.ARGOS_DEV_LOGIN_EMAIL;

if (devLoginEmail && process.env.NODE_ENV === "production") {
  throw new Error("ARGOS_DEV_LOGIN_EMAIL must not be set in production.");
}

const google =
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? new Google(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        `${origin}/api/auth/callback`,
      )
    : null;

export type AuthEnv = { Variables: { userId: string } };

/** Rejects writes that don't come from the app's own origin. */
export const sameOrigin: MiddlewareHandler = async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD" && c.req.header("origin") !== origin) {
    return c.json({ error: "Cross-site request refused." }, 403);
  }
  await next();
};

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

function startSession(c: Context, userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * DAY_MS);
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    hash(token),
    userId,
    expires.toISOString(),
  );
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/",
    expires,
  });
}

export const requireUser: MiddlewareHandler<AuthEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  const session = token
    ? (db
        .prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?")
        .get(hash(token)) as { user_id: string; expires_at: string } | undefined)
    : undefined;
  if (!session || Date.parse(session.expires_at) < Date.now()) {
    return c.json({ error: "Sign in to continue." }, 401);
  }
  // Keep active sessions alive without rewriting the row on every request.
  if (Date.parse(session.expires_at) - Date.now() < (SESSION_DAYS / 2) * DAY_MS) {
    db.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").run(
      new Date(Date.now() + SESSION_DAYS * DAY_MS).toISOString(),
      hash(token!),
    );
  }
  c.set("userId", session.user_id);
  await next();
};

export const auth = new Hono();

auth.get("/google", (c) => {
  if (!google) return c.text("Google sign-in is not configured.", 503);
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url = google.createAuthorizationURL(state, verifier, ["openid", "email", "profile"]);
  const options = { httpOnly: true, secure, sameSite: "Lax" as const, path: "/", maxAge: 600 };
  setCookie(c, "argos_oauth_state", state, options);
  setCookie(c, "argos_oauth_verifier", verifier, options);
  return c.redirect(url.toString());
});

auth.get("/callback", async (c) => {
  if (!google) return c.text("Google sign-in is not configured.", 503);
  const state = c.req.query("state");
  const code = c.req.query("code");
  const expected = getCookie(c, "argos_oauth_state");
  const verifier = getCookie(c, "argos_oauth_verifier");
  deleteCookie(c, "argos_oauth_state", { path: "/" });
  deleteCookie(c, "argos_oauth_verifier", { path: "/" });
  if (!state || !code || !verifier || state !== expected) return c.redirect("/?signin=failed");

  let claims: {
    aud?: string;
    iss?: string;
    exp?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  try {
    // The token comes straight from Google's token endpoint, so its claims are trusted
    // after checking it was issued to this app and hasn't expired.
    const tokens = await google.validateAuthorizationCode(code, verifier);
    claims = decodeIdToken(tokens.idToken()) as typeof claims;
  } catch {
    return c.redirect("/?signin=failed");
  }
  const issuedHere =
    claims.aud === process.env.GOOGLE_CLIENT_ID &&
    (claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com") &&
    (claims.exp ?? 0) * 1000 > Date.now();
  if (!issuedHere || !claims.email || !claims.email_verified) return c.redirect("/?signin=failed");

  const user = db.prepare("SELECT id FROM users WHERE email = ?").get(claims.email) as
    | { id: string }
    | undefined;
  if (!user) return c.redirect("/?signin=not-allowed");

  db.prepare("UPDATE users SET name = ?, avatar_url = ? WHERE id = ?").run(
    claims.name ?? "",
    claims.picture ?? "",
    user.id,
  );
  startSession(c, user.id);
  return c.redirect("/");
});

auth.post("/logout", (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash(token));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.body(null, 204);
});

// Local development only: sign in as a fixed user without Google.
if (devLoginEmail) {
  auth.get("/dev", (c) => {
    const user = db.prepare("SELECT id FROM users WHERE email = ?").get(devLoginEmail) as
      | { id: string }
      | undefined;
    if (!user) return c.text(`No user with email ${devLoginEmail}.`, 404);
    startSession(c, user.id);
    return c.redirect("/");
  });
}
