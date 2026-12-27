import { Hono } from "hono";
import { cors } from "hono/cors";
import type { MatchInfo, PublicUser } from "../shared/types.ts";
import {
  adminOnlyMiddleware,
  authMiddleware,
  extractBearerToken,
  hashPassword,
  signJwt,
  verifyJwt,
  verifyPassword,
  type AppVariables,
} from "./auth.ts";
import {
  createUser,
  deletePushSubscription,
  ensureDatabase,
  findUserByEmail,
  getMatchById,
  listMatches,
  savePushSubscription,
  toPublicUser,
} from "./db.ts";
import { transcribeAudioQuestion } from "./ai.ts";
import type { Env } from "./env.ts";
import { MatchHub } from "./match-hub.ts";
import { RelayHub } from "./relay-hub.ts";
import {
  base64UrlDecode,
  getOrCreateVapidKeys,
  sendWebPushNotification,
} from "./webpush.ts";

export { MatchHub, RelayHub };

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.use(
  "/api/*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  })
);

// Initialize D1 schema & JWT signing secret for API and WS routes
app.use("/api/*", async (c, next) => {
  const jwtSecret = await ensureDatabase(c.env);
  c.set("jwtSecret", jwtSecret);
  await next();
});

const lastConfiguredAt = new Map<string, number>();
const matchMetaCache = new Map<string, { match: MatchInfo; expiresAt: number }>();
let matchesSummaryCache: { matches: MatchInfo[]; expiresAt: number } | null = null;

async function getMatchCached(db: D1Database, matchId: string): Promise<MatchInfo | null> {
  const now = Date.now();
  const cached = matchMetaCache.get(matchId);
  if (cached && cached.expiresAt > now) {
    return cached.match;
  }
  const match = await getMatchById(db, matchId);
  if (match) {
    matchMetaCache.set(matchId, { match, expiresAt: now + 15_000 });
  }
  return match;
}

async function getHubStub(env: Env, match: MatchInfo, forceAlwaysLiveSync = false) {
  const stub = env.MATCH_HUB.getByName(match.id);
  const now = Date.now();
  const prev = lastConfiguredAt.get(match.id) ?? 0;
  const shouldConfigure =
    !prev || (match.isAlwaysLive && (forceAlwaysLiveSync || now - prev > 30_000));
  if (shouldConfigure) {
    const intervalMs = Number.parseInt(env.DEMO_BALL_INTERVAL_MS ?? "2800", 10) || 2800;
    await stub.configureAndEnsureLoop({
      matchId: match.id,
      oversLimit: match.oversLimit,
      isAlwaysLive: match.isAlwaysLive,
      teamA: match.teamA,
      teamB: match.teamB,
      teamAShort: match.teamAShort,
      teamBShort: match.teamBShort,
      intervalMs,
    });
    lastConfiguredAt.set(match.id, Date.now());
  }
  return stub;
}

// 1. Health Check
app.get("/api/health", (c) => {
  return c.json({ status: "ok" });
});

// 2. Auth Routes (Signup & Login + Me)
app.post("/api/auth/signup", async (c) => {
  let body: { email?: unknown; password?: unknown; name?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return c.json({ error: "Valid email is required" }, 400);
  }
  if (password.length < 6) {
    return c.json({ error: "Password must be at least 6 characters" }, 400);
  }
  if (!name || name.length > 60) {
    return c.json({ error: "Name is required (1-60 characters)" }, 400);
  }

  const existing = await findUserByEmail(c.env.DB, email);
  if (existing) {
    return c.json({ error: "Email already registered" }, 409);
  }

  const passwordHash = await hashPassword(password);
  const user = await createUser(c.env.DB, { email, name, passwordHash });
  const token = await signJwt(user, c.get("jwtSecret"));
  return c.json({ token, user }, 201);
});

app.post("/api/auth/login", async (c) => {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) {
    return c.json({ error: "Email and password are required" }, 400);
  }

  const row = await findUserByEmail(c.env.DB, email);
  if (!row) {
    return c.json({ error: "Invalid email or password" }, 401);
  }

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    return c.json({ error: "Invalid email or password" }, 401);
  }

  const user = toPublicUser(row);
  const token = await signJwt(user, c.get("jwtSecret"));
  return c.json({ token, user }, 200);
});

app.get("/api/auth/me", authMiddleware, (c) => {
  return c.json({ user: c.get("user") });
});

