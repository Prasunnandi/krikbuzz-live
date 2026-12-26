import http from "node:http";
import { WebSocketServer } from "ws";
import Redis from "ioredis";

/**
 * G1 Reference Implementation: Multi-Instance WebSocket Hub with Redis Pub/Sub
 *
 * Run two instances behind a load balancer:
 *   PORT=4001 INSTANCE_ID=hub-1 ROLE=publisher node hub-redis/server.mjs
 *   PORT=4002 INSTANCE_ID=hub-2 ROLE=subscriber node hub-redis/server.mjs
 */

const PORT = Number.parseInt(process.env.PORT ?? "4001", 10);
const INSTANCE_ID = process.env.INSTANCE_ID ?? `hub-${PORT}`;
const REDIS_URL = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
const ENABLE_SIM = process.env.ENABLE_SIM === "true";

const pub = new Redis(REDIS_URL, { lazyConnect: true });
const sub = new Redis(REDIS_URL, { lazyConnect: true });
const kv = new Redis(REDIS_URL, { lazyConnect: true });

// Key in Redis storing ordered JSON ball history list for replay (`LRANGE`)
const historyKey = (matchId) => `krikbuzz:${matchId}:balls`;
const channelKey = (matchId) => `krikbuzz:${matchId}:channel`;

const clientsByMatch = new Map(); // matchId -> Set<{ ws, lastSentSeq }>

function trackClient(matchId, entry) {
  let set = clientsByMatch.get(matchId);
  if (!set) {
    set = new Set();
    clientsByMatch.set(matchId, set);
  }
  set.add(entry);
}

function untrackClient(matchId, entry) {
  const set = clientsByMatch.get(matchId);
  if (set) {
    set.delete(entry);
    if (set.size === 0) clientsByMatch.delete(matchId);
  }
}

async function publishBall(matchId, ball) {
  const serialized = JSON.stringify(ball);
  await kv.rpush(historyKey(matchId), serialized);
  await kv.ltrim(historyKey(matchId), -1000, -1);
  await pub.publish(channelKey(matchId), serialized);
}

async function start() {
  await Promise.all([pub.connect(), sub.connect(), kv.connect()]);
  await sub.psubscribe("krikbuzz:*:channel");

  sub.on("pmessage", (_pattern, channel, message) => {
    const matchId = channel.split(":")[1];
    const set = clientsByMatch.get(matchId);
    if (!set || set.size === 0) return;

    const parsed = JSON.parse(message);
    for (const entry of set) {
      if (entry.ws.readyState !== 1) continue;
      if (parsed.type === "ball" && parsed.seq <= entry.lastSentSeq) continue;
      entry.ws.send(message);
      if (parsed.type === "ball") {
        entry.lastSentSeq = parsed.seq;
      }
    }
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://localhost:${PORT}`);
    if (url.pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", instance: INSTANCE_ID, pubsub: "redis" }));
      return;
    }

    const ballsMatch = /^\/api\/matches\/([^/]+)\/balls$/.exec(url.pathname);
    if (ballsMatch && req.method === "GET") {
      const matchId = ballsMatch[1];
      const since = Number.parseInt(url.searchParams.get("since") ?? "0", 10) || 0;
      const rawList = await kv.lrange(historyKey(matchId), 0, -1);
      const balls = rawList.map((s) => JSON.parse(s)).filter((b) => b.seq > since);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ balls, servedBy: INSTANCE_ID }));
      return;
    }

    const simMatch = /^\/api\/matches\/([^/]+)\/publish$/.exec(url.pathname);
    if (simMatch && req.method === "POST") {
      const matchId = simMatch[1];
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = JSON.parse(Buffer.concat(chunks).toString() || "{}");
      const seq = await kv.incr(`krikbuzz:${matchId}:seq`);
      const ball = {
        type: "ball",
        seq,
        matchId,
        runs: body.runs ?? 1,
        originInstance: INSTANCE_ID,
        createdAt: new Date().toISOString(),
      };
      await publishBall(matchId, ball);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ball, publishedBy: INSTANCE_ID }));
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", `http://localhost:${PORT}`);
    if (url.pathname !== "/ws") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, async (ws) => {
      const matchId = url.searchParams.get("matchId") || "demo";
      const since = Number.parseInt(url.searchParams.get("since") ?? "0", 10) || 0;

      // Replay missed balls from Redis before delivering live Pub/Sub messages
      const rawList = await kv.lrange(historyKey(matchId), 0, -1);
      const missed = rawList.map((s) => JSON.parse(s)).filter((b) => b.seq > since);
      let maxSent = since;
      for (const b of missed) {
        ws.send(JSON.stringify(b));
        if (b.seq > maxSent) maxSent = b.seq;
      }

      const entry = { ws, lastSentSeq: maxSent };
      trackClient(matchId, entry);
      ws.send(JSON.stringify({ type: "sync_complete", instance: INSTANCE_ID, replayed: missed.length }));

      ws.on("close", () => untrackClient(matchId, entry));
      ws.on("error", () => untrackClient(matchId, entry));
    });
  });

  if (ENABLE_SIM) {
    setInterval(async () => {
      const seq = await kv.incr("krikbuzz:demo:seq");
      await publishBall("demo", {
        type: "ball",
        seq,
        matchId: "demo",
        runs: Math.floor(Math.random() * 7),
        originInstance: INSTANCE_ID,
        createdAt: new Date().toISOString(),
      });
    }, 2800);
  }

  server.listen(PORT, () => {
    console.log(`[${INSTANCE_ID}] listening on :${PORT} (Redis Pub/Sub: ${REDIS_URL})`);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
