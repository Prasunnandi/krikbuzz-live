import type {
  BallEvent,
  BatsmanStats,
  BowlerStats,
  FallOfWicket,
  InningsScorecard,
  MatchScorecard,
  MonteCarloForecast,
  OverSummary,
  PredictionBucket,
} from "./types.ts";

export const VALID_BUCKETS: readonly PredictionBucket[] = ["0-5", "6-10", "11+"] as const;

export function isValidBucket(value: unknown): value is PredictionBucket {
  return value === "0-5" || value === "6-10" || value === "11+";
}

export function computeOversDisplay(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInOver = safeBalls % 6;
  return `${completedOvers}.${ballsInOver}`;
}

export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function computeBucket(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

/**
 * Scores a fan's over prediction:
 * - 10 points for exact bucket match
 * - 3 points for adjacent bucket ("next one": 0-5 <-> 6-10, or 6-10 <-> 11+)
 * - 0 points otherwise
 */
export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actualBucket = computeBucket(actualRuns);
  const predIdx = VALID_BUCKETS.indexOf(predicted);
  const actIdx = VALID_BUCKETS.indexOf(actualBucket);
  const diff = Math.abs(predIdx - actIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function formatBallBadge(ball: Pick<BallEvent, "isWicket" | "extraType" | "totalRuns" | "runsOffBat">): string {
  if (ball.isWicket) return "W";
  if (ball.extraType === "wide") return ball.totalRuns > 1 ? `${ball.totalRuns}wd` : "wd";
  if (ball.extraType === "noball") return ball.runsOffBat > 0 ? `${ball.runsOffBat}+nb` : "nb";
  if (ball.extraType === "bye") return `${ball.totalRuns}b`;
  if (ball.extraType === "legbye") return `${ball.totalRuns}lb`;
  if (ball.totalRuns === 0) return "•";
  return String(ball.totalRuns);
}

/**
 * Determines whether predictions for (targetInnings, targetOver) are locked.
 * Once the very first delivery of an over (legal or extra) is recorded,
 * that over has started and predictions for it are locked.
 */
export function isOverLockedForPrediction(
  scorecard: Pick<
    MatchScorecard,
    "currentInnings" | "currentOver" | "overStarted" | "isMatchCompleted" | "oversLimit" | "innings"
  >,
  targetInnings: number,
  targetOver: number
): { locked: boolean; reason?: string } {
  if (!Number.isInteger(targetInnings) || targetInnings < 1 || targetInnings > 2) {
    return { locked: true, reason: "Innings must be 1 or 2" };
  }
  if (!Number.isInteger(targetOver) || targetOver < 1 || targetOver > scorecard.oversLimit) {
    return {
      locked: true,
      reason: `Over must be between 1 and ${scorecard.oversLimit}`,
    };
  }
  if (scorecard.isMatchCompleted) {
    return { locked: true, reason: "Match cycle is completed; waiting for next fixture" };
  }
  if (targetInnings < scorecard.currentInnings) {
    return { locked: true, reason: `Innings ${targetInnings} has already finished` };
  }
  if (targetInnings === scorecard.currentInnings) {
    const activeInn = scorecard.innings.find((i) => i.innings === targetInnings);
    if (activeInn?.completed) {
      return { locked: true, reason: `Innings ${targetInnings} has already completed` };
    }
    if (targetOver < scorecard.currentOver) {
      return { locked: true, reason: `Over ${targetOver} has already completed` };
    }
    if (targetOver === scorecard.currentOver && scorecard.overStarted) {
      return {
        locked: true,
        reason: `Over ${targetOver} has already started; predictions are locked`,
      };
    }
  }
  return { locked: false };
}

export interface MatchMetaInput {
  matchId: string;
  matchCycle: number;
  oversLimit: number;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  simPaused?: boolean;
}

export function buildMatchScorecard(
  cycleBalls: BallEvent[],
  meta: MatchMetaInput
): MatchScorecard {
  const ordered = [...cycleBalls].sort((a, b) => a.seq - b.seq);
  const inningsMap = new Map<number, BallEvent[]>();

  for (const ball of ordered) {
    const list = inningsMap.get(ball.innings) ?? [];
    list.push(ball);
    inningsMap.set(ball.innings, list);
  }

  const innings1Balls = inningsMap.get(1) ?? [];
  const innings2Balls = inningsMap.get(2) ?? [];

  const inningsList: InningsScorecard[] = [];

  const buildInnings = (
    innNum: number,
    balls: BallEvent[],
    defaultBat: string,
    defaultBowl: string,
    targetToChase: number | null
  ): InningsScorecard => {
    const batMap = new Map<string, BatsmanStats>();
    const bowlMap = new Map<string, BowlerStats>();
    const overMap = new Map<number, BallEvent[]>();
    const fallOfWickets: FallOfWicket[] = [];

    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;
    let wides = 0;
    let noBalls = 0;
    let byes = 0;
    let legByes = 0;
    let fours = 0;
    let sixes = 0;
    let dots = 0;
    let lastStriker: string | null = null;
    let lastNonStriker: string | null = null;

    const getBat = (name: string): BatsmanStats => {
      let b = batMap.get(name);
      if (!b) {
        b = {
          name,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: false,
          dismissal: null,
          isOnCrease: false,
        };
        batMap.set(name, b);
      }
      return b;
    };

    const getBowl = (name: string): BowlerStats => {
      let bw = bowlMap.get(name);
      if (!bw) {
        bw = {
          name,
          legalBalls: 0,
          overs: "0.0",
          maidens: 0,
          runs: 0,
          wickets: 0,
          economy: 0,
          wides: 0,
          noBalls: 0,
        };
        bowlMap.set(name, bw);
      }
      return bw;
    };

    for (const ball of balls) {
      runs += ball.totalRuns;
      if (ball.isWicket) wickets += 1;
      if (ball.isLegal) legalBalls += 1;

      if (ball.extraType === "wide") wides += ball.extras;
      else if (ball.extraType === "noball") noBalls += ball.extras;
      else if (ball.extraType === "bye") byes += ball.extras;
      else if (ball.extraType === "legbye") legByes += ball.extras;

      if (ball.runsOffBat === 4) fours += 1;
      if (ball.runsOffBat === 6) sixes += 1;
      if (ball.isLegal && ball.totalRuns === 0 && !ball.isWicket) dots += 1;

      const striker = getBat(ball.striker);
      const nonStriker = getBat(ball.nonStriker);
      lastStriker = ball.striker;
      lastNonStriker = ball.nonStriker;

      if (ball.extraType !== "wide") {
        striker.balls += 1;
      }
      striker.runs += ball.runsOffBat;
      if (ball.runsOffBat === 4) striker.fours += 1;
      if (ball.runsOffBat === 6) striker.sixes += 1;
      striker.strikeRate = striker.balls > 0 ? Number(((striker.runs * 100) / striker.balls).toFixed(1)) : 0;

      if (ball.isWicket) {
        const outName = ball.dismissedBatter ?? ball.striker;
        const outBat = getBat(outName);
        outBat.isOut = true;
        outBat.isOnCrease = false;
        const dismissalText =
          ball.wicketType === "runout"
            ? "run out"
            : `${ball.wicketType ?? "out"} b ${ball.bowler}`;
        outBat.dismissal = dismissalText;
        fallOfWickets.push({
          wicketNumber: wickets,
          innings: innNum,
          batter: outName,
          dismissal: dismissalText,
          bowler: ball.bowler,
          wicketType: ball.wicketType ?? "out",
          teamScore: runs,
          overDisplay: ball.overDisplay,
          seq: ball.seq,
        });
      }
      if (!striker.isOut) striker.isOnCrease = true;
      if (!nonStriker.isOut) nonStriker.isOnCrease = true;

      const bowler = getBowl(ball.bowler);
      if (ball.isLegal) bowler.legalBalls += 1;
      if (ball.extraType === "wide") bowler.wides += 1;
      if (ball.extraType === "noball") bowler.noBalls += 1;
      // Byes and legbyes do not count against bowler's runs conceded
      const bowlerRuns =
        ball.extraType === "bye" || ball.extraType === "legbye" ? 0 : ball.totalRuns;
      bowler.runs += bowlerRuns;
      if (ball.isWicket && ball.wicketType !== "runout") {
        bowler.wickets += 1;
      }
      bowler.overs = computeOversDisplay(bowler.legalBalls);
      bowler.economy = bowler.legalBalls > 0 ? Number(((bowler.runs * 6) / bowler.legalBalls).toFixed(2)) : 0;

      const ob = overMap.get(ball.over) ?? [];
      ob.push(ball);
      overMap.set(ball.over, ob);
    }

    // Keep only the active pair marked as on crease
    for (const bat of batMap.values()) {
      bat.isOnCrease = !bat.isOut && (bat.name === lastStriker || bat.name === lastNonStriker);
    }

    const oversList: OverSummary[] = [];
    const sortedOverNums = Array.from(overMap.keys()).sort((a, b) => a - b);
    for (const overNum of sortedOverNums) {
      const oBalls = overMap.get(overNum) ?? [];
      const oRuns = oBalls.reduce((sum, b) => sum + b.totalRuns, 0);
      const oWickets = oBalls.filter((b) => b.isWicket).length;
      const oLegal = oBalls.filter((b) => b.isLegal).length;
      const completed = oLegal >= 6 || wickets >= 10;

      // Compute bowler maiden if complete 6-ball over with 0 bowler-conceded runs
      if (oLegal === 6 && oBalls.length > 0) {
        const bowlerConceded = oBalls.reduce(
          (sum, b) => sum + (b.extraType === "bye" || b.extraType === "legbye" ? 0 : b.totalRuns),
          0
        );
        if (bowlerConceded === 0) {
          const bw = bowlMap.get(oBalls[0].bowler);
          if (bw) bw.maidens += 1;
        }
      }

      oversList.push({
        innings: innNum,
        over: overNum,
        runs: oRuns,
        wickets: oWickets,
        legalBalls: oLegal,
        completed,
        bucket: computeBucket(oRuns),
        balls: oBalls.map((b) => ({
          seq: b.seq,
          label: formatBallBadge(b),
          totalRuns: b.totalRuns,
          isWicket: b.isWicket,
          isBoundary: b.runsOffBat === 4 || b.runsOffBat === 6,
        })),
      });
    }

    const battingTeam = balls[0]?.battingTeam ?? defaultBat;
    const bowlingTeam = balls[0]?.bowlingTeam ?? defaultBowl;
    const totalLimitBalls = meta.oversLimit * 6;
    const targetHit = targetToChase !== null && runs >= targetToChase;
    const completed =
      balls.length > 0 && (wickets >= 10 || legalBalls >= totalLimitBalls || Boolean(targetHit));

    return {
      innings: innNum,
      battingTeam,
      bowlingTeam,
      runs,
      wickets,
      legalBalls,
      overs: computeOversDisplay(legalBalls),
      runRate: computeRunRate(runs, legalBalls),
      extras: {
        total: wides + noBalls + byes + legByes,
        wides,
        noBalls,
        byes,
        legByes,
      },
      fours,
      sixes,
      dots,
      completed,
      batsmen: Array.from(batMap.values()),
      bowlers: Array.from(bowlMap.values()),
      oversList,
      fallOfWickets,
    };
  };

  const inn1 = buildInnings(1, innings1Balls, meta.teamA, meta.teamB, null);
  inningsList.push(inn1);

  let inn2: InningsScorecard | null = null;
  if (innings2Balls.length > 0 || inn1.completed) {
    inn2 = buildInnings(2, innings2Balls, meta.teamB, meta.teamA, inn1.runs + 1);
    inningsList.push(inn2);
  }

  const currentInnings = inn1.completed ? 2 : 1;
  const activeInn = currentInnings === 2 && inn2 ? inn2 : inn1;
  const activeInnBalls = currentInnings === 2 ? innings2Balls : innings1Balls;
  const lastBall = ordered[ordered.length - 1] ?? null;

  let currentOver = 1;
  let overStarted = false;
  let currentOverBalls: OverSummary["balls"] = [];

  if (activeInnBalls.length > 0) {
    const completedOvers = Math.floor(activeInn.legalBalls / 6);
    const ballsInCurrent = activeInn.legalBalls % 6;
    // Check if the very latest ball in activeInn is an extra at the start of a new over (e.g. legalBalls % 6 === 0 but latest ball was an extra in over completedOvers + 1)
    const latestActiveBall = activeInnBalls[activeInnBalls.length - 1];
    if (ballsInCurrent > 0) {
      currentOver = completedOvers + 1;
      overStarted = true;
    } else if (latestActiveBall && latestActiveBall.over === completedOvers + 1 && !latestActiveBall.isLegal) {
      currentOver = completedOvers + 1;
      overStarted = true;
    } else {
      currentOver = Math.min(meta.oversLimit, completedOvers + 1);
      overStarted = false;
    }

    const activeOverSummary = activeInn.oversList.find((o) => o.over === currentOver);
    if (activeOverSummary && !activeOverSummary.completed) {
      currentOverBalls = activeOverSummary.balls;
    } else if (activeInn.oversList.length > 0) {
      currentOverBalls = activeInn.oversList[activeInn.oversList.length - 1].balls;
    }
  }

  const isMatchCompleted = Boolean(inn2?.completed);
  const target = inn1.completed ? inn1.runs + 1 : null;
  const requiredRuns = target !== null && inn2 ? Math.max(0, target - inn2.runs) : null;
  const ballsRemaining =
    target !== null && inn2 ? Math.max(0, meta.oversLimit * 6 - inn2.legalBalls) : null;
  const requiredRunRate =
    requiredRuns !== null && ballsRemaining !== null && ballsRemaining > 0 && !isMatchCompleted
      ? Number(((requiredRuns * 6) / ballsRemaining).toFixed(2))
      : null;

  let resultText: string | null = null;
  if (isMatchCompleted && inn2) {
    if (inn2.runs >= inn1.runs + 1) {
      resultText = `${inn2.battingTeam} won by ${Math.max(1, 10 - inn2.wickets)} wickets`;
    } else if (inn2.runs === inn1.runs) {
      resultText = "Match Tied";
    } else {
      resultText = `${inn1.battingTeam} won by ${inn1.runs - inn2.runs} runs`;
    }
  }

  const nextPredictableOver = overStarted
    ? Math.min(meta.oversLimit, currentOver + 1)
    : currentOver;

  // Determine active striker / non-striker / bowler & last wicket from latest deliveries
  const latestActive = activeInnBalls[activeInnBalls.length - 1] ?? null;
  const allFallOfWickets = inningsList.flatMap((i) => i.fallOfWickets ?? []);
  const lastWicket = allFallOfWickets[allFallOfWickets.length - 1] ?? null;

  return {
    matchId: meta.matchId,
    matchCycle: meta.matchCycle,
    oversLimit: meta.oversLimit,
    teamA: meta.teamA,
    teamB: meta.teamB,
    teamAShort: meta.teamAShort,
    teamBShort: meta.teamBShort,
    currentInnings,
    currentOver,
    overStarted,
    nextPredictableOver,
    isMatchCompleted,
    target,
    requiredRuns,
    ballsRemaining,
    requiredRunRate,
    resultText,
    activeStriker: latestActive ? latestActive.striker : null,
    activeNonStriker: latestActive ? latestActive.nonStriker : null,
    activeBowler: latestActive ? latestActive.bowler : null,
    lastWicket,
    currentOverBalls,
    innings: inningsList,
    latestSeq: lastBall?.seq ?? 0,
    simPaused: Boolean(meta.simPaused),
  };
}

export interface WinProbabilityResult {
  teamAProb: number;
  teamBProb: number;
  favoredTeam: string;
}

/**
 * Deterministic win probability model based solely on stored match state:
 * runs, wickets in hand, balls remaining, and target/required run rate.
 */
export function computeWinProbability(scorecard: MatchScorecard): WinProbabilityResult {
  const inn1 = scorecard.innings.find((i) => i.innings === 1);
  const inn2 = scorecard.innings.find((i) => i.innings === 2);

  if (scorecard.isMatchCompleted && inn1 && inn2) {
    if (inn2.runs >= inn1.runs + 1) {
      return { teamAProb: 0, teamBProb: 100, favoredTeam: scorecard.teamB };
    }
    if (inn2.runs === inn1.runs) {
      return { teamAProb: 50, teamBProb: 50, favoredTeam: "Tied" };
    }
    return { teamAProb: 100, teamBProb: 0, favoredTeam: scorecard.teamA };
  }

  if (scorecard.currentInnings === 1 || !inn2) {
    const wickets = inn1?.wickets ?? 0;
    const balls = inn1?.legalBalls ?? 0;
    const crr = inn1?.runRate ?? 0;
    const parRpo = scorecard.oversLimit <= 10 ? 9.5 : 8.5;

    let rawA = 50;
    if (balls > 0) {
      rawA += (crr - parRpo) * 2.8;
      rawA -= wickets * 3.5;
      rawA += (balls / Math.max(1, scorecard.oversLimit * 6)) * 4;
    }
    const teamAProb = Math.min(92, Math.max(8, Math.round(rawA)));
    const teamBProb = 100 - teamAProb;
    return {
      teamAProb,
      teamBProb,
      favoredTeam: teamAProb >= teamBProb ? scorecard.teamA : scorecard.teamB,
    };
  }

  // Innings 2 chase model
  const target = scorecard.target ?? (inn1 ? inn1.runs + 1 : 100);
  const reqRuns = scorecard.requiredRuns ?? Math.max(0, target - inn2.runs);
  const ballsLeft = scorecard.ballsRemaining ?? Math.max(0, scorecard.oversLimit * 6 - inn2.legalBalls);
  const rrr = ballsLeft > 0 ? (reqRuns * 6) / ballsLeft : reqRuns > 0 ? 36 : 0;
  const wicketsLeft = Math.max(0, 10 - inn2.wickets);
  const parChaseRpo = scorecard.oversLimit <= 10 ? 9.5 : 8.5;

  let rawB = 50 + (parChaseRpo - rrr) * 4.2 + (wicketsLeft - 5) * 3.2;
  if (inn2.legalBalls > 6) {
    rawB += (inn2.runRate - rrr) * 1.8;
  }
  const teamBProb = Math.min(95, Math.max(5, Math.round(rawB)));
  const teamAProb = 100 - teamBProb;
  return {
    teamAProb,
    teamBProb,
    favoredTeam: teamAProb >= teamBProb ? scorecard.teamA : scorecard.teamB,
  };
}

export interface PartnershipInfo {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
}

export function computeCurrentPartnership(
  cycleBalls: BallEvent[],
  currentInnings: number
): PartnershipInfo {
  const innBalls = cycleBalls
    .filter((b) => b.innings === currentInnings)
    .sort((a, b) => a.seq - b.seq);
  let runs = 0;
  let balls = 0;
  let fours = 0;
  let sixes = 0;
  for (let i = innBalls.length - 1; i >= 0; i--) {
    const b = innBalls[i];
    if (b.isWicket) break;
    runs += b.totalRuns;
    if (b.extraType !== "wide") balls += 1;
    if (b.runsOffBat === 4) fours += 1;
    if (b.runsOffBat === 6) sixes += 1;
  }
  return { runs, balls, fours, sixes };
}

export interface ShotSector {
  sector: string;
  angleDeg: number; // 0 = straight down the ground toward bowler, clockwise
}

const SHOT_SECTOR_MAP: Array<{ pattern: RegExp; sector: string; angleDeg: number }> = [
  { pattern: /cover drive|extra cover|inside-out/i, sector: "Extra Cover", angleDeg: 132 },
  { pattern: /straight drive|lofted straight/i, sector: "Long-Off / Straight", angleDeg: 168 },
  { pattern: /mid-off/i, sector: "Mid-Off", angleDeg: 152 },
  { pattern: /cut|backward point/i, sector: "Point / Cover", angleDeg: 95 },
  { pattern: /third man|late glide|edged/i, sector: "Third Man", angleDeg: 42 },
  { pattern: /fine leg/i, sector: "Fine Leg", angleDeg: 318 },
  { pattern: /square leg/i, sector: "Square Leg", angleDeg: 274 },
  { pattern: /pull|pick-up pull/i, sector: "Deep Midwicket", angleDeg: 245 },
  { pattern: /midwicket|slog sweep|flick/i, sector: "Midwicket", angleDeg: 224 },
  { pattern: /defense|leave|yorker|timed|clean/i, sector: "Straight / Mid-On", angleDeg: 194 },
];

export function mapShotToSector(shotType: string, seq = 0): ShotSector {
  for (const entry of SHOT_SECTOR_MAP) {
    if (entry.pattern.test(shotType)) {
      const jitter = ((seq * 17) % 15) - 7;
      return { sector: entry.sector, angleDeg: (entry.angleDeg + jitter + 360) % 360 };
    }
  }
  const fallbackAngles = [120, 155, 205, 235, 265, 85];
  const angleDeg = fallbackAngles[seq % fallbackAngles.length];
  return { sector: "Outfield", angleDeg };
}

// --- Tamper-Evident SHA-256 Hash-Chain Digest ---

export function canonicalBallHashPayload(
  ball: Pick<
    BallEvent,
    | "seq"
    | "matchCycle"
    | "innings"
    | "over"
    | "ball"
    | "totalRuns"
    | "isWicket"
    | "teamScore"
    | "teamWickets"
  >,
  prevHash = "GENESIS"
): string {
  return [
    prevHash,
    ball.seq,
    ball.matchCycle,
    ball.innings,
    ball.over,
    ball.ball,
    ball.totalRuns,
    ball.isWicket ? 1 : 0,
    ball.teamScore,
    ball.teamWickets,
  ].join("|");
}

export async function computeBallSha256(
  ball: Pick<
    BallEvent,
    | "seq"
    | "matchCycle"
    | "innings"
    | "over"
    | "ball"
    | "totalRuns"
    | "isWicket"
    | "teamScore"
    | "teamWickets"
  >,
  prevHash = "GENESIS"
): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalBallHashPayload(ball, prevHash));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, "0");
  }
  return hex.slice(0, 32);
}