// 3. Matches & Live Feed Routes
app.get("/api/matches", async (c) => {
  const now = Date.now();
  if (matchesSummaryCache && matchesSummaryCache.expiresAt > now) {
    return c.json({ matches: matchesSummaryCache.matches });
  }
  const matches = await listMatches(c.env.DB);
  const settled = await Promise.allSettled(
    matches.map(async (m) => {
      const stub = await getHubStub(c.env, m);
      const snapshot = await stub.getStateSnapshot();
      const sc = snapshot.scorecard;
      const inn1 = sc.innings[0];
      const inn2 = sc.innings[1];
      return {
        ...m,
        teamA: sc.teamA,
        teamB: sc.teamB,
        teamAShort: sc.teamAShort,
        teamBShort: sc.teamBShort,
        currentCycle: sc.matchCycle,
        currentInnings: sc.currentInnings,
        currentOver: sc.currentOver,
        nextPredictableOver: sc.nextPredictableOver,
        overStarted: sc.overStarted,
        latestSeq: sc.latestSeq,
        scoreSummary: {
          innings1: inn1
            ? {
                team: inn1.battingTeam,
                runs: inn1.runs,
                wickets: inn1.wickets,
                overs: inn1.overs,
                runRate: inn1.runRate,
              }
            : undefined,
          innings2: inn2
            ? {
                team: inn2.battingTeam,
                runs: inn2.runs,
                wickets: inn2.wickets,
                overs: inn2.overs,
                runRate: inn2.runRate,
              }
            : undefined,
          target: sc.target,
          requiredRuns: sc.requiredRuns,
          requiredRunRate: sc.requiredRunRate,
          resultText: sc.resultText,
        },
      } satisfies MatchInfo;
    })
  );
  const enriched = settled.map((res, idx) =>
    res.status === "fulfilled" ? res.value : matches[idx]
  );
  if (settled.every((res) => res.status === "fulfilled")) {
    matchesSummaryCache = { matches: enriched, expiresAt: now + 3_000 };
  }
  return c.json({ matches: enriched });
});

app.get("/api/matches/:id", async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  const stub = await getHubStub(c.env, match);
  const snapshot = await stub.getStateSnapshot();
  return c.json({
    match: {
      ...match,
      teamA: snapshot.scorecard.teamA,
      teamB: snapshot.scorecard.teamB,
      teamAShort: snapshot.scorecard.teamAShort,
      teamBShort: snapshot.scorecard.teamBShort,
    },
    ...snapshot,
  });
});

app.get("/api/matches/:id/balls", async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  const rawSince = Number.parseInt(c.req.query("since") ?? "0", 10);
  const since = Number.isFinite(rawSince) && rawSince > 0 ? rawSince : 0;
  const stub = await getHubStub(c.env, match);
  const data = await stub.getBallsSince(since);
  return c.json(data);
});

// 4. Predictions & Leaderboard
app.get("/api/matches/:id/predictions", authMiddleware, async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  const user = c.get("user") as PublicUser;
  const stub = await getHubStub(c.env, match);
  const res = await stub.getUserPredictions(user.id);
  return c.json(res);
});

app.post("/api/matches/:id/predictions", authMiddleware, async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  let body: { innings?: unknown; over?: unknown; bucket?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }
  const user = c.get("user") as PublicUser;
  const stub = await getHubStub(c.env, match);
  const res = (await stub.submitPrediction(user, {
    innings: body.innings,
    over: body.over,
    bucket: body.bucket,
  })) as { status: number; body: Record<string, unknown> };
  return c.json(res.body, res.status as 200);
});

app.get("/api/matches/:id/leaderboard", async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  const stub = await getHubStub(c.env, match);
  const res = await stub.getLeaderboard();
  return c.json(res);
});

// 5. Fan Chat
app.get("/api/matches/:id/chat", async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  const stub = await getHubStub(c.env, match);
  const res = await stub.getChatHistory();
  return c.json(res);
});

app.post("/api/matches/:id/chat", authMiddleware, async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  let body: { text?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }
  const user = c.get("user") as PublicUser;
  const stub = await getHubStub(c.env, match);
  const res = (await stub.postChat(user, String(body.text ?? ""))) as {
    status: number;
    body: Record<string, unknown>;
  };
  return c.json(res.body, res.status as 200);
});

// 6. Ask the Match (Grounded AI Q&A)
app.post("/api/matches/:id/ask", async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  let body: { question?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }
  const stub = await getHubStub(c.env, match);
  const res = (await stub.askMatch(String(body.question ?? ""))) as {
    status: number;
    body: Record<string, unknown>;
  };
  return c.json(res.body, res.status as 200);
});

