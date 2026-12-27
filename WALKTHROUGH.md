# Krikbuzz Live — 20-Minute AI Walkthrough & Theory Guide

> **Purpose**: Everything you need to explain **Krikbuzz Live** clearly in a 20-minute technical interview — written in **super easy English**, backed by **exact file paths, function names, and systems theory**.

---

## 1. The 30-Second Intro (Start Here)

> "I built **Krikbuzz Live**, a real-time cricket match centre that updates scores in under 1 second, replays missed balls when a fan's internet drops, and includes over predictions, moderated fan chat, and grounded AI Q&A.
>
> Instead of one normal backend server, I built it on **Cloudflare Workers + Durable Objects**: one **`MatchHub`** Durable Object per match acts as the single writer with its own embedded SQLite database and a 2.8-second ball simulator (`alarm()`), and **4 `RelayHub` shards** (`relay-0..relay-3`) fan out WebSocket messages to fans in parallel.
>
> Next, to scale from thousands to 100,000+ concurrent fans on one match, I would add a second fan-out tier (more relay shards or edge pub/sub) and move chat/leaderboard reads off the single writer."

---

## 2. Core Theories Explained Simply

### Theory 1: Single-Writer Pattern (`MatchHub` Durable Object)
* **The Problem**: If 10 servers all try to write ball #45 at the same time, sequence numbers clash (`seq = 45` twice) and the score breaks.
* **The Solution**: Every match (`demo`, `mi-csk`, etc.) has **exactly one `MatchHub` Durable Object** (`src/worker/match-hub.ts`).
* **Why it works**: All ball writes, predictions, and chat messages for that match go through this single object. It runs on one thread with its own local **SQLite** database (`this.ctx.storage.sql`), so `seq` (`1, 2, 3...`) is strictly increasing with zero race conditions.

### Theory 2: Event Sourcing + Sequence Numbers (`seq`)
* **The Idea**: Instead of only saving `"Score: 94/2"`, we save **every single delivery** as an immutable row in the `balls` table with an integer `seq` (`PRIMARY KEY`).
* **Why it works**:
  1. The scorecard is computed directly from the balls (`buildMatchScorecard` in `src/shared/cricket.ts`), so runs, wickets, legal overs (`Math.floor(legalBalls / 6) + "." + (legalBalls % 6)`), and run rate (`(runs * 6) / legalBalls`) are always 100% accurate to the ball.
  2. Any client that falls behind only needs to tell the server: *"Give me everything after `seq = 40`."*

### Theory 3: Sharded WebSocket Fan-Out (`RelayHub`)
* **The Problem**: One Durable Object pushing JSON to 50,000 WebSockets in a single `for` loop becomes a CPU bottleneck.
* **The Solution**: In `src/worker/index.ts` (`handleWebSocketUpgrade`), incoming WebSocket connections are hashed across **4 `RelayHub` shards** (`relay-0` to `relay-3`) per match (`src/worker/relay-hub.ts`).
* **How it flows**:
  1. `MatchHub` writes a ball to SQLite.
  2. `MatchHub.fanOutToRelayShards()` sends the ball in parallel (`Promise.allSettled`) to active `RelayHub` shards.
  3. Each `RelayHub` loops over only its connected sockets (using **Hibernating WebSockets** `this.ctx.getWebSockets()` to save memory).
  4. For traditional Node.js servers, `hub-redis/` also provides a 2-instance `ws` + `ioredis` Pub/Sub setup (`docker-compose.yml`).

### Theory 4: Reconnect Replay & Zero-Gap Delivery
* **The Problem**: On mobile networks (trains, elevators), WebSockets drop. When the phone reconnects 15 seconds later, 5 balls may have been bowled.
* **How Replay Works**:
  1. The React hook `useMatchSocket` (`src/react-app/hooks/useMatchSocket.ts`) tracks `lastSeqRef.current` in memory.
  2. When the socket reconnects, it opens `/ws?matchId=demo&since=40`.
  3. `RelayHub.fetch()` calls `matchStub.subscribeRelayShard(shardId, since)` on `MatchHub` to fetch all missed balls (`seq > 40`) from SQLite **and** registers the shard for live pushes.
  4. **Race-Condition Guard**: While `RelayHub` is awaiting `MatchHub`'s SQLite query, a new live ball (`seq = 46`) might arrive via `pushBroadcast()`. `RelayHub` merges the SQLite rows (`41..45`) with its `recentBalls` buffer (`46`) in a `Map`, sorts by `seq` ascending, sends the missed balls **before** live ones, and stores `lastSentSeq` in `ws.serializeAttachment()` so no ball is ever sent twice.
  5. Clients can also fall back to REST: `GET /api/matches/:id/balls?since=<seq>`.

