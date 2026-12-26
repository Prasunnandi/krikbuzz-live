# Krikbuzz Live

A real-time, mobile-first cricket match centre powered by **Cloudflare Workers**, **SQLite-backed Durable Objects (WebSocket Hibernation + Alarms)**, **Cloudflare D1**, **React + Tailwind CSS v4**, and **Grounded AI**.

---

## Features Implemented

### Core Requirements (M1–M7)
- **M1 · Auth & Server-Enforced Roles**: Email/password signup & login (`POST /api/auth/signup`, `POST /api/auth/login`) using PBKDF2-SHA256 salted password hashes and HMAC-SHA256 Bearer JWTs (`src/worker/auth.ts`). Signups are strictly assigned role `fan` server-side; `POST /api/matches/:id/simulate` requires `admin` (`401` unauthenticated, `403` for fans).
- **M2 · Live Sequenced Feed & Exact Scorecard**: Every delivery gets a strictly monotonic integer `seq` persisted to SQLite (`src/worker/match-hub.ts`). Scoreboard (`src/shared/cricket.ts`) tracks runs, wickets, legal-ball overs (`0.1`..`0.6` -> `1.0`; wides/no-balls increment runs without incrementing legal balls), CRR, target, RRR, batters, and bowlers.
- **M3 · Sub-Second WebSocket Fan-Out & Lossless Replay**: WebSocket hub at `/ws?matchId=<id>&since=<seq>` uses Durable Object WebSocket Hibernation (`acceptWebSocket`, `serializeAttachment`) and synchronously replays all balls where `seq > since` in strict ascending order before broadcasting live balls (`< 20ms` fan-out across 50 concurrent clients).
- **M4 · Over Predictions & Live Leaderboard**: Fans pick runs buckets (`0-5`, `6-10`, `11+`) before an over starts (`POST /api/matches/:id/predictions`). Locking triggers on the very first ball of an over (`409` if locked), duplicate predictions per fan per over are blocked (`409`), and completed overs settle immediately (`+10` exact bucket, `+3` adjacent bucket, `0` otherwise) with live leaderboard updates (`GET /api/matches/:id/leaderboard`).
- **M5 · Real-Time Fan Chat, Rate Limit & AI Moderation**: Per-match sliding window rate limit (`5` messages per `10` seconds -> HTTP `429`) and two-stage moderation (deterministic + LLM safety classifier -> HTTP `422` on abuse).
- **M6 · Grounded AI Commentary & "Ask the Match"**:
  - One-line ball commentary generated asynchronously from the ball JSON only (`ctx.waitUntil`) so LLM latency never blocks the live WebSocket feed.
  - `POST /api/matches/:id/ask` constructs a `VerifiedMatchFactSheet` strictly from stored deliveries, refuses unrecorded telemetry (ball speeds, weather, DRS, career stats) upfront, and audits numeric tokens in LLM responses before returning.
- **M7 · Mobile-First Responsive PWA UX**: Stadium dark/light modes, loading skeletons, empty/error states with retry, `aria-live` score announcements, keyboard-accessible tabs and modals.

### Good-to-Have, Bonus & Advanced Systems Features
- **G1 · Sharded Edge Relay (`RelayHub` DOs) + Multi-Instance Redis Pub/Sub (`hub-redis/`)**: Horizontal fan-out across 4 `RelayHub` Durable Object shards (`relay-0..relay-3`) per match (`src/worker/relay-hub.ts`) plus reference 2-instance Node.js + `ws` + `ioredis` Pub/Sub server + `docker-compose.yml`.
- **G2 · AI Innings Summary (3 Highlights)**: Automatically generated and broadcast when an innings finishes.
- **Cryptographic SHA-256 Delivery Hash Chain**: Server & client (`crypto.subtle`) verify unbroken `prevHash | seq | cycle | runs | wicket | score` integrity across replayed and live frames.
- **1,500-Trial Stochastic Monte Carlo Engine**: Real-time win probability, **P10–P90 Confidence Cone** on the Worm Chart, and **Prediction Expected Value (`EV`)** optimizer (`src/shared/cricket.ts`).
- **Two-Stage Verifiable AI `/ask` + Interactive Edge Benchmark**: Claim citation chips, numeric audit trace (`latencyMs`, `auditedNumbers`, `hallucinationBlocked`), one-click **"Test Replay"** drop simulator, **Shot-Zone Wagon Wheel**, floating crowd reactions, and live in-browser **16-Socket P50/P95/P99 Benchmark** inside `SystemInspectorModal`.
- **Bonus · Offline Scorecard PWA, Background Wicket Web Push & Mobile/Desktop Voice "Ask the Match"**: Service worker (`public/sw.js`) + `localStorage` offline snapshot cache, RFC 8291 `aes128gcm` + VAPID `ES256` Web Push (`src/worker/webpush.ts`) for closed-tab wicket notifications, and hybrid Voice Q&A combining Web Speech API with mobile `MediaRecorder` / WAV capture + Gemini/Whisper Speech-to-Text (`POST /api/matches/:id/transcribe`) and iOS-unlocked TTS readout.

