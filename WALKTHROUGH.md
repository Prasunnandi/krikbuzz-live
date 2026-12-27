# Krikbuzz Live — Complete Super-Easy Theory & AI Walkthrough Master Guide

> **How to use this file**: Read this before your 20-minute AI walkthrough. Every single system concept, math formula, security rule, AI guardrail, and scaling bottleneck in **Krikbuzz Live** is explained here in **super easy everyday English**, with real-world examples and exact file paths.

---

## 1. The Big Picture (30-Second Summary)

> "I built **Krikbuzz Live**, a real-time cricket match centre that updates the score in under 1 second for every fan, catches up automatically if a fan's internet drops, and includes over predictions, moderated fan chat, and grounded AI Q&A.
>
> Instead of one normal Node server, I built it on **Cloudflare Workers + Durable Objects**. Each match has **one `MatchHub`** (single writer with its own SQLite database and a 2.8-second ball simulator) and **4 `RelayHub` shards** (`relay-0..relay-3`) that broadcast WebSocket messages to fans in parallel.
>
> Next, to scale to 100,000+ fans on a single match, I would add a 2-tier relay tree (50–100 leaf shards), cache replay snapshots at the edge, and move chat/prediction writes off the single `MatchHub` writer."

---

## 2. All Core Theories Explained in Super Easy English

### Theory 1: Why Edge + Durable Objects Instead of One Normal Server?
* **What happens on a normal server?**
  Imagine 10,000 fans open a match at the same second. On a single Express/Node server, one CPU has to handle login, database queries, AI calls, AND 10,000 WebSockets. If you add 5 servers behind a load balancer, Server A doesn't know what Server B's WebSocket clients need unless you add Redis Pub/Sub.
* **How Krikbuzz Live solves it (`src/worker/index.ts`)**:
  1. **Stateless Edge Router (Hono)**: Runs close to the user in Cloudflare's network. Handles fast tasks like `/api/health`, login/signup, and routing requests.
  2. **Stateful Match Writer (`MatchHub` Durable Object)**: There is **only ONE `MatchHub` instance in the world per matchId** (e.g. `"demo"`). All writes for that match go to that one object.
  3. **Stateful WebSocket Relays (`RelayHub` Durable Objects)**: Each match has **4 `RelayHub` instances** (`relay-0`, `relay-1`, `relay-2`, `relay-3`) just to hold WebSocket connections and push messages.
* **Bonus**: We also include a classic **2-instance Node.js + `ws` + `ioredis` Pub/Sub** reference server in `hub-redis/` (`docker-compose.yml`) to prove the exact same pattern works on traditional cloud VMs.

---

### Theory 2: Single-Writer Pattern & Zero Race Conditions
* **What is a Race Condition?**
  If two servers read `"last ball = 10"` at the same time and both try to save `"next ball = 11"`, you get two ball #11s, broken overs, and wrong scores.
* **How `MatchHub` (`src/worker/match-hub.ts`) prevents it**:
  * `MatchHub` is a **Single Writer**. It executes one write at a time using its own local **embedded SQLite** (`this.ctx.storage.sql`).
  * Inside `MatchHub`, `this.lastSeq` starts from `MAX(seq)` on boot (`ctx.blockConcurrencyWhile()`).
  * Every new ball gets `seq = this.lastSeq + 1`. Because no other server can write to `balls`, `seq` is **always strictly increasing** (`1, 2, 3, 4...`) with zero gaps and zero duplicates.

---

### Theory 3: Event Sourcing & Deterministic Scorecard Calculation
* **What is Event Sourcing?**
  Instead of only storing `"India: 94/2"`, we store **every single ball ever bowled** in the `balls` SQLite table. The scorecard is just the result of replaying those balls in order.
* **Exact Cricket Math (`src/shared/cricket.ts`)**:
  * **Legal Balls vs Extras**: Only legal deliveries increment `legalBalls` (wides and no-balls add runs, **not** legal balls; byes/leg-byes count as legal balls).
  * **Overs Display (`computeOversDisplay`)**:
    $$\text{completedOvers} = \lfloor \text{legalBalls} / 6 \rfloor, \quad \text{ballsInOver} = \text{legalBalls} \bmod 6$$
    Example: `19` legal balls $\rightarrow$ `3.1` overs.
  * **Current Run Rate (`computeRunRate`)**:
    $$\text{CRR} = \frac{\text{totalRuns} \times 6}{\text{legalBalls}}$$
    (Returns `0` if `legalBalls <= 0` so it never divides by zero.)
  * **Why this matters**: Even if a fan opens the app offline or reconnects mid-over, `buildMatchScorecard(balls)` produces the **exact same runs, wickets, overs, and CRR** down to the ball.

