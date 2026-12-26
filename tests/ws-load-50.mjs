import assert from "node:assert/strict";
import { WebSocket } from "ws";

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const WS_BASE = BASE_URL.replace(/^http/, "ws");
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@krikbuzz.live";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "KrikbuzzAdmin#2026";
const CLIENT_COUNT = Number.parseInt(process.env.WS_CLIENTS || "50", 10);

async function jsonFetch(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  return { status: res.status, data: await res.json() };
}

function openClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const balls = [];
    const seenAt = new Map();
    let syncDone = false;

    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "ball") {
        balls.push(msg);
        seenAt.set(msg.seq, Date.now());
      } else if (msg.type === "sync_complete") {
        syncDone = true;
      }
    });
    ws.once("open", () =>
      resolve({
        ws,
        balls,
        seenAt,
        isSyncDone: () => syncDone,
      })
    );
    ws.once("error", reject);
  });
}

async function waitFor(fn, timeoutMs = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return false;
}

async function run() {
  console.log(`Running ${CLIENT_COUNT}-client WebSocket fan-out & reconnect replay test against ${BASE_URL}...`);

  const adminRes = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert.equal(adminRes.status, 200);
  const adminToken = adminRes.data.token;

  const snap = await jsonFetch("/api/matches/demo");
  const startSeq = snap.data.scorecard.latestSeq;

  // Connect 50 concurrent WebSocket clients
  const clients = await Promise.all(
    Array.from({ length: CLIENT_COUNT }, () =>
      openClient(`${WS_BASE}/ws?matchId=demo&since=${startSeq}`)
    )
  );
  await waitFor(() => clients.every((c) => c.isSyncDone()), 5000);
  console.log(`✓ Connected ${clients.length} concurrent WebSocket clients`);

  // Pause demo auto-loop briefly during exact fan-out latency measurement
  await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: "pause" }),
  });

  const simStart = Date.now();
  const simRes = await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ runs: 4 }),
  });
  assert.equal(simRes.status, 200);
  const targetSeq = simRes.data.ball.seq;

  const allReceived = await waitFor(
    () => clients.every((c) => c.seenAt.has(targetSeq)),
    2000
  );
  assert.ok(allReceived, "All 50 clients must receive simulated ball within 2s");

  const latencies = clients.map((c) => c.seenAt.get(targetSeq) - simStart);
  const maxLatency = Math.max(...latencies);
  const avgLatency = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
  console.log(`✓ All ${CLIENT_COUNT} clients received seq #${targetSeq}: avg=${avgLatency}ms, max=${maxLatency}ms`);
  assert.ok(maxLatency < 1000, `Expected max fan-out latency < 1000ms, got ${maxLatency}ms`);

  // Reconnect replay test on 10 clients
  const dropCount = 10;
  for (let i = 0; i < dropCount; i++) {
    clients[i].ws.close();
  }

  // Emit 3 missed balls while those 10 clients are offline
  const missedSeqs = [];
  for (let k = 0; k < 3; k++) {
    const r = await jsonFetch("/api/matches/demo/simulate", {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runs: k + 1 }),
    });
    missedSeqs.push(r.data.ball.seq);
  }

  // Reconnect those 10 clients with since=targetSeq
  const reconnected = await Promise.all(
    Array.from({ length: dropCount }, () =>
      openClient(`${WS_BASE}/ws?matchId=demo&since=${targetSeq}`)
    )
  );
  const replayDone = await waitFor(
    () => reconnected.every((c) => c.isSyncDone() && missedSeqs.every((s) => c.seenAt.has(s))),
    4000
  );
  assert.ok(replayDone, "All reconnected clients must replay every missed ball");

  // Emit 1 more live ball and ensure strict ordering (missed balls BEFORE live ball)
  const liveRes = await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ runs: 6 }),
  });
  const liveSeq = liveRes.data.ball.seq;
  await waitFor(() => reconnected.every((c) => c.seenAt.has(liveSeq)), 2000);

  for (const c of reconnected) {
    const seqs = c.balls.map((b) => b.seq);
    assert.deepEqual(seqs, [...missedSeqs, liveSeq]);
  }
  console.log(`✓ Reconnect replay verified for ${dropCount} clients: [${missedSeqs.join(", ")}] followed by live #${liveSeq}`);

  // Resume demo auto-loop and close all sockets
  await jsonFetch("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: "resume" }),
  });

  for (const c of [...clients, ...reconnected]) {
    try {
      c.ws.close();
    } catch {
      // ignore
    }
  }
  console.log("\n50-CLIENT LOAD & RECONNECT REPLAY TEST PASSED!");
}

run().catch((err) => {
  console.error("Load test failed:", err);
  process.exit(1);
});
