import type { BallEvent, ChatMessage, MatchScorecard, PredictionBucket } from "./types.ts";

interface CrowdPersona {
  userId: string;
  name: string;
}

const CROWD_PERSONAS: CrowdPersona[] = [
  { userId: "sim_crowd_01", name: "RohitVerse_45" },
  { userId: "sim_crowd_02", name: "ThalaArmy_07" },
  { userId: "sim_crowd_03", name: "ChaiPeCricket" },
  { userId: "sim_crowd_04", name: "BumrahYorkerBot" },
  { userId: "sim_crowd_05", name: "MemeLord_VK18" },
  { userId: "sim_crowd_06", name: "ChepaukWhistle" },
  { userId: "sim_crowd_07", name: "DesiStumps" },
  { userId: "sim_crowd_08", name: "GullyCricketPro" },
  { userId: "sim_crowd_09", name: "WankhedeVibes" },
  { userId: "sim_crowd_10", name: "YorkerChacha" },
  { userId: "sim_crowd_11", name: "NammaCaptain" },
  { userId: "sim_crowd_12", name: "PaisaVasool_XI" },
  { userId: "sim_crowd_13", name: "SharmaJiKaFan" },
  { userId: "sim_crowd_14", name: "KettavanMemes" },
  { userId: "sim_crowd_15", name: "TaporiPundit" },
  { userId: "sim_crowd_16", name: "FilterCoffeeXI" },
];

export const INITIAL_HINGLISH_LINES = [
  "Aaj ka match full paisa vasool hone wala hai bhaiyo 🔥🏏",
  "Chai samosa ready rakho, aaj super over vibes aa rahi hai ☕🥟😂",
  "Cameraman jaldi se disappointed fan pe focus karo please 😂📸",
  "Bowler aaj alag hi zone mein hai bhai, pure aggro mode 💀🔥",
  "Dil dhak dhak ho rela hai re baba 😭💓 #CricketFever",
  "Ye script writer ko Oscar do aaj ke thriller ke liye 🎬🏆",
  "Bhai prediction leaderboard mein aaj top 10 pakka 📈🎯",
  "Fielding dekho yaar, ek single bhi gold ban gaya hai aaj 😤💪",
  "TV todne ka mann karta hai jab free hit pe dot ho jaaye 💀😂",
  "Mummy: padhai kar le | Me: bas ye last over dekh ke aaya 😭🏏",
  "Bro thinks he is prime AB de Villiers with that scoop shot 😂🚀",
  "Stadium ka shor phone ke speaker se bahar aa raha hai boss 🔥🔊",
  "Thala for a reason, har chhakke pe full goosebumps 💛7️⃣",
  "Bowling change masterstroke ya risky move? Comment karo 👇🤔",
  "Ek aur boundary lag gayi toh opposition captain calculator nikaalega 🧮🤣",
  "Krikbuzz stream itni fast hai bhai, stadium se pehle score yahaan aaya ⚡📲",
  "Hostel ke sab launde ek phone pe chipak ke dekh rahe hain bhai 😂📱🏏",
  "Aaj toh weekend bhi set aur match bhi lit 🔥🎉",
];

const WICKET_MEME_TEMPLATES = [
  (d: string, b: string, s: string) =>
    `Khatam tata goodbye 😭💀 ${d} clean gaya! ${b} OP 🔥 (${s})`,
  (d: string, b: string) =>
    `Arre bhai cameraman jaldi sad fan dikhao 😂📸 ${d} out by ${b}!`,
  (d: string, b: string) =>
    `${b} be like: Apunich bhagwan hai 😎🔥 kya ball daali ${d} ko!`,
  (d: string) =>
    `Script writer ne plot twist daal diya bhaiyo 🎬😱 ${d} wapas pavilion!`,
  (d: string) =>
    `Aaj toh ghar jaake highlights bhi nahi dekhega ${d} 😭💀 #Wicket`,
  (d: string, b: string, s: string) =>
    `Stumps hil gaye yaar! ${b} on a rampage 🎯⚡ ${d} gone at ${s}!`,
];

const SIX_MEME_TEMPLATES = [
  (st: string) =>
    `Ball stadium ke bahar chai peene gaya hai 😂☕ ${st} on fire!! 6️⃣🚀`,
  (st: string) =>
    `Commentary box ka glass bacha lo bhaiyo 💥😱 ${st} supremacy 🔥🔥`,
  (st: string, b: string) =>
    `Bechara ${b} abhi soch raha hoga: galat over le liya 💀🚀 ${st} sixer!!`,
  (st: string) =>
    `Kya maara hai boss 😍🏏 Ekdum rocket shot by ${st}!!`,
  (st: string) =>
    `ISRO waalo ye ball orbit mein check kar lena 🛰️🤣 Kya chhakka maara ${st} ne!`,
  (st: string) =>
    `Crowd goes berserk!! 🤯🔊 ${st} ne toh meter tod diya bhai 6️⃣🔥`,
];