---

### Theory 4: Sharded WebSocket Fan-Out (`relay-0..relay-3`)
* **The Problem**: Sending a JSON message to 50,000 WebSockets inside one `for` loop on `MatchHub` takes too long and blocks the next ball.
* **How Sharding Works (`src/worker/index.ts` -> `handleWebSocketUpgrade`)**:
  1. When a fan connects to `/ws?matchId=demo`, the worker hashes their `sec-websocket-key` header modulo `4`:
     `shardIdx = hash % 4` $\rightarrow$ picks `relay-0`, `relay-1`, `relay-2`, or `relay-3`.
  2. The connection is handed to `env.RELAY_HUB.getByName("demo:relay-" + shardIdx)`.
  3. When `MatchHub` creates a new ball, `fanOutToRelayShards()` looks up active shards in `relay_shards` SQLite table and calls `relayStub.pushBroadcast(message)` **in parallel** (`Promise.allSettled`).
  4. Each `RelayHub` (`src/worker/relay-hub.ts`) loops over only its own connected sockets (`this.ctx.getWebSockets()`).
* **Hibernating WebSockets**: Cloudflare's `this.ctx.getWebSockets()` keeps sockets open at the edge while letting the JavaScript isolate sleep between balls, saving RAM and cost.

---

### Theory 5: Reconnect Replay, Race-Condition Merge & Deduplication
This is the **#1 walkthrough question**. Here is the exact step-by-step theory:

1. **Client Tracks Sequence (`src/react-app/hooks/useMatchSocket.ts`)**:
   * `lastSeqRef.current` stores the highest `seq` seen so far (say `40`).
   * If the phone loses signal in an elevator, `useMatchSocket` waits with **exponential backoff** and reconnects to:
     `/ws?matchId=demo&since=40`
2. **Server Fetches Missed Balls (`src/worker/relay-hub.ts`)**:
   * `RelayHub.fetch()` calls `matchStub.subscribeRelayShard(shardId, 40)` on `MatchHub`.
   * `MatchHub` runs:
     `SELECT * FROM balls WHERE match_cycle = ? AND seq > 40 ORDER BY seq ASC`
     Suppose this returns balls `41, 42, 43, 44, 45`.
3. **The Hidden Race Condition (and How We Solve It!)**:
   * What if ball `46` was bowled **during the 5ms** while `RelayHub` was waiting for `MatchHub` to return `41..45`?
   * `MatchHub` pushed `46` to `RelayHub.pushBroadcast()`, which saved `46` in `this.recentBalls` (an 80-ball ring buffer).
   * So `RelayHub.fetch()` merges **both** (`syncData.balls` from SQLite + `this.recentBalls` from memory) into one `Map<seq, BallEvent>`, sorts by `seq` ascending (`41, 42, 43, 44, 45, 46`), and sends them in strict order **before** any future live frames!
4. **Zero Duplicate Sends (`ws.serializeAttachment`)**:
   * Each WebSocket stores `{ matchId, shardId, lastSentSeq }` in its attachment.
   * Inside `pushBroadcast()`, if `message.seq <= att.lastSentSeq`, `RelayHub` skips it! So a fan **never** gets ball `46` twice.
5. **REST Fallback**:
   * Automated tests or HTTP clients can also call `GET /api/matches/:id/balls?since=<seq>` directly.

---

### Theory 6: Cryptographic SHA-256 Delivery Hash Chain
* **Why do we need this?**
  Sequence numbers (`1, 2, 3`) prove order, but a **hash chain** proves **data integrity** (no silent edits or missing links).
* **How it works (`computeBallSha256` in `src/shared/cricket.ts`)**:
  $$\text{ballHash}_n = \text{SHA-256}(\text{prevHash}_{n-1} \mid \text{seq}_n \mid \text{cycle} \mid \text{totalRuns} \mid \text{isWicket} \mid \text{teamScore})$$
  * Ball 1 uses `prevHash = "GENESIS"`.
  * Ball 2 uses `prevHash = ballHash_1`, and so on.
  * Both the server (`MatchHub`) and the client browser (`useMatchSocket` using Web Crypto `crypto.subtle.digest`) verify every link in real time and show `0 Gaps` / `Verified` in the UI.

---

