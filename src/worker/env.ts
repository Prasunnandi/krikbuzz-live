import type { MatchHub } from "./match-hub.ts";
import type { RelayHub } from "./relay-hub.ts";

export interface Env {
  DB: D1Database;
  MATCH_HUB: DurableObjectNamespace<MatchHub>;
  RELAY_HUB?: DurableObjectNamespace<RelayHub>;
  ASSETS: Fetcher;
  AI: Ai;
  APP_NAME?: string;
  DEMO_BALL_INTERVAL_MS?: string;
  DEMO_OVERS_LIMIT?: string;
  JWT_SECRET?: string;
  ADMIN_SEED_PASSWORD?: string;
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
  VAPID_SUBJECT?: string;
}
