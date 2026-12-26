import { computeOversDisplay, computeRunRate } from "./cricket.ts";
import type {
  BallEvent,
  ExtraType,
  InningsSummaryRecord,
  MatchScorecard,
  WicketType,
} from "./types.ts";

export interface TeamSquad {
  name: string;
  short: string;
  battingOrder: string[];
  bowlers: string[];
}

export interface FixturePreset {
  title: string;
  series: string;
  venue: string;
  teamA: TeamSquad;
  teamB: TeamSquad;
}

export const FIXTURE_PRESETS: FixturePreset[] = [
  {
    title: "India vs Australia · Super Clash",
    series: "Krikbuzz Champions Series",
    venue: "Wankhede Stadium, Mumbai",
    teamA: {
      name: "India",
      short: "IND",
      battingOrder: [
        "Rohit Sharma",
        "Yashasvi Jaiswal",
        "Virat Kohli",
        "Suryakumar Yadav",
        "Rishabh Pant",
        "Hardik Pandya",
        "Ravindra Jadeja",
        "Axar Patel",
        "Kuldeep Yadav",
        "Jasprit Bumrah",
        "Arshdeep Singh",
      ],
      bowlers: [
        "Jasprit Bumrah",
        "Arshdeep Singh",
        "Hardik Pandya",
        "Axar Patel",
        "Kuldeep Yadav",
        "Ravindra Jadeja",
      ],
    },
    teamB: {
      name: "Australia",
      short: "AUS",
      battingOrder: [
        "Travis Head",
        "Mitchell Marsh",
        "Steve Smith",
        "Glenn Maxwell",
        "Marcus Stoinis",
        "Tim David",
        "Josh Inglis",
        "Pat Cummins",
        "Mitchell Starc",
        "Adam Zampa",
        "Josh Hazlewood",
      ],
      bowlers: [
        "Mitchell Starc",
        "Josh Hazlewood",
        "Pat Cummins",
        "Adam Zampa",
        "Glenn Maxwell",
        "Marcus Stoinis",
      ],
    },
  },
  {
    title: "Mumbai Titans vs Chennai Kings",
    series: "Indian T10 Premier",
    venue: "M. A. Chidambaram Stadium, Chennai",
    teamA: {
      name: "Mumbai Titans",
      short: "MI",
      battingOrder: [
        "Ishan Kishan",
        "Rohit Sharma",
        "Suryakumar Yadav",
        "Tilak Varma",
        "Hardik Pandya",
        "Tim David",
        "Nehal Wadhera",
        "Gerald Coetzee",
        "Piyush Chawla",
        "Jasprit Bumrah",
        "Nuwan Thushara",
      ],
      bowlers: [
        "Jasprit Bumrah",
        "Gerald Coetzee",
        "Nuwan Thushara",
        "Hardik Pandya",
        "Piyush Chawla",
      ],
    },
    teamB: {
      name: "Chennai Kings",
      short: "CSK",
      battingOrder: [
        "Ruturaj Gaikwad",
        "Rachin Ravindra",
        "Ajinkya Rahane",
        "Shivam Dube",
        "Daryl Mitchell",
        "Ravindra Jadeja",
        "MS Dhoni",
        "Shardul Thakur",
        "Deepak Chahar",
        "Maheesh Theekshana",
        "Matheesha Pathirana",
      ],
      bowlers: [
        "Deepak Chahar",
        "Matheesha Pathirana",
        "Shardul Thakur",
        "Ravindra Jadeja",
        "Maheesh Theekshana",
      ],
    },
  },
  {
    title: "Bengaluru Royals vs Kolkata Knights",
    series: "Indian T10 Premier",
    venue: "M. Chinnaswamy Stadium, Bengaluru",
    teamA: {
      name: "Bengaluru Royals",
      short: "RCB",
      battingOrder: [
        "Virat Kohli",
        "Faf du Plessis",
        "Will Jacks",
        "Rajat Patidar",
        "Glenn Maxwell",
        "Dinesh Karthik",
        "Mahipal Lomror",
        "Karn Sharma",
        "Lockie Ferguson",
        "Mohammed Siraj",
        "Yash Dayal",
      ],
      bowlers: [
        "Mohammed Siraj",
        "Yash Dayal",
        "Lockie Ferguson",
        "Glenn Maxwell",
        "Karn Sharma",
      ],
    },
    teamB: {
      name: "Kolkata Knights",
      short: "KKR",
      battingOrder: [
        "Phil Salt",
        "Sunil Narine",
        "Angkrish Raghuvanshi",
        "Shreyas Iyer",
        "Venkatesh Iyer",
        "Rinku Singh",
        "Andre Russell",
        "Ramandeep Singh",
        "Mitchell Starc",
        "Harshit Rana",
        "Varun Chakaravarthy",
      ],
      bowlers: [
        "Mitchell Starc",
        "Harshit Rana",
        "Andre Russell",
        "Sunil Narine",
        "Varun Chakaravarthy",
      ],
    },
  },
  {
    title: "England vs South Africa · Day-Night Clash",
    series: "Krikbuzz Global Series",
    venue: "The Oval, London",
    teamA: {
      name: "England",
      short: "ENG",
      battingOrder: [
        "Jos Buttler",
        "Phil Salt",
        "Will Jacks",
        "Jonny Bairstow",
        "Harry Brook",
        "Liam Livingstone",
        "Moeen Ali",
        "Sam Curran",
        "Jofra Archer",
        "Adil Rashid",
        "Mark Wood",
      ],
      bowlers: [
        "Jofra Archer",
        "Mark Wood",
        "Sam Curran",
        "Adil Rashid",
        "Liam Livingstone",
        "Moeen Ali",
      ],
    },
    teamB: {
      name: "South Africa",
      short: "SA",
      battingOrder: [
        "Quinton de Kock",
        "Reeza Hendricks",
        "Aiden Markram",
        "Heinrich Klaasen",
        "David Miller",
        "Tristan Stubbs",
        "Marco Jansen",
        "Keshav Maharaj",
        "Kagiso Rabada",
        "Anrich Nortje",
        "Tabraiz Shamsi",
      ],
      bowlers: [
        "Kagiso Rabada",
        "Anrich Nortje",
        "Marco Jansen",
        "Keshav Maharaj",
        "Tabraiz Shamsi",
        "Aiden Markram",
      ],
    },
  },
  {
    title: "Rajasthan Royals vs Sunrisers Hyderabad",
    series: "Indian T10 Premier",
    venue: "Sawai Mansingh Stadium, Jaipur",
    teamA: {
      name: "Rajasthan Royals",
      short: "RR",
      battingOrder: [
        "Yashasvi Jaiswal",
        "Jos Buttler",
        "Sanju Samson",
        "Riyan Parag",
        "Shimron Hetmyer",
        "Dhruv Jurel",
        "Ravichandran Ashwin",
        "Trent Boult",
        "Sandeep Sharma",
        "Avesh Khan",
        "Yuzvendra Chahal",
      ],
      bowlers: [
        "Trent Boult",
        "Sandeep Sharma",
        "Avesh Khan",
        "Ravichandran Ashwin",
        "Yuzvendra Chahal",
        "Riyan Parag",
      ],
    },
    teamB: {
      name: "Sunrisers Hyderabad",
      short: "SRH",
      battingOrder: [
        "Travis Head",
        "Abhishek Sharma",
        "Nitish Kumar Reddy",
        "Heinrich Klaasen",
        "Abdul Samad",
        "Shahbaz Ahmed",
        "Pat Cummins",
        "Bhuvneshwar Kumar",
        "T Natarajan",
        "Mayank Markande",
        "Jaydev Unadkat",
      ],
      bowlers: [
        "Bhuvneshwar Kumar",
        "Pat Cummins",
        "T Natarajan",
        "Shahbaz Ahmed",
        "Mayank Markande",
        "Jaydev Unadkat",
      ],
    },
  },
];

