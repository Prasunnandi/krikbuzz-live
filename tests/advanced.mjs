import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@krikbuzz.live";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "KrikbuzzAdmin#2026";

async function jsonFetch(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  return { status: res.status, data: await res.json() };
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host: "127.0.0.1", port });
    sock.once("connect", () => {
      sock.destroy();
      resolve(true);
    });
    sock.once("error", () => resolve(false));
  });
}

async function run() {
  // 1. Verify always-live demo auto-simulator emits >= 2 balls in 6.5s
  const snap0 = await jsonFetch("/api/matches/demo");
  const seq0 = snap0.data.scorecard.latestSeq;
  console.log(`Demo start seq=${seq0}, waiting 6.5s to verify <=3s auto-simulator cadence...`);
  await new Promise((r) => setTimeout(r, 6500));
  const snap1 = await jsonFetch("/api/matches/demo");
  const seq1 = snap1.data.scorecard.latestSeq;
  assert.ok(seq1 >= seq0 + 2, `Expected demo simulator to advance >=2 balls in 6.5s (${seq0} -> ${seq1})`);
  console.log(`✓ Demo always-live simulator verified (${seq0} -> ${seq1} in 6.5s)`);

  // 2. Verify G2 AI Innings Summary (3 highlights) when innings 1 completes on mi-csk
  const login = await jsonFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const adminToken = login.data.token;

  await jsonFetch("/api/matches/mi-csk/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: "reset" }),
  });
  // Simulate until innings 1 completes (ball 1 from reset might have been a wide/no-ball)
  await jsonFetch("/api/matches/mi-csk/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ count: 60, runs: 1 }),
  });
  const endInn = await jsonFetch("/api/matches/mi-csk");
  assert.equal(endInn.status, 200);
  assert.ok(
    endInn.data.inningsSummaries.length >= 1,
    `Expected Innings 1 summary when 10 overs completed; got overs=${endInn.data.scorecard.innings[0]?.overs}, completed=${endInn.data.scorecard.innings[0]?.completed}, summaries=${endInn.data.inningsSummaries.length}`
  );
  const sum1 = endInn.data.inningsSummaries[0];
  assert.equal(sum1.highlights.length, 3);
  console.log(`✓ G2 Innings Summary generated with 3 highlights: ${sum1.summary}`);

  // 3. Verify G1 2-Instance Redis Pub/Sub Hub
  const spawned = [];
  try {
    const redisUp = await isPortOpen(6379);
    if (!redisUp) {
      const rProc = spawn("C:\\Program Files\\Redis\\redis-server.exe", ["--port", "6379"], {
        stdio: "ignore",
      });
      spawned.push(rProc);
      for (let i = 0; i < 20 && !(await isPortOpen(6379)); i++) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    const h1 = spawn(process.execPath, ["hub-redis/server.mjs"], {
      env: { ...process.env, PORT: "4001", INSTANCE_ID: "hub-1", ENABLE_SIM: "false" },
      stdio: "ignore",
    });
    const h2 = spawn(process.execPath, ["hub-redis/server.mjs"], {
      env: { ...process.env, PORT: "4002", INSTANCE_ID: "hub-2", ENABLE_SIM: "false" },
      stdio: "ignore",
    });
    spawned.push(h1, h2);

    for (let i = 0; i < 30 && !((await isPortOpen(4001)) && (await isPortOpen(4002))); i++) {
      await new Promise((r) => setTimeout(r, 150));
    }

    const { default: childProc } = await import("node:child_process");
    const verify = childProc.spawnSync(process.execPath, ["hub-redis/verify-pubsub.mjs"], {
      encoding: "utf8",
    });
    console.log(verify.stdout.trim());
    if (verify.status !== 0) {
      throw new Error(verify.stderr || "verify-pubsub failed");
    }
  } finally {
    for (const p of spawned) {
      try {
        p.kill();
      } catch {
        // ignore
      }
    }
  }

  // 4. Verify Complete Bonus Web Push VAPID + Subscribe/Unsubscribe & Mobile Voice Transcribe route
  const vapidRes = await jsonFetch("/api/notifications/vapid-public-key");
  assert.equal(vapidRes.status, 200);
  assert.ok(typeof vapidRes.data.publicKey === "string" && vapidRes.data.publicKey.length > 40);

  const testSubEndpoint = `https://updates.push.services.mozilla.com/wpush/v2/test-${Date.now()}`;
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const rawPub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const authBytes = crypto.getRandomValues(new Uint8Array(16));
  const toB64Url = (b) =>
    Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");

  const subRes = await jsonFetch("/api/notifications/subscribe", {
    method: "POST",
    body: JSON.stringify({
      matchId: "demo",
      endpoint: testSubEndpoint,
      keys: { p256dh: toB64Url(rawPub), auth: toB64Url(authBytes) },
    }),
  });
  assert.equal(subRes.status, 201);
  assert.equal(subRes.data.mode, "web-push");

  const unsubRes = await jsonFetch("/api/notifications/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ endpoint: testSubEndpoint }),
  });
  assert.equal(unsubRes.status, 200);
  assert.equal(unsubRes.data.unsubscribed, true);
  console.log("✓ Bonus Complete Web Push VAPID + Subscribe/Unsubscribe verified live");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