---

## API Contract

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | Registers a `fan` account and returns `{ token, user }` |
| `POST /api/auth/login` | Public | Authenticates user and returns `{ token, user }` |
| `GET /api/auth/me` | Bearer | Returns authenticated user profile |
| `GET /api/matches` | Public | Lists matches (`demo` always-live + `mi-csk`) with live summaries |
| `GET /api/matches/:id` | Public | Full match snapshot (scorecard, recent balls, summaries, leaderboard, chat) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls }` with `seq > since` ordered ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls after `since`, then streams live `"type": "ball"` events |
| `POST /api/matches/:id/predictions` | Bearer | Submits `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET /api/matches/:id/leaderboard` | Public | Live ranked prediction leaderboard |
| `POST /api/matches/:id/chat` | Bearer | Posts chat `{ text }` (5 msg / 10s rate limit; HTTP 422 on abuse) |
| `POST /api/matches/:id/ask` | Public | Grounded Q&A `{ question }` -> `{ answer, grounded, provider, auditTrace, citations }` |
| `POST /api/matches/:id/transcribe` | Public | Mobile/desktop microphone audio -> Gemini/Whisper STT `{ transcript, provider }` |
| `GET /api/notifications/vapid-public-key` | Public | Returns persistent P-256 VAPID public key for browser `PushManager.subscribe` |
| `POST /api/notifications/subscribe` | Optional | Stores `PushSubscription` (`endpoint`, `keys.p256dh`, `keys.auth`) for wicket Web Push |
| `GET /api/matches/:id/system` | Public | Live DO & `RelayHub` shard topology, SHA-256 ledger tip, AI models & verified fact sheet |
| `POST /api/matches/:id/simulate` | Admin | Emits simulated delivery (`{}` / `{ count }` / `{ runs, isWicket, ... }` / `{ action }`) |

---

## Local Development & Verification

### Prerequisites
- Node.js `>= 22`
- npm `>= 10`
- Optional: Redis (`redis-server`) for testing the `hub-redis/` multi-instance Pub/Sub server

### Setup & Run
```bash
npm install
cp .dev.vars.example .dev.vars
npm run build
npm run dev:local   # Boots Wrangler/Miniflare locally at http://127.0.0.1:8787
```

### Run Test Suites
```bash
npm test                 # Unit tests (scoring, overs math, prediction lock, AI grounding)
npm run test:contract    # Full API & WebSocket contract suite against http://127.0.0.1:8787
npm run test:load        # 50 concurrent WebSocket fan-out (<1s) + 10-client reconnect replay
node tests/advanced.mjs  # Always-live demo cadence, G2 innings summary, and G1 Redis Pub/Sub
```

### Multi-Instance Redis Pub/Sub Hub (G1)
```bash
cd hub-redis
docker compose up --build
# Or run locally with Redis on 6379:
# PORT=4001 INSTANCE_ID=hub-1 ENABLE_SIM=true node hub-redis/server.mjs
# PORT=4002 INSTANCE_ID=hub-2 ENABLE_SIM=false node hub-redis/server.mjs
```

### Demo Accounts (Seeded for Testing)
- **Fan**: `fan@krikbuzz.live` / `FanPass#2026`
- **Admin**: `admin@krikbuzz.live` / `KrikbuzzAdmin#2026` (override via `ADMIN_SEED_PASSWORD` secret in production)
