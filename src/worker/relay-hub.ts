import { DurableObject } from "cloudflare:workers";
import type { BallEvent, WsServerMessage } from "../shared/types.ts";
import type { Env } from "./env.ts";

interface RelayWsAttachment {
  matchId: string;
  shardId: string;
  lastSentSeq: number;
}

export class RelayHub extends DurableObject<Env> {
  private matchId = "demo";
  private shardId = "relay-0";
  private matchCycle = 0;
  private pushedCount = 0;
  private recentBalls = new Map<number, BallEvent>();
  private reactionCooldowns = new WeakMap<WebSocket, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  async getShardStats(): Promise<{
    shardId: string;
    sockets: number;
    pushedCount: number;
    cachedBalls: number;
  }> {
    return {
      shardId: this.shardId,
      sockets: this.ctx.getWebSockets().length,
      pushedCount: this.pushedCount,
      cachedBalls: this.recentBalls.size,
    };
  }

  async pushBroadcast(
    message: WsServerMessage,
    meta?: { matchId?: string; shardId?: string }
  ): Promise<{ sockets: number }> {
    if (meta?.matchId) this.matchId = meta.matchId;
    if (meta?.shardId) this.shardId = meta.shardId;
    this.pushedCount += 1;

    if (message.type === "ball") {
      if (message.matchCycle !== this.matchCycle) {
        this.matchCycle = message.matchCycle;
        this.recentBalls.clear();
      }
      this.recentBalls.set(message.seq, message);
      if (this.recentBalls.size > 80) {
        const oldestKey = this.recentBalls.keys().next().value;
        if (oldestKey !== undefined) this.recentBalls.delete(oldestKey);
      }
    } else if (message.type === "match_reset") {
      this.matchCycle = message.matchCycle;
      this.recentBalls.clear();
    }

    const payload = JSON.stringify(message);
    const sockets = this.ctx.getWebSockets();
    for (const ws of sockets) {
      try {
        if (message.type === "ball") {
          const att = (ws.deserializeAttachment() as RelayWsAttachment | null) ?? {
            matchId: this.matchId,
            shardId: this.shardId,
            lastSentSeq: 0,
          };
          if (message.seq <= att.lastSentSeq) continue;
          ws.send(payload);
          ws.serializeAttachment({
            matchId: this.matchId,
            shardId: this.shardId,
            lastSentSeq: message.seq,
          } satisfies RelayWsAttachment);
        } else {
          ws.send(payload);
        }
      } catch {
        // Runtime cleans up disconnected sockets via webSocketClose/Error
      }
    }
    return { sockets: sockets.length };
  }

  async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected Upgrade: websocket", { status: 426 });
    }

    const url = new URL(request.url);
    const matchId = url.searchParams.get("matchId") || "demo";
    const shardParam = url.searchParams.get("resolvedShard") || url.searchParams.get("shard") || "relay-0";
    this.matchId = matchId;
    this.shardId = shardParam;

    const hasSince = url.searchParams.has("since");
    const rawSince = Number.parseInt(url.searchParams.get("since") ?? "0", 10);
    const since = Number.isFinite(rawSince) && rawSince > 0 ? rawSince : 0;

    // Fetch authoritative replay log from MatchHub while subscribing this shard for fan-out
    const matchStub = this.env.MATCH_HUB.getByName(matchId);
    const syncData = (await matchStub.subscribeRelayShard(
      this.shardId,
      hasSince ? since : null
    )) as {
      matchCycle: number;
      latestSeq: number;
      balls: BallEvent[];
    };

    if (syncData.matchCycle !== this.matchCycle) {
      this.matchCycle = syncData.matchCycle;
      this.recentBalls.clear();
    }

    // Merge authoritative SQLite replay rows with any concurrent push that arrived during RPC await
    const mergedMap = new Map<number, BallEvent>();
    for (const b of syncData.balls) {
      mergedMap.set(b.seq, b);
    }
    for (const b of this.recentBalls.values()) {
      if (b.matchCycle === syncData.matchCycle && (!hasSince || b.seq > since)) {
        mergedMap.set(b.seq, b);
      }
    }
    const orderedReplay = Array.from(mergedMap.values()).sort((a, b) => a.seq - b.seq);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);

    let maxSent = since;
    for (const ball of orderedReplay) {
      server.send(JSON.stringify(ball));
      if (ball.seq > maxSent) maxSent = ball.seq;
    }

    const effectiveLastSent = Math.max(maxSent, hasSince ? since : syncData.latestSeq);
    server.serializeAttachment({
      matchId: this.matchId,
      shardId: this.shardId,
      lastSentSeq: effectiveLastSent,
    } satisfies RelayWsAttachment);

    server.send(
      JSON.stringify({
        type: "sync_complete",
        latestSeq: Math.max(syncData.latestSeq, maxSent),
        replayed: orderedReplay.length,
      } satisfies WsServerMessage)
    );

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    try {
      const parsed = JSON.parse(message) as {
        type?: string;
        since?: number;
        emoji?: string;
        sender?: string;
        clientTs?: number;
      };
      if (parsed.type === "ping") {
        ws.send(
          JSON.stringify({
            type: "pong",
            ts: Date.now(),
            ...(typeof parsed.clientTs === "number" ? { clientTs: parsed.clientTs } : {}),
          })
        );
        return;
      }
      const att = (ws.deserializeAttachment() as RelayWsAttachment | null) ?? {
        matchId: this.matchId,
        shardId: this.shardId,
        lastSentSeq: 0,
      };
      const matchStub = this.env.MATCH_HUB.getByName(att.matchId || this.matchId);

      if (
        parsed.type === "reaction" &&
        (parsed.emoji === "🔥" ||
          parsed.emoji === "🏏" ||
          parsed.emoji === "👏" ||
          parsed.emoji === "😱")
      ) {
        const now = Date.now();
        const prev = this.reactionCooldowns.get(ws) ?? 0;
        if (now - prev < 250) return;
        this.reactionCooldowns.set(ws, now);
        const sender =
          typeof parsed.sender === "string" && parsed.sender.trim()
            ? parsed.sender.trim().slice(0, 28)
            : "Fan";
        await matchStub.relayReactionFromEdge(parsed.emoji, sender);
        return;
      }

      if (parsed.type === "sync" && typeof parsed.since === "number") {
        const safeSince = Math.max(0, Math.floor(parsed.since));
        const res = (await matchStub.getBallsSince(safeSince)) as { balls: BallEvent[] };
        let maxSent = safeSince;
        for (const ball of res.balls) {
          ws.send(JSON.stringify(ball));
          if (ball.seq > maxSent) maxSent = ball.seq;
        }
        ws.serializeAttachment({
          matchId: att.matchId,
          shardId: att.shardId,
          lastSentSeq: maxSent,
        } satisfies RelayWsAttachment);
        ws.send(
          JSON.stringify({
            type: "sync_complete",
            latestSeq: Math.max(att.lastSentSeq, maxSent),
            replayed: res.balls.length,
          } satisfies WsServerMessage)
        );
      }
    } catch {
      // Ignore malformed client WS messages
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      ws.close(code, reason);
    } else {
      ws.close();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "WebSocket error");
    } catch {
      // ignore
    }
  }
}
