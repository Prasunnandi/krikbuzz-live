# Architecture Overview — Krikbuzz Live

This document serves as a living engineering reference designed to equip developers and agents with a clear, complete understanding of Krikbuzz Live's architecture, data flow, and scaling model from day one.

---

## 1. Project Structure

```text
krikbuzz-live/
├── src/
│   ├── react-app/                 # Frontend SPA + PWA (React 19, Vite, Tailwind CSS v4)
│   │   ├── components/            # Modular UI components
│   │   │   ├── MobileMatchShell.tsx   # Mobile (<768px) F3 Expressive Stage + 4-pane swipe deck
│   │   │   ├── ScoreboardHero.tsx     # Desktop dark-emerald stadium broadcast stage
│   │   │   ├── ScorecardPanel.tsx     # Batting/bowling tables, Manhattan, Worm & Phase charts
│   │   │   ├── WagonWheelCard.tsx     # Shot-zone wagon wheel derived from ball text
│   │   │   ├── BallFeed.tsx           # Windowed ball-by-ball commentary feed with filters
│   │   │   ├── PredictionsPanel.tsx   # Over bucket voting (0-5, 6-10, 11+) & leaderboard
│   │   │   ├── FanChatPanel.tsx       # Desktop chat & LinkedIn-style mobile Stadium Lounge
│   │   │   ├── AskMatchPanel.tsx      # Grounded AI Q&A + Voice capture + TTS
│   │   │   ├── DesktopMessagingDock.tsx # LinkedIn-style bottom-right desktop chat/AI dock
│   │   │   ├── LandingPage.tsx        # Animated stadium entry & live match selector
│   │   │   ├── HeaderBar.tsx          # Top navigation, WS status pill, replay test, theme & install
│   │   │   ├── ShareCardModal.tsx     # 6-template HTML Canvas match share studio
│   │   │   ├── SystemInspectorModal.tsx # Live shard inspector, SHA-256 ledger & 16-WS benchmark
│   │   │   ├── AdminControls.tsx      # Admin ball simulator controls
│   │   │   ├── AuthModal.tsx          # Signup / Login modal
│   │   │   ├── InstallAppModal.tsx    # Cross-platform PWA install instructions
│   │   │   ├── ThemePicker.tsx        # 6 Light & Dark broadcast color themes
│   │   │   └── BrandLogo.tsx          # Custom Krikbuzz Live SVG emblem
│   │   ├── hooks/
│   │   │   ├── useMatchSocket.ts      # WebSocket client, ?since=seq replay, SLA & incremental SHA-256
│   │   │   └── usePwaInstall.ts       # BeforeInstallPrompt & iOS standalone detector
│   │   ├── lib/
│   │   │   ├── api.ts                 # Typed REST client & offline localStorage cache
│   │   │   ├── cricketSfx.ts          # Real recorded bat/stump/crowd WAV SFX player
│   │   │   ├── shareCard.ts           # Canvas match card renderer
│   │   │   └── themes.ts              # Theme tokens & persistence
│   │   ├── styles/index.css           # Tailwind v4 variables, themes & .m02-stadium-stage
│   │   ├── App.tsx                    # Root view router, lazy modals & responsive shell
│   │   └── main.tsx                   # React entry & Service Worker registration
│   ├── shared/                    # Isomorphic TypeScript logic shared by Worker & Client
│   │   ├── types.ts                   # BallEvent, MatchScorecard, ChatMessage, WS message types
│   │   ├── cricket.ts                 # Scoring engine, Monte Carlo sim, SHA-256 payload, EV math
│   │   ├── ai-grounding.ts            # VerifiedMatchFactSheet, refusal detector & numeric auditor
│   │   ├── simulator.ts               # Markov cricket delivery generator & fixture templates
│   │   └── stadium-chat.ts            # Hinglish crowd chat generator for live match ambiance
│   └── worker/                    # Backend Edge API & Stateful Coordinators (Cloudflare Workers)
│       ├── index.ts                   # Hono API router (/api/*) & WebSocket shard dispatcher (/ws)
│       ├── match-hub.ts               # MatchHub Durable Object (authoritative writer + SQLite + Alarm)
│       ├── relay-hub.ts               # RelayHub Durable Object (horizontal sharded WS fan-out)
│       ├── auth.ts                    # PBKDF2-SHA256 hashing & HMAC-SHA256 JWT auth/RBAC
│       ├── db.ts                      # Cloudflare D1 schema initialization & queries
│       ├── ai.ts                      # Workers AI / Gemini / Groq / OpenRouter commentary, Q&A, STT, mod
│       ├── webpush.ts                 # RFC 8291 Web Push encryption + VAPID ES256 signing
│       └── env.ts                     # Worker & Durable Object bindings type definitions
├── hub-redis/                     # G1 Reference 2-Instance Node.js + Redis Pub/Sub Hub
│   ├── server.mjs
│   ├── verify-pubsub.mjs
│   └── docker-compose.yml
├── migrations/
│   └── 0001_init.sql                  # Cloudflare D1 initial migration (users, matches, push)
├── public/                        # Static PWA manifest, icons, sw.js (v8), and WAV sound effects
├── docs/
│   ├── diagrams/                      # Downloadable SVG architecture, class, sequence & ER diagrams
│   └── screenshots/                   # Live Desktop & Mobile screenshots
├── scripts/dev-local.mjs              # Local development runner
├── tests/                             # Unit, contract, 50-client WS load, and advanced tests
├── wrangler.jsonc                     # Cloudflare Workers, D1, DO & Assets configuration
├── vite.config.ts                     # Vite + React + Tailwind v4 + Cloudflare plugin config
├── README.md                          # Project overview, live links & quick start
└── ARCHITECTURE.md                    # This document
```

