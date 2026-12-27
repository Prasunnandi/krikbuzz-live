# Krikbuzz Live

A real-time, mobile-first cricket match centre powered by **Cloudflare Workers**, **SQLite-backed Durable Objects (WebSocket Hibernation + Alarms)**, **Cloudflare D1**, **React + Tailwind CSS v4**, and **Grounded AI**.

[![Live Cloudflare Demo (Main 118)](https://img.shields.io/badge/Live%20Demo-Cloudflare%20Main%20118-10B981?style=for-the-badge&logo=cloudflare&logoColor=white)](https://krikbuzz-live.prasunnandi118.workers.dev)
[![Alt Cloudflare Deployment](https://img.shields.io/badge/Alt%20Deployment-prasunnandi.workers.dev-0EA5E9?style=for-the-badge&logo=cloudflare&logoColor=white)](https://krikbuzz-live.prasunnandi.workers.dev)
[![GitHub Repo](https://img.shields.io/badge/GitHub-Prasunnandi%2Fkrikbuzz--live-0F172A?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Prasunnandi/krikbuzz-live)

---

## Live Demo & Deployments

| Environment | URL | Notes |
| --- | --- | --- |
| **Primary Live Demo (Cloudflare Main 118)** | https://krikbuzz-live.prasunnandi118.workers.dev | Always-live `demo` match, D1 + Durable Objects + Workers AI (`main` branch) |
| **Direct Live Match Centre** | https://krikbuzz-live.prasunnandi118.workers.dev/?view=live | Opens straight into the live scoreboard, swipeable mobile UI, and charts |
| **Secondary / Previous Cloudflare Deployment** | https://krikbuzz-live.prasunnandi.workers.dev | Earlier Cloudflare Workers deployment |
| **Source Repository** | https://github.com/Prasunnandi/krikbuzz-live | Public repository (`main` branch) |

---

## How It Works (Beginner-Friendly Technical Overview)

If you are new to real-time web systems, here is how **Krikbuzz Live** works from the moment a ball is bowled to the moment it updates on your phone:

1. **One Authoritative Match Writer (`MatchHub` Durable Object)**:
   - Every match (`demo`, `rcb-kkr`, `eng-sa`, `mi-csk`) has its own dedicated `MatchHub` instance on Cloudflare's edge.
   - A built-in alarm triggers every **~2.9 seconds** for the `demo` match, generates the next cricket ball, gives it a unique increasing sequence number (`seq = 1, 2, 3...`), and saves it inside `MatchHub`'s embedded **SQLite** database.
2. **Sub-Second WebSocket Fan-Out (`RelayHub` Shards)**:
   - Instead of making the client refresh the page every second, the browser opens a persistent **WebSocket** (`/ws?matchId=demo&since=<lastSeq>`).
   - Edge `RelayHub` shards (`relay-0` to `relay-3`) push every new ball to all connected phones and laptops in under a second (`< 250ms` typical edge latency).
3. **Zero Missed Balls After Network Drops (`?since=seq` Replay)**:
   - If your phone loses 4G/5G in a tunnel at ball `#120` and reconnects at `#124`, the browser automatically asks `/ws?...&since=120`.
   - The server reads `seq > 120` from SQLite and sends `#121, #122, #123, #124` in exact order **before** any live ball arrives.
4. **Zero-Hallucination Grounded AI ("Ask the Match")**:
   - LLMs sometimes invent cricket stats. To stop that, the backend builds a `VerifiedMatchFactSheet` directly from the stored SQLite balls and checks every number in the AI's reply against that fact sheet. If the match doesn't track a stat (like ball speed in km/h or weather), the AI refuses honestly instead of guessing.
5. **Mobile-First F3 Expressive UI + Desktop Match Centre**:
   - On **mobile (`< 768px`)**, fans get an app-like **F3 Material Expressive** stage card, 4 horizontal swipeable panes (`Overview`, `Charts`, `Predict`, `Lounge`), a **LinkedIn-style Stadium Lounge** chat, and a floating **Ask AI + Voice** drawer.
   - On **desktop (`md+`)**, fans get the dark-emerald stadium broadcast hero, collapsible Ball-by-Ball strip, expanded **Manhattan / Worm / Wagon Wheel** charts, live **Over Predictions & Leaderboard**, and a bottom-right **Messaging & Ask AI Dock**.

---

## Screenshots

### Desktop Experience
| Landing Page (Live Telemetry Hero) | Match Centre (F3 Broadcast Stage + Charts + Dock) |
| --- | --- |
| ![Desktop Landing Page](docs/screenshots/desktop-landing.png) | ![Desktop Match Centre](docs/screenshots/desktop-match.png) |

### Mobile Experience (`390×844`)
| Mobile Overview (F3 Stage + Crease Duel + Feed) | Mobile Lounge (LinkedIn-Style Chat + Inline Ask AI) |
| --- | --- |
| ![Mobile Overview](docs/screenshots/mobile-overview.png) | ![Mobile Lounge](docs/screenshots/mobile-lounge.png) |

---

## Architecture & Design Diagrams

- **Interactive Figma / FigJam Boards**:
  - [High-Level System Diagram Board](https://www.figma.com/board/YGfyZAzewGJZ3DMDfLOo3q)
  - [System Architecture & WebSocket Replay Board](https://www.figma.com/board/T1LDD2zzcROAKYHm4WmUww) ([Architecture Node](https://www.figma.com/board/T1LDD2zzcROAKYHm4WmUww?node-id=1-2) · [Sequence Node](https://www.figma.com/board/T1LDD2zzcROAKYHm4WmUww?node-id=2-55))
  - [Database ER Diagram Board](https://www.figma.com/board/HdfiVJgmwgqF0ljsg02BGW)
- **Downloaded High-Res PNG & Vector SVG Exports**: All diagrams are saved separately in [`docs/diagrams/`](docs/diagrams/) so every diagram is full-size and readable.

| Diagram | High-Res Figma PNG | Vector SVG | What It Shows |
| --- | --- | --- | --- |
| **High-Level System Diagram** | [Download `figma-high-level-system.png`](docs/diagrams/figma-high-level-system.png) | — | End-to-end client, Hono router, static assets, `RelayHub` pools, `MatchHub` alarm/ledger, D1 & AI |
| **System Architecture** | [Download `figma-architecture.png`](docs/diagrams/figma-architecture.png) | — | Client PWA, Hono Edge Router, `MatchHub` + `RelayHub` Durable Objects, D1, and Grounded AI |
| **Class & Module Diagram** | [Download `figma-class-diagram.png`](docs/diagrams/figma-class-diagram.png) | [Download `class-diagram.svg`](docs/diagrams/class-diagram.svg) | Backend Durable Object classes, shared TypeScript engines, `useMatchSocket`, and Mobile/Desktop UI modules |
| **WebSocket Replay Sequence** | [Download `figma-sequence.png`](docs/diagrams/figma-sequence.png) | [Download `ws-replay-sequence.svg`](docs/diagrams/ws-replay-sequence.svg) | How `?since=seq` recovers missed balls synchronously before live fan-out |
| **ER Data Model** | [Download `figma-erd.png`](docs/diagrams/figma-erd.png) | — | Cloudflare D1 global tables + MatchHub per-match SQLite tables |

### 1. System Architecture (FigJam Export)
![Krikbuzz Live System Architecture](docs/diagrams/figma-architecture.png)

### 2. Class & Module Diagram
![Class and Module Diagram](docs/diagrams/class-diagram.svg)

### 3. WebSocket Lossless Replay Sequence (FigJam Export)
![WebSocket Replay Sequence Diagram](docs/diagrams/figma-sequence.png)

### 4. Entity-Relationship (ER) Data Model (FigJam Export)
![Database ER Data Model Diagram](docs/diagrams/figma-erd.png)

> For the full 11-section engineering specification (including the Figma **High-Level System Diagram**), file-by-file directory map, security model, and 100,000-fan scaling plan, read [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## Tech Stack at a Glance

| Layer | Technology | Why We Chose It |
| --- | --- | --- |
| **Frontend UI** | React 19, TypeScript, Tailwind CSS v4, Motion, Lucide | Fast, responsive mobile-first PWA with smooth swipe gestures and 6 Light/Dark stadium themes |
| **API & Edge Router** | Cloudflare Workers + Hono | Runs close to users globally with near-zero cold start |
| **Realtime & State** | Cloudflare Durable Objects (`MatchHub` + `RelayHub` shards) | Single-threaded per-match ordering + WebSocket Hibernation + embedded SQLite |
| **Global Database** | Cloudflare D1 (SQLite) | Stores user accounts, match metadata, and Web Push subscriptions |
| **AI & Voice** | Workers AI (Llama 3.1), Gemini / Groq / OpenRouter, Whisper STT | Async 1-line ball commentary, grounded Q&A, chat moderation, and voice transcription |
| **Scale-Out Reference** | Node.js + `ws` + `ioredis` (`hub-redis/`) | Ready-to-run 2-instance Redis Pub/Sub cluster via Docker Compose |
| **Testing** | Vitest, Node Contract Suite, 50-Socket Load Test | Verifies scoring math, RBAC, WS replay, rate limits, and AI guardrails |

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

### Bonus & Advanced Systems Features
- **G1 · Scaled Live Updates (`RelayHub` Shards + Redis Pub/Sub)**: Splits live WebSocket connections across 4 `RelayHub` Durable Object shards (`relay-0..relay-3`) per match (`src/worker/relay-hub.ts`) so one server does not get overloaded. Also includes a 2-instance Node.js + `ws` + `ioredis` Pub/Sub setup in `hub-redis/` with `docker-compose.yml` for traditional server scaling.
- **G2 · AI Innings Summary (3 Highlights)**: Automatically writes and sends 3 key match highlights to all fans right when an innings ends.
- **Bonus · One-Tap Live Score Share Card (6 Templates)**: Creates a downloadable PNG match card (`src/react-app/components/ShareCardModal.tsx` and `src/react-app/lib/shareCard.ts`) showing the live score, overs, target, top scorer, your leaderboard rank, and the live link. Includes 6 selectable styles (with `Stadium Pass` as default) and one-tap Web Share on mobile and desktop.
- **Bonus · Offline Scorecard PWA**: Installs as an app on your phone or desktop and saves the latest scoreboard in `localStorage` via `public/sw.js`, so you can still view the scorecard even if your internet drops.
- **Bonus · Background Wicket Push Notifications**: Sends real push alerts for wickets even when the browser tab is closed, using RFC 8291 (`aes128gcm`) encryption and VAPID `ES256` keys (`src/worker/webpush.ts`).
- **Bonus · Voice "Ask the Match" (Mobile & Desktop)**: Lets you ask questions by speaking instead of typing. Uses the browser Web Speech API where available, or records WAV audio on mobile (`MediaRecorder`) and converts it to text via `POST /api/matches/:id/transcribe` (Gemini/Whisper), plus reads answers aloud with iOS-compatible TTS.
- **Live Win Probability & Match Charts**: Runs 1,500 quick match simulations (`src/shared/cricket.ts`) after every ball to show live win chances, a `P10–P90` projected score range on the Worm Chart, a Shot-Zone Wagon Wheel, floating crowd reactions, and Expected Value (`EV`) hints for over predictions.
- **Verified AI & Network Test Tools**:
  - **SHA-256 Ball Chain**: Both server and browser (`crypto.subtle`) link each ball to the previous one (`prevHash | seq | cycle | runs | wicket | score`) to prove no deliveries were missed or altered.
  - **AI Number Checker**: Every `/ask` reply tracks response time (`latencyMs`), `auditedNumbers`, and `hallucinationBlocked` status with source chips so you can verify the AI did not invent any stats.
  - **Built-in Stress & Replay Tests**: Includes a one-click **"Test Replay"** button to simulate a network drop and a live **16-Socket Benchmark** (`P50`/`P95`/`P99` latency) inside `SystemInspectorModal`.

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
cp .env.example .dev.vars   # or cp .dev.vars.example .dev.vars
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

---

## Feature Status Matrix

| Requirement | Status | Verification Evidence |
| --- | --- | --- |
| **M1 · Auth & Roles (`fan` / `admin`)** | Done (Live) | `POST /api/auth/signup`, `login`, `me`; server-enforced `401`/`403` on `/simulate` |
| **M2 · Sequenced Live Feed & Scorecard** | Done (Live) | Monotonic `seq`, legal-ball overs, CRR/RRR/batters/bowlers (`vitest` + `contract.mjs`) |
| **M3 · Sub-1s WebSocket Fan-Out & Replay** | Done (Live) | 50-client live load test passed (`avg=453ms, max=468ms`); 10-client `?since=seq` replay |
| **M4 · Over Predictions & Leaderboard** | Done (Live) | Auto-lock on first ball (`409`), duplicate block (`409`), `+10`/`+3` scoring |
| **M5 · Realtime Chat, 5/10s Limit & AI Mod** | Done (Live) | Sliding window `429` + deterministic & LLM moderation `422` (`contract.mjs`) |
| **M6 · Grounded AI Commentary & Ask Match** | Done (Live) | Async `ctx.waitUntil` commentary + numeric auditor & missing-stat refusal |
| **M7 · Mobile-First Responsive & Accessible UX** | Done (Live) | F3 mobile swipe deck + LinkedIn Lounge, Desktop Hero + Dock, skeletons, `aria-live` |
| **G1 · Scaled WebSocket Hub** | Done (Live) | 4-shard `RelayHub` DO fan-out + reference 2-instance `hub-redis/` Redis Pub/Sub |
| **G2 · AI Innings Summary (3 Highlights)** | Done (Live) | Generated automatically at innings end and broadcast over `/ws` |
| **Bonus · Wicket Web Push, Offline PWA, Voice Ask** | Done (Live) | VAPID `ES256` Web Push, Service Worker `v8` offline scorecard, mic/WAV + Whisper STT |

---

## AI Usage Log

### Runtime AI (Inside the Deployed App)
- **Cloudflare Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`) & Whisper STT**: Primary zero-config edge inference for 1-line ball commentary (`M6a`), grounded Q&A (`M6b`), chat abuse moderation (`M5`), innings highlights (`G2`), and mobile/desktop voice transcription (`/api/matches/:id/transcribe`).
- **Optional External Providers (`src/worker/ai.ts`)**: Supports `GEMINI_API_KEY`, `GROQ_API_KEY`, and `OPENROUTER_API_KEY` with automatic fallback to Workers AI and deterministic grounding so no request ever fails if an external key hits quota.
- **Anti-Hallucination Guardrail**: All `/ask` prompts receive only a server-computed `VerifiedMatchFactSheet`; every numeric token in LLM output is validated against `allowedNumbers` before returning.

### Development AI (How This Project Was Built)
- **AI Coding Assistant (Antigravity / Gemini)**: Used to scaffold the Cloudflare Workers + Hono backend, `MatchHub` & `RelayHub` Durable Objects, React 19 UI components, Playwright/contract verification scripts, and FigJam architecture diagrams.
- **Human Ownership & Verification**: Every requirement, API contract, WebSocket replay edge case, SQLite schema, and UI iteration (Desktop ScoreboardHero, Mobile F3 swipe deck, LinkedIn Lounge) was reviewed, tested live against `https://krikbuzz-live.prasunnandi118.workers.dev`, and verified via `vitest`, `contract.mjs`, and `ws-load-50.mjs`.
