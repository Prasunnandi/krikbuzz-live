import { DurableObject } from "cloudflare:workers";
import {
  buildMatchScorecard,
  computeBallSha256,
  computeBucket,
  isOverLockedForPrediction,
  isValidBucket,
  scorePrediction,
} from "../shared/cricket.ts";
import {
  FIXTURE_PRESETS,
  generateGroundedInningsSummary,
  getFixturePreset,
  simulateNextBall,
  type SimulateBallOverride,
} from "../shared/simulator.ts";
import {
  buildInitialSeedChat,
  buildLiveStadiumChatMessage,
  INITIAL_LEADERBOARD_SEED,
  pickCrowdOverPredictions,
} from "../shared/stadium-chat.ts";
import type {
  BallEvent,
  ChatMessage,
  ChatReactionEmoji,
  ExtraType,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchScorecard,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
  RelayShardInfo,
  UserRole,
  WicketType,
  WsServerMessage,
} from "../shared/types.ts";
import {
  answerAskMatch,
  generateAiBallCommentary,
  generateAiInningsSummary,
  moderateChatMessage,
} from "./ai.ts";
import { buildVerifiedFactSheet } from "../shared/ai-grounding.ts";
import type { Env } from "./env.ts";
import { sendWicketPushNotifications } from "./webpush.ts";

interface SqlBallRow {
  [key: string]: SqlStorageValue;
  seq: number;
  match_cycle: number;
  innings: number;
  over_num: number;
  ball_in_over: number;
  over_display: string;
  is_legal: number;
  runs_off_bat: number;
  extras: number;
  extra_type: string | null;
  total_runs: number;
  is_wicket: number;
  wicket_type: string | null;
  striker: string;
  non_striker: string;
  bowler: string;
  dismissed_batter: string | null;
  batting_team: string;
  bowling_team: string;
  team_score: number;
  team_wickets: number;
  run_rate: number;
  shot_type: string;
  commentary: string;
  ai_commentary: number;
  prev_hash: string | null;
  ball_hash: string | null;
  created_at: string;
}

interface SqlPredictionRow {
  [key: string]: SqlStorageValue;
  id: string;
  match_cycle: number;
  user_id: string;
  user_name: string;
  innings: number;
  over_num: number;
  bucket: string;
  points: number | null;
  actual_runs: number | null;
  actual_bucket: string | null;
  created_at: string;
  settled_at: string | null;
}

interface SqlLeaderboardRow {
  [key: string]: SqlStorageValue;
  user_id: string;
  user_name: string;
  points: number;
  exact_hits: number;
  near_hits: number;
  total_predictions: number;
}

interface SqlChatRow {
  [key: string]: SqlStorageValue;
  id: string;
  user_id: string;
  user_name: string;
  user_role: string;
  text: string;
  created_at: string;
}

interface SqlInningsSummaryRow {
  [key: string]: SqlStorageValue;
  id: string;
  match_cycle: number;
  innings: number;
  batting_team: string;
  score: string;
  overs: string;
  summary: string;
  highlights_json: string;
  created_at: string;
}

interface WsAttachment {
  matchId: string;
  lastSentSeq: number;
}

export interface HubMatchConfig {
  matchId: string;
  oversLimit: number;
  isAlwaysLive: boolean;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  intervalMs: number;
}

export interface DoRpcResponse {
  status: number;
  body: Record<string, unknown>;
}

function rowToBall(row: SqlBallRow, matchId: string): BallEvent {
  return {
    type: "ball",
    seq: row.seq,
    matchId,
    matchCycle: row.match_cycle,
    innings: row.innings,
    over: row.over_num,
    ball: row.ball_in_over,
    overDisplay: row.over_display,
    isLegal: row.is_legal === 1,
    runsOffBat: row.runs_off_bat,
    extras: row.extras,
    extraType: (row.extra_type as ExtraType | null) ?? null,
    totalRuns: row.total_runs,
    isWicket: row.is_wicket === 1,
    wicketType: (row.wicket_type as WicketType | null) ?? null,
    striker: row.striker,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    dismissedBatter: row.dismissed_batter ?? null,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    teamScore: row.team_score,
    teamWickets: row.team_wickets,
    runRate: row.run_rate,
    shotType: row.shot_type,
    commentary: row.commentary,
    aiCommentary: row.ai_commentary === 1,
    ...(row.prev_hash ? { prevHash: row.prev_hash } : {}),
    ...(row.ball_hash ? { ballHash: row.ball_hash } : {}),
    createdAt: row.created_at,
  };
}

export class MatchHub extends DurableObject<Env> {
  private sql: SqlStorage;
  private matchId = "demo";
  private matchCycle = 1;
  private fixtureIndex = 0;
  private oversLimit = 10;
  private isAlwaysLive = false;
  private intervalMs = 2800;
  private simPaused = false;
  private teamA = FIXTURE_PRESETS[0].teamA.name;
  private teamB = FIXTURE_PRESETS[0].teamB.name;
  private teamAShort = FIXTURE_PRESETS[0].teamA.short;
  private teamBShort = FIXTURE_PRESETS[0].teamB.short;