---

## 2. High-Level System Diagram

- **Interactive Figma / FigJam Boards**:
  - [High-Level System Diagram Board](https://www.figma.com/board/YGfyZAzewGJZ3DMDfLOo3q)
  - [System Architecture & Sequence Board](https://www.figma.com/board/T1LDD2zzcROAKYHm4WmUww) ([Architecture Node](https://www.figma.com/board/T1LDD2zzcROAKYHm4WmUww?node-id=1-2) · [Sequence Node](https://www.figma.com/board/T1LDD2zzcROAKYHm4WmUww?node-id=2-55))
  - [Database ER Diagram Board](https://www.figma.com/board/HdfiVJgmwgqF0ljsg02BGW)
- **Downloaded Separate High-Res Exports**:
  - [High-Level System Diagram PNG (`docs/diagrams/figma-high-level-system.png`)](docs/diagrams/figma-high-level-system.png)
  - [System Architecture PNG (`docs/diagrams/figma-architecture.png`)](docs/diagrams/figma-architecture.png)
  - [Class & Module Diagram PNG (`docs/diagrams/figma-class-diagram.png`)](docs/diagrams/figma-class-diagram.png) · [SVG](docs/diagrams/class-diagram.svg)
  - [WebSocket Replay Sequence PNG (`docs/diagrams/figma-sequence.png`)](docs/diagrams/figma-sequence.png) · [SVG](docs/diagrams/ws-replay-sequence.svg)
  - [Database ER Diagram PNG (`docs/diagrams/figma-erd.png`)](docs/diagrams/figma-erd.png)

![High-Level System Diagram](docs/diagrams/figma-high-level-system.png)

---

## 3. Core Components

### 3.1. Frontend
- **Name**: Krikbuzz Live Web & Mobile PWA (`src/react-app/`)
- **Description**: Responsive cricket match centre adapting between a desktop broadcast console (`md+`) and a mobile-first F3 Material Expressive swipe deck (`<768px`) with LinkedIn-style Stadium Lounge, offline scorecard caching, and voice Q&A.
- **Technologies**: React 19, TypeScript, Tailwind CSS v4, Motion (`motion/react`), Lucide Icons, WebCrypto API, Service Worker (`public/sw.js`).
- **Deployment**: Cloudflare Workers Static Assets (`dist/client`).

### 3.2. Backend Services

#### 3.2.1. Edge API & WebSocket Router (`src/worker/index.ts`)
- **Name**: Hono Edge Gateway
- **Description**: Handles REST endpoints (`/api/auth/*`, `/api/matches/*`, `/api/notifications/*`), enforces JWT authentication and admin RBAC, and hashes incoming WebSocket connections across `RelayHub` shards (`relay-0..relay-3`).
- **Technologies**: Cloudflare Workers, Hono, WebCrypto (`PBKDF2`, `HMAC-SHA256`).
- **Deployment**: Cloudflare Workers (`https://krikbuzz-live.prasunnandi118.workers.dev`).

#### 3.2.2. Authoritative Match Coordinator (`src/worker/match-hub.ts`)
- **Name**: `MatchHub` Durable Object
- **Description**: Single-threaded writer per `matchId`. Runs the 2.9s `alarm()` simulator, assigns strictly monotonic `seq` IDs, computes SHA-256 ledger hashes, settles over predictions, enforces 5 msg / 10s chat rate limits, and triggers async AI commentary + Web Push wicket alerts.
- **Technologies**: Cloudflare Durable Objects, Embedded SQLite (`SqlStorage`), Durable Object Alarms.
- **Deployment**: Cloudflare Durable Objects (`MATCH_HUB`).

#### 3.2.3. Horizontal Fan-Out Relay (`src/worker/relay-hub.ts` & `hub-redis/`)
- **Name**: `RelayHub` Durable Object Shards & Redis Pub/Sub Reference Hub
- **Description**: Holds hibernating WebSocket client pools across 4 edge shards per match, syncs missed balls (`seq > since`) from `MatchHub` on upgrade, and fans out live deliveries without overloading the primary writer.
- **Technologies**: Durable Object WebSocket Hibernation, plus Node.js + `ws` + `ioredis` in `hub-redis/`.
- **Deployment**: Cloudflare Durable Objects (`RELAY_HUB`) / Docker Compose (`hub-redis/`).

---

## 4. Data Stores

### 4.1. Global Relational Store
- **Name**: Cloudflare D1 (`krikbuzz-db`)
- **Type**: Serverless SQLite (D1)
- **Purpose**: Stores cross-match global entities that survive individual Durable Object cycles.
- **Key Tables**: `users`, `matches`, `push_subscriptions`, `vapid_keys` (`migrations/0001_init.sql`).

### 4.2. Per-Match Embedded Ledger
- **Name**: `MatchHub` Durable Object SQLite (`SqlStorage`)
- **Type**: Co-located SQLite inside each `MatchHub` instance
- **Purpose**: Zero-network-hop transactional storage for deliveries, over predictions, fan chat, and innings summaries.
- **Key Tables**: `balls`, `predictions`, `chat_messages`, `innings_summaries`, `meta`.

---

## 5. External Integrations / APIs
- **LLM & Speech Providers (`src/worker/ai.ts`)**: Cloudflare Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`, Whisper STT), with optional Gemini, Groq, and OpenRouter fallbacks via REST `fetch` for async commentary, grounded Q&A, chat moderation, and voice transcription.
- **Browser Web Push Endpoints (`src/worker/webpush.ts`)**: Standard RFC 8291 (`aes128gcm`) + VAPID `ES256` push delivery to FCM / Apple / Mozilla push services when a wicket falls.

---

## 6. Deployment & Infrastructure
- **Cloud Provider**: Cloudflare Workers (`krikbuzz-live.prasunnandi118.workers.dev`)
- **Key Services Used**: Cloudflare Workers, Durable Objects (`MatchHub`, `RelayHub`), Cloudflare D1 (`krikbuzz-db`), Workers AI (`AI`), Cron Triggers (`*/5 * * * *` keep-alive for `demo`), Workers Static Assets.
- **Build & Deploy**: `vite build && wrangler deploy --durable-objects-code-update-mode=immediate`.
- **Observability**: Enabled in `wrangler.jsonc` (`observability.enabled = true`, traces enabled) + client-side `DeliverySlaTelemetry` (P50 / P95 / Max ms & zero-gap counter).

---

## 7. Security Considerations
- **Authentication**: Salted `PBKDF2-SHA256` password hashes and stateless `HMAC-SHA256` Bearer JWTs (`src/worker/auth.ts`).
- **Authorization (RBAC)**: Public signups are always forced to role `"fan"`; `/api/matches/:id/simulate` strictly requires `"admin"` (`401` if unauthenticated, `403` if fan).
- **Input & Abuse Guards**: Chat is protected by both a sliding `5 msg / 10s` rate limiter (`429`) and deterministic + LLM safety moderation (`422`); predictions enforce atomic slot locking (`409`).
- **Data Integrity**: Each ball carries a `ballHash` chained to `prevHash` (`SHA-256`) verified incrementally on the client via WebCrypto.

---

## 8. Development & Testing Environment
- **Local Setup**: `npm install && cp .dev.vars.example .dev.vars && npm run build && npm run dev:local` (boots at `http://127.0.0.1:8787`).
- **Testing Frameworks & Suites**:
  - `npm run typecheck` (`tsc --noEmit`)
  - `npm test` (`vitest run` — unit tests in `tests/engine.test.ts`)
  - `npm run test:contract` (`node tests/contract.mjs` — REST & WebSocket contract verification)
  - `npm run test:load` (`node tests/ws-load-50.mjs` — 50 concurrent WS clients `<1s` + reconnect replay)
  - `node tests/advanced.mjs` — Demo loop cadence, G2 innings summary, G1 Redis Pub/Sub

---

## 9. How a Reconnecting Fan Gets Missed Balls Without Gaps or Duplicates

1. **Monotonic Global Sequence (`seq`)**:
   Every delivery stored in `MatchHub`'s SQLite `balls` table receives a strictly monotonically increasing integer primary key `seq` (`1, 2, 3, ...`). Even when the `demo` match completes 10 overs and loops into a new fixture cycle (`match_cycle = N + 1`), `seq` **never resets**.
2. **Single-Threaded Ordering & Synchronous Replay Before Live Push**:
   Because each `matchId` maps deterministically to one `MatchHub` Durable Object (`env.MATCH_HUB.getByName(matchId)`), all ball writes and WebSocket upgrades serialize through the same single-threaded coordinator:
   - On `/ws?matchId=<id>&since=<seq>`, `MatchHub.fetch()` calls `this.ctx.acceptWebSocket(server)`, queries `SELECT * FROM balls WHERE seq > ? ORDER BY seq ASC` synchronously, and sends every missed ball over `server` **before** returning `101 Switching Protocols`.
   - It records `lastSentSeq` in `server.serializeAttachment({ matchId, lastSentSeq })` and emits `{ type: "sync_complete", latestSeq, replayed }`.
3. **Deduplication on Broadcast**:
   When a live ball arrives (`emitNextBall`), `broadcast()` reads each socket's `deserializeAttachment().lastSentSeq` and skips any socket where `ball.seq <= lastSentSeq`, preventing duplicates during the replay-to-live boundary.
4. **Client State Reconstruction**:
   On the client (`src/react-app/hooks/useMatchSocket.ts`), `lastSeqRef` tracks the highest processed `seq`. On network drop or `online` recovery, the client reconnects with `?since=${lastSeqRef.current}` and deterministically rebuilds the scorecard via `buildMatchScorecard()`.

---

## 10. How We Stop the AI From Inventing Stats (Zero-Hallucination Guardrails)

1. **Non-Blocking Ball Commentary (`M6a`)**:
   - `emitNextBall()` inserts the ball into SQLite and fans out `{ type: "ball", ... }` immediately (`< 20ms`), seeding a deterministic data-only commentary line first.
   - `this.ctx.waitUntil(enrichBallCommentaryAsync(ball))` invokes the LLM asynchronously with **only** the structured ball JSON (`over`, `striker`, `bowler`, `runsOffBat`, `extras`, `wicketType`, `shotType`, `teamScore/teamWickets`).
   - Any numeric token in the LLM output is checked against numbers present in that single ball's JSON before replacing the commentary and broadcasting `{ type: "commentary", seq, commentary }`.
2. **Grounded "Ask the Match" (`M6b`)**:
   - `buildVerifiedFactSheet()` (`src/shared/ai-grounding.ts`) computes all batting, bowling, extras, boundary, over-by-over, target, and run-rate figures directly from stored `balls` and populates an `allowedNumbers` set.
   - `detectUntrackedQuestion()` intercepts questions asking for telemetry outside our data model (`ball speed km/h`, `weather`, `DRS/Hawk-Eye`, `umpires`, `career stats`) and refuses immediately with a clear explanation of what IS tracked.
   - When the LLM generates an answer from `VERIFIED_MATCH_DATA`, `validateLlmAnswerGrounding()` extracts every numeric token in the LLM response; if any stat/number is absent from `allowedNumbers`, the system discards the ungrounded generation and falls back to `answerMatchQuestionDeterministic()`.

---

## 11. What Breaks First at 100,000 Concurrent Fans (and Future Roadmap)

At **100,000 concurrent fans watching one match (`demo`)**:

1. **First Bottleneck — Single-Coordinator WebSocket Fan-Out & Serialization CPU**:
   - A single `MatchHub` Durable Object (or single Node process) looping `JSON.stringify` + 100,000 `ws.send()` calls per delivery will hit single-thread CPU saturation and memory limits (128 MB per DO isolate), pushing tail fan-out latency past the 1s SLA.
   - **Implemented & Scale-Out Design**: We implemented a **2-tier sharded fan-out tree** directly on Cloudflare Workers (`RelayHub` DO shards `relay-0..relay-3` fed asynchronously via `MatchHub` `ctx.waitUntil` RPC) alongside `hub-redis/server.mjs` (Redis Pub/Sub across multi-instance Node servers). At 100k fans, expanding `RelayHub` shards from 4 to 64–128 keeps ~800–1,500 sockets per isolate with `O(1)` authoritative write work.
2. **Second Bottleneck — Thundering Herd Reconnect Replay (`since=<seq>`)**:
   - If a regional network blip drops 50,000 fans simultaneously, 50,000 `/ws?since=...` connections hitting SQLite at the exact same second will saturate read IOPS.
   - **Roadmap Fix**: Cache immutable recent-ball pages / replay windows (`since` bucketed in edge KV / CDN / Redis `LRANGE`) and use jittered exponential backoff on client reconnects so edge nodes serve replay bursts from RAM instead of hitting the primary database.
3. **Third Bottleneck — Chat & Prediction Write Amplification**:
   - 100,000 fans submitting predictions or chat in a 10s window creates hot-row contention on SQLite / D1.
   - **Roadmap Fix**: Shard chat moderation workers statelessly, batch-insert chat/predictions via queues, and maintain leaderboard top-K in Redis Sorted Sets (`ZADD`/`ZREVRANGE`) or sharded accumulators rather than scanning all rows on every over settle.

---

## 12. Key Architectural Trade-offs

| Decision | Chosen Approach | Alternative Considered | Why / Trade-off |
| --- | --- | --- | --- |
| **Per-Match Writer State** | Single-threaded `MatchHub` Durable Object + co-located SQLite | Central PostgreSQL + polling/locking | Zero network hop between writer & DB guarantees monotonic `seq` and synchronous `?since=seq` replay; trades off single-thread CPU at extreme fan-out, which `RelayHub` shards solve |
| **WebSocket Fan-Out** | 4 `RelayHub` DO shards + `hub-redis/` Redis Pub/Sub reference | Single WebSocket server | Isolates socket memory/CPU from the authoritative writer and scales horizontally by adding shards |
| **AI Commentary Latency** | Immediate deterministic line + async `ctx.waitUntil` LLM upgrade | Blocking ball emit on LLM response | Guarantees `< 500ms` ball delivery even if an external LLM takes 2–3 seconds |
| **Ask the Match Grounding** | `VerifiedMatchFactSheet` + numeric token auditor + deterministic fallback | Raw RAG / unconstrained LLM prompt | Eliminates hallucinated runs/wickets/speeds at the cost of strictly refusing untracked telemetry |
| **Mobile Navigation** | F3 4-pane horizontal swipe deck + LinkedIn Lounge + Ask AI FAB/drawer | 5-tab bottom nav + stacked cards | Eliminates outer page scroll and floating-button overlap on 390px screens while keeping live score pinned |

---

## 13. Project Identification & Glossary

- **Project Name**: Krikbuzz Live
- **Repository URL**: https://github.com/Prasunnandi/krikbuzz-live
- **Live Deployment (Main 118)**: https://krikbuzz-live.prasunnandi118.workers.dev
- **Secondary Deployment**: https://krikbuzz-live.prasunnandi.workers.dev
- **Last Updated**: 2026-12-27

### Glossary / Acronyms
- **DO**: Cloudflare Durable Object (strongly consistent single-writer actor with co-located SQLite).
- **D1**: Cloudflare's serverless SQLite database.
- **PWA**: Progressive Web App (installable, offline-capable web application via `sw.js`).
- **CRR / RRR**: Current Run Rate / Required Run Rate.
- **EV**: Expected Value (predicted points from the Monte Carlo over distribution).
- **SLA**: Service-Level Agreement (delivery latency targets tracked via P50/P95/Max ms).
- **VAPID**: Voluntary Application Server Identification (RFC 8292 standard for Web Push).