export function getFixturePreset(index: number): FixturePreset {
  const safeIdx = ((index % FIXTURE_PRESETS.length) + FIXTURE_PRESETS.length) % FIXTURE_PRESETS.length;
  return FIXTURE_PRESETS[safeIdx];
}

export interface SimulateBallOverride {
  runs?: number;
  runsOffBat?: number;
  isWicket?: boolean;
  wicket?: boolean;
  wicketType?: WicketType;
  extraType?: ExtraType | null;
  extras?: number;
  shotType?: string;
}

interface WeightedOutcome {
  weight: number;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType | null;
  isWicket: boolean;
  wicketType: WicketType | null;
  shots: string[];
}

const OUTCOMES: WeightedOutcome[] = [
  {
    weight: 27,
    runsOffBat: 0,
    extras: 0,
    extraType: null,
    isWicket: false,
    wicketType: null,
    shots: ["forward defense", "watchful leave", "backfoot punch to cover", "yorker dug out"],
  },
  {
    weight: 31,
    runsOffBat: 1,
    extras: 0,
    extraType: null,
    isWicket: false,
    wicketType: null,
    shots: ["flick off the pads", "dab to third man", "push to mid-off", "nursery single to square leg"],
  },
  {
    weight: 11,
    runsOffBat: 2,
    extras: 0,
    extraType: null,
    isWicket: false,
    wicketType: null,
    shots: ["whip through midwicket", "cut into the deep", "placed past extra cover"],
  },
  {
    weight: 2,
    runsOffBat: 3,
    extras: 0,
    extraType: null,
    isWicket: false,
    wicketType: null,
    shots: ["timed drive chased down near the rope", "late glide past backward point"],
  },
  {
    weight: 13,
    runsOffBat: 4,
    extras: 0,
    extraType: null,
    isWicket: false,
    wicketType: null,
    shots: ["crisp cover drive", "cracking pull shot", "square cut to the fence", "flick past fine leg"],
  },
  {
    weight: 7,
    runsOffBat: 6,
    extras: 0,
    extraType: null,
    isWicket: false,
    wicketType: null,
    shots: ["towering lofted straight drive", "slog sweep over deep midwicket", "pick-up pull over fine leg"],
  },
  {
    weight: 4,
    runsOffBat: 0,
    extras: 1,
    extraType: "wide",
    isWicket: false,
    wicketType: null,
    shots: ["wide down the leg side", "wide outside off stump"],
  },
  {
    weight: 1,
    runsOffBat: 1,
    extras: 1,
    extraType: "noball",
    isWicket: false,
    wicketType: null,
    shots: ["overstep no-ball, nudged for a single"],
  },
  {
    weight: 4,
    runsOffBat: 0,
    extras: 0,
    extraType: null,
    isWicket: true,
    wicketType: "caught",
    shots: ["miscued loft into the deep", "edged behind", "clean bowled", "trapped plumb in front"],
  },
];

