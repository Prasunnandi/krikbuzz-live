# Krikbuzz Live — System Architecture

## 1. High-Level Topology

```text
Mobile / Web Client (React 19 + Tailwind v4 + Motion + WebCrypto Verifier + PWA)
   │
   ├── HTTPS REST (/api/*) ───────────────────────────────┐
   └── WebSocket (/ws?matchId=<id>&since=<seq>&shard=auto)┤
                                                          ▼
                                   Cloudflare Worker Edge Router (Hono)
                                   ├── Static Assets (SPA + sw.js + manifest)
                                   ├── Cloudflare D1 (Users, Matches, Push Subs)
                                   ├── Workers AI / Gemini / Groq / OpenRouter
                                   ├── Durable Object: RelayHub Shards (relay-0..3 per matchId)
                                   │     ├── Hibernating WebSocket Fan-Out Pools (horizontal scale)
                                   │     └── Edge Push Buffer + RPC Replay Sync on Upgrade
                                   └── Durable Object: MatchHub (1 authoritative writer per matchId)
                                         ├── Embedded SQLite + SHA-256 Hash-Chained Delivery Ledger
                                         ├── Durable Object Alarm (2.8s always-live simulator)
                                         └── waitUntil Fan-Out to Active RelayHub Shards
```

---

## 2. How a Reconnecting Fan Gets Missed Balls Without Gaps or Duplicates

1. **Monotonic Global Sequence (`seq`)**:
   Every delivery stored in `MatchHub`'s SQLite `balls` table receives a strictly monotonically increasing integer primary key `seq` (`1, 2, 3, ...`). Even when the `demo` match completes 20 overs and loops into a new fixture cycle (`match_cycle = N + 1`), `seq` **never resets**.
2. **Single-Threaded Ordering & Synchronous Replay Before Live Push**:
   Because each `matchId` maps deterministically to one `MatchHub` Durable Object (`env.MATCH_HUB.getByName(matchId)`), all ball writes and WebSocket upgrades serialize through the same single-threaded coordinator:
   - On `/ws?matchId=<id>&since=<seq>`, `MatchHub.fetch()` calls `this.ctx.acceptWebSocket(server)`, queries `SELECT * FROM balls WHERE seq > ? ORDER BY seq ASC` synchronously, and sends every missed ball over `server` **before** returning `101 Switching Protocols`.
   - It records `lastSentSeq` in `server.serializeAttachment({ matchId, lastSentSeq })` and emits `{ type: "sync_complete", latestSeq, replayed }`.
3. **Deduplication on Broadcast**:
   When a live ball arrives (`emitNextBall`), `broadcast()` reads each socket's `deserializeAttachment().lastSentSeq` and skips any socket where `ball.seq <= lastSentSeq`, preventing duplicates during the replay-to-live boundary.
4. **Client State Reconstruction**:
   On the client (`src/react-app/hooks/useMatchSocket.ts`), `lastSeqRef` tracks the highest processed `seq`. On network drop or `online` recovery, the client reconnects with `?since=${lastSeqRef.current}` and deterministically rebuilds the scorecard via `buildMatchScorecard()`.

---

## 3. How We Stop the AI From Inventing Stats (Zero-Hallucination Guardrails)

1. **Non-Blocking Ball Commentary (`M6a`)**:
   - `emitNextBall()` inserts the ball into SQLite and fans out `{ type: "ball", ... }` immediately (`< 20ms`), seeding a deterministic data-only commentary line first.
   - `this.ctx.waitUntil(enrichBallCommentaryAsync(ball))` invokes the LLM asynchronously with **only** the structured ball JSON (`over`, `striker`, `bowler`, `runsOffBat`, `extras`, `wicketType`, `shotType`, `teamScore/teamWickets`).
   - Any numeric token in the LLM output is checked against numbers present in that single ball's JSON before replacing the commentary and broadcasting `{ type: "commentary", seq, commentary }`.
2. **Grounded "Ask the Match" (`M6b`)**:
   - `buildVerifiedFactSheet()` (`src/shared/ai-grounding.ts`) computes all batting, bowling, extras, boundary, over-by-over, target, and run-rate figures directly from stored `balls` and populates an `allowedNumbers` set.
   - `detectUntrackedQuestion()` intercepts questions asking for telemetry outside our data model (`ball speed km/h`, `weather`, `DRS/Hawk-Eye`, `umpires`, `career stats`, `wagon wheel`) and refuses immediately with a clear explanation of what IS tracked.
   - When the LLM generates an answer from `VERIFIED_MATCH_DATA`, `validateLlmAnswerGrounding()` extracts every numeric token in the LLM response; if any stat/number is absent from `allowedNumbers`, the system discards the ungrounded generation and falls back to `answerMatchQuestionDeterministic()`.

---

## 4. What Breaks First at 100,000 Concurrent Fans (and How to Scale It)

At **100,000 concurrent fans watching one match (`demo`)**:

1. **First Bottleneck — Single-Coordinator WebSocket Fan-Out & Serialization CPU**:
   - A single `MatchHub` Durable Object (or single Node process) looping `JSON.stringify` + 100,000 `ws.send()` calls per delivery will hit single-thread CPU saturation and memory limits (128 MB per DO isolate), pushing tail fan-out latency past the 1s SLA.
   - **Implemented & Scale-Out Design**: We implemented a **2-tier sharded fan-out tree** directly on Cloudflare Workers (`RelayHub` DO shards `relay-0..relay-3` fed asynchronously via `MatchHub` `ctx.waitUntil` RPC) alongside `hub-redis/server.mjs` (Redis Pub/Sub across multi-instance Node servers). At 100k fans, expanding `RelayHub` shards from 4 to 64–128 keeps ~800–1,500 sockets per isolate with `O(1)` authoritative write work.
2. **Second Bottleneck — Thundering Herd Reconnect Replay (`since=<seq>`)**:
   - If a regional network blip drops 50,000 fans simultaneously, 50,000 `/ws?since=...` connections hitting SQLite at the exact same second will saturate read IOPS.
   - **Fix**: Cache immutable recent-ball pages / replay windows (`since` bucketed in edge KV / CDN / Redis `LRANGE`) and use jittered exponential backoff on client reconnects so edge nodes serve replay bursts from RAM instead of hitting the primary database.
3. **Third Bottleneck — Chat & Prediction Write Amplification**:
   - 100,000 fans submitting predictions or chat in a 10s window creates hot-row contention on SQLite / D1.
   - **Fix**: Shard chat moderation workers statelessly, batch-insert chat/predictions via queues, and maintain leaderboard top-K in Redis Sorted Sets (`ZADD`/`ZREVRANGE`) or sharded accumulators rather than scanning all rows on every over settle.
