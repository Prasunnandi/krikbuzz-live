import type { MatchInfo, PublicUser, UserRole } from "../shared/types.ts";
import { hashPassword } from "./auth.ts";
import type { Env } from "./env.ts";

let schemaVerified = false;
let cachedJwtSecret: string | null = null;

function randomSecretHex(bytes = 32): string {
  const arr = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Ensures D1 tables, seed matches, seed demo accounts, and JWT signing secret
 * exist before handling requests. Never shares pending Promises across requests
 * so Cloudflare's handle_cross_request_promise_resolution flag never rejects.
 */
export async function ensureDatabase(env: Env): Promise<string> {
  if (cachedJwtSecret && schemaVerified) return cachedJwtSecret;

  const db = env.DB;

  // Fast path for warm D1 databases on new isolates: 1-2 reads within this request's I/O context
  try {
    if (env.JWT_SECRET && env.JWT_SECRET.trim().length >= 16) {
      const existing = await db.prepare("SELECT id FROM matches LIMIT 1").first<{ id: string }>();
      if (existing?.id) {
        schemaVerified = true;
        cachedJwtSecret = env.JWT_SECRET.trim();
        return cachedJwtSecret;
      }
    } else {
      const [secretRow, matchRow] = await Promise.all([
        db.prepare("SELECT value FROM app_config WHERE key = 'jwt_secret'").first<{ value: string }>(),
        db.prepare("SELECT id FROM matches LIMIT 1").first<{ id: string }>(),
      ]);
      if (secretRow?.value && matchRow?.id) {
        schemaVerified = true;
        cachedJwtSecret = secretRow.value;
        return cachedJwtSecret;
      }
    }
  } catch {
    // Tables not initialized yet; fall through to idempotent bootstrap below
  }

  await db.batch([
        db.prepare(`
          CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
            created_at TEXT NOT NULL
          )
        `),
        db.prepare(`
          CREATE TABLE IF NOT EXISTS matches (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            series TEXT NOT NULL,
            format TEXT NOT NULL DEFAULT 'T10',
            overs_limit INTEGER NOT NULL DEFAULT 10,
            team_a TEXT NOT NULL,
            team_b TEXT NOT NULL,
            team_a_short TEXT NOT NULL,
            team_b_short TEXT NOT NULL,
            venue TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'live',
            is_always_live INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
          )
        `),
        db.prepare(`
          CREATE TABLE IF NOT EXISTS push_subscriptions (
            id TEXT PRIMARY KEY,
            user_id TEXT,
            match_id TEXT NOT NULL,
            endpoint TEXT NOT NULL UNIQUE,
            p256dh TEXT,
            auth TEXT,
            created_at TEXT NOT NULL
          )
        `),
        db.prepare(`
          CREATE TABLE IF NOT EXISTS app_config (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          )
        `),
      ]);

      const now = new Date().toISOString();
      const oversLimit = Number.parseInt(env.DEMO_OVERS_LIMIT ?? "10", 10) || 10;

      // Seed the mandatory always-live 'demo' match, two extra always-live matches, and an admin test match
      await db.batch([
        db
          .prepare(
            `INSERT OR IGNORE INTO matches
              (id, title, series, format, overs_limit, team_a, team_b, team_a_short, team_b_short, venue, status, is_always_live, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            "demo",
            "India vs Australia · Super Clash",
            "Krikbuzz Champions Series",
            `T${oversLimit}`,
            oversLimit,
            "India",
            "Australia",
            "IND",
            "AUS",
            "Wankhede Stadium, Mumbai",
            "live",
            1,
            now
          ),
        db
          .prepare(
            `INSERT OR IGNORE INTO matches
              (id, title, series, format, overs_limit, team_a, team_b, team_a_short, team_b_short, venue, status, is_always_live, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            "rcb-kkr",
            "Bengaluru Royals vs Kolkata Knights",
            "Indian T10 Premier",
            "T10",
            10,
            "Bengaluru Royals",
            "Kolkata Knights",
            "RCB",
            "KKR",
            "M. Chinnaswamy Stadium, Bengaluru",
            "live",
            1,
            now
          ),
        db
          .prepare(
            `INSERT OR IGNORE INTO matches
              (id, title, series, format, overs_limit, team_a, team_b, team_a_short, team_b_short, venue, status, is_always_live, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            "eng-sa",
            "England vs South Africa · Day-Night Clash",
            "Krikbuzz Global Series",
            "T10",
            10,
            "England",
            "South Africa",
            "ENG",
            "SA",
            "The Oval, London",
            "live",
            1,
            now
          ),
        db
          .prepare(
            `INSERT OR IGNORE INTO matches
              (id, title, series, format, overs_limit, team_a, team_b, team_a_short, team_b_short, venue, status, is_always_live, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            "mi-csk",
            "Mumbai Titans vs Chennai Kings",
            "Indian T10 Premier",
            "T10",
            10,
            "Mumbai Titans",
            "Chennai Kings",
            "MI",
            "CSK",
            "M. A. Chidambaram Stadium, Chennai",
            "live",
            0,
            now
          ),
      ]);

      // Seed default admin & demo fan if absent
      const existingAdmin = await db
        .prepare("SELECT id FROM users WHERE email = ?")
        .bind("admin@krikbuzz.live")
        .first<{ id: string }>();
      if (!existingAdmin) {
        const adminPass = env.ADMIN_SEED_PASSWORD || "KrikbuzzAdmin#2026";
        const adminHash = await hashPassword(adminPass);
        await db
          .prepare(
            "INSERT OR IGNORE INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)"
          )
          .bind("usr_admin_seed", "admin@krikbuzz.live", "Match Admin", adminHash, now)
          .run();
      }

      const existingFan = await db
        .prepare("SELECT id FROM users WHERE email = ?")
        .bind("fan@krikbuzz.live")
        .first<{ id: string }>();
      if (!existingFan) {
        const fanHash = await hashPassword("FanPass#2026");
        await db
          .prepare(
            "INSERT OR IGNORE INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'fan', ?)"
          )
          .bind("usr_fan_seed", "fan@krikbuzz.live", "Virat Fan #18", fanHash, now)
          .run();
      }

      // Resolve persistent JWT secret across isolates
      if (env.JWT_SECRET && env.JWT_SECRET.trim().length >= 16) {
        schemaVerified = true;
        cachedJwtSecret = env.JWT_SECRET.trim();
        return cachedJwtSecret;
      }

      const row = await db
        .prepare("SELECT value FROM app_config WHERE key = 'jwt_secret'")
        .first<{ value: string }>();
      if (row?.value) {
        schemaVerified = true;
        cachedJwtSecret = row.value;
        return cachedJwtSecret;
      }

      const generated = randomSecretHex(32);
      await db
        .prepare("INSERT OR IGNORE INTO app_config (key, value) VALUES ('jwt_secret', ?)")
        .bind(generated)
        .run();
      const confirmed = await db
        .prepare("SELECT value FROM app_config WHERE key = 'jwt_secret'")
        .first<{ value: string }>();
      schemaVerified = true;
      cachedJwtSecret = confirmed?.value ?? generated;
      return cachedJwtSecret;
}

export interface DbUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

export function toPublicUser(row: DbUserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.created_at,
  };
}

export async function findUserByEmail(db: D1Database, email: string): Promise<DbUserRow | null> {
  return db
    .prepare("SELECT id, email, name, password_hash, role, created_at FROM users WHERE email = ?")
    .bind(email.trim().toLowerCase())
    .first<DbUserRow>();
}

export async function createUser(
  db: D1Database,
  input: { email: string; name: string; passwordHash: string }
): Promise<PublicUser> {
  const id = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const createdAt = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'fan', ?)"
    )
    .bind(id, email, name, input.passwordHash, createdAt)
    .run();
  return { id, email, name, role: "fan", createdAt };
}