const FOUR_MEME_TEMPLATES = [
  (st: string) => `Timing aisi ke dil garden garden ho gaya 😍🏏 ${st} chauka!`,
  (st: string) => `Fielder bas darshak banke dekhta reh gaya 😂👀 ${st} class 4️⃣`,
  (st: string) => `Gap dhoondh liya cheetah ne 🐆✨ Smooth boundary by ${st}!`,
  (st: string) => `Laser beam straight to the fence ⚡🏏 Elegant 4 by ${st}!`,
  (st: string) => `Shot dekh ke coach sahab bhi taali baja rahe honge 👏🔥 ${st} 4️⃣`,
];

const DOT_MEME_TEMPLATES = [
  (st: string, b: string) =>
    `Dot ball pressure badh raha hai bhai log 😤📉 ${b} choking ${st}!`,
  () => `Heart rate 180+ ho gaya yahaan, ek single toh le lo 🙏😭`,
  (st: string) => `Umpire check karo bat mein hole toh nahi 😂👀 ${st} beaten!`,
  () => `Test match mode on ho gaya kya? Run maaro yaar 😅🏏`,
  (st: string, b: string) =>
    `${b} ne toh taala laga diya hai crease pe 🔒😤 ${st} stuck!`,
  () => `Aaj toh har dot ball pe meme banega twitter pe 💀😂`,
];

const GENERAL_HINGLISH_TEMPLATES = [
  (ball: BallEvent, sc?: MatchScorecard) =>
    sc?.target && sc.requiredRuns
      ? `Need ${sc.requiredRuns} in ${sc.ballsRemaining ?? 0} balls — calculator nikaalo bhaiyo 🧮😭`
      : `${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets} (${ball.overDisplay} ov) — match tight ho raha hai 🔥`,
  (ball: BallEvent) =>
    `Chalti firti running between wickets 🏃‍♂️💨 ${ball.striker} & ${ball.nonStriker}!`,
  () => `Bro literally playing with our BP today 😂💓🏏`,
  () => `Yeh over game changer hone wala hai, likh ke le lo 📝🔥`,
  (ball: BallEvent) =>
    ball.extraType
      ? `Free ke extra runs gift wrap karke de diye 🎁😂 (${ball.extraType})`
      : `${ball.bowler} vs ${ball.striker} — asli takkar toh ab shuru hui hai ⚡🔥`,
  () => `Dosto ke saath match dekhne ka maza hi alag hai bhai 🥳🏏❤️`,
  () => `100 IQ captaincy ya full panic? Drop your prediction 👇🎯`,
  () => `Network cut bhi ho jaaye toh tension nahi, Krikbuzz pe ek ball miss nahi hogi 🚀⚡`,
  (ball: BallEvent) =>
    `Scoreboard dekho ${ball.teamScore}/${ball.teamWickets} (${ball.overDisplay} ov) — paisa vasool drama 🍿🔥`,
  (ball: BallEvent) =>
    `${ball.striker} on strike, stadium mein full noise pollution chal raha hai 🔊🤩`,
  () => `Mummy pooch rahi hain dinner kab karega — match khatam hone ke baad mummy 😂🍽️`,
  (ball: BallEvent) =>
    `${ball.bowler} full plan bana ke aaya hai aaj, fielders alert rehna 👀💪`,
];