function pickWeightedOutcome(rng: () => number): WeightedOutcome {
  const total = OUTCOMES.reduce((s, o) => s + o.weight, 0);
  let r = rng() * total;
  for (const item of OUTCOMES) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return OUTCOMES[0];
}

export function generateGroundedCommentary(ball: BallEvent): string {
  const overLabel = `${ball.overDisplay}`;
  if (ball.isWicket) {
    const dismissalText =
      ball.wicketType === "bowled"
        ? `clean bowls ${ball.dismissedBatter ?? ball.striker}`
        : ball.wicketType === "lbw"
          ? `traps ${ball.dismissedBatter ?? ball.striker} LBW`
          : ball.wicketType === "runout"
            ? `sees ${ball.dismissedBatter ?? ball.striker} run out`
            : ball.wicketType === "stumped"
              ? `has ${ball.dismissedBatter ?? ball.striker} stumped`
              : `dismisses ${ball.dismissedBatter ?? ball.striker} (${ball.shotType})`;
    return `${overLabel}: WICKET! ${ball.bowler} ${dismissalText} — ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}.`;
  }

  if (ball.extraType === "wide") {
    return `${overLabel}: ${ball.bowler} strays down the line for ${ball.extras} wide run${ball.extras > 1 ? "s" : ""}; ${ball.battingTeam} moves to ${ball.teamScore}/${ball.teamWickets}.`;
  }
  if (ball.extraType === "noball") {
    return `${overLabel}: No-ball from ${ball.bowler}! ${ball.totalRuns} added via ${ball.shotType}; ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}.`;
  }
  if (ball.runsOffBat === 6) {
    return `${overLabel}: SIX! ${ball.striker} launches ${ball.bowler} with a ${ball.shotType} — ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}.`;
  }
  if (ball.runsOffBat === 4) {
    return `${overLabel}: FOUR! ${ball.striker} dispatches ${ball.bowler} with a ${ball.shotType} — ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}.`;
  }
  if (ball.totalRuns === 0) {
    return `${overLabel}: Dot ball — ${ball.bowler} beats ${ball.striker} after a ${ball.shotType}.`;
  }
  return `${overLabel}: ${ball.striker} takes ${ball.totalRuns} run${ball.totalRuns > 1 ? "s" : ""} off ${ball.bowler} (${ball.shotType}).`;
}

