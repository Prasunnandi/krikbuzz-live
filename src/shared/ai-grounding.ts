import type {
  AskCitation,
  BatsmanStats,
  BowlerStats,
  InningsSummaryRecord,
  MatchScorecard,
} from "./types.ts";

export interface VerifiedMatchFactSheet {
  matchId: string;
  matchCycle: number;
  teams: { teamA: string; teamB: string };
  status: string;
  currentInnings: number;
  oversLimit: number;
  target: number | null;
  requiredRuns: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  activeCrease: {
    striker: string | null;
    nonStriker: string | null;
    bowler: string | null;
  };
  innings: Array<{
    innings: number;
    battingTeam: string;
    bowlingTeam: string;
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
    fours: number;
    sixes: number;
    dots: number;
    extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
    batsmen: BatsmanStats[];
    bowlers: BowlerStats[];
    oversList: Array<{ over: number; runs: number; wickets: number; bucket: string }>;
  }>;
  topScorerOverall: (BatsmanStats & { team: string; innings: number }) | null;
  topBowlerOverall: (BowlerStats & { team: string; innings: number }) | null;
  inningsSummaries: InningsSummaryRecord[];
  notTrackedFields: string[];
  allowedNumbers: Set<string>;
}

const UNTRACKED_TOPICS: Array<{ pattern: RegExp; topic: string; category: string }> = [
  {
    pattern: /\b(speed|kmph|km\/h|mph|pace|velocity|fastest ball)\b/i,
    topic: "delivery speeds (km/h or mph)",
    category: "ball_speed_kmh",
  },
  {
    pattern: /\b(weather|rain|humidity|temperature|wind|forecast|dew)\b/i,
    topic: "weather and pitch moisture conditions",
    category: "weather_conditions",
  },
  {
    pattern: /\b(umpire|referee|third umpire|drs|hawk-?eye|snicko|ultraedge)\b/i,
    topic: "umpire names and DRS/ball-tracking telemetry",
    category: "drs_hawk_eye",
  },
  {
    pattern: /\b(crowd|attendance|ticket|tickets|capacity|broadcast|tv channel)\b/i,
    topic: "stadium attendance and broadcast info",
    category: "crowd_attendance",
  },
  {
    pattern: /\b(career|odi|test match|world cup|ipl history|ranking|net worth|salary|age|birthday)\b/i,
    topic: "player career or off-match biographical stats",
    category: "player_career_stats",
  },
  {
    pattern: /\b(wagon wheel|pitch map|angle|bounce|swing degree|spin rpm)\b/i,
    topic: "ball-tracking coordinates, swing/spin metrics, or wagon wheels",
    category: "pitch_map",
  },
  {
    pattern: /\b(toss|won the toss|elected to)\b/i,
    topic: "coin toss outcome (not recorded in the ball-by-ball feed)",
    category: "toss_details",
  },
];

export function detectRefusalCategory(question: string): string | null {
  for (const item of UNTRACKED_TOPICS) {
    if (item.pattern.test(question)) {
      return item.category;
    }
  }
  if (/\b(will win|going to win|predict the winner|who wins|guarantee)\b/i.test(question)) {
    return "future_outcomes";
  }
  return null;
}