export interface DbMatchRow {
  id: string;
  title: string;
  series: string;
  format: string;
  overs_limit: number;
  team_a: string;
  team_b: string;
  team_a_short: string;
  team_b_short: string;
  venue: string;
  status: "live" | "upcoming" | "completed";
  is_always_live: number;
  created_at: string;
}

export function mapMatchRow(row: DbMatchRow): MatchInfo {
  return {
    id: row.id,
    title: row.title,
    series: row.series,
    format: row.format,
    oversLimit: row.overs_limit,
    teamA: row.team_a,
    teamB: row.team_b,
    teamAShort: row.team_a_short,
    teamBShort: row.team_b_short,
    venue: row.venue,
    status: row.status,
    isAlwaysLive: row.is_always_live === 1,
  };
}

export async function listMatches(db: D1Database): Promise<MatchInfo[]> {
  const res = await db
    .prepare(
      "SELECT id, title, series, format, overs_limit, team_a, team_b, team_a_short, team_b_short, venue, status, is_always_live, created_at FROM matches ORDER BY is_always_live DESC, created_at ASC"
    )
    .all<DbMatchRow>();
  return (res.results ?? []).map(mapMatchRow);
}

export async function getMatchById(db: D1Database, matchId: string): Promise<MatchInfo | null> {
  const row = await db
    .prepare(
      "SELECT id, title, series, format, overs_limit, team_a, team_b, team_a_short, team_b_short, venue, status, is_always_live, created_at FROM matches WHERE id = ?"
    )
    .bind(matchId)
    .first<DbMatchRow>();
  return row ? mapMatchRow(row) : null;
}

export interface PushSubscriptionRow {
  id: string;
  userId: string | null;
  matchId: string;
  endpoint: string;
  p256dh: string | null;
  auth: string | null;
  createdAt: string;
}

export async function savePushSubscription(
  db: D1Database,
  input: {
    userId?: string | null;
    matchId: string;
    endpoint: string;
    p256dh?: string | null;
    auth?: string | null;
  }
): Promise<void> {
  const id = `sub_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO push_subscriptions (id, user_id, match_id, endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         match_id = excluded.match_id,
         user_id = COALESCE(excluded.user_id, push_subscriptions.user_id),
         p256dh = excluded.p256dh,
         auth = excluded.auth`
    )
    .bind(
      id,
      input.userId ?? null,
      input.matchId,
      input.endpoint,
      input.p256dh ?? null,
      input.auth ?? null,
      now
    )
    .run();
}

export async function deletePushSubscription(db: D1Database, endpoint: string): Promise<void> {
  await db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(endpoint).run();
}

export async function listPushSubscriptionsForMatch(
  db: D1Database,
  matchId: string
): Promise<PushSubscriptionRow[]> {
  const { results } = await db
    .prepare(
      `SELECT id, user_id, match_id, endpoint, p256dh, auth, created_at
       FROM push_subscriptions
       WHERE match_id = ? AND p256dh IS NOT NULL AND auth IS NOT NULL AND endpoint LIKE 'https://%'`
    )
    .bind(matchId)
    .all<{
      id: string;
      user_id: string | null;
      match_id: string;
      endpoint: string;
      p256dh: string | null;
      auth: string | null;
      created_at: string;
    }>();
  return (results ?? []).map((r) => ({
    id: r.id,
    userId: r.user_id,
    matchId: r.match_id,
    endpoint: r.endpoint,
    p256dh: r.p256dh,
    auth: r.auth,
    createdAt: r.created_at,
  }));
}