### Theory 5: Cryptographic SHA-256 Ball Hash Chain
* **The Idea**: Like a mini-blockchain for cricket deliveries (`computeBallSha256` in `src/shared/cricket.ts`).
* **How it works**: Each ball computes `SHA-256(prevHash | seq | matchCycle | totalRuns | isWicket | teamScore)`. Both `MatchHub` (server) and `useMatchSocket` (browser via `crypto.subtle`) verify the chain link-by-link. If a single ball were missing or tampered with, the hash check would immediately catch it.

### Theory 6: Two-Stage AI Grounding (Stopping Hallucinations)
* **The Problem**: LLMs love to guess or invent cricket stats (like ball speed `148 km/h`, weather, or fake player runs) when asked a question.
* **How we stop it** (`src/shared/ai-grounding.ts` + `src/worker/ai.ts`):
  1. **Step 1 — Refuse Untracked Topics Early**: `detectRefusalCategory()` checks regex rules for things we do **not** store in our database (`ball_speed_kmh`, `weather_conditions`, `drs_hawk_eye`, `crowd_attendance`, `player_career_stats`, `toss_details`, `future_outcomes`). If matched, we refuse politely without guessing.
  2. **Step 2 — Verified Fact Sheet**: `buildVerifiedFactSheet()` builds a strict JSON summary from the live `MatchScorecard` and collects every real number into an `allowedNumbers` `Set<string>` (scores, overs, run rates, batsman runs, bowler wickets).
  3. **Step 3 — Post-Generation Numeric Audit**: Even if we call an LLM (Gemini / Groq / OpenRouter / Workers AI), `validateLlmAnswerGrounding()` extracts **every number** from the LLM's reply and checks it against `allowedNumbers`.
  4. **Step 4 — Safe Fallback**: If the LLM invents even **one** number not in `allowedNumbers`, we block the LLM text (`hallucinationBlocked: true`) and return the 100% deterministic answer from `answerMatchQuestionDeterministic()`.
* **AI Commentary**: `generateAiBallCommentary()` runs asynchronously (`waitUntil` / non-blocking) using only the current ball's JSON fields, so slow AI APIs never delay the `< 1s` ball feed.

### Theory 7: Sliding-Window Rate Limiting & AI Chat Moderation
* **Rate Limit (5 messages / 10 seconds)**: In `src/worker/match-hub.ts`, `this.chatRateWindow` (`Map<userId, number[]>`) stores timestamps of recent messages per user. It filters out timestamps older than `10_000 ms`. If `recent.length >= 5`, the server rejects with **HTTP 429**.
* **Abuse Moderation (HTTP 422)**: Before saving or broadcasting a chat message, `moderateChatMessage()` (`src/worker/ai.ts`) runs deterministic profanity/slur checks (`moderateChatDeterministic()`) plus LLM moderation if configured. Abusive messages are blocked with **HTTP 422** and never reach other fans.

### Theory 8: Monte Carlo Win Probability (`1,500` Trials)
* In `src/shared/cricket.ts`, after each ball, the engine runs **1,500 fast random simulations** of the remaining balls using historical run/wicket weights. From those 1,500 outcomes, it calculates:
  * Live **Win Probability %** for Team A vs Team B.
  * **P10–P90 Confidence Cone** on the Worm Chart.
  * **Expected Value (`EV`)** hints for the `0-5`, `6-10`, and `11+` over prediction buckets.

---

## 3. The 3 Guaranteed Walkthrough Questions

The problem statement explicitly says:
> *"Walkthrough will ask about: how a reconnecting fan gets missed balls, how you stop the AI from inventing stats, and what breaks first at 100,000 fans."*