  private lastSeq = 0;
  private lastBallHash = "GENESIS";
  private lastRelaySockets = 0;
  private cycleBalls: BallEvent[] = [];
  private scorecardCache: MatchScorecard | null = null;
  private chatRateWindow = new Map<string, number[]>();
  private reactionCooldowns = new WeakMap<WebSocket, number>();
  private initializedFromMeta = false;
  private lastCrowdChatText: string | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;

    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS balls (
          seq INTEGER PRIMARY KEY,
          match_cycle INTEGER NOT NULL,
          innings INTEGER NOT NULL,
          over_num INTEGER NOT NULL,
          ball_in_over INTEGER NOT NULL,
          over_display TEXT NOT NULL,
          is_legal INTEGER NOT NULL,
          runs_off_bat INTEGER NOT NULL,
          extras INTEGER NOT NULL,
          extra_type TEXT,
          total_runs INTEGER NOT NULL,
          is_wicket INTEGER NOT NULL,
          wicket_type TEXT,
          striker TEXT NOT NULL,
          non_striker TEXT NOT NULL,
          bowler TEXT NOT NULL,
          dismissed_batter TEXT,
          batting_team TEXT NOT NULL,
          bowling_team TEXT NOT NULL,
          team_score INTEGER NOT NULL,
          team_wickets INTEGER NOT NULL,
          run_rate REAL NOT NULL,
          shot_type TEXT NOT NULL,
          commentary TEXT NOT NULL,
          ai_commentary INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        )
      `);

      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS predictions (
          id TEXT PRIMARY KEY,
          match_cycle INTEGER NOT NULL,
          user_id TEXT NOT NULL,
          user_name TEXT NOT NULL,
          innings INTEGER NOT NULL,
          over_num INTEGER NOT NULL,
          bucket TEXT NOT NULL,
          points INTEGER,
          actual_runs INTEGER,
          actual_bucket TEXT,
          created_at TEXT NOT NULL,
          settled_at TEXT,
          UNIQUE(match_cycle, user_id, innings, over_num)
        )
      `);

      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS leaderboard_scores (
          user_id TEXT PRIMARY KEY,
          user_name TEXT NOT NULL,
          points INTEGER NOT NULL DEFAULT 0,
          exact_hits INTEGER NOT NULL DEFAULT 0,
          near_hits INTEGER NOT NULL DEFAULT 0,
          total_predictions INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        )
      `);

      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          user_name TEXT NOT NULL,
          user_role TEXT NOT NULL,
          text TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `);

      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS innings_summaries (
          id TEXT PRIMARY KEY,
          match_cycle INTEGER NOT NULL,
          innings INTEGER NOT NULL,
          batting_team TEXT NOT NULL,
          score TEXT NOT NULL,
          overs TEXT NOT NULL,
          summary TEXT NOT NULL,
          highlights_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE(match_cycle, innings)
        )
      `);

      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `);

      try {
        this.sql.exec("ALTER TABLE balls ADD COLUMN prev_hash TEXT");
      } catch {
        // Column already exists
      }
      try {
        this.sql.exec("ALTER TABLE balls ADD COLUMN ball_hash TEXT");
      } catch {
        // Column already exists
      }

      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS relay_shards (
          shard_id TEXT PRIMARY KEY,
          last_seen_ms INTEGER NOT NULL,
          last_clients INTEGER NOT NULL DEFAULT 0
        )
      `);

      this.loadStateFromStorage();
    });
  }

  private getMeta(key: string): string | null {
    const rows = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = ?", key).toArray();
    return rows[0]?.value ?? null;
  }

  private setMeta(key: string, value: string): void {
    this.sql.exec(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key,
      value
    );
  }

  private loadStateFromStorage(): void {
    const savedMatchId = this.getMeta("match_id");
    if (savedMatchId) {
      this.initializedFromMeta = true;
      this.matchId = savedMatchId;
      this.matchCycle = Number.parseInt(this.getMeta("match_cycle") ?? "1", 10) || 1;
      this.fixtureIndex = Number.parseInt(this.getMeta("fixture_index") ?? "0", 10) || 0;
      this.oversLimit = Number.parseInt(this.getMeta("overs_limit") ?? "10", 10) || 10;
      this.isAlwaysLive = this.getMeta("is_always_live") === "1";
      this.intervalMs = Number.parseInt(this.getMeta("interval_ms") ?? "2800", 10) || 2800;
      this.simPaused = this.getMeta("sim_paused") === "1";
      this.teamA = this.getMeta("team_a") ?? this.teamA;
      this.teamB = this.getMeta("team_b") ?? this.teamB;
      this.teamAShort = this.getMeta("team_a_short") ?? this.teamAShort;
      this.teamBShort = this.getMeta("team_b_short") ?? this.teamBShort;
    }

    const maxSeqRow = this.sql.exec<{ max_seq: number | null }>("SELECT MAX(seq) AS max_seq FROM balls").toArray();
    this.lastSeq = maxSeqRow[0]?.max_seq ?? 0;

    const hashRow = this.sql
      .exec<{ ball_hash: string | null }>(
        "SELECT ball_hash FROM balls WHERE ball_hash IS NOT NULL ORDER BY seq DESC LIMIT 1"
      )
      .toArray();
    this.lastBallHash = hashRow[0]?.ball_hash ?? "GENESIS";

    const cycleRows = this.sql
      .exec<SqlBallRow>("SELECT * FROM balls WHERE match_cycle = ? ORDER BY seq ASC", this.matchCycle)
      .toArray();
    this.cycleBalls = cycleRows.map((r) => rowToBall(r, this.matchId));
    this.scorecardCache = null;
  }

  private getScorecard(): MatchScorecard {
    if (!this.scorecardCache) {
      this.scorecardCache = buildMatchScorecard(this.cycleBalls, {
        matchId: this.matchId,
        matchCycle: this.matchCycle,
        oversLimit: this.oversLimit,
        teamA: this.teamA,
        teamB: this.teamB,
        teamAShort: this.teamAShort,
        teamBShort: this.teamBShort,
        simPaused: this.simPaused,
      });
    }
    return this.scorecardCache;
  }

  private resolvePresetIndex(matchId: string): number {
    switch (matchId) {
      case "mi-csk":
        return 1;
      case "rcb-kkr":
        return 2;
      case "eng-sa":
        return 3;
      case "rr-srh":
        return 4;
      default:
        return 0;
    }
  }

  async configureAndEnsureLoop(config: HubMatchConfig): Promise<void> {
    if (!this.initializedFromMeta || this.matchId !== config.matchId) {
      this.matchId = config.matchId;
      this.oversLimit = config.oversLimit;
      this.isAlwaysLive = config.isAlwaysLive;
      this.intervalMs = Math.min(3000, Math.max(1000, config.intervalMs));
      if (!this.initializedFromMeta) {
        const presetIdx = this.resolvePresetIndex(config.matchId);
        this.fixtureIndex = presetIdx;
        this.teamA = config.teamA;
        this.teamB = config.teamB;
        this.teamAShort = config.teamAShort;
        this.teamBShort = config.teamBShort;
        this.setMeta("match_id", this.matchId);
        this.setMeta("match_cycle", String(this.matchCycle));
        this.setMeta("fixture_index", String(this.fixtureIndex));
        this.setMeta("overs_limit", String(this.oversLimit));
        this.setMeta("is_always_live", this.isAlwaysLive ? "1" : "0");
        this.setMeta("interval_ms", String(this.intervalMs));
        this.setMeta("sim_paused", "0");
        this.setMeta("team_a", this.teamA);
        this.setMeta("team_b", this.teamB);
        this.setMeta("team_a_short", this.teamAShort);
        this.setMeta("team_b_short", this.teamBShort);
        this.initializedFromMeta = true;
      }
      this.scorecardCache = null;
    }

    if (this.isAlwaysLive !== config.isAlwaysLive) {
      this.isAlwaysLive = config.isAlwaysLive;
      this.setMeta("is_always_live", this.isAlwaysLive ? "1" : "0");
    }

    if (!config.isAlwaysLive && (this.teamA !== config.teamA || this.teamB !== config.teamB)) {
      this.fixtureIndex = this.resolvePresetIndex(config.matchId);
      this.teamA = config.teamA;
      this.teamB = config.teamB;
      this.teamAShort = config.teamAShort;
      this.teamBShort = config.teamBShort;
      this.setMeta("fixture_index", String(this.fixtureIndex));
      this.setMeta("team_a", this.teamA);
      this.setMeta("team_b", this.teamB);
      this.setMeta("team_a_short", this.teamAShort);
      this.setMeta("team_b_short", this.teamBShort);
      this.scorecardCache = null;
    }

    if (this.isAlwaysLive && !this.simPaused) {
      if (this.lastSeq === 0) {
        await this.emitNextBall();
      }
      const existingAlarm = await this.ctx.storage.getAlarm();
      if (existingAlarm === null || existingAlarm < Date.now() - 15_000) {
        await this.ctx.storage.setAlarm(Date.now() + this.intervalMs);
      }
    }
    this.ensureCrowdChatSeeded();
    this.ensureLeaderboardSeeded();
  }

  private ensureLeaderboardSeeded(): void {
    const row = this.sql
      .exec<{ c: number }>("SELECT COUNT(*) AS c FROM leaderboard_scores WHERE user_id LIKE 'sim_pred_%'")
      .toArray();
    if ((row[0]?.c ?? 0) >= 8) return;

    const now = new Date().toISOString();
    for (const entry of INITIAL_LEADERBOARD_SEED) {
      this.sql.exec(
        `INSERT OR IGNORE INTO leaderboard_scores
         (user_id, user_name, points, exact_hits, near_hits, total_predictions, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        entry.userId,
        entry.userName,
        entry.points,
        entry.exactHits,
        entry.nearHits,
        entry.totalPredictions,
        now
      );
    }
  }

  private seedCrowdPredictionsForOpenOver(scorecard: MatchScorecard): void {
    if (scorecard.isMatchCompleted) return;
    this.ensureLeaderboardSeeded();

    let targetInnings = scorecard.currentInnings;
    let targetOver = scorecard.nextPredictableOver;
    if (
      scorecard.overStarted &&
      scorecard.currentOver >= scorecard.oversLimit &&
      scorecard.currentInnings === 1
    ) {
      targetInnings = 2;
      targetOver = 1;
    }
    if (targetOver > scorecard.oversLimit) return;
    if (isOverLockedForPrediction(scorecard, targetInnings, targetOver).locked) return;

    const picks = pickCrowdOverPredictions(this.matchCycle, targetInnings, targetOver);
    const now = new Date().toISOString();
    for (const pick of picks) {
      const predId = `pred_crowd_${this.matchCycle}_${targetInnings}_${targetOver}_${pick.userId}`;
      this.sql.exec(
        `INSERT OR IGNORE INTO predictions (id, match_cycle, user_id, user_name, innings, over_num, bucket, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        predId,
        this.matchCycle,
        pick.userId,
        pick.userName,
        targetInnings,
        targetOver,
        pick.bucket,
        now
      );
    }
  }

  private ensureCrowdChatSeeded(): void {
    const row = this.sql
      .exec<{ c: number }>(
        "SELECT COUNT(*) AS c FROM (SELECT user_id FROM chat_messages ORDER BY created_at DESC LIMIT 45) WHERE user_id LIKE 'sim_crowd_%'"
      )
      .toArray();
    if ((row[0]?.c ?? 0) >= 8) return;

    this.sql.exec("DELETE FROM chat_messages WHERE id LIKE 'chat_seed_%'");
    const seeded = buildInitialSeedChat(this.teamA, this.teamB);
    for (const msg of seeded) {
      this.sql.exec(
        "INSERT OR IGNORE INTO chat_messages (id, user_id, user_name, user_role, text, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        msg.id,
        msg.userId,
        msg.name,
        msg.role,
        msg.text,
        msg.createdAt
      );
    }
  }

  private emitCrowdReactionForBall(ball: BallEvent, scorecard: MatchScorecard): void {
    this.ensureCrowdChatSeeded();
    const msg = buildLiveStadiumChatMessage(ball, scorecard, this.lastCrowdChatText);
    this.lastCrowdChatText = msg.text;
    this.sql.exec(
      "INSERT INTO chat_messages (id, user_id, user_name, user_role, text, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      msg.id,
      msg.userId,
      msg.name,
      msg.role,
      msg.text,
      msg.createdAt
    );
    // Keep crowd meme history bounded without deleting recent real user messages
    this.sql.exec(
      `DELETE FROM chat_messages
       WHERE user_id LIKE 'sim_crowd_%'
         AND id NOT IN (SELECT id FROM chat_messages WHERE user_id LIKE 'sim_crowd_%' ORDER BY created_at DESC LIMIT 80)`
    );
    this.broadcast({ type: "chat", message: msg });
  }

  async alarm(): Promise<void> {
    if (!this.isAlwaysLive || this.simPaused) {
      return;
    }
    // Schedule next ball first so the <3s cadence stays rock solid
    await this.ctx.storage.setAlarm(Date.now() + this.intervalMs);
    await this.emitNextBall();
  }

  private async fanOutToRelayShards(message: WsServerMessage): Promise<void> {
    if (!this.env.RELAY_HUB) return;
    const cutoff = Date.now() - 30_000;
    const shards = this.sql
      .exec<{ shard_id: string }>(
        "SELECT shard_id FROM relay_shards WHERE last_clients > 0 OR last_seen_ms > ?",
        cutoff
      )
      .toArray();
    if (shards.length === 0) {
      this.lastRelaySockets = 0;
      return;
    }

    const results = await Promise.allSettled(
      shards.map(async (s) => {
        const relayStub = this.env.RELAY_HUB!.getByName(`${this.matchId}:${s.shard_id}`);
        const res = (await relayStub.pushBroadcast(message, {
          matchId: this.matchId,
          shardId: s.shard_id,
        })) as { sockets: number };
        return { shardId: s.shard_id, sockets: res.sockets ?? 0 };
      })
    );

    let sumSockets = 0;
    const now = Date.now();
    for (const r of results) {
      if (r.status === "fulfilled") {
        sumSockets += r.value.sockets;
        if (r.value.sockets > 0) {
          this.sql.exec(
            "UPDATE relay_shards SET last_seen_ms = ?, last_clients = ? WHERE shard_id = ?",
            now,
            r.value.sockets,
            r.value.shardId
          );
        } else {
          this.sql.exec(
            "UPDATE relay_shards SET last_seen_ms = 0, last_clients = 0 WHERE shard_id = ?",
            r.value.shardId
          );
        }
      }
    }
    this.lastRelaySockets = sumSockets;
  }

  private hasActiveViewers(): boolean {
    if (this.ctx.getWebSockets().length > 0 || this.lastRelaySockets > 0) return true;
    const active = this.sql
      .exec<{ c: number }>(
        "SELECT COUNT(*) AS c FROM relay_shards WHERE last_clients > 0 OR last_seen_ms > ?",
        Date.now() - 60_000
      )
      .toArray();
    return (active[0]?.c ?? 0) > 0;
  }

  private broadcast(message: WsServerMessage): void {
    const payload = JSON.stringify(message);
    const sockets = this.ctx.getWebSockets();
    for (const ws of sockets) {
      try {
        if (message.type === "ball") {
          const att = (ws.deserializeAttachment() as WsAttachment | null) ?? {
            matchId: this.matchId,
            lastSentSeq: 0,
          };
          if (message.seq <= att.lastSentSeq) continue;
          ws.send(payload);
          ws.serializeAttachment({ matchId: this.matchId, lastSentSeq: message.seq });
        } else {
          ws.send(payload);
        }
      } catch {
        // Ignore broken sockets; runtime fires webSocketClose/webSocketError
      }
    }

    if (this.env.RELAY_HUB) {
      this.ctx.waitUntil(this.fanOutToRelayShards(message));
    }
  }

  private startNewCycle(): void {
    this.matchCycle += 1;
    if (this.isAlwaysLive) {
      this.fixtureIndex = (this.fixtureIndex + 1) % FIXTURE_PRESETS.length;
    }
    const preset = getFixturePreset(this.fixtureIndex);
    this.teamA = preset.teamA.name;
    this.teamB = preset.teamB.name;
    this.teamAShort = preset.teamA.short;
    this.teamBShort = preset.teamB.short;
    this.cycleBalls = [];
    this.scorecardCache = null;

    this.setMeta("match_cycle", String(this.matchCycle));
    this.setMeta("fixture_index", String(this.fixtureIndex));
    this.setMeta("team_a", this.teamA);
    this.setMeta("team_b", this.teamB);
    this.setMeta("team_a_short", this.teamAShort);
    this.setMeta("team_b_short", this.teamBShort);
    this.sql.exec(
      "DELETE FROM predictions WHERE user_id LIKE 'sim_pred_%' AND match_cycle < ?",
      this.matchCycle - 2
    );

    this.broadcast({
      type: "match_reset",
      matchCycle: this.matchCycle,
      teamA: this.teamA,
      teamB: this.teamB,
    });
  }

  private settleOverPredictions(innings: number, overNum: number, actualRuns: number): void {
    const unsettled = this.sql
      .exec<SqlPredictionRow>(
        "SELECT * FROM predictions WHERE match_cycle = ? AND innings = ? AND over_num = ? AND points IS NULL",
        this.matchCycle,
        innings,
        overNum
      )
      .toArray();
    if (unsettled.length === 0) return;

    const actualBucket = computeBucket(actualRuns);
    const now = new Date().toISOString();

    for (const pred of unsettled) {
      const pts = scorePrediction(pred.bucket as PredictionBucket, actualRuns);
      const exactInc = pts === 10 ? 1 : 0;
      const nearInc = pts === 3 ? 1 : 0;

      this.sql.exec(
        "UPDATE predictions SET points = ?, actual_runs = ?, actual_bucket = ?, settled_at = ? WHERE id = ?",
        pts,
        actualRuns,
        actualBucket,
        now,
        pred.id
      );

      this.sql.exec(
        `INSERT INTO leaderboard_scores (user_id, user_name, points, exact_hits, near_hits, total_predictions, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           user_name = excluded.user_name,
           points = leaderboard_scores.points + excluded.points,
           exact_hits = leaderboard_scores.exact_hits + excluded.exact_hits,
           near_hits = leaderboard_scores.near_hits + excluded.near_hits,
           total_predictions = leaderboard_scores.total_predictions + 1,
           updated_at = excluded.updated_at`,
        pred.user_id,
        pred.user_name,
        pts,
        exactInc,
        nearInc,
        now
      );
    }

    const leaderboard = this.readLeaderboard();
    this.broadcast({
      type: "prediction_settled",
      innings,
      over: overNum,
      actualRuns,
      actualBucket,
      leaderboard,
    });
  }

  private persistInningsSummary(summary: InningsSummaryRecord): void {
    this.sql.exec(
      `INSERT OR REPLACE INTO innings_summaries
       (id, match_cycle, innings, batting_team, score, overs, summary, highlights_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      summary.id,
      summary.matchCycle,
      summary.innings,
      summary.battingTeam,
      summary.score,
      summary.overs,
      summary.summary,
      JSON.stringify(summary.highlights),
      summary.createdAt
    );
  }

  private async enrichBallCommentaryAsync(ball: BallEvent): Promise<void> {
    const hasViewers = this.hasActiveViewers();
    const result = await generateAiBallCommentary(this.env, ball, hasViewers);
    if (!result.aiGenerated) return;

    this.sql.exec(
      "UPDATE balls SET commentary = ?, ai_commentary = 1 WHERE seq = ?",
      result.commentary,
      ball.seq
    );
    const cached = this.cycleBalls.find((b) => b.seq === ball.seq);
    if (cached) {
      cached.commentary = result.commentary;
      cached.aiCommentary = true;
    }
    this.broadcast({
      type: "commentary",
      seq: ball.seq,
      commentary: result.commentary,
      aiCommentary: true,
    });
  }

  private async enrichInningsSummaryAsync(
    scorecardSnapshot: MatchScorecard,
    inningsNum: number
  ): Promise<void> {
    const aiSummary = await generateAiInningsSummary(this.env, scorecardSnapshot, inningsNum);
    if (!aiSummary) return;
    this.persistInningsSummary(aiSummary);
    this.broadcast({ type: "innings_summary", summary: aiSummary });
  }

  private async dispatchWicketPushAsync(ball: BallEvent): Promise<void> {
    try {
      await sendWicketPushNotifications(this.env, this.matchId, ball);
    } catch {
      // Push failures must never impact live WebSocket ball processing
    }
  }

  async emitNextBall(override?: SimulateBallOverride): Promise<BallEvent | null> {
    let scorecard = this.getScorecard();
    if (scorecard.isMatchCompleted) {
      if (this.isAlwaysLive) {
        this.startNewCycle();
        scorecard = this.getScorecard();
      } else {
        return null;
      }
    }

    const fixture = getFixturePreset(this.fixtureIndex);
    const nextSeq = this.lastSeq + 1;
    const ball = simulateNextBall(scorecard, this.cycleBalls, nextSeq, fixture, override);
    const prevHash = this.lastBallHash;
    const ballHash = await computeBallSha256(ball, prevHash);
    ball.prevHash = prevHash;
    ball.ballHash = ballHash;

    // 1. Persist synchronously first (1 row write on primary key seq)
    this.sql.exec(
      `INSERT INTO balls (
        seq, match_cycle, innings, over_num, ball_in_over, over_display, is_legal,
        runs_off_bat, extras, extra_type, total_runs, is_wicket, wicket_type,
        striker, non_striker, bowler, dismissed_batter, batting_team, bowling_team,
        team_score, team_wickets, run_rate, shot_type, commentary, ai_commentary,
        prev_hash, ball_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ball.seq,
      ball.matchCycle,
      ball.innings,
      ball.over,
      ball.ball,
      ball.overDisplay,
      ball.isLegal ? 1 : 0,
      ball.runsOffBat,
      ball.extras,
      ball.extraType,
      ball.totalRuns,
      ball.isWicket ? 1 : 0,
      ball.wicketType,
      ball.striker,
      ball.nonStriker,
      ball.bowler,
      ball.dismissedBatter,
      ball.battingTeam,
      ball.bowlingTeam,
      ball.teamScore,
      ball.teamWickets,
      ball.runRate,
      ball.shotType,
      ball.commentary,
      0,
      prevHash,
      ballHash,
      ball.createdAt
    );

    this.lastSeq = ball.seq;
    this.lastBallHash = ballHash;
    this.cycleBalls.push(ball);
    this.scorecardCache = null;

    // 2. Broadcast immediately (<50ms fan-out, never blocked by LLM)
    this.broadcast({ ...ball, serverEmittedAtMs: Date.now() });

    // 3. Rebuild updated scorecard & settle predictions / innings summary if transitions occurred
    const updatedScorecard = this.getScorecard();
    const innObj = updatedScorecard.innings.find((i) => i.innings === ball.innings);
    const overSummary = innObj?.oversList.find((o) => o.over === ball.over);

    if (overSummary && (overSummary.completed || innObj?.completed)) {
      this.settleOverPredictions(ball.innings, ball.over, overSummary.runs);
    }

    if (innObj?.completed) {
      const existingSummary = this.sql
        .exec<{ id: string }>(
          "SELECT id FROM innings_summaries WHERE match_cycle = ? AND innings = ?",
          this.matchCycle,
          ball.innings
        )
        .toArray();
      if (existingSummary.length === 0) {
        const baseline = generateGroundedInningsSummary(updatedScorecard, ball.innings);
        if (baseline) {
          this.persistInningsSummary(baseline);
          this.broadcast({ type: "innings_summary", summary: baseline });
          if (this.hasActiveViewers()) {
            this.ctx.waitUntil(this.enrichInningsSummaryAsync(updatedScorecard, ball.innings));
          }
        }
      }
    }

    // 4. Non-blocking async AI 1-line commentary upgrade, Web Push wicket alerts & continuous Hinglish crowd chat
    if (ball.isWicket) {
      this.ctx.waitUntil(this.dispatchWicketPushAsync(ball));
    }
    if (!override || ball.isWicket || ball.runsOffBat >= 4 || ball.seq % 2 === 0) {
      this.emitCrowdReactionForBall(ball, updatedScorecard);
    }
    if (!override) {
      this.seedCrowdPredictionsForOpenOver(updatedScorecard);
    }
    if (this.hasActiveViewers()) {
      this.ctx.waitUntil(this.enrichBallCommentaryAsync(ball));
    }

    return ball;
  }

  private readLeaderboard(): LeaderboardEntry[] {
    this.ensureLeaderboardSeeded();
    const rows = this.sql
      .exec<SqlLeaderboardRow>(
        "SELECT user_id, user_name, points, exact_hits, near_hits, total_predictions FROM leaderboard_scores ORDER BY points DESC, exact_hits DESC, total_predictions ASC, user_name ASC LIMIT 100"
      )
      .toArray();
    return rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.user_id,
      name: r.user_name,
      points: r.points,
      exactHits: r.exact_hits,
      nearHits: r.near_hits,
      totalPredictions: r.total_predictions,
    }));
  }

  private readInningsSummaries(): InningsSummaryRecord[] {
    const rows = this.sql
      .exec<SqlInningsSummaryRow>(
        "SELECT * FROM innings_summaries WHERE match_cycle = ? ORDER BY innings ASC",
        this.matchCycle
      )
      .toArray();
    return rows.map((r) => ({
      id: r.id,
      matchCycle: r.match_cycle,
      innings: r.innings,
      battingTeam: r.batting_team,
      score: r.score,
      overs: r.overs,
      summary: r.summary,
      highlights: JSON.parse(r.highlights_json) as string[],
      createdAt: r.created_at,
    }));
  }

  private readChatHistory(): ChatMessage[] {
    this.ensureCrowdChatSeeded();
    const rows = this.sql
      .exec<SqlChatRow>(
        "SELECT id, user_id, user_name, user_role, text, created_at FROM chat_messages ORDER BY created_at DESC LIMIT 60"
      )
      .toArray();
    return rows.reverse().map((r) => ({
      id: r.id,
      userId: r.user_id,
      name: r.user_name,
      role: (r.user_role as UserRole) || "fan",
      text: r.text,
      createdAt: r.created_at,
    }));
  }

  // --- RPC methods called by Worker REST API ---

  async getStateSnapshot(): Promise<{
    scorecard: MatchScorecard;
    inningsSummaries: InningsSummaryRecord[];
    leaderboard: LeaderboardEntry[];
    chat: ChatMessage[];
    recentBalls: BallEvent[];
    connectedClients: number;
  }> {
    return {
      scorecard: this.getScorecard(),
      inningsSummaries: this.readInningsSummaries(),
      leaderboard: this.readLeaderboard(),
      chat: this.readChatHistory(),
      recentBalls: this.cycleBalls.slice(-300),
      connectedClients: this.ctx.getWebSockets().length,
    };
  }

  async getBallsSince(since: number): Promise<{ balls: BallEvent[] }> {
    const safeSince = Number.isFinite(since) && since > 0 ? Math.floor(since) : 0;
    const rows = this.sql
      .exec<SqlBallRow>(
        "SELECT * FROM balls WHERE seq > ? ORDER BY seq ASC LIMIT 1000",
        safeSince
      )
      .toArray();
    return {
      balls: rows.map((r) => rowToBall(r, this.matchId)),
    };
  }

  async subscribeRelayShard(
    shardId: string,
    since: number | null
  ): Promise<{ matchCycle: number; latestSeq: number; balls: BallEvent[] }> {
    const now = Date.now();
    this.sql.exec(
      `INSERT INTO relay_shards (shard_id, last_seen_ms, last_clients)
       VALUES (?, ?, 1)
       ON CONFLICT(shard_id) DO UPDATE SET last_seen_ms = excluded.last_seen_ms`,
      shardId,
      now
    );

    const rows =
      since !== null
        ? this.sql
            .exec<SqlBallRow>("SELECT * FROM balls WHERE seq > ? ORDER BY seq ASC LIMIT 1000", since)
            .toArray()
        : this.sql
            .exec<SqlBallRow>(
              "SELECT * FROM balls WHERE match_cycle = ? ORDER BY seq ASC LIMIT 300",
              this.matchCycle
            )
            .toArray();

    return {
      matchCycle: this.matchCycle,
      latestSeq: this.lastSeq,
      balls: rows.map((r) => rowToBall(r, this.matchId)),
    };
  }

  async relayReactionFromEdge(emoji: ChatReactionEmoji, sender: string): Promise<void> {
    this.broadcast({
      type: "reaction",
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      emoji,
      sender,
      ts: Date.now(),
    });
  }

  async getSystemDiagnostics(): Promise<{
    matchId: string;
    matchCycle: number;
    latestSeq: number;
    latestHash: string;
    connectedClients: number;
    directClients: number;
    simPaused: boolean;
    intervalMs: number;
    topology: {
      mode: string;
      shardCount: number;
      shards: RelayShardInfo[];
    };
    factSheet: Record<string, unknown>;
  }> {
    const scorecard = this.getScorecard();
    const summaries = this.readInningsSummaries();
    const sheet = buildVerifiedFactSheet(scorecard, summaries);

    const directClients = this.ctx.getWebSockets().length;
    const shardRows = this.sql
      .exec<{ shard_id: string; last_seen_ms: number }>(
        "SELECT shard_id, last_seen_ms FROM relay_shards WHERE last_seen_ms > ? ORDER BY shard_id ASC",
        Date.now() - 10 * 60_000
      )
      .toArray();

    const shards: RelayShardInfo[] = [];
    let relaySockets = 0;
    if (this.env.RELAY_HUB && shardRows.length > 0) {
      const stats = await Promise.allSettled(
        shardRows.map(async (row) => {
          const relayStub = this.env.RELAY_HUB!.getByName(`${this.matchId}:${row.shard_id}`);
          const s = (await relayStub.getShardStats()) as {
            shardId: string;
            sockets: number;
            pushedCount: number;
          };
          return {
            shardId: row.shard_id,
            sockets: s.sockets ?? 0,
            pushedCount: s.pushedCount ?? 0,
            lastSeenMs: row.last_seen_ms,
          };
        })
      );
      for (const r of stats) {
        if (r.status === "fulfilled") {
          relaySockets += r.value.sockets;
          shards.push(r.value);
        }
      }
    }
    this.lastRelaySockets = relaySockets;

    return {
      matchId: this.matchId,
      matchCycle: this.matchCycle,
      latestSeq: this.lastSeq,
      latestHash: this.lastBallHash,
      connectedClients: directClients + relaySockets,
      directClients,
      simPaused: this.simPaused,
      intervalMs: this.intervalMs,
      topology: {
        mode: this.env.RELAY_HUB ? "sharded-edge-relay" : "single-hub",
        shardCount: shards.length,
        shards,
      },
      factSheet: {
        ...sheet,
        allowedNumbers: Array.from(sheet.allowedNumbers).slice(0, 60),
      },
    };
  }

  async submitPrediction(
    user: PublicUser,
    input: { innings?: unknown; over: unknown; bucket: unknown }
  ): Promise<DoRpcResponse> {
    const scorecard = this.getScorecard();
    const innings =
      input.innings === undefined || input.innings === null
        ? scorecard.currentInnings
        : Number(input.innings);
    const over = Number(input.over);
    const bucket = input.bucket;

    if (!isValidBucket(bucket)) {
      return {
        status: 400,
        body: { error: "bucket must be one of '0-5', '6-10', or '11+'" },
      };
    }

    const lockCheck = isOverLockedForPrediction(scorecard, innings, over);
    if (lockCheck.locked) {
      return {
        status: 409,
        body: { error: lockCheck.reason ?? "Predictions are locked for this over", code: "OVER_LOCKED" },
      };
    }

    const existing = this.sql
      .exec<{ id: string }>(
        "SELECT id FROM predictions WHERE match_cycle = ? AND user_id = ? AND innings = ? AND over_num = ?",
        this.matchCycle,
        user.id,
        innings,
        over
      )
      .toArray();
    if (existing.length > 0) {
      return {
        status: 409,
        body: {
          error: `You already submitted a prediction for Innings ${innings}, Over ${over}`,
          code: "DUPLICATE_PREDICTION",
        },
      };
    }

    const id = `pred_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const now = new Date().toISOString();
    this.sql.exec(
      `INSERT INTO predictions (id, match_cycle, user_id, user_name, innings, over_num, bucket, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      this.matchCycle,
      user.id,
      user.name,
      innings,
      over,
      bucket,
      now
    );

    const prediction: PredictionRecord = {
      id,
      matchCycle: this.matchCycle,
      userId: user.id,
      userName: user.name,
      innings,
      over,
      bucket,
      points: null,
      actualRuns: null,
      actualBucket: null,
      createdAt: now,
      settledAt: null,
    };

    return { status: 201, body: { prediction } };
  }

  async getUserPredictions(userId: string): Promise<{ predictions: PredictionRecord[] }> {
    const rows = this.sql
      .exec<SqlPredictionRow>(
        "SELECT * FROM predictions WHERE match_cycle = ? AND user_id = ? ORDER BY innings ASC, over_num ASC",
        this.matchCycle,
        userId
      )
      .toArray();
    return {
      predictions: rows.map((r) => ({
        id: r.id,
        matchCycle: r.match_cycle,
        userId: r.user_id,
        userName: r.user_name,
        innings: r.innings,
        over: r.over_num,
        bucket: r.bucket as PredictionBucket,
        points: r.points,
        actualRuns: r.actual_runs,
        actualBucket: (r.actual_bucket as PredictionBucket | null) ?? null,
        createdAt: r.created_at,
        settledAt: r.settled_at,
      })),
    };
  }

  async getLeaderboard(): Promise<{ leaderboard: LeaderboardEntry[] }> {
    return { leaderboard: this.readLeaderboard() };
  }

  async getChatHistory(): Promise<{ messages: ChatMessage[] }> {
    return { messages: this.readChatHistory() };
  }

  async postChat(user: PublicUser, rawText: unknown): Promise<DoRpcResponse> {
    if (typeof rawText !== "string") {
      return { status: 400, body: { error: "text must be a string" } };
    }
    const text = rawText.trim();
    if (!text) {
      return { status: 400, body: { error: "Message cannot be empty" } };
    }
    if (text.length > 500) {
      return { status: 400, body: { error: "Message cannot exceed 500 characters" } };
    }

    // 1. Sliding window rate limit: 5 messages per 10 seconds per user
    // Reserve the slot synchronously BEFORE awaiting async AI moderation to prevent TOCTOU races.
    const now = Date.now();
    const recent = (this.chatRateWindow.get(user.id) ?? []).filter((ts) => now - ts < 10_000);
    if (recent.length >= 5) {
      const oldest = recent[0];
      const retryAfterMs = Math.max(200, 10_000 - (now - oldest));
      this.chatRateWindow.set(user.id, recent);
      return {
        status: 429,
        body: {
          error: "Rate limit exceeded: max 5 messages per 10 seconds",
          retryAfterMs,
        },
      };
    }

    const reservationId = now + Math.random() * 0.001;
    recent.push(reservationId);
    this.chatRateWindow.set(user.id, recent);

    // 2. AI + Deterministic moderation (blocks abuse with HTTP 422)
    const mod = await moderateChatMessage(this.env, text);
    if (!mod.safe) {
      const rolledBack = (this.chatRateWindow.get(user.id) ?? []).filter(
        (ts) => ts !== reservationId
      );
      this.chatRateWindow.set(user.id, rolledBack);
      return {
        status: 422,
        body: {
          error: mod.reason ?? "Message blocked by AI moderation",
          code: "MODERATION_BLOCKED",
        },
      };
    }

    // Stamp completed post time so sequential posts within 10s count from acceptance time
    const postedAt = Date.now();
    const updatedWindow = (this.chatRateWindow.get(user.id) ?? [])
      .filter((ts) => ts !== reservationId && postedAt - ts < 10_000);
    updatedWindow.push(postedAt);
    this.chatRateWindow.set(user.id, updatedWindow);

    const msg: ChatMessage = {
      id: `chat_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
      userId: user.id,
      name: user.name,
      role: user.role,
      text,
      createdAt: new Date(now).toISOString(),
    };

    this.sql.exec(
      "INSERT INTO chat_messages (id, user_id, user_name, user_role, text, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      msg.id,
      msg.userId,
      msg.name,
      msg.role,
      msg.text,
      msg.createdAt
    );

    this.broadcast({ type: "chat", message: msg });
    return { status: 201, body: { message: msg } };
  }

  async askMatch(rawQuestion: unknown): Promise<DoRpcResponse> {
    if (typeof rawQuestion !== "string" || !rawQuestion.trim()) {
      return { status: 400, body: { error: "question is required" } };
    }
    const scorecard = this.getScorecard();
    const summaries = this.readInningsSummaries();
    const result = await answerAskMatch(this.env, rawQuestion.trim(), scorecard, summaries);
    return { status: 200, body: result };
  }

  async adminSimulate(payload: {
    action?: "pause" | "resume" | "reset";
    count?: number;
    runs?: number;
    runsOffBat?: number;
    isWicket?: boolean;
    wicket?: boolean;
    wicketType?: WicketType;
    extraType?: ExtraType | null;
    extras?: number;
    shotType?: string;
  }): Promise<DoRpcResponse> {
    if (payload.action === "pause") {
      this.simPaused = true;
      this.setMeta("sim_paused", "1");
      this.scorecardCache = null;
      return { status: 200, body: { paused: true, scorecard: this.getScorecard() } };
    }
    if (payload.action === "resume") {
      this.simPaused = false;
      this.setMeta("sim_paused", "0");
      this.scorecardCache = null;
      if (this.isAlwaysLive) {
        await this.ctx.storage.setAlarm(Date.now() + this.intervalMs);
      }
      return { status: 200, body: { paused: false, scorecard: this.getScorecard() } };
    }
    if (payload.action === "reset") {
      this.startNewCycle();
      const firstBall = await this.emitNextBall();
      return {
        status: 200,
        body: { reset: true, balls: firstBall ? [firstBall] : [], scorecard: this.getScorecard() },
      };
    }

    const count = Math.min(60, Math.max(1, Number(payload.count ?? 1) || 1));
    const emitted: BallEvent[] = [];
    for (let i = 0; i < count; i++) {
      const ball = await this.emitNextBall(payload);
      if (!ball) {
        if (emitted.length === 0) {
          this.startNewCycle();
          const restarted = await this.emitNextBall(payload);
          if (restarted) emitted.push(restarted);
        }
        break;
      }
      emitted.push(ball);
    }

    return {
      status: 200,
      body: {
        simulated: emitted.length,
        ball: emitted[emitted.length - 1] ?? null,
        balls: emitted,
        scorecard: this.getScorecard(),
      },
    };
  }

  // --- WebSocket Hibernation Handlers ---

  async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected Upgrade: websocket", { status: 426 });
    }

    const url = new URL(request.url);
    const hasSince = url.searchParams.has("since");
    const rawSince = Number.parseInt(url.searchParams.get("since") ?? "0", 10);
    const since = Number.isFinite(rawSince) && rawSince > 0 ? rawSince : 0;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);

    // Synchronously replay missed balls in strict ascending seq order BEFORE live fan-out
    let replayRows: SqlBallRow[];
    if (hasSince) {
      replayRows = this.sql
        .exec<SqlBallRow>("SELECT * FROM balls WHERE seq > ? ORDER BY seq ASC LIMIT 1000", since)
        .toArray();
    } else {
      // Fresh viewer with no `since`: replay current cycle's recent balls (up to 300)
      replayRows = this.sql
        .exec<SqlBallRow>(
          "SELECT * FROM balls WHERE match_cycle = ? ORDER BY seq ASC LIMIT 300",
          this.matchCycle
        )
        .toArray();
    }

    let maxSent = since;
    for (const row of replayRows) {
      const ball = rowToBall(row, this.matchId);
      server.send(JSON.stringify(ball));
      if (ball.seq > maxSent) maxSent = ball.seq;
    }

    const effectiveLastSent = Math.max(maxSent, hasSince ? since : this.lastSeq);
    server.serializeAttachment({
      matchId: this.matchId,
      lastSentSeq: effectiveLastSent,
    } satisfies WsAttachment);

    server.send(
      JSON.stringify({
        type: "sync_complete",
        latestSeq: this.lastSeq,
        replayed: replayRows.length,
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
        this.broadcast({
          type: "reaction",
          id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
          emoji: parsed.emoji,
          sender,
          ts: now,
        });
        return;
      }
      if (parsed.type === "sync" && typeof parsed.since === "number") {
        const safeSince = Math.max(0, Math.floor(parsed.since));
        const rows = this.sql
          .exec<SqlBallRow>("SELECT * FROM balls WHERE seq > ? ORDER BY seq ASC LIMIT 1000", safeSince)
          .toArray();
        let maxSent = safeSince;
        for (const row of rows) {
          const ball = rowToBall(row, this.matchId);
          ws.send(JSON.stringify(ball));
          if (ball.seq > maxSent) maxSent = ball.seq;
        }
        ws.serializeAttachment({ matchId: this.matchId, lastSentSeq: maxSent } satisfies WsAttachment);
        ws.send(
          JSON.stringify({
            type: "sync_complete",
            latestSeq: this.lastSeq,
            replayed: rows.length,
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