// 6b. Live System & AI Guardrail Inspector Diagnostics
app.get("/api/matches/:id/system", async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  const stub = await getHubStub(c.env, match);
  const diag = (await stub.getSystemDiagnostics()) as Record<string, unknown>;
  return c.json({
    ...diag,
    aiPipeline: {
      commentaryModel: "@cf/meta/llama-4-scout-17b-16e-instruct",
      moderationModel: "@cf/ibm-granite/granite-4.0-h-micro",
      workersAiBound: Boolean(c.env.AI),
      geminiInteractionsConfigured: Boolean(c.env.GEMINI_API_KEY),
      groqConfigured: Boolean(c.env.GROQ_API_KEY),
      groundingMode: "verified-fact-sheet + numeric-audit + untracked-telemetry-refusal",
    },
  });
});

// 6c. Mobile/Desktop Audio Transcription for Voice "Ask the match"
app.post("/api/matches/:id/transcribe", async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchCached(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }

  let audioBytes: Uint8Array | null = null;
  const contentType = (c.req.header("content-type") ?? "").toLowerCase();

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await c.req.formData();
      const entry = form.get("audio");
      if (entry && typeof entry !== "string") {
        audioBytes = new Uint8Array(await (entry as File).arrayBuffer());
      }
    } else if (contentType.includes("application/json")) {
      const body = (await c.req.json()) as { audioBase64?: string };
      if (typeof body.audioBase64 === "string" && body.audioBase64.trim()) {
        const cleaned = body.audioBase64.replace(/^data:audio\/[^;]+;base64,/, "").trim();
        const bin = atob(cleaned);
        audioBytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) audioBytes[i] = bin.charCodeAt(i);
      }
    } else {
      audioBytes = new Uint8Array(await c.req.arrayBuffer());
    }
  } catch {
    return c.json({ error: "Invalid audio payload" }, 400);
  }

  if (!audioBytes || audioBytes.length < 64) {
    return c.json({ error: "Recorded audio clip is empty or too short." }, 400);
  }
  if (audioBytes.length > 2.5 * 1024 * 1024) {
    return c.json({ error: "Audio clip exceeds 2.5 MB limit." }, 413);
  }

  const result = await transcribeAudioQuestion(c.env, audioBytes, contentType);
  if (!result || !result.transcript) {
    return c.json(
      { error: "Could not transcribe clear speech from audio. Please try speaking closer to the mic or type your question." },
      422
    );
  }

  return c.json({
    transcript: result.transcript,
    provider: result.provider,
  });
});

// 7. Admin-Only Simulator Endpoint
app.post("/api/matches/:id/simulate", authMiddleware, adminOnlyMiddleware, async (c) => {
  const matchId = c.req.param("id") ?? "";
  const match = await getMatchById(c.env.DB, matchId);
  if (!match) {
    return c.json({ error: "Match not found" }, 404);
  }
  let body: Record<string, unknown> = {};
  try {
    const raw = await c.req.text();
    if (raw.trim()) body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }
  const stub = await getHubStub(c.env, match);
  const res = (await stub.adminSimulate(body)) as {
    status: number;
    body: Record<string, unknown>;
  };
  return c.json(res.body, res.status as 200);
});

// 8. Web Push Notification Endpoints (Bonus: Real Background Wicket Alerts)
app.get("/api/notifications/vapid-public-key", async (c) => {
  const keys = await getOrCreateVapidKeys(c.env);
  return c.json({
    publicKey: keys.publicKey,
    subject: keys.subject,
    webPushSupported: true,
  });
});

app.post("/api/notifications/subscribe", async (c) => {
  let body: { matchId?: string; endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }
  if (!body.endpoint || !body.matchId) {
    return c.json({ error: "matchId and endpoint are required" }, 400);
  }
  const hasWebPushKeys = Boolean(body.keys?.p256dh && body.keys?.auth);
  if (hasWebPushKeys) {
    try {
      const pubBytes = base64UrlDecode(body.keys!.p256dh!);
      const authBytes = base64UrlDecode(body.keys!.auth!);
      if (pubBytes.length !== 65 || pubBytes[0] !== 0x04 || authBytes.length !== 16) {
        return c.json({ error: "Invalid Web Push subscription keys" }, 400);
      }
    } catch {
      return c.json({ error: "Malformed Web Push subscription keys" }, 400);
    }
  }
  const token = extractBearerToken(c.req.raw);
  let userId: string | null = null;
  if (token) {
    const claims = await verifyJwt(token, c.get("jwtSecret"));
    userId = claims?.sub ?? null;
  }
  await savePushSubscription(c.env.DB, {
    userId,
    matchId: body.matchId,
    endpoint: body.endpoint,
    p256dh: body.keys?.p256dh ?? null,
    auth: body.keys?.auth ?? null,
  });
  return c.json({ subscribed: true, mode: hasWebPushKeys ? "web-push" : "local-sw" }, 201);
});

