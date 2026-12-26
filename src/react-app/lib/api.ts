import type {
  AskAuditTrace,
  AskCitation,
  AuthResponse,
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchInfo,
  MatchScorecard,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
  RelayShardInfo,
} from "../../shared/types.ts";

export class ApiError extends Error {
  status: number;
  code?: string;
  retryAfterMs?: number;

  constructor(message: string, status: number, extra?: { code?: string; retryAfterMs?: number }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = extra?.code;
    this.retryAfterMs = extra?.retryAfterMs;
  }
}

const TOKEN_KEY = "krikbuzz_auth_token";
const USER_KEY = "krikbuzz_auth_user";

export function loadStoredAuth(): { token: string | null; user: PublicUser | null } {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    const user = rawUser ? (JSON.parse(rawUser) as PublicUser) : null;
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function saveStoredAuth(token: string | null, user: PublicUser | null): void {
  try {
    if (token && user) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    // ignore quota errors
  }
}

export interface MatchSnapshotPayload {
  match: MatchInfo;
  scorecard: MatchScorecard;
  inningsSummaries: InningsSummaryRecord[];
  leaderboard: LeaderboardEntry[];
  chat: ChatMessage[];
  recentBalls: BallEvent[];
  connectedClients: number;
  cachedAt?: string;
}

export function saveOfflineSnapshot(matchId: string, payload: MatchSnapshotPayload): void {
  try {
    localStorage.setItem(
      `krikbuzz_offline_${matchId}`,
      JSON.stringify({ ...payload, cachedAt: new Date().toISOString() })
    );
  } catch {
    // ignore
  }
}

export function loadOfflineSnapshot(matchId: string): MatchSnapshotPayload | null {
  try {
    const raw = localStorage.getItem(`krikbuzz_offline_${matchId}`);
    return raw ? (JSON.parse(raw) as MatchSnapshotPayload) : null;
  } catch {
    return null;
  }
}

const OFFLINE_MATCHES_KEY = "krikbuzz_offline_matches_v1";

export function saveOfflineMatches(matches: MatchInfo[]): void {
  try {
    if (matches.length > 0) {
      localStorage.setItem(OFFLINE_MATCHES_KEY, JSON.stringify(matches));
    }
  } catch {
    // ignore quota errors
  }
}

export function loadOfflineMatches(): MatchInfo[] {
  try {
    const raw = localStorage.getItem(OFFLINE_MATCHES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MatchInfo[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const fallback: MatchInfo[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("krikbuzz_offline_") && key !== OFFLINE_MATCHES_KEY) {
        const snapRaw = localStorage.getItem(key);
        if (snapRaw) {
          const snap = JSON.parse(snapRaw) as MatchSnapshotPayload;
          if (snap?.match?.id) fallback.push(snap.match);
        }
      }
    }
    return fallback;
  } catch {
    return [];
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { token?: string | null; timeoutMs?: number } = {}
): Promise<T> {
  const { token, headers, timeoutMs, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has("Content-Type") && rest.body) {
    reqHeaders.set("Content-Type", "application/json");
  }
  if (token) {
    reqHeaders.set("Authorization", `Bearer ${token}`);
  }

  let controller: AbortController | null = null;
  let timerId: number | null = null;
  let signal = rest.signal;
  if (!signal && timeoutMs && timeoutMs > 0) {
    controller = new AbortController();
    signal = controller.signal;
    timerId = window.setTimeout(() => controller?.abort(), timeoutMs);
  }

  let res: Response;
  try {
    res = await fetch(path, { ...rest, headers: reqHeaders, signal });
  } finally {
    if (timerId !== null) window.clearTimeout(timerId);
  }
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { error: text || `Request failed with status ${res.status}` };
  }

  if (!res.ok) {
    throw new ApiError(
      typeof data.error === "string" ? data.error : `HTTP ${res.status}`,
      res.status,
      {
        code: typeof data.code === "string" ? data.code : undefined,
        retryAfterMs: typeof data.retryAfterMs === "number" ? data.retryAfterMs : undefined,
      }
    );
  }
  return data as T;
}

export const api = {
  health: () => requestJson<{ status: string }>("/api/health"),

  signup: (payload: { email: string; password: string; name: string }) =>
    requestJson<AuthResponse>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  me: (token: string) => requestJson<{ user: PublicUser }>("/api/auth/me", { token }),

  listMatches: () => requestJson<{ matches: MatchInfo[] }>("/api/matches", { timeoutMs: 4500 }),

  getMatchSnapshot: (matchId: string) =>
    requestJson<MatchSnapshotPayload>(`/api/matches/${encodeURIComponent(matchId)}`, {
      timeoutMs: 5000,
    }),

  getBallsSince: (matchId: string, since: number) =>
    requestJson<{ balls: BallEvent[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
    ),

  getPredictions: (matchId: string, token: string) =>
    requestJson<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      { token }
    ),

  submitPrediction: (
    matchId: string,
    token: string,
    payload: { innings: number; over: number; bucket: PredictionBucket }
  ) =>
    requestJson<{ prediction: PredictionRecord }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      {
        method: "POST",
        token,
        body: JSON.stringify(payload),
      }
    ),

  getLeaderboard: (matchId: string) =>
    requestJson<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
    ),

  postChat: (matchId: string, token: string, text: string) =>
    requestJson<{ message: ChatMessage }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      {
        method: "POST",
        token,
        body: JSON.stringify({ text }),
      }
    ),

  askMatch: (matchId: string, question: string) =>
    requestJson<{
      answer: string;
      grounded: boolean;
      provider: string;
      auditTrace?: AskAuditTrace;
      citations?: AskCitation[];
    }>(
      `/api/matches/${encodeURIComponent(matchId)}/ask`,
      {
        method: "POST",
        body: JSON.stringify({ question }),
      }
    ),

  simulate: (matchId: string, token: string, payload: Record<string, unknown> = {}) =>
    requestJson<{ simulated?: number; ball?: BallEvent; scorecard: MatchScorecard }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      {
        method: "POST",
        token,
        body: JSON.stringify(payload),
      }
    ),

  getVapidPublicKey: () =>
    requestJson<{ publicKey: string; subject: string; webPushSupported: boolean }>(
      "/api/notifications/vapid-public-key"
    ),

  subscribePush: (
    matchId: string,
    subscription: string | { endpoint: string; keys?: { p256dh?: string; auth?: string } },
    token?: string | null
  ) => {
    const payload =
      typeof subscription === "string"
        ? { matchId, endpoint: subscription }
        : { matchId, endpoint: subscription.endpoint, keys: subscription.keys };
    return requestJson<{ subscribed: boolean; mode?: "web-push" | "local-sw" }>(
      "/api/notifications/subscribe",
      {
        method: "POST",
        token,
        body: JSON.stringify(payload),
      }
    );
  },

  unsubscribePush: (endpoint: string) =>
    requestJson<{ unsubscribed: boolean }>("/api/notifications/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint }),
    }),

  transcribeVoice: async (
    matchId: string,
    audioBlob: Blob
  ): Promise<{ transcript: string; provider: string }> => {
    const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/transcribe`, {
      method: "POST",
      headers: {
        "Content-Type": audioBlob.type || "audio/webm",
      },
      body: audioBlob,
    });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = { error: text };
    }
    if (!res.ok) {
      throw new ApiError(
        typeof data.error === "string" ? data.error : `Transcription failed (${res.status})`,
        res.status,
        data
      );
    }
    return data as { transcript: string; provider: string };
  },

  getSystemDiagnostics: (matchId: string) =>
    requestJson<{
      matchId: string;
      matchCycle: number;
      latestSeq: number;
      latestHash?: string;
      connectedClients: number;
      directClients?: number;
      simPaused: boolean;
      intervalMs: number;
      topology?: {
        mode: string;
        shardCount: number;
        shards: RelayShardInfo[];
      };
      aiPipeline: {
        commentaryModel: string;
        moderationModel: string;
        workersAiBound: boolean;
        geminiInteractionsConfigured: boolean;
        groqConfigured: boolean;
        groundingMode: string;
      };
      factSheet: Record<string, unknown>;
    }>(`/api/matches/${encodeURIComponent(matchId)}/system`),
};