### Theory 7: Autonomous Ball Simulator (`Durable Object Alarm`)
* **Problem**: A `setInterval()` in a serverless worker dies as soon as the HTTP request finishes!
* **Solution (`MatchHub.alarm()` in `src/worker/match-hub.ts`)**:
  * For always-live matches (`demo`, `mi-csk`, `rcb-kkr`), `MatchHub` schedules a **Durable Object Alarm**:
    `await this.ctx.storage.setAlarm(Date.now() + 2800)` (every `2.8` seconds, under the `3s` requirement).
  * When `alarm()` wakes up, it **first** schedules the next alarm (so timing never drifts), then calls `emitNextBall()`.
  * Also, a Cloudflare Cron (`scheduled()` in `src/worker/index.ts`) periodically checks always-live matches so the loop never stalls even after a deploy.
  * When a 2-innings match ends, it generates the AI Innings Summary, resets `match_cycle = match_cycle + 1`, broadcasts `match_reset`, and loops forever.

---

### Theory 8: Two-Stage AI Grounding (Zero Hallucinations)
This is the **#2 walkthrough question**. LLMs naturally guess numbers when they don't know them. Here is how we make guessing **impossible** (`src/shared/ai-grounding.ts` + `src/worker/ai.ts`):

1. **Stage 1 — Topic Refusal Gate (`detectRefusalCategory`)**:
   Before calling any LLM, regex rules check if the user is asking about data **not** in our database:
   * `ball_speed_kmh` (e.g., *"fastest ball speed in kmph?"*)
   * `weather_conditions` (rain, humidity, pitch dew)
   * `drs_hawk_eye` (umpire, DRS, snicko)
   * `crowd_attendance`, `player_career_stats`, `pitch_map`, `toss_details`
   * `future_outcomes` (e.g., *"who will win?"*)
   If matched $\rightarrow$ **immediately refuse** and explain that this data is not recorded in the live feed.
2. **Stage 2 — Verified Fact Sheet & Whitelist (`buildVerifiedFactSheet`)**:
   * Reads the live `MatchScorecard` (computed from SQLite `balls`) and builds a clean JSON fact sheet.
   * Collects **every real number** from that match (team scores, wickets, overs, CRR, RRR, target, each batter's runs/balls/SR, each bowler's overs/runs/wickets) into `allowedNumbers: Set<string>`.
3. **Stage 3 — Numeric Audit (`validateLlmAnswerGrounding`)**:
   * Sends **only** the Verified Fact Sheet to the LLM (Gemini / Groq / OpenRouter / Workers AI) with strict instructions.
   * When the LLM replies, our code extracts **every number** in the LLM's text (`/\b\d+(?:\.\d+)?\b/g`).
   * If **even one number** is NOT in `allowedNumbers`, we block the LLM's answer (`hallucinationBlocked: true`) and return a 100% deterministic answer built directly from SQLite (`answerMatchQuestionDeterministic()`).
4. **Non-Blocking Ball Commentary (`generateAiBallCommentary`)**:
   * Runs with `ctx.waitUntil()` / async fallback using **only** the single ball's JSON (`striker`, `bowler`, `runs`, `shotType`, `isWicket`), with a daily neuron budget cap and instant deterministic fallback, so it **never** slows down the `< 1s` live ball feed.

---

### Theory 9: Authentication, Hashing & Role-Based Access Control (RBAC)
* **Password Hashing (`src/worker/auth.ts`)**:
  * Never stores plain passwords. Uses Web Crypto **PBKDF2 with SHA-256**, **25,000 iterations**, and a random **16-byte salt** per user (`saltHex:hashHex`).
  * Uses `constantTimeEqual()` when verifying passwords to prevent timing attacks.
* **Stateless Bearer JWT**:
  * Signed with **HMAC-SHA256** (`crypto.subtle`) using a secret stored in `env.JWT_SECRET` (or auto-bootstrapped in D1 `app_config`), with a **7-day expiry** (`60 * 60 * 24 * 7`).
* **Server-Enforced Roles (`fan` vs `admin`)**:
  * `POST /api/auth/signup` **always** forces `role = "fan"` on the server (ignoring any `role` field sent by a hacker).
  * `POST /api/matches/:id/simulate` uses `authMiddleware` + `adminOnlyMiddleware`, which checks `user.role === "admin"` on the server and returns `403 Forbidden` to normal fans.

---

### Theory 10: Predictions Locking, Scoring & Anti-Cheat
* **No Double Predictions**:
  The SQLite `predictions` table in `MatchHub` has:
  `UNIQUE(match_cycle, user_id, innings, over_num)`
  So the database itself guarantees **at most 1 prediction per fan per over**.