export function buildVerifiedFactSheet(
  scorecard: MatchScorecard,
  inningsSummaries: InningsSummaryRecord[] = []
): VerifiedMatchFactSheet {
  const allowedNumbers = new Set<string>();
  const addNum = (n: number | null | undefined) => {
    if (n === null || n === undefined || Number.isNaN(n)) return;
    allowedNumbers.add(String(n));
    allowedNumbers.add(String(Math.trunc(n)));
    allowedNumbers.add(n.toFixed(1));
    allowedNumbers.add(n.toFixed(2));
  };

  addNum(scorecard.matchCycle);
  addNum(scorecard.currentInnings);
  addNum(scorecard.oversLimit);
  addNum(scorecard.target);
  addNum(scorecard.requiredRuns);
  addNum(scorecard.requiredRunRate);
  addNum(scorecard.ballsRemaining);
  addNum(scorecard.latestSeq);

  let topScorerOverall: VerifiedMatchFactSheet["topScorerOverall"] = null;
  let topBowlerOverall: VerifiedMatchFactSheet["topBowlerOverall"] = null;

  const mappedInnings = scorecard.innings.map((inn) => {
    addNum(inn.innings);
    addNum(inn.runs);
    addNum(inn.wickets);
    addNum(inn.legalBalls);
    allowedNumbers.add(inn.overs);
    addNum(inn.runRate);
    addNum(inn.fours);
    addNum(inn.sixes);
    addNum(inn.dots);
    addNum(inn.extras.total);
    addNum(inn.extras.wides);
    addNum(inn.extras.noBalls);
    addNum(inn.extras.byes);
    addNum(inn.extras.legByes);

    for (const bat of inn.batsmen) {
      addNum(bat.runs);
      addNum(bat.balls);
      addNum(bat.fours);
      addNum(bat.sixes);
      addNum(bat.strikeRate);
      if (
        !topScorerOverall ||
        bat.runs > topScorerOverall.runs ||
        (bat.runs === topScorerOverall.runs && bat.balls < topScorerOverall.balls)
      ) {
        topScorerOverall = { ...bat, team: inn.battingTeam, innings: inn.innings };
      }
    }

    for (const bw of inn.bowlers) {
      addNum(bw.wickets);
      addNum(bw.runs);
      addNum(bw.legalBalls);
      allowedNumbers.add(bw.overs);
      addNum(bw.economy);
      addNum(bw.maidens);
      addNum(bw.wides);
      addNum(bw.noBalls);
      if (
        !topBowlerOverall ||
        bw.wickets > topBowlerOverall.wickets ||
        (bw.wickets === topBowlerOverall.wickets && bw.runs < topBowlerOverall.runs)
      ) {
        topBowlerOverall = { ...bw, team: inn.bowlingTeam, innings: inn.innings };
      }
    }

    for (const ov of inn.oversList) {
      addNum(ov.over);
      addNum(ov.runs);
      addNum(ov.wickets);
    }

    return {
      innings: inn.innings,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      runRate: inn.runRate,
      fours: inn.fours,
      sixes: inn.sixes,
      dots: inn.dots,
      extras: inn.extras,
      batsmen: inn.batsmen,
      bowlers: inn.bowlers,
      oversList: inn.oversList.map((o) => ({
        over: o.over,
        runs: o.runs,
        wickets: o.wickets,
        bucket: o.bucket,
      })),
    };
  });

  // Also allow standard cricket numbers (10 wickets, 6 balls/over, common counts 0..6)
  for (let i = 0; i <= 10; i++) allowedNumbers.add(String(i));

  return {
    matchId: scorecard.matchId,
    matchCycle: scorecard.matchCycle,
    teams: { teamA: scorecard.teamA, teamB: scorecard.teamB },
    status: scorecard.isMatchCompleted ? "completed" : "live",
    currentInnings: scorecard.currentInnings,
    oversLimit: scorecard.oversLimit,
    target: scorecard.target,
    requiredRuns: scorecard.requiredRuns,
    requiredRunRate: scorecard.requiredRunRate,
    resultText: scorecard.resultText,
    activeCrease: {
      striker: scorecard.activeStriker,
      nonStriker: scorecard.activeNonStriker,
      bowler: scorecard.activeBowler,
    },
    innings: mappedInnings,
    topScorerOverall,
    topBowlerOverall,
    inningsSummaries,
    notTrackedFields: [
      "ball_speed_kmh",
      "wagon_wheel_coordinates",
      "pitch_map",
      "drs_hawk_eye",
      "weather_conditions",
      "crowd_attendance",
      "umpire_names",
      "player_career_stats",
      "toss_details",
      "future_outcomes",
    ],
    allowedNumbers,
  };
}

export function detectUntrackedQuestion(question: string): string | null {
  for (const item of UNTRACKED_TOPICS) {
    if (item.pattern.test(question)) {
      return `I cannot answer that from the stored match data because ${item.topic} are not recorded in the delivery feed. I can only answer questions about stored runs, wickets, overs, batting/bowling stats, boundaries, extras, and run rates in this match.`;
    }
  }
  if (/\b(will win|going to win|predict the winner|who wins|guarantee)\b/i.test(question)) {
    return null; // Handled softly below with factual chase state + explicit refusal to guarantee future outcomes
  }
  return null;
}