// --- Stochastic 1,500-Trial Monte Carlo Simulator & EV Predictor ---

function createSeededPrng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleMarkovDelivery(
  rand: () => number,
  wicketsLost: number,
  aggression: number
): { runs: number; isWicket: boolean; isLegal: boolean } {
  if (rand() < 0.045) {
    return { runs: 1, isWicket: false, isLegal: false }; // wide
  }
  const wicketProb = Math.min(0.14, 0.042 * aggression + (wicketsLost >= 6 ? 0.018 : 0));
  const roll = rand();
  if (roll < wicketProb) {
    return { runs: 0, isWicket: true, isLegal: true };
  }
  const adj = Math.min(1.45, Math.max(0.7, aggression));
  const boundaryBoost = wicketsLost <= 5 ? adj : 0.85;
  const sixProb = Math.min(0.15, 0.068 * boundaryBoost);
  const fourProb = Math.min(0.2, 0.115 * boundaryBoost);
  const twoProb = 0.095;
  const singleProb = 0.38;

  const r = rand();
  if (r < sixProb) return { runs: 6, isWicket: false, isLegal: true };
  if (r < sixProb + fourProb) return { runs: 4, isWicket: false, isLegal: true };
  if (r < sixProb + fourProb + twoProb) return { runs: 2, isWicket: false, isLegal: true };
  if (r < sixProb + fourProb + twoProb + singleProb) return { runs: 1, isWicket: false, isLegal: true };
  return { runs: 0, isWicket: false, isLegal: true };
}