### Question 1: "How does a reconnecting fan get missed balls?"
**Short Answer (say this out loud):**
1. The client stores the highest sequence number it has received in `lastSeqRef` (e.g. `seq = 40`).
2. When the WebSocket reconnects (with exponential backoff in `useMatchSocket.ts`), it connects to `/ws?matchId=demo&since=40`.
3. `RelayHub` calls `MatchHub.subscribeRelayShard("relay-X", 40)`, which queries SQLite: `SELECT * FROM balls WHERE match_cycle = ? AND seq > 40 ORDER BY seq ASC`.
4. To avoid a gap or duplicate if a live ball (`seq = 46`) arrives *during* that SQLite query, `RelayHub` merges the SQLite rows with its in-memory `recentBalls` map, sorts by `seq`, sends `41..46` in order, and saves `lastSentSeq = 46` on the WebSocket attachment (`ws.serializeAttachment()`). Any live broadcast with `seq <= lastSentSeq` is skipped.

### Question 2: "How do you stop the AI from inventing stats?"
**Short Answer (say this out loud):**
We use a **3-layer guardrail** in `src/shared/ai-grounding.ts` and `src/worker/ai.ts`:
1. **Topic Gate (`detectRefusalCategory`)**: Questions about untracked fields like ball speed (`km/h`), weather, toss, or future match winners are immediately refused.
2. **Fact Sheet + Whitelist (`buildVerifiedFactSheet`)**: We compute an `allowedNumbers` Set containing only numbers that actually exist in the SQLite-backed scorecard.
3. **Numeric Audit (`validateLlmAnswerGrounding`)**: After the LLM answers, our code regex-parses every number in the LLM's response. If any number is not in `allowedNumbers`, we flag `hallucinationBlocked = true` and replace the response with a deterministic template answer (`answerMatchQuestionDeterministic`).

### Question 3: "What breaks first at 100,000 fans (and how do you fix it)?"
**Short Answer (say this out loud):**
1. **What breaks first**: **Single `MatchHub` Durable Object bottleneck.** Right now, `MatchHub` handles both writes (balls, predictions, chat) AND fans out RPCs to the 4 `RelayHub` shards. At 100,000 fans on one match:
   * **4 `RelayHub` shards = 25,000 sockets per shard**, which can hit single-DO CPU/memory limits during bursts (especially chat broadcasts or reconnect storms where 20,000 fans reconnect at once and all call `subscribeRelayShard()` on `MatchHub`).
   * **Chat + Predictions writes** hitting one `MatchHub` SQLite instance at thousands of requests/sec will queue up behind `blockConcurrencyWhile` / single-thread execution.
2. **How to fix it**:
   * **Dynamic Relay Sharding**: Scale from 4 fixed shards to `N` shards (e.g., 50–100 `RelayHub` shards, ~1,000–2,000 sockets each) arranged in a **2-tier fan-out tree** (`MatchHub` -> `4 Regional Hubs` -> `64 Leaf Relays`).
   * **Cache Replay Logs at the Edge**: Store `balls?since=<seq>` snapshots in Cloudflare KV / Cache API or in each `RelayHub` so reconnect storms don't hammer `MatchHub` SQLite.
   * **Decouple Chat & Predictions**: Move fan chat and prediction ingestion to separate sharded Durable Objects or queues (`Cloudflare Queues`) and batch leaderboard updates every 2–3 seconds instead of per-request.

---

## 4. Codebase Map (Where Everything Lives)