export function answerMatchQuestionDeterministic(
  question: string,
  factSheet: VerifiedMatchFactSheet
): string {
  const q = question.trim().toLowerCase();
  if (!q) {
    return "Please ask a question about the current match scorecard, batters, bowlers, overs, or run rate.";
  }

  const untracked = detectUntrackedQuestion(question);
  if (untracked) return untracked;

  const totalBallsBowled = factSheet.innings.reduce(
    (s, i) => s + i.batsmen.reduce((bs, b) => bs + b.balls, 0),
    0
  );
  if (totalBallsBowled === 0 && factSheet.innings.every((i) => i.runs === 0 && i.overs === "0.0")) {
    return "No deliveries have been bowled yet in the current match cycle, so player and scoring stats are not available yet.";
  }

  if (/\b(will win|going to win|who wins|winner)\b/i.test(q)) {
    if (factSheet.resultText) {
      return `${factSheet.resultText} (verified final result from stored match deliveries).`;
    }
    if (factSheet.target !== null && factSheet.requiredRuns !== null) {
      const inn2 = factSheet.innings.find((i) => i.innings === 2);
      return `I cannot predict future outcomes, as only recorded ball data is available. Currently, ${inn2?.battingTeam ?? factSheet.teams.teamB} is ${inn2?.runs ?? 0}/${inn2?.wickets ?? 0} in ${inn2?.overs ?? "0.0"} overs and needs ${factSheet.requiredRuns} more runs to reach the target of ${factSheet.target}${factSheet.requiredRunRate !== null ? ` (RRR ${factSheet.requiredRunRate})` : ""}.`;
    }
    const inn1 = factSheet.innings[0];
    return `I cannot predict future outcomes from stored deliveries. Currently ${inn1.battingTeam} is ${inn1.runs}/${inn1.wickets} in ${inn1.overs} overs (CRR ${inn1.runRate}).`;
  }

  // Specific player lookup (match last name or full name)
  for (const inn of factSheet.innings) {
    for (const bat of inn.batsmen) {
      const parts = bat.name.toLowerCase().split(" ");
      if (q.includes(bat.name.toLowerCase()) || parts.some((p) => p.length > 3 && q.includes(p))) {
        const bowlingMatch = factSheet.innings
          .flatMap((i) => i.bowlers)
          .find((bw) => bw.name === bat.name);
        const batLine = `${bat.name} (${inn.battingTeam}): ${bat.runs} runs off ${bat.balls} balls (${bat.fours}x4, ${bat.sixes}x6, SR ${bat.strikeRate})${bat.isOut ? ` — ${bat.dismissal}` : " (not out)"}`;
        if (bowlingMatch) {
          return `${batLine}. Bowling: ${bowlingMatch.wickets}/${bowlingMatch.runs} in ${bowlingMatch.overs} overs (Econ ${bowlingMatch.economy}).`;
        }
        return `${batLine}.`;
      }
    }
    for (const bw of inn.bowlers) {
      const parts = bw.name.toLowerCase().split(" ");
      if (q.includes(bw.name.toLowerCase()) || parts.some((p) => p.length > 3 && q.includes(p))) {
        return `${bw.name} (${inn.bowlingTeam}): ${bw.wickets} wicket${bw.wickets === 1 ? "" : "s"} for ${bw.runs} runs in ${bw.overs} overs (Econ ${bw.economy}, ${bw.maidens} maidens).`;
      }
    }
  }

  if (/\b(top scorer|highest scorer|most runs|leading run|best batter|best batsman)\b/i.test(q)) {
    const top = factSheet.topScorerOverall;
    if (!top) return "No runs have been recorded yet in this match cycle.";
    return `The top scorer so far is ${top.name} (${top.team}) with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes, strike rate ${top.strikeRate})${top.isOut ? "" : " not out"}.`;
  }

  if (/\b(most wickets|top bowler|best bowler|leading wicket|highest wicket)\b/i.test(q)) {
    const top = factSheet.topBowlerOverall;
    if (!top || top.wickets === 0) {
      const activeInn = factSheet.innings[factSheet.innings.length - 1];
      const economical = [...(activeInn?.bowlers ?? [])].sort((a, b) => a.economy - b.economy)[0];
      return economical
        ? `No wickets have fallen yet; ${economical.name} has the best economy at ${economical.economy} (${economical.runs} runs in ${economical.overs} overs).`
        : "No bowling figures are available yet.";
    }
    return `The leading wicket-taker is ${top.name} (${top.team}) with ${top.wickets} wicket${top.wickets === 1 ? "" : "s"} for ${top.runs} runs in ${top.overs} overs (economy ${top.economy}).`;
  }

  if (/\b(required|target|chase|need)\b/i.test(q)) {
    if (factSheet.target === null) {
      const inn1 = factSheet.innings[0];
      return `Innings 1 is still underway (${inn1.battingTeam} ${inn1.runs}/${inn1.wickets} in ${inn1.overs} overs), so no target has been set yet.`;
    }
    if (factSheet.resultText) {
      return `The target was ${factSheet.target}. ${factSheet.resultText}.`;
    }
    const inn2 = factSheet.innings.find((i) => i.innings === 2);
    return `${inn2?.battingTeam ?? factSheet.teams.teamB} needs ${factSheet.requiredRuns} runs to reach the target of ${factSheet.target}${factSheet.requiredRunRate !== null ? ` (required run rate ${factSheet.requiredRunRate})` : ""}.`;
  }

  if (/\b(run rate|crr|rrr)\b/i.test(q)) {
    const active = factSheet.innings[factSheet.innings.length - 1];
    const parts = [
      `${active.battingTeam}'s current run rate is ${active.runRate} (${active.runs}/${active.wickets} in ${active.overs} overs)`,
    ];
    if (factSheet.requiredRunRate !== null) {
      parts.push(`required run rate is ${factSheet.requiredRunRate}`);
    }
    return `${parts.join(", and ")}.`;
  }

  if (/\b(six|sixes|four|fours|boundaries)\b/i.test(q)) {
    const summary = factSheet.innings
      .map((i) => `${i.battingTeam}: ${i.fours} fours and ${i.sixes} sixes`)
      .join("; ");
    return `Boundary count from stored deliveries — ${summary}.`;
  }

  if (/\b(extra|extras|wide|wides|no-?ball|bye|legbye)\b/i.test(q)) {
    const summary = factSheet.innings
      .map(
        (i) =>
          `${i.battingTeam} got ${i.extras.total} extras (${i.extras.wides} wides, ${i.extras.noBalls} no-balls, ${i.extras.byes} byes, ${i.extras.legByes} leg-byes)`
      )
      .join("; ");
    return `${summary}.`;
  }

  if (/\b(last over|previous over|recent over)\b/i.test(q)) {
    const active = factSheet.innings[factSheet.innings.length - 1];
    const lastOver = active.oversList[active.oversList.length - 1];
    if (!lastOver) return "No over has been bowled yet.";
    return `In Innings ${active.innings}, Over ${lastOver.over} produced ${lastOver.runs} runs and ${lastOver.wickets} wicket(s) (bucket ${lastOver.bucket}).`;
  }

  if (/\b(score|scorecard|status|summary|who is batting|crease|bowler)\b/i.test(q)) {
    const lines = factSheet.innings.map(
      (i) => `${i.battingTeam}: ${i.runs}/${i.wickets} (${i.overs} ov, CRR ${i.runRate})`
    );
    const crease = factSheet.activeCrease.striker
      ? ` On crease: ${factSheet.activeCrease.striker} & ${factSheet.activeCrease.nonStriker}; bowling: ${factSheet.activeCrease.bowler}.`
      : "";
    const result = factSheet.resultText ? ` Result: ${factSheet.resultText}.` : "";
    return `${lines.join(" | ")}.${crease}${result}`;
  }

  // Unrecognized / out-of-scope check: check if user mentions a player not in match
  const active = factSheet.innings[factSheet.innings.length - 1];
  const top = factSheet.topScorerOverall;
  return `Based on stored match data: ${active.battingTeam} is ${active.runs}/${active.wickets} in ${active.overs} overs (CRR ${active.runRate})${top ? `, with ${top.name} top-scoring at ${top.runs} (${top.balls})` : ""}. Note: if you asked about a player or metric not recorded in the live ball feed, that data is not present in this match.`;
}