function pickPercentile(sortedAsc: number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.floor((sortedAsc.length - 1) * q)));
  return sortedAsc[idx];
}

export function runMonteCarloMatchSim(
  scorecard: MatchScorecard,
  trials = 1500
): MonteCarloForecast {
  const safeTrials = Math.min(4000, Math.max(200, trials));
  const rand = createSeededPrng(
    (scorecard.matchCycle * 2654435761) ^ (scorecard.latestSeq * 1013904223 + 17)
  );
  const totalLegalPerInn = scorecard.oversLimit * 6;
  const inn1 = scorecard.innings.find((i) => i.innings === 1);
  const inn2 = scorecard.innings.find((i) => i.innings === 2);
  const activeInn = scorecard.currentInnings === 2 && inn2 ? inn2 : inn1;

  if (!activeInn || scorecard.isMatchCompleted) {
    const finalRuns = activeInn?.runs ?? 0;
    const winA =
      scorecard.isMatchCompleted && inn1 && inn2
        ? inn2.runs >= inn1.runs + 1
          ? 0
          : inn2.runs === inn1.runs
            ? 50
            : 100
        : 50;
    return {
      trials: safeTrials,
      winProbA: winA,
      winProbB: 100 - winA,
      projectedFinal: { p10: finalRuns, p50: finalRuns, p90: finalRuns },
      overCones: [],
      nextOverForecast: [
        { bucket: "0-5", probPct: 33, expectedPoints: 4.3 },
        { bucket: "6-10", probPct: 34, expectedPoints: 5.4 },
        { bucket: "11+", probPct: 33, expectedPoints: 4.3 },
      ],
    };
  }

  const startLegal = activeInn.legalBalls;
  const startRuns = activeInn.runs;
  const startWickets = activeInn.wickets;
  const target = scorecard.target;
  const currentOverNum = Math.floor(startLegal / 6) + 1;
  const targetSlotOver = scorecard.nextPredictableOver;

  const overBucketsRuns = new Map<number, number[]>();
  for (let ov = currentOverNum; ov <= scorecard.oversLimit; ov++) {
    overBucketsRuns.set(ov, []);
  }
  const finalTotals: number[] = [];
  let teamAWins = 0;
  let ties = 0;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;

  for (let t = 0; t < safeTrials; t++) {
    let runs = startRuns;
    let wickets = startWickets;
    let legal = startLegal;
    let nextSlotRuns = 0;

    while (legal < totalLegalPerInn && wickets < 10) {
      if (target !== null && runs >= target) break;
      const ovNow = Math.floor(legal / 6) + 1;
      const ballsRem = totalLegalPerInn - legal;
      const rrr = target !== null && ballsRem > 0 ? ((target - runs) * 6) / ballsRem : 9.2;
      const aggression = target !== null ? Math.min(1.5, Math.max(0.75, rrr / 9.2)) : 1.0 + (ovNow / scorecard.oversLimit) * 0.25;

      const d = sampleMarkovDelivery(rand, wickets, aggression);
      runs += d.runs;
      if (d.isWicket) wickets += 1;
      if (d.isLegal) legal += 1;
      if (ovNow === targetSlotOver) nextSlotRuns += d.runs;

      const justFinishedOver = d.isLegal && legal % 6 === 0;
      const reachedEnd = legal >= totalLegalPerInn || wickets >= 10 || (target !== null && runs >= target);
      if (justFinishedOver || reachedEnd) {
        const closedOver = d.isLegal && legal % 6 === 0 ? legal / 6 : Math.min(scorecard.oversLimit, Math.floor(legal / 6) + 1);
        const arr = overBucketsRuns.get(closedOver);
        if (arr && arr.length === t) arr.push(runs);
      }
    }

    // Backfill any remaining future overs for aborted innings (all-out or chase won early)
    for (let ov = currentOverNum; ov <= scorecard.oversLimit; ov++) {
      const arr = overBucketsRuns.get(ov);
      if (arr && arr.length <= t) arr.push(runs);
    }

    finalTotals.push(runs);
    const nb = computeBucket(nextSlotRuns);
    if (nb === "0-5") b0 += 1;
    else if (nb === "6-10") b1 += 1;
    else b2 += 1;

    if (scorecard.currentInnings === 1) {
      // Simulate full Team B chase against runs + 1
      const simTarget = runs + 1;
      let chRuns = 0;
      let chWickets = 0;
      let chLegal = 0;
      while (chLegal < totalLegalPerInn && chWickets < 10 && chRuns < simTarget) {
        const chRem = totalLegalPerInn - chLegal;
        const chRrr = ((simTarget - chRuns) * 6) / Math.max(1, chRem);
        const d = sampleMarkovDelivery(rand, chWickets, Math.min(1.5, Math.max(0.75, chRrr / 9.2)));
        chRuns += d.runs;
        if (d.isWicket) chWickets += 1;
        if (d.isLegal) chLegal += 1;
      }
      if (chRuns < simTarget) {
        if (chRuns === runs) ties += 1;
        else teamAWins += 1;
      }
    } else if (target !== null) {
      if (runs < target) {
        if (runs === target - 1) ties += 1;
        else teamAWins += 1;
      }
    }
  }

  finalTotals.sort((a, b) => a - b);
  const rawProbA = Math.round(((teamAWins + ties * 0.5) / safeTrials) * 100);
  const winProbA = Math.min(97, Math.max(3, rawProbA));
  const winProbB = 100 - winProbA;

  const overCones: MonteCarloForecast["overCones"] = [];
  for (let ov = currentOverNum; ov <= scorecard.oversLimit; ov++) {
    const arr = (overBucketsRuns.get(ov) ?? []).sort((a, b) => a - b);
    if (arr.length > 0) {
      overCones.push({
        over: ov,
        p10: pickPercentile(arr, 0.1),
        p50: pickPercentile(arr, 0.5),
        p90: pickPercentile(arr, 0.9),
      });
    }
  }

  const p0 = b0 / safeTrials;
  const p1 = b1 / safeTrials;
  const p2 = b2 / safeTrials;
  const pct0 = Math.round(p0 * 100);
  const pct1 = Math.round(p1 * 100);
  const pct2 = Math.max(0, 100 - pct0 - pct1);

  return {
    trials: safeTrials,
    winProbA,
    winProbB,
    projectedFinal: {
      p10: pickPercentile(finalTotals, 0.1),
      p50: pickPercentile(finalTotals, 0.5),
      p90: pickPercentile(finalTotals, 0.9),
    },
    overCones,
    nextOverForecast: [
      {
        bucket: "0-5",
        probPct: pct0,
        expectedPoints: Number((10 * p0 + 3 * p1).toFixed(2)),
      },
      {
        bucket: "6-10",
        probPct: pct1,
        expectedPoints: Number((10 * p1 + 3 * (p0 + p2)).toFixed(2)),
      },
      {
        bucket: "11+",
        probPct: pct2,
        expectedPoints: Number((10 * p2 + 3 * p1).toFixed(2)),
      },
    ],
  };
}

export function summarizeLatencySla(samples: number[]): {
  p50Ms: number | null;
  p95Ms: number | null;
  maxMs: number | null;
  lastMs: number | null;
} {
  if (samples.length === 0) {
    return { p50Ms: null, p95Ms: null, maxMs: null, lastMs: null };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    p50Ms: pickPercentile(sorted, 0.5),
    p95Ms: pickPercentile(sorted, 0.95),
    maxMs: Math.round(sorted[sorted.length - 1]),
    lastMs: Math.round(samples[samples.length - 1]),
  };
}