function seededIndex(seed: number, salt: number, len: number): number {
  let h = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(salt, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return (h >>> 0) % len;
}

export function buildInitialSeedChat(teamA: string, teamB: string): ChatMessage[] {
  const now = Date.now();
  const baseMs = now - INITIAL_HINGLISH_LINES.length * 200;
  return INITIAL_HINGLISH_LINES.map((text, idx) => {
    const persona = CROWD_PERSONAS[idx % CROWD_PERSONAS.length];
    const line = idx === 0 ? `${teamA} vs ${teamB}: ${text}` : text;
    return {
      id: `chat_seed_${now}_${idx + 1}`,
      userId: persona.userId,
      name: persona.name,
      role: "fan",
      text: line,
      createdAt: new Date(baseMs + idx * 200).toISOString(),
    };
  });
}

export function buildLiveStadiumChatMessage(
  ball: BallEvent,
  scorecard?: MatchScorecard,
  lastCrowdText?: string | null
): ChatMessage {
  const baseSeed =
    ball.seq * 31 +
    ball.matchCycle * 131 +
    ball.innings * 17 +
    ball.over * 13 +
    ball.ball * 7;

  const persona = CROWD_PERSONAS[seededIndex(baseSeed, 11, CROWD_PERSONAS.length)];
  const dismissed = ball.dismissedBatter ?? ball.striker;
  const scoreStr = `${ball.teamScore}/${ball.teamWickets}`;

  const pickNonRepeating = (len: number, salt: number, render: (idx: number) => string): string => {
    let idx = seededIndex(baseSeed, salt, len);
    let candidate = render(idx);
    if (lastCrowdText && candidate === lastCrowdText && len > 1) {
      idx = (idx + 1) % len;
      candidate = render(idx);
    }
    return candidate;
  };

  let text: string;
  if (ball.isWicket) {
    text = pickNonRepeating(WICKET_MEME_TEMPLATES.length, 23, (i) =>
      WICKET_MEME_TEMPLATES[i](dismissed, ball.bowler, scoreStr)
    );
  } else if (ball.runsOffBat === 6) {
    text = pickNonRepeating(SIX_MEME_TEMPLATES.length, 37, (i) =>
      SIX_MEME_TEMPLATES[i](ball.striker, ball.bowler)
    );
  } else if (ball.runsOffBat === 4) {
    text = pickNonRepeating(FOUR_MEME_TEMPLATES.length, 53, (i) =>
      FOUR_MEME_TEMPLATES[i](ball.striker)
    );
  } else if (ball.totalRuns === 0) {
    text = pickNonRepeating(DOT_MEME_TEMPLATES.length, 71, (i) =>
      DOT_MEME_TEMPLATES[i](ball.striker, ball.bowler)
    );
  } else {
    text = pickNonRepeating(GENERAL_HINGLISH_TEMPLATES.length, 97, (i) =>
      GENERAL_HINGLISH_TEMPLATES[i](ball, scorecard)
    );
  }

  return {
    id: `chat_live_${ball.seq}_${Math.random().toString(36).slice(2, 6)}`,
    userId: persona.userId,
    name: persona.name,
    role: "fan",
    text,
    createdAt: new Date().toISOString(),
  };
}

export interface LeaderboardSeedEntry {
  userId: string;
  userName: string;
  points: number;
  exactHits: number;
  nearHits: number;
  totalPredictions: number;
}

export const INITIAL_LEADERBOARD_SEED: LeaderboardSeedEntry[] = [
  { userId: "sim_pred_01", userName: "CricketOracle_45", points: 56, exactHits: 4, nearHits: 4, totalPredictions: 10 },
  { userId: "sim_pred_02", userName: "ChahalTV_Analyst", points: 49, exactHits: 3, nearHits: 5, totalPredictions: 9 },
  { userId: "sim_pred_03", userName: "YorkerPandit", points: 43, exactHits: 3, nearHits: 3, totalPredictions: 8 },
  { userId: "sim_pred_04", userName: "NammaStatsGuru", points: 39, exactHits: 2, nearHits: 5, totalPredictions: 9 },
  { userId: "sim_pred_05", userName: "SuperOverKing", points: 36, exactHits: 3, nearHits: 2, totalPredictions: 7 },
  { userId: "sim_pred_06", userName: "BoundaryHunter", points: 33, exactHits: 2, nearHits: 4, totalPredictions: 8 },
  { userId: "sim_pred_07", userName: "PowerplayPro", points: 29, exactHits: 2, nearHits: 3, totalPredictions: 8 },
  { userId: "sim_pred_08", userName: "HitmanMetrics", points: 26, exactHits: 2, nearHits: 2, totalPredictions: 7 },
  { userId: "sim_pred_09", userName: "DesiDuckworth", points: 23, exactHits: 1, nearHits: 4, totalPredictions: 7 },
  { userId: "sim_pred_10", userName: "GullySkipper_XI", points: 20, exactHits: 1, nearHits: 3, totalPredictions: 6 },
  { userId: "sim_pred_11", userName: "ChepaukPitchBot", points: 16, exactHits: 1, nearHits: 2, totalPredictions: 6 },
  { userId: "sim_pred_12", userName: "DeathOverDada", points: 13, exactHits: 1, nearHits: 1, totalPredictions: 5 },
];

const CROWD_BUCKET_POOL: PredictionBucket[] = [
  "6-10",
  "6-10",
  "11+",
  "6-10",
  "0-5",
  "11+",
  "6-10",
  "0-5",
];

export function pickCrowdOverPredictions(
  matchCycle: number,
  innings: number,
  over: number
): Array<{ userId: string; userName: string; bucket: PredictionBucket }> {
  const picks: Array<{ userId: string; userName: string; bucket: PredictionBucket }> = [];
  const start = seededIndex(matchCycle * 19 + innings * 7 + over, 41, INITIAL_LEADERBOARD_SEED.length);
  for (let i = 0; i < 5; i++) {
    const player = INITIAL_LEADERBOARD_SEED[(start + i * 2) % INITIAL_LEADERBOARD_SEED.length];
    const bucketIdx = seededIndex(
      matchCycle * 29 + innings * 13 + over * 11 + i,
      67,
      CROWD_BUCKET_POOL.length
    );
    picks.push({
      userId: player.userId,
      userName: player.userName,
      bucket: CROWD_BUCKET_POOL[bucketIdx],
    });
  }
  return picks;
}