* **Locking (`isOverLockedForPrediction` in `src/shared/cricket.ts`)**:
  As soon as the **very first ball** (even a wide or no-ball) of `(innings, over)` is recorded, that over has started and any new prediction for it is rejected (`409` / locked).
* **Scoring (`scorePrediction`)**:
  When all 6 legal balls of an over finish, `MatchHub` computes `actualRuns` and maps it to a bucket:
  * `0-5`, `6-10`, or `11+`
  * **10 points**: Exact bucket match (`diff === 0`)
  * **3 points**: Adjacent bucket (`diff === 1`, e.g., predicted `0-5` and actual was `6-10`, or `6-10` vs `11+`)
  * **0 points**: `0-5` vs `11+` (`diff === 2`)
  * Updates `leaderboard` immediately and broadcasts `leaderboard` over WebSocket.

---

### Theory 11: Sliding-Window Rate Limiting & Chat Moderation
* **5 Messages / 10 Seconds Rate Limit (`src/worker/match-hub.ts`)**:
  * `this.chatRateWindow` is an in-memory `Map<userId, number[]>` storing timestamps of the user's messages.
  * When a fan posts a chat message, we filter out timestamps older than `10,000 ms` (`now - ts < 10_000`).
  * If `recent.length >= 5`, we return **HTTP 429 Too Many Requests**.
* **AI Abuse Moderation (HTTP 422)**:
  * `moderateChatMessage()` (`src/worker/ai.ts`) runs fast deterministic word/pattern checks (`moderateChatDeterministic()`) plus LLM moderation when configured.
  * If abuse is detected, we roll back the rate-limit timestamp, reject with **HTTP 422**, and never save or broadcast the message.

---

### Theory 12: 1,500-Trial Stochastic Monte Carlo Engine
* **Why Monte Carlo?**
  Cricket is unpredictable. Instead of one fixed formula, after every ball `src/shared/cricket.ts` simulates the rest of the match **1,500 times** using weighted cricket outcomes (`0, 1, 2, 3, 4, 6, W`).
* **What it produces**:
  1. **Win Probability %**: How many of the 1,500 simulated matches Team A vs Team B won.
  2. **P10–P90 Confidence Cone**: The 10th percentile (pessimistic) to 90th percentile (optimistic) final score band shown on the Worm Chart.
  3. **Prediction EV (Expected Value)**: Estimates expected points ($P(\text{exact}) \times 10 + P(\text{near}) \times 3$) for `0-5`, `6-10`, and `11+` to help fans pick smart over predictions.

---

### Theory 13: Offline-First PWA & Cache Safety (`public/sw.js`)
* **The Trap with SPA Service Workers**:
  If a service worker accidentally caches an HTML `404`/`index.html` fallback under `/assets/app.js`, the app crashes with a MIME-type error!
* **How `public/sw.js` solves it**:
  1. `isValidAssetResponse()` checks `content-type` (`text/css` for `.css`, `javascript` for `.js`) before caching any `/assets/*` file.
  2. **Static Shell**: Pre-caches `/`, `/manifest.webmanifest`, icons, and real `.wav` cricket sound effects (`/sfx/hit.wav`, `four.wav`, `six.wav`, `wicket.wav`).
  3. **Offline Scorecard**: `useMatchSocket.ts` saves the latest match snapshot (`scorecard`, `balls`, `leaderboard`) to `localStorage` (`saveOfflineSnapshot`), so if you open the PWA in Airplane Mode, it loads the last known scorecard cleanly with an **Offline Scorecard** banner.

---

### Theory 14: Encrypted Background Web Push (`src/worker/webpush.ts`)
* **Why regular browser `Notification()` isn't enough**:
  `new Notification()` only works while the tab is open. Real **Web Push** wakes up `public/sw.js` even when Chrome/Safari is closed!
* **Zero-Dependency Cryptography**:
  * Uses **VAPID (`ES256` ECDSA P-256)** signed JWTs to prove to Apple/Google push servers that the push really came from Krikbuzz Live.
  * Encrypts the wicket alert JSON using **RFC 8291 (`aes128gcm`)** with ECDH P-256 key agreement + HKDF + AES-128-GCM in pure Web Crypto (`crypto.subtle`) — zero npm packages needed!
  * Automatically cleans up expired (`404`/`410`) subscriptions from D1.

---

