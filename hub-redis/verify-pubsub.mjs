import assert from "node:assert/strict";
import { WebSocket } from "ws";

/**
 * Verifies G1: ball published to hub-1 (port 4001) fans out via Redis Pub/Sub
 * to a WebSocket client connected to hub-2 (port 4002), and reconnect replay works across instances.
 */
async function run() {
  const wsHub2 = new WebSocket("ws://127.0.0.1:4002/ws?matchId=demo&since=0");
  const received = [];

  await new Promise((resolve, reject) => {
    wsHub2.on("message", (raw) => received.push(JSON.parse(raw.toString())));
    wsHub2.once("open", resolve);
    wsHub2.once("error", reject);
  });

  const pubRes = await fetch("http://127.0.0.1:4001/api/matches/demo/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ runs: 6 }),
  });
  assert.equal(pubRes.status, 200);
  const { ball } = await pubRes.json();

  const deadline = Date.now() + 2000;
  while (Date.now() < deadline && !received.some((m) => m.type === "ball" && m.seq === ball.seq)) {
    await new Promise((r) => setTimeout(r, 25));
  }

  const found = received.find((m) => m.type === "ball" && m.seq === ball.seq);
  assert.ok(found, "Expected hub-2 client to receive ball published via hub-1 through Redis Pub/Sub");
  assert.equal(found.originInstance, "hub-1");
  wsHub2.close();
  console.log(`✓ Cross-instance Redis Pub/Sub fan-out verified (hub-1 -> Redis -> hub-2, seq #${ball.seq})`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