| Area | File Path | Key Symbols & What They Do |
| :--- | :--- | :--- |
| **API & WS Router** | `src/worker/index.ts` | Hono routes (`/api/health`, `/api/auth/*`, `/api/matches/*`, `/ws`), `handleWebSocketUpgrade()` (hashes `sec-websocket-key` into `relay-0..3`), `scheduled()` cron. |
| **Auth & Security** | `src/worker/auth.ts` | `hashPassword()` / `verifyPassword()` (Web Crypto **PBKDF2 SHA-256**, `25,000` iterations, 16-byte random salt, constant-time compare), `signJwt()` / `verifyJwt()` (HMAC-SHA256, 7-day TTL), `authMiddleware`, `adminOnlyMiddleware`. |
| **Single Match Writer** | `src/worker/match-hub.ts` | `MatchHub` Durable Object + SQLite tables (`balls`, `predictions`, `leaderboard`, `chat_messages`, `innings_summaries`, `relay_shards`). Runs `alarm()` every `2800ms` for the `demo` match, `chatRateWindow` (5 msgs / 10s), and prediction lock/settlement. |
| **WS Shard Relay** | `src/worker/relay-hub.ts` | `RelayHub` Durable Object: `fetch()` (reconnect replay merge + WebSocket accept), `pushBroadcast()` (deduped fan-out using `lastSentSeq`). |
| **AI & Moderation** | `src/worker/ai.ts` & `src/shared/ai-grounding.ts` | `generateAiBallCommentary()`, `answerAskMatch()`, `moderateChatMessage()`, `transcribeAudioQuestion()`, `buildVerifiedFactSheet()`, `validateLlmAnswerGrounding()`. |
| **Cricket Engine** | `src/shared/cricket.ts` | `buildMatchScorecard()`, `scorePrediction()` (`10` exact / `3` adjacent / `0` miss), `isOverLockedForPrediction()`, `computeBallSha256()`, 1,500-trial Monte Carlo simulator. |
| **Web Push** | `src/worker/webpush.ts` | Pure Web Crypto VAPID (`ES256`) + RFC 8291 (`aes128gcm`) encrypted background push notifications for wickets. |
| **Frontend State & WS** | `src/react-app/hooks/useMatchSocket.ts` | Manages WS connection, reconnect backoff, `since=<seq>`, `SHA-256` chain check, `P50`/`P95`/`Max` SLA telemetry, and `localStorage` offline snapshot caching. |
| **UI Components** | `src/react-app/components/` | `ScoreboardHero.tsx`, `BallFeed.tsx`, `ScorecardPanel.tsx`, `PredictionsPanel.tsx`, `FanChatPanel.tsx`, `AskMatchPanel.tsx`, `ShareCardModal.tsx` (6 templates), `MobileMatchShell.tsx`, `SystemInspectorModal.tsx`. |
| **Offline PWA** | `public/sw.js` | Service worker caching static assets + handling background `push` and `notificationclick` events. |

---

## 5. Quick Answers for Other Likely Interview Questions

* **How do Predictions lock and prevent double predictions?**
  * In `MatchHub` SQLite, `predictions` has a `UNIQUE(match_cycle, user_id, innings, over_num)` constraint so a user can never submit two predictions for the same over.
  * Before inserting, `isOverLockedForPrediction()` (`src/shared/cricket.ts`) checks if the target over has already started (even 1 delivery, legal or extra, locks it).
  * When an over finishes (6 legal balls), `MatchHub` settles all predictions for that over: **10 pts** for exact bucket (`0-5`, `6-10`, `11+`), **3 pts** for adjacent bucket, **0 pts** otherwise, and updates `leaderboard`.

* **How are Roles (`fan` vs `admin`) enforced?**
  * On signup (`POST /api/auth/signup`), every new user is always assigned `role = "fan"` on the server (never trusted from request body).
  * `POST /api/matches/:id/simulate` uses both `authMiddleware` and `adminOnlyMiddleware` (`src/worker/auth.ts`), which verifies the HMAC-SHA256 JWT and checks `user.role === "admin"`, returning `403 Forbidden` for fans.

* **How does the Ball Simulator loop forever without blocking requests?**
  * `MatchHub.alarm()` schedules the next Durable Object alarm (`this.ctx.storage.setAlarm(Date.now() + 2800)`) and emits the next ball. When a 2-innings match finishes, it generates the AI Innings Summary (3 highlights), broadcasts it, and resets into the next `match_cycle` cleanly.

* **How does Voice "Ask the Match" work on both Desktop and Mobile?**
  * On Desktop Chrome/Edge, it uses the browser's `SpeechRecognition` API. On Mobile browsers where Web Speech API is missing/restricted, `AskMatchPanel.tsx` falls back to `MediaRecorder` / WAV capture and sends the audio to `POST /api/matches/:id/transcribe` (Gemini / Whisper), then reads the answer back with TTS.
