export type UserRole = "fan" | "admin";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt?: string;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export type ExtraType = "wide" | "noball" | "bye" | "legbye";
export type WicketType = "bowled" | "caught" | "lbw" | "runout" | "stumped";
export type PredictionBucket = "0-5" | "6-10" | "11+";

export interface MatchInfo {
  id: string;
  title: string;
  series: string;
  format: string;
  oversLimit: number;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  venue: string;
  status: "live" | "upcoming" | "completed";
  isAlwaysLive: boolean;
  currentCycle?: number;
  currentInnings?: number;
  currentOver?: number;
  nextPredictableOver?: number;
  overStarted?: boolean;
  latestSeq?: number;
  scoreSummary?: {
    innings1?: { team: string; runs: number; wickets: number; overs: string; runRate: number };
    innings2?: { team: string; runs: number; wickets: number; overs: string; runRate: number };
    target?: number | null;
    requiredRuns?: number | null;
    requiredRunRate?: number | null;
    resultText?: string | null;
  };
}

export interface BallEvent {
  type: "ball";
  seq: number;
  matchId: string;
  matchCycle: number;
  innings: number;
  over: number; // 1-indexed cricket over number (1..oversLimit)
  ball: number; // 0..6 legal balls in this over
  overDisplay: string; // e.g. "0.1", "3.6"
  isLegal: boolean;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType | null;
  totalRuns: number;
  isWicket: boolean;
  wicketType: WicketType | null;
  striker: string;
  nonStriker: string;
  bowler: string;
  dismissedBatter: string | null;
  battingTeam: string;
  bowlingTeam: string;
  teamScore: number;
  teamWickets: number;
  runRate: number;
  shotType: string;
  commentary: string;
  aiCommentary: boolean;
  prevHash?: string;
  ballHash?: string;
  serverEmittedAtMs?: number;
  createdAt: string;
}

export interface BatsmanStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
  isOnCrease: boolean;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface OverSummary {
  innings: number;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  completed: boolean;
  bucket: PredictionBucket;
  balls: Array<{
    seq: number;
    label: string;
    totalRuns: number;
    isWicket: boolean;
    isBoundary: boolean;
  }>;
}

export interface FallOfWicket {
  wicketNumber: number;
  innings: number;
  batter: string;
  dismissal: string;
  bowler: string;
  wicketType: string;
  teamScore: number;
  overDisplay: string;
  seq: number;
}

export interface InningsScorecard {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  fours: number;
  sixes: number;
  dots: number;
  completed: boolean;
  batsmen: BatsmanStats[];
  bowlers: BowlerStats[];
  oversList: OverSummary[];
  fallOfWickets?: FallOfWicket[];
}

export interface InningsSummaryRecord {
  id: string;
  matchCycle: number;
  innings: number;
  battingTeam: string;
  score: string;
  overs: string;
  summary: string;
  highlights: string[];
  createdAt: string;
}

export interface MatchScorecard {
  matchId: string;
  matchCycle: number;
  oversLimit: number;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  currentInnings: number;
  currentOver: number;
  overStarted: boolean;
  nextPredictableOver: number;
  isMatchCompleted: boolean;
  target: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  activeStriker: string | null;
  activeNonStriker: string | null;
  activeBowler: string | null;
  lastWicket?: FallOfWicket | null;
  currentOverBalls: OverSummary["balls"];
  innings: InningsScorecard[];
  latestSeq: number;
  simPaused: boolean;
}

export interface PredictionRecord {
  id: string;
  matchCycle: number;
  userId: string;
  userName: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  createdAt: string;
  settledAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  nearHits: number;
  totalPredictions: number;
}

export type ChatReactionEmoji = "🔥" | "🏏" | "👏" | "😱";

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  role: UserRole;
  text: string;
  createdAt: string;
}

export interface MonteCarloForecast {
  trials: number;
  winProbA: number;
  winProbB: number;
  projectedFinal: { p10: number; p50: number; p90: number };
  overCones: Array<{ over: number; p10: number; p50: number; p90: number }>;
  nextOverForecast: Array<{
    bucket: PredictionBucket;
    probPct: number;
    expectedPoints: number;
  }>;
}

export interface AskCitation {
  label: string;
  detail: string;
}

export interface AskAuditTrace {
  provider: string;
  latencyMs: number;
  auditedNumbers: string[];
  hallucinationBlocked: boolean;
  refusalCategory: string | null;
}

export interface RelayShardInfo {
  shardId: string;
  sockets: number;
  pushedCount: number;
  lastSeenMs: number;
}

export type WsServerMessage =
  | BallEvent
  | { type: "commentary"; seq: number; commentary: string; aiCommentary: boolean }
  | { type: "chat"; message: ChatMessage }
  | { type: "reaction"; id: string; emoji: ChatReactionEmoji; sender: string; ts: number }
  | { type: "leaderboard"; leaderboard: LeaderboardEntry[] }
  | {
      type: "prediction_settled";
      innings: number;
      over: number;
      actualRuns: number;
      actualBucket: PredictionBucket;
      leaderboard: LeaderboardEntry[];
    }
  | { type: "innings_summary"; summary: InningsSummaryRecord }
  | { type: "match_reset"; matchCycle: number; teamA: string; teamB: string }
  | { type: "sync_complete"; latestSeq: number; replayed: number }
  | { type: "pong"; ts: number; clientTs?: number };

export interface DeliverySlaTelemetry {
  p50Ms: number | null;
  p95Ms: number | null;
  maxMs: number | null;
  lastMs: number | null;
  rttMs: number | null;
  samples: number[];
  liveFrames: number;
  replayedFrames: number;
  sequenceGaps: number;
  outOfOrderFrames: number;
  duplicateFramesDropped: number;
}