export function generateGroundedInningsSummary(
  scorecard: MatchScorecard,
  inningsNum: number
): InningsSummaryRecord | null {
  const inn = scorecard.innings.find((i) => i.innings === inningsNum);
  if (!inn) return null;

  const topBatter = [...inn.batsmen].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowler = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const bestOver = [...inn.oversList].sort((a, b) => b.runs - a.runs)[0];

  const highlights: string[] = [];
  if (topBatter) {
    highlights.push(
      `Top Scorer: ${topBatter.name} anchored the innings with ${topBatter.runs} runs off ${topBatter.balls} balls (${topBatter.fours}x4, ${topBatter.sixes}x6, SR ${topBatter.strikeRate}).`
    );
  } else {
    highlights.push(
      `${inn.battingTeam} posted ${inn.runs}/${inn.wickets} in ${inn.overs} overs at ${inn.runRate} RPO.`
    );
  }

  if (topBowler) {
    highlights.push(
      `Pick of the Bowlers: ${topBowler.name} returned ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs (Econ ${topBowler.economy}).`
    );
  } else {
    highlights.push(
      `Boundaries totaled ${inn.fours} fours and ${inn.sixes} sixes with ${inn.extras.total} extras conceded.`
    );
  }

  if (bestOver) {
    highlights.push(
      `Momentum Over: Over ${bestOver.over} yielded ${bestOver.runs} runs${bestOver.wickets > 0 ? ` and ${bestOver.wickets} wicket(s)` : ""}, boosting the innings run rate to ${inn.runRate}.`
    );
  } else {
    highlights.push(
      `Disciplined finish: ${inn.dots} dot balls recorded across ${inn.overs} overs.`
    );
  }

  const summary = `${inn.battingTeam} finished Innings ${inningsNum} at ${inn.runs}/${inn.wickets} in ${inn.overs} overs (CRR ${inn.runRate}), hitting ${inn.fours} fours and ${inn.sixes} sixes.`;

  return {
    id: `${scorecard.matchId}-c${scorecard.matchCycle}-i${inningsNum}`,
    matchCycle: scorecard.matchCycle,
    innings: inningsNum,
    battingTeam: inn.battingTeam,
    score: `${inn.runs}/${inn.wickets}`,
    overs: inn.overs,
    summary,
    highlights: highlights.slice(0, 3),
    createdAt: new Date().toISOString(),
  };
}