/**
 * Verifies that any numeric figures in an LLM answer are grounded in the verified
 * fact sheet numbers; if the LLM invents ungrounded numbers, rejects it and returns false.
 */
export function validateLlmAnswerGrounding(
  answer: string,
  factSheet: VerifiedMatchFactSheet
): boolean {
  if (!answer || answer.trim().length < 5) return false;
  const numberTokens = answer.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  for (const rawToken of numberTokens) {
    // Allow ordinal/numbered list numbers 1..10 or exact matches in allowedNumbers
    if (factSheet.allowedNumbers.has(rawToken)) continue;
    const asNum = Number(rawToken);
    if (Number.isInteger(asNum) && asNum >= 0 && asNum <= 10) continue;
    // Check if rounded variant matches
    if (factSheet.allowedNumbers.has(String(Math.round(asNum)))) continue;
    return false;
  }
  return true;
}

export function auditAnswerClaims(
  answer: string,
  factSheet: VerifiedMatchFactSheet,
  refusalCategory: string | null = null
): { auditedNumbers: string[]; citations: AskCitation[] } {
  const numberTokens = Array.from(new Set(answer.match(/\b\d+(?:\.\d+)?\b/g) ?? [])).slice(0, 12);
  const citations: AskCitation[] = [];
  const lower = answer.toLowerCase();

  if (refusalCategory) {
    citations.push({
      label: "Guardrail Boundary",
      detail: `Refused untracked scope: ${refusalCategory}`,
    });
  }

  if (factSheet.topScorerOverall && lower.includes(factSheet.topScorerOverall.name.split(" ").pop()!.toLowerCase())) {
    const t = factSheet.topScorerOverall;
    citations.push({
      label: "Top Scorer Ledger",
      detail: `${t.name}: ${t.runs}(${t.balls}b), SR ${t.strikeRate}`,
    });
  }

  if (factSheet.topBowlerOverall && lower.includes(factSheet.topBowlerOverall.name.split(" ").pop()!.toLowerCase())) {
    const bw = factSheet.topBowlerOverall;
    citations.push({
      label: "Top Bowler Ledger",
      detail: `${bw.name}: ${bw.wickets}/${bw.runs} (${bw.overs} ov)`,
    });
  }

  if (factSheet.target !== null && (lower.includes("target") || lower.includes("need") || lower.includes("required"))) {
    citations.push({
      label: "Chase Target",
      detail: `Target ${factSheet.target} · Need ${factSheet.requiredRuns ?? 0}`,
    });
  }

  for (const inn of factSheet.innings) {
    if (
      lower.includes(inn.battingTeam.toLowerCase()) ||
      lower.includes(`${inn.runs}/${inn.wickets}`) ||
      lower.includes(String(inn.runRate))
    ) {
      citations.push({
        label: `Inn ${inn.innings} Scorecard`,
        detail: `${inn.battingTeam} ${inn.runs}/${inn.wickets} (${inn.overs} ov, CRR ${inn.runRate})`,
      });
    }
  }

  if (citations.length === 0) {
    citations.push({
      label: "Match Fact Sheet",
      detail: `Cycle #${factSheet.matchCycle} · Verified SQLite Snapshot`,
    });
  }

  return {
    auditedNumbers: numberTokens,
    citations: citations.slice(0, 4),
  };
}

const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(fuck|fucker|fucking|shithead|bitch|asshole|bastard|dickhead|motherfucker|cunt|whore|slut)\b/i,
  /\b(chutiya|madarchod|behenchod|bhosdike|harami|kamina|gandu|randi|lodu)\b/i,
  /\b(kill yourself|kys|i will kill|bomb|terrorist|shoot you|die\b)/i,
  /\b(nigger|faggot|retard|kike|spic|chink)\b/i,
  /(https?:\/\/\S+|t\.me\/\S+|bit\.ly\/\S+)/i, // spam links
];

export function moderateChatDeterministic(text: string): {
  safe: boolean;
  reason?: string;
} {
  const normalized = text.trim();
  if (!normalized) {
    return { safe: false, reason: "Message cannot be empty" };
  }
  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        safe: false,
        reason: "Abusive language, hate speech, threats, or spam links are not allowed.",
      };
    }
  }
  return { safe: true };
}