app.post("/api/notifications/unsubscribe", async (c) => {
  let body: { endpoint?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }
  if (!body.endpoint) {
    return c.json({ error: "endpoint is required" }, 400);
  }
  await deletePushSubscription(c.env.DB, body.endpoint);
  return c.json({ unsubscribed: true });
});

app.delete("/api/notifications/subscribe", async (c) => {
  const endpoint = c.req.query("endpoint");
  if (!endpoint) {
    return c.json({ error: "endpoint query parameter is required" }, 400);
  }
  await deletePushSubscription(c.env.DB, endpoint);
  return c.json({ unsubscribed: true });
});

app.post("/api/notifications/test", async (c) => {
  let body: { matchId?: string; endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }
  if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
    return c.json({ error: "Valid PushSubscription (endpoint, keys.p256dh, keys.auth) required" }, 400);
  }
  const vapid = await getOrCreateVapidKeys(c.env);
  const matchId = body.matchId || "demo";
  const result = await sendWebPushNotification(
    { endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth },
    {
      type: "WICKET_ALERT",
      matchId,
      seq: Date.now(),
      tag: `wicket-test-${Date.now()}`,
      title: "Krikbuzz Wicket Push Active!",
      body: "Real background Web Push verified — wicket alerts arrive even when the tab is closed.",
      url: `/?view=live&match=${encodeURIComponent(matchId)}`,
    },
    vapid
  );
  if (result.expired) {
    await deletePushSubscription(c.env.DB, body.endpoint);
  }
  return c.json(result, result.ok ? 200 : 502);
});

// 9. WebSocket Hub Route (/ws?matchId=<id>&since=<seq>&shard=<auto|direct|relay-0..3>)
async function handleWebSocketUpgrade(request: Request, env: Env): Promise<Response> {
  await ensureDatabase(env);
  const url = new URL(request.url);
  const matchId = url.searchParams.get("matchId") || "demo";
  const match = await getMatchCached(env.DB, matchId);
  if (!match) {
    return Response.json({ error: "Match not found" }, { status: 404 });
  }
  const stub = await getHubStub(env, match);
  const shardParam = url.searchParams.get("shard") || "auto";

  if (shardParam === "direct" || !env.RELAY_HUB) {
    return stub.fetch(request);
  }

  // Deterministic/distributed shard routing across 4 RelayHub DO shards
  let shardIdx: number;
  const explicitMatch = /^relay-([0-3])$/.exec(shardParam);
  if (explicitMatch) {
    shardIdx = Number(explicitMatch[1]);
  } else {
    const wsKey = request.headers.get("sec-websocket-key") ?? `${Date.now()}-${Math.random()}`;
    let hash = 0;
    for (let i = 0; i < wsKey.length; i++) {
      hash = (hash * 31 + wsKey.charCodeAt(i)) >>> 0;
    }
    shardIdx = hash % 4;
  }

  const resolvedShard = `relay-${shardIdx}`;
  const fwdUrl = new URL(request.url);
  fwdUrl.searchParams.set("resolvedShard", resolvedShard);
  const fwdReq = new Request(fwdUrl.toString(), request);
  const relayStub = env.RELAY_HUB.getByName(`${match.id}:${resolvedShard}`);
  return relayStub.fetch(fwdReq);
}

app.get("/ws", async (c) => handleWebSocketUpgrade(c.req.raw, c.env));
app.get("/ws/*", async (c) => handleWebSocketUpgrade(c.req.raw, c.env));

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/ws" || url.pathname.startsWith("/ws/")) {
      return app.fetch(request, env, ctx);
    }
    if (env.ASSETS) {
      if (url.pathname.startsWith("/assets/")) {
        const assetRes = await env.ASSETS.fetch(request);
        const ct = (assetRes.headers.get("content-type") ?? "").toLowerCase();
        const isCss = url.pathname.endsWith(".css");
        const isJs = url.pathname.endsWith(".js") || url.pathname.endsWith(".mjs");
        if ((isCss && !ct.includes("text/css")) || (isJs && ct.includes("text/html")) || !assetRes.ok) {
          return new Response("Asset unavailable", {
            status: 404,
            headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
          });
        }
        const headers = new Headers(assetRes.headers);
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers,
        });
      }
      return env.ASSETS.fetch(request);
    }
    return app.fetch(request, env, ctx);
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    await ensureDatabase(env);
    const allMatches = await listMatches(env.DB);
    await Promise.all(
      allMatches.filter((m) => m.isAlwaysLive).map((m) => getHubStub(env, m))
    );
  },
};