export function simulateNextBall(
  scorecard: MatchScorecard,
  cycleBalls: BallEvent[],
  nextSeq: number,
  fixture: FixturePreset,
  override?: SimulateBallOverride,
  rng: () => number = Math.random
): BallEvent {
  const inningsNum = scorecard.currentInnings;
  const battingSquad = inningsNum === 1 ? fixture.teamA : fixture.teamB;
  const bowlingSquad = inningsNum === 1 ? fixture.teamB : fixture.teamA;

  const activeInn = scorecard.innings.find((i) => i.innings === inningsNum);
  const activeInnBalls = cycleBalls
    .filter((b) => b.innings === inningsNum)
    .sort((a, b) => a.seq - b.seq);

  const prevLegalBalls = activeInn?.legalBalls ?? 0;
  const prevRuns = activeInn?.runs ?? 0;
  const prevWickets = activeInn?.wickets ?? 0;
  const lastInnBall = activeInnBalls[activeInnBalls.length - 1] ?? null;

  // Determine striker, non-striker, and bowler coming into THIS delivery
  let striker = battingSquad.battingOrder[0];
  let nonStriker = battingSquad.battingOrder[1];
  let bowler = bowlingSquad.bowlers[0];

  if (lastInnBall) {
    striker = lastInnBall.striker;
    nonStriker = lastInnBall.nonStriker;
    bowler = lastInnBall.bowler;

    // 1) If last ball was a wicket, bring in the next batter who hasn't batted yet
    if (lastInnBall.isWicket) {
      const battedSet = new Set<string>();
      for (const b of activeInnBalls) {
        battedSet.add(b.striker);
        battedSet.add(b.nonStriker);
      }
      const nextBatter =
        battingSquad.battingOrder.find((p) => !battedSet.has(p)) ??
        `Batter #${Math.min(11, battedSet.size + 1)}`;
      const dismissed = lastInnBall.dismissedBatter ?? lastInnBall.striker;
      if (dismissed === striker) {
        striker = nextBatter;
      } else {
        nonStriker = nextBatter;
      }
    }

    // 2) Rotate strike if odd runs were taken on last ball
    const swapRuns =
      lastInnBall.extraType === "wide"
        ? Math.max(0, lastInnBall.extras - 1)
        : lastInnBall.extraType === "noball"
          ? lastInnBall.runsOffBat
          : lastInnBall.totalRuns;
    if (swapRuns % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    // 3) If last ball completed an over (6th legal ball), swap ends & change bowler
    if (lastInnBall.isLegal && prevLegalBalls > 0 && prevLegalBalls % 6 === 0) {
      [striker, nonStriker] = [nonStriker, striker];
      const nextOverIdx = Math.floor(prevLegalBalls / 6);
      const eligibleBowlers = bowlingSquad.bowlers.filter((b) => b !== lastInnBall.bowler);
      bowler = eligibleBowlers[nextOverIdx % eligibleBowlers.length] ?? bowlingSquad.bowlers[0];
    }
  }

  // Decide delivery outcome
  let runsOffBat = 0;
  let extras = 0;
  let extraType: ExtraType | null = null;
  let isWicket = false;
  let wicketType: WicketType | null = null;
  let shotType = "crisp stroke";

  if (override && (override.runs !== undefined || override.runsOffBat !== undefined || override.isWicket || override.wicket || override.extraType)) {
    extraType = override.extraType ?? null;
    isWicket = Boolean(override.isWicket ?? override.wicket);
    if (extraType === "wide") {
      extras = override.extras ?? Math.max(1, override.runs ?? 1);
      runsOffBat = 0;
    } else if (extraType === "noball") {
      extras = override.extras ?? 1;
      runsOffBat = override.runsOffBat ?? override.runs ?? 0;
    } else if (extraType === "bye" || extraType === "legbye") {
      extras = override.extras ?? Math.max(1, override.runs ?? 1);
      runsOffBat = 0;
    } else {
      runsOffBat = isWicket ? 0 : (override.runsOffBat ?? override.runs ?? 0);
      extras = 0;
    }
    if (isWicket) {
      wicketType = override.wicketType ?? "caught";
    }
    shotType = override.shotType ?? (isWicket ? "lofted straight to the fielder" : "timed shot");
  } else {
    const picked = pickWeightedOutcome(rng);
    runsOffBat = picked.runsOffBat;
    extras = picked.extras;
    extraType = picked.extraType;
    isWicket = picked.isWicket;
    wicketType = picked.wicketType;
    if (isWicket) {
      const wicketTypes: WicketType[] = ["caught", "bowled", "lbw", "caught", "stumped", "runout"];
      wicketType = wicketTypes[Math.floor(rng() * wicketTypes.length)];
    }
    shotType = picked.shots[Math.floor(rng() * picked.shots.length)] ?? "clean hit";
  }

  const isLegal = extraType !== "wide" && extraType !== "noball";
  const newLegalBalls = prevLegalBalls + (isLegal ? 1 : 0);
  const totalRuns = runsOffBat + extras;
  const teamScore = prevRuns + totalRuns;
  const teamWickets = prevWickets + (isWicket ? 1 : 0);

  // Over and ball numbers (1-indexed over, 0-6 ball display)
  const overNum = isLegal
    ? Math.floor((newLegalBalls - 1) / 6) + 1
    : Math.floor(prevLegalBalls / 6) + 1;
  const ballInOver = isLegal
    ? ((newLegalBalls - 1) % 6) + 1
    : prevLegalBalls % 6;
  const overDisplay = computeOversDisplay(newLegalBalls);

  const event: BallEvent = {
    type: "ball",
    seq: nextSeq,
    matchId: scorecard.matchId,
    matchCycle: scorecard.matchCycle,
    innings: inningsNum,
    over: overNum,
    ball: ballInOver,
    overDisplay,
    isLegal,
    runsOffBat,
    extras,
    extraType,
    totalRuns,
    isWicket,
    wicketType,
    striker,
    nonStriker,
    bowler,
    dismissedBatter: isWicket ? striker : null,
    battingTeam: battingSquad.name,
    bowlingTeam: bowlingSquad.name,
    teamScore,
    teamWickets,
    runRate: computeRunRate(teamScore, newLegalBalls),
    shotType,
    commentary: "",
    aiCommentary: false,
    createdAt: new Date().toISOString(),
  };

  event.commentary = generateGroundedCommentary(event);
  return event;
}
