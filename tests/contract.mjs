import assert from "node:assert/strict";
import { WebSocket } from "ws";

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const WS_BASE = BASE_URL.replace(/^http/, "ws");
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@krikbuzz.live";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "KrikbuzzAdmin#2026";

async function jsonFetch(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}

function connectWs(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}${path}`);
    const messages = [];
    ws.on("message", (raw) => {
      try {
        messages.push(JSON.parse(raw.toString()));
      } catch {
        // ignore
      }
    });
    ws.once("open", () => resolve({ ws, messages }));
    ws.once("error", reject);
  });
}

async function waitFor(predicate, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

async function run() {
  console.log(`Running contract tests against ${BASE_URL}...`);

  // 1. Health
  const health = await jsonFetch("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.status, "ok");
  console.log("✓ GET /api/health -> { status: 'ok' }");

  // 2. Auth signup + login + role enforcement
  const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const fanEmail = `fan_${unique}@example.com`;
  const signup = await jsonFetch("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({
      email: fanEmail,
      password: "Password123!",
      name: "Contract Fan",
      role: "admin", // Attempt privilege escalation -> must stay 'fan'
    }),
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, "fan");

  const badLogin = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: fanEmail, password: "wrong" }),
  });
  assert.equal(badLogin.status, 401);

  const login = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: fanEmail, password: "Password123!" }),
  });
  assert.equal(login.status, 200);
  assert.ok(login.data.token);
  const fanToken = login.data.token;

  const adminLogin = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, "admin");
  const adminToken = adminLogin.data.token;
  console.log("✓ M1 Auth signup, login, and server-side role enforcement");

  // 3. Admin-only simulate check
  const simUnauth = await jsonFetch("/api/matches/demo/simulate", { method: "POST", body: "{}" });
  assert.equal(simUnauth.status, 401);
  const simFan = await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: "{}",
  });
  assert.equal(simFan.status, 403);
  console.log("✓ Admin-only /simulate enforcement (401 unauth, 403 fan)");

  // 4. Matches & sequenced balls + since replay
  const matchesRes = await jsonFetch("/api/matches");
  assert.equal(matchesRes.status, 200);
  assert.ok(matchesRes.data.matches.some((m) => m.id === "demo"));

  const beforeSnap = await jsonFetch("/api/matches/demo");
  assert.equal(beforeSnap.status, 200);
  const startSeq = beforeSnap.data.scorecard.latestSeq;

  const sim1 = await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ runs: 4 }),
  });
  assert.equal(sim1.status, 200);

  const ballsAfter = await jsonFetch(`/api/matches/demo/balls?since=${startSeq}`);
  assert.equal(ballsAfter.status, 200);
  assert.ok(ballsAfter.data.balls.length >= 1);
  assert.ok(ballsAfter.data.balls.every((b) => b.seq > startSeq));
  console.log("✓ M2 Sequenced balls & ?since=<seq> API");

  // 5. WebSocket /ws?matchId=demo&since=<seq> replay + live fan-out
  const wsConn = await connectWs(`/ws?matchId=demo&since=${startSeq}`);
  await waitFor(() => wsConn.messages.some((m) => m.type === "sync_complete"), 4000);
  const replayedBalls = wsConn.messages.filter((m) => m.type === "ball");
  assert.ok(replayedBalls.length >= 1);
  for (let i = 1; i < replayedBalls.length; i++) {
    assert.ok(replayedBalls[i].seq > replayedBalls[i - 1].seq);
  }
  const latestReplayedSeq = replayedBalls[replayedBalls.length - 1].seq;

  const simLive = await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ runs: 6 }),
  });
  assert.equal(simLive.status, 200);
  const gotLive = await waitFor(
    () => wsConn.messages.some((m) => m.type === "ball" && m.seq > latestReplayedSeq),
    3000
  );
  assert.ok(gotLive, "Expected live ball over WebSocket after replay");
  wsConn.ws.close();
  console.log("✓ M3 WebSocket replay before live delivery with increasing seq");

  // 6. Predictions locking, no double prediction, scoring & leaderboard on mi-csk
  const resetRes = await jsonFetch("/api/matches/mi-csk/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: "reset" }),
  });
  const firstBallWasLegal = Boolean(resetRes.data.balls?.[0]?.isLegal);
  const remainingInOver1 = firstBallWasLegal ? 5 : 6;

  // Reset emits ball 1 of Over 1 -> Over 1 is locked, Over 2 is open
  const lockPred = await jsonFetch("/api/matches/mi-csk/predictions", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 1, bucket: "6-10" }),
  });
  assert.equal(lockPred.status, 409);

  const openPred = await jsonFetch("/api/matches/mi-csk/predictions", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 2, bucket: "6-10" }),
  });
  assert.equal(openPred.status, 201);

  const dupPred = await jsonFetch("/api/matches/mi-csk/predictions", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 2, bucket: "0-5" }),
  });
  assert.equal(dupPred.status, 409);

  // Complete Over 1 (accounting for whether ball 1 was a legal delivery or extra) + Over 2 (6 balls of 1 run = 6 runs -> exact '6-10' => +10 pts!)
  for (let i = 0; i < remainingInOver1; i++) {
    await jsonFetch("/api/matches/mi-csk/simulate", {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runs: 1 }),
    });
  }
  for (let i = 0; i < 6; i++) {
    await jsonFetch("/api/matches/mi-csk/simulate", {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runs: 1 }),
    });
  }

  const lbRes = await jsonFetch("/api/matches/mi-csk/leaderboard");
  assert.equal(lbRes.status, 200);
  const fanRow = lbRes.data.leaderboard.find((e) => e.userId === signup.data.user.id);
  assert.ok(fanRow && fanRow.points === 10, `Expected 10 pts on leaderboard, got ${JSON.stringify(fanRow)}`);
  console.log("✓ M4 Over prediction lock, no duplicate, exact 10pt scoring & leaderboard");

  // 7. Fan chat: AI moderation (422) + rate limit (5 per 10s -> 429)
  const abusiveChat = await jsonFetch("/api/matches/demo/chat", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: "You are an asshole" }),
  });
  assert.equal(abusiveChat.status, 422);

  for (let i = 1; i <= 5; i++) {
    const okChat = await jsonFetch("/api/matches/demo/chat", {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: `Go team! Cheer #${i}` }),
    });
    assert.equal(okChat.status, 201);
  }
  const rateLimitedChat = await jsonFetch("/api/matches/demo/chat", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: "6th message within 10s" }),
  });
  assert.equal(rateLimitedChat.status, 429);
  console.log("✓ M5 Fan chat AI moderation (422) & rate limit 5/10s (429)");

  // 8. Ask the Match grounded answer & honest refusal
  const askScorer = await jsonFetch("/api/matches/demo/ask", {
    method: "POST",
    body: JSON.stringify({ question: "Who is the top scorer?" }),
  });
  assert.equal(askScorer.status, 200);
  assert.ok(typeof askScorer.data.answer === "string" && askScorer.data.answer.length > 10);

  const askSpeed = await jsonFetch("/api/matches/demo/ask", {
    method: "POST",
    body: JSON.stringify({ question: "What was the bowling speed in km/h?" }),
  });
  assert.equal(askSpeed.status, 200);
  assert.match(askSpeed.data.answer.toLowerCase(), /cannot|not recorded|not tracked|missing/);
  console.log("✓ M6 Grounded Ask the Match + honest refusal of missing telemetry");

  console.log("\nALL CONTRACT TESTS PASSED!");
}

run().catch((err) => {
  console.error("Contract test failed:", err);
  process.exit(1);
});