### Theory 15: Hybrid Voice Q&A & Mobile Audio Capture (`AskMatchPanel.tsx`)
* **Problem**: Desktop Chrome supports `SpeechRecognition`, but iOS Safari / Android WebViews often block or lack Web Speech API.
* **Solution**:
  1. **Desktop**: Uses native `SpeechRecognition` for instant live transcript.
  2. **Mobile Fallback**: Uses `MediaRecorder` (`audio/webm;codecs=opus` or `audio/mp4`) to record up to `10` seconds of voice, uploads it to `POST /api/matches/:id/transcribe` (Gemini / Whisper STT), and fills the question automatically.
  3. **TTS Readout**: Reads the verified answer aloud (with iOS audio-session unlock on button tap).

---

## 3. What Breaks First at 100,000 Fans? (And Exact Fixes)

This is the **#3 walkthrough question**. Here is the clear, honest engineering breakdown:

| Component | What Breaks at 100,000 Concurrent Fans? | How to Fix It |
| :--- | :--- | :--- |
| **1. `RelayHub` Shards (4 shards)** | `100,000 / 4 = 25,000` WebSockets per single Durable Object. Pushing JSON + serializing attachments to 25,000 sockets in one JS loop will hit single-DO CPU/memory limits and push latency past `1s`. | Scale from 4 fixed shards to **64–128 shards** (`~800–1,500` sockets per shard) using a **2-tier fan-out tree**: `MatchHub` $\rightarrow$ `4 Mid-Tier Hubs` $\rightarrow$ `64 Leaf Relays`. |
| **2. Reconnect Storms on `MatchHub`** | If a cellular tower drops and 20,000 fans reconnect at the same second, all 20,000 calls hit `MatchHub.subscribeRelayShard()` and query SQLite at once. | Cache `balls?since=<seq>` slices at the edge (Cloudflare Cache API / KV) and keep a `200`-ball replay buffer inside every `RelayHub` so `MatchHub` SQLite is never hit by reconnects. |
| **3. Chat & Predictions on `MatchHub`** | `MatchHub` is single-threaded. If 5,000 fans/sec post chat messages and over predictions, those writes queue up behind ball simulation (`alarm()`). | Split **Chat** and **Predictions** into their own sharded Durable Objects (or ingest via **Cloudflare Queues**) and batch-update the leaderboard every `2–3` seconds. |
| **4. D1 / Read Traffic** | 100,000 initial page loads calling `/api/matches` and `/api/matches/:id/leaderboard` can overload D1 read throughput. | Put a `2–5s` Edge Cache (`Cache-Control: s-maxage=3`) in front of public `GET` endpoints (`matches`, `leaderboard`, `balls`). |

---

## 4. Quick Codebase Reference Map

* **Worker Router & Shard Hashing**: `src/worker/index.ts` (`handleWebSocketUpgrade`, `scheduled`)
* **Auth (PBKDF2 + HMAC JWT + RBAC)**: `src/worker/auth.ts` (`hashPassword`, `verifyPassword`, `signJwt`, `adminOnlyMiddleware`)
* **D1 Database Schema**: `src/worker/db.ts` (`users`, `matches`, `push_subscriptions`, `app_config`)
* **Single Match Writer + SQLite + Alarm**: `src/worker/match-hub.ts` (`MatchHub`, `alarm()`, `fanOutToRelayShards()`, `chatRateWindow`)
* **WS Relay Shard + Replay Merge**: `src/worker/relay-hub.ts` (`RelayHub`, `fetch()`, `pushBroadcast()`)
* **AI Grounding & Audit**: `src/shared/ai-grounding.ts` (`detectRefusalCategory`, `buildVerifiedFactSheet`, `validateLlmAnswerGrounding`)
* **AI Providers & Moderation**: `src/worker/ai.ts` (`generateAiBallCommentary`, `answerAskMatch`, `moderateChatMessage`, `transcribeAudioQuestion`)
* **Cricket Math, Hash Chain & Monte Carlo**: `src/shared/cricket.ts` (`buildMatchScorecard`, `scorePrediction`, `isOverLockedForPrediction`, `computeBallSha256`)
* **Encrypted Web Push**: `src/worker/webpush.ts` (`sendWebPushNotification`, VAPID `ES256` + RFC 8291 `aes128gcm`)
* **Client WS Hook + Offline Cache + SLA**: `src/react-app/hooks/useMatchSocket.ts`
* **Offline Service Worker**: `public/sw.js`
* **Traditional 2-Instance Redis Hub**: `hub-redis/` (`docker-compose.yml`)
