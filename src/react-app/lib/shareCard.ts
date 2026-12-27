import { computeWinProbability } from "../../shared/cricket.ts";
import type {
  BallEvent,
  ChatMessage,
  InningsScorecard,
  LeaderboardEntry,
  MatchInfo,
  MatchScorecard,
} from "../../shared/types.ts";

export type ShareCardVariant = "dark" | "light";
export type ShareCardTemplate =
  | "stadium-pass"
  | "diagonal-clash"
  | "chrome-holo"
  | "gold-arena"
  | "hawkeye-hud"
  | "pulse-clash";

export interface ShareCardTemplateMeta {
  id: ShareCardTemplate;
  code: string;
  label: string;
}

export const SHARE_CARD_TEMPLATES: ShareCardTemplateMeta[] = [
  { id: "stadium-pass", code: "08", label: "Stadium Pass" },
  { id: "diagonal-clash", code: "01", label: "Diagonal Clash" },
  { id: "chrome-holo", code: "03", label: "Chrome Holo" },
  { id: "gold-arena", code: "05", label: "Gold Arena" },
  { id: "hawkeye-hud", code: "07", label: "Hawk-Eye HUD" },
  { id: "pulse-clash", code: "11", label: "Pulse Clash" },
];

export interface ShareCardExtras {
  latestChat?: ChatMessage | null;
  chatCount?: number;
  latestBall?: BallEvent | null;
}

export interface ShareCardResult {
  method: "native-file" | "native" | "clipboard";
  summaryText: string;
}

const W = 1200;
const H = 675;

const DISPLAY_FONT = '"Bahnschrift", "Arial Narrow", "Segoe UI", system-ui, sans-serif';
const SANS_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const MONO_FONT = '"Consolas", ui-monospace, monospace';
const SERIF_FONT = 'Georgia, "Times New Roman", serif';

const TEAM_COLORS: Record<string, { primary: string; secondary: string }> = {
  IND: { primary: "#0EA5E9", secondary: "#2563EB" },
  AUS: { primary: "#FACC15", secondary: "#16A34A" },
  MI: { primary: "#0284C7", secondary: "#1D4ED8" },
  MT: { primary: "#0284C7", secondary: "#1D4ED8" },
  CSK: { primary: "#F59E0B", secondary: "#D97706" },
  CK: { primary: "#F59E0B", secondary: "#D97706" },
  RCB: { primary: "#EF4444", secondary: "#B91C1C" },
  KKR: { primary: "#8B5CF6", secondary: "#6D28D9" },
  ENG: { primary: "#2563EB", secondary: "#E11D48" },
  SA: { primary: "#10B981", secondary: "#047857" },
  RR: { primary: "#EC4899", secondary: "#BE185D" },
  SRH: { primary: "#F97316", secondary: "#C2410C" },
};

function getTeamPalette(shortCode: string, fallbackIdx: 0 | 1) {
  const hit = TEAM_COLORS[shortCode.trim().toUpperCase()];
  if (hit) return hit;
  return fallbackIdx === 0
    ? { primary: "#10B981", secondary: "#059669" }
    : { primary: "#F59E0B", secondary: "#D97706" };
}

export function buildMatchShareText(
  scorecard: MatchScorecard,
  match: MatchInfo | null,
  shareUrl: string,
  userRank?: LeaderboardEntry | null
): string {
  const inn1 = scorecard.innings.find((i) => i.innings === 1);
  const inn2 = scorecard.innings.find((i) => i.innings === 2);
  const activeInn =
    scorecard.innings.find((i) => i.innings === scorecard.currentInnings) ?? inn1;

  const lines: string[] = [
    `🏏 ${scorecard.teamA} vs ${scorecard.teamB} · Krikbuzz Live (Cycle #${scorecard.matchCycle})`,
  ];

  if (inn1) {
    lines.push(
      `• ${inn1.battingTeam}: ${inn1.runs}/${inn1.wickets} (${inn1.overs} ov, CRR ${inn1.runRate.toFixed(2)})`
    );
  }
  if (inn2) {
    lines.push(
      `• ${inn2.battingTeam}: ${inn2.runs}/${inn2.wickets} (${inn2.overs} ov, CRR ${inn2.runRate.toFixed(2)})`
    );
  }
  if (scorecard.resultText) {
    lines.push(`🏆 ${scorecard.resultText}`);
  } else if (scorecard.target !== null && scorecard.requiredRuns !== null) {
    lines.push(
      `🎯 Target ${scorecard.target} · Need ${scorecard.requiredRuns} off ${scorecard.ballsRemaining ?? 0}b (RRR ${scorecard.requiredRunRate?.toFixed(2) ?? "—"})`
    );
  }

  const allBatters = scorecard.innings.flatMap((i) => i.batsmen);
  const topBat = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  if (topBat && topBat.runs > 0) {
    lines.push(
      `🔥 Top Scorer: ${topBat.name} ${topBat.runs}${topBat.isOut ? "" : "*"}(${topBat.balls}b)`
    );
  }

  if (activeInn && scorecard.activeBowler) {
    const bw = activeInn.bowlers.find((b) => b.name === scorecard.activeBowler);
    if (bw) {
      lines.push(`🎯 Bowling: ${bw.name} ${bw.wickets}-${bw.runs} (${bw.overs} ov)`);
    }
  }

  if (userRank) {
    lines.push(
      `🥇 My Predictor Rank: #${userRank.rank} (${userRank.points} pts · ${userRank.exactHits} exact)`
    );
  }

  if (match?.venue) {
    lines.push(`📍 ${match.venue}`);
  }
  lines.push(`⚡ Live Feed & AI Match Centre: ${shareUrl}`);
  return lines.join("\n");
}

// ============================================================================
// SHARED CANVAS PRIMITIVES
// ============================================================================

function rrPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillRR(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string | CanvasGradient | null,
  stroke?: string | null,
  lineWidth = 1.5
) {
  rrPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function hexAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(16, 185, 129, ${alpha})`;
  const n = Number.parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}...`).width > maxW) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}...`;
}

function readableAccent(hex: string, isLight: boolean): string {
  if (!isLight) return hex;
  const up = hex.toUpperCase();
  if (up === "#FACC15" || up === "#FDE047" || up === "#F59E0B") return "#B45309";
  if (up === "#38BDF8") return "#0284C7";
  return hex;
}

function drawKMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  bg = "#10B981",
  fg = "#04130D"
) {
  ctx.save();
  rrPath(ctx, x, y, size, size, size * 0.28);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.font = `900 ${Math.round(size * 0.6)}px ${DISPLAY_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("K", x + size / 2, y + size / 2 + 1);
  ctx.restore();
}

function drawTeamCrest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  shortCode: string,
  palette: { primary: string; secondary: string }
) {
  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.85);
  glow.addColorStop(0, hexAlpha(palette.primary, 0.42));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.85, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, palette.primary);
  g.addColorStop(1, palette.secondary);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 ${Math.round(r * 0.64)}px ${DISPLAY_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(shortCode.slice(0, 4).toUpperCase(), cx, cy + 1);
  ctx.restore();
}

function drawBallChips(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  balls: Array<{ label: string; isWicket: boolean; isBoundary: boolean }>,
  pillR: number,
  gap: number,
  darkBg: boolean
) {
  const slice = balls.slice(-6);
  if (slice.length === 0) {
    ctx.fillStyle = darkBg ? "#94A3B8" : "#64748B";
    ctx.font = `600 15px ${SANS_FONT}`;
    ctx.fillText("New over about to begin", x, y + 4);
    return;
  }

  slice.forEach((b, i) => {
    const cx = x + i * (pillR * 2 + gap) + pillR;
    const isSix = b.label === "6";
    let bg = darkBg ? "rgba(255,255,255,0.10)" : "#E2E8F0";
    let fg = darkBg ? "#E2E8F0" : "#0F172A";
    if (b.isWicket) {
      bg = "#EF4444";
      fg = "#FFFFFF";
    } else if (isSix) {
      bg = "#F59E0B";
      fg = "#1C0F00";
    } else if (b.isBoundary) {
      bg = "#10B981";
      fg = "#022C22";
    } else if (b.label === "0" || b.label === "•") {
      bg = darkBg ? "rgba(255,255,255,0.06)" : "#F1F5F9";
      fg = darkBg ? "#94A3B8" : "#64748B";
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, y, pillR, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.font = `800 ${Math.round(pillR * 0.84)}px ${MONO_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.label === "0" ? "•" : b.label, cx, y + 1);
    ctx.restore();
  });
}

function drawHalftone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  spacing: number,
  maxR: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  for (let py = y; py < y + h; py += spacing) {
    const progress = (py - y) / h;
    const rad = Math.max(0.8, maxR * (1 - progress * 0.65));
    for (let px = x; px < x + w; px += spacing) {
      ctx.beginPath();
      ctx.arc(px + ((py / spacing) % 2 ? spacing / 2 : 0), py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawBarcode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  const bars = [3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 3, 1, 2, 1, 3, 2, 1, 2, 4, 1, 3];
  let cx = x;
  let idx = 0;
  while (cx < x + w) {
    const bw = bars[idx % bars.length] * 2.4;
    if (idx % 2 === 0) ctx.fillRect(cx, y, Math.min(bw, x + w - cx), h);
    cx += bw + 2.2;
    idx++;
  }
  ctx.restore();
}

// ============================================================================
// NORMALIZED CARD DATA MODEL
// ============================================================================

interface CardRenderModel {
  series: string;
  venue: string;
  cycle: number;
  seq: number;
  statusLabel: string;
  isFinal: boolean;
  teamAName: string;
  teamAShort: string;
  teamAInnText: string;
  palA: { primary: string; secondary: string };
  teamBName: string;
  teamBShort: string;
  teamBInnText: string;
  palB: { primary: string; secondary: string };
  battingName: string;
  battingShort: string;
  battingPal: { primary: string; secondary: string };
  battingScore: string;
  battingOvers: string;
  crr: string;
  rrr: string | null;
  inningsNum: number;
  chaseText: string;
  overNum: number;
  lastBalls: Array<{ label: string; isWicket: boolean; isBoundary: boolean }>;
  overRuns: number[];
  winProbA: number;
  winProbB: number;
  topBatter: { name: string; line: string };
  topBowler: { name: string; line: string };
  highlight: { label: string; value: string };
  fanRank: { name: string; sub: string } | null;
  shots: { sixesCount: number; foursCount: number; dotsCount: number; sixRuns: number; fourRuns: number; runningRuns: number };
  chatCount: number;
  liveQuote: { author: string; text: string };
}

function formatTeamInn(inn: InningsScorecard | undefined): string {
  return inn ? `${inn.runs}/${inn.wickets} (${inn.overs} ov)` : "Yet to bat";
}

function buildCardModel(
  scorecard: MatchScorecard,
  match: MatchInfo | null,
  userRank?: LeaderboardEntry | null,
  extras?: ShareCardExtras
): CardRenderModel {
  const inn1 = scorecard.innings.find((i) => i.innings === 1);
  const inn2 = scorecard.innings.find((i) => i.innings === 2);
  const activeInn =
    scorecard.innings.find((i) => i.innings === scorecard.currentInnings) ?? inn1;

  const teamAInn = scorecard.innings.find((i) => i.battingTeam === scorecard.teamA) ?? inn1;
  const teamBInn =
    scorecard.innings.find((i) => i.battingTeam === scorecard.teamB) ??
    (inn2 && teamAInn?.innings !== inn2.innings ? inn2 : undefined);

  const palA = getTeamPalette(scorecard.teamAShort, 0);
  const palB = getTeamPalette(scorecard.teamBShort, 1);

  const battingName = activeInn?.battingTeam ?? scorecard.teamA;
  const battingIsB =
    battingName === scorecard.teamB ||
    (scorecard.currentInnings === 2 && battingName !== scorecard.teamA);
  const battingShort = battingIsB ? scorecard.teamBShort : scorecard.teamAShort;
  const battingPal = battingIsB ? palB : palA;

  const allBatters = scorecard.innings.flatMap((i) => i.batsmen);
  const topBat = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const allBowlers = scorecard.innings.flatMap((i) => i.bowlers);
  const topBowl = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];

  const crr = (activeInn?.runRate ?? 0).toFixed(2);
  const rrr = scorecard.requiredRunRate !== null ? scorecard.requiredRunRate.toFixed(2) : null;

  const chaseText = scorecard.resultText
    ? scorecard.resultText
    : scorecard.target !== null && scorecard.requiredRuns !== null
      ? `Need ${scorecard.requiredRuns} runs from ${scorecard.ballsRemaining ?? 0} balls`
      : `${Math.max(0, scorecard.oversLimit * 6 - (activeInn?.legalBalls ?? 0))} balls left in 1st Innings`;

  const statusLabel = scorecard.isMatchCompleted
    ? "FINAL RESULT"
    : scorecard.target !== null && (scorecard.ballsRemaining ?? 99) <= 12
      ? "FINAL OVER THRILLER"
      : "LIVE FEED";

  const highlight = scorecard.lastWicket
    ? {
        label: "LAST WICKET",
        value: `${scorecard.lastWicket.batter} ${scorecard.lastWicket.dismissal} (${scorecard.lastWicket.teamScore}/${scorecard.lastWicket.wicketNumber} · ${scorecard.lastWicket.overDisplay})`,
      }
    : {
        label: "BOUNDARIES",
        value: `${(inn1?.fours ?? 0) + (inn2?.fours ?? 0)} Fours · ${(inn1?.sixes ?? 0) + (inn2?.sixes ?? 0)} Sixes hit cleanly`,
      };

  const winProb = computeWinProbability(scorecard);
  const overRuns = activeInn?.oversList.map((o) => o.runs) ?? [];
  const sixesCount = activeInn?.sixes ?? 0;
  const foursCount = activeInn?.fours ?? 0;
  const dotsCount = activeInn?.dots ?? 0;
  const sixRuns = sixesCount * 6;
  const fourRuns = foursCount * 4;
  const runningRuns = Math.max(0, (activeInn?.runs ?? 0) - sixRuns - fourRuns);

  const liveQuote = extras?.latestChat
    ? {
        author: `@${extras.latestChat.name.replace(/\s+/g, "_").toLowerCase()}`,
        text: `"${extras.latestChat.text}"`,
      }
    : extras?.latestBall
      ? {
          author: `@krikbuzz_ai · ${extras.latestBall.overDisplay}`,
          text: `"${extras.latestBall.commentary}"`,
        }
      : {
          author: "@krikbuzz_live",
          text: `"${battingName} at ${activeInn?.runs ?? 0}/${activeInn?.wickets ?? 0} in ${activeInn?.overs ?? "0.0"} overs."`,
        };

  return {
    series: (match?.series ?? "Krikbuzz Champions Series").toUpperCase(),
    venue: match?.venue ?? "Wankhede Stadium, Mumbai",
    cycle: scorecard.matchCycle,
    seq: scorecard.latestSeq,
    statusLabel,
    isFinal: scorecard.isMatchCompleted,
    teamAName: scorecard.teamA,
    teamAShort: scorecard.teamAShort,
    teamAInnText: formatTeamInn(teamAInn),
    palA,
    teamBName: scorecard.teamB,
    teamBShort: scorecard.teamBShort,
    teamBInnText: formatTeamInn(teamBInn),
    palB,
    battingName,
    battingShort,
    battingPal,
    battingScore: `${activeInn?.runs ?? 0}/${activeInn?.wickets ?? 0}`,
    battingOvers: activeInn?.overs ?? "0.0",
    crr,
    rrr,
    inningsNum: scorecard.currentInnings,
    chaseText,
    overNum: scorecard.currentOver,
    lastBalls: scorecard.currentOverBalls,
    overRuns: overRuns.length > 0 ? overRuns : [0],
    winProbA: winProb.teamAProb,
    winProbB: winProb.teamBProb,
    topBatter: topBat
      ? {
          name: topBat.name,
          line: `${topBat.runs}${topBat.isOut ? "" : "*"} (${topBat.balls}b) · ${topBat.fours}x4 ${topBat.sixes}x6 · SR ${topBat.strikeRate}`,
        }
      : { name: "Innings Starting", line: "Waiting for deliveries" },
    topBowler: topBowl
      ? {
          name: topBowl.name,
          line: `${topBowl.wickets}-${topBowl.runs} (${topBowl.overs} ov) · Econ ${topBowl.economy}`,
        }
      : { name: scorecard.activeBowler ?? "Bowler Ready", line: "Awaiting first over" },
    highlight,
    fanRank: userRank
      ? {
          name: `#${userRank.rank} ${userRank.name.split(" ")[0]}`,
          sub: `${userRank.points} pts · ${userRank.exactHits} exact`,
        }
      : null,
    shots: { sixesCount, foursCount, dotsCount, sixRuns, fourRuns, runningRuns },
    chatCount: extras?.chatCount ?? 0,
    liveQuote,
  };
}

// ============================================================================
// TEMPLATE 08 (DEFAULT) · COLLECTIBLE STADIUM PASS
// ============================================================================

function drawStadiumPass(ctx: CanvasRenderingContext2D, m: CardRenderModel, isLight: boolean) {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  if (isLight) {
    bg.addColorStop(0, "#D1FAE5");
    bg.addColorStop(1, "#E0F2FE");
  } else {
    bg.addColorStop(0, "#022C22");
    bg.addColorStop(0.55, "#064E3B");
    bg.addColorStop(1, "#090D16");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const tx = 56;
  const ty = 56;
  const tw = W - 112;
  const th = H - 112;
  const tearX = tx + Math.round(tw * 0.72);
  const ticketBg = isLight ? "#FFFFFF" : "#0E1422";

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 14;

  ctx.beginPath();
  ctx.moveTo(tx + 28, ty);
  ctx.lineTo(tearX - 18, ty);
  ctx.arc(tearX, ty, 18, Math.PI, 0, true);
  ctx.lineTo(tx + tw - 28, ty);
  ctx.quadraticCurveTo(tx + tw, ty, tx + tw, ty + 28);
  ctx.lineTo(tx + tw, ty + th / 2 - 22);
  ctx.arc(tx + tw, ty + th / 2, 22, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(tx + tw, ty + th - 28);
  ctx.quadraticCurveTo(tx + tw, ty + th, tx + tw - 28, ty + th);
  ctx.lineTo(tearX + 18, ty + th);
  ctx.arc(tearX, ty + th, 18, 0, Math.PI, true);
  ctx.lineTo(tx + 28, ty + th);
  ctx.quadraticCurveTo(tx, ty + th, tx, ty + th - 28);
  ctx.lineTo(tx, ty + th / 2 + 22);
  ctx.arc(tx, ty + th / 2, 22, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(tx, ty + 28);
  ctx.quadraticCurveTo(tx, ty, tx + 28, ty);
  ctx.closePath();

  ctx.fillStyle = ticketBg;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = m.battingPal.primary;
  ctx.fillRect(tx + 36, ty, tw - 72, 7);

  ctx.save();
  ctx.strokeStyle = isLight ? "rgba(15,23,42,0.2)" : "rgba(255,255,255,0.2)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(tearX, ty + 24);
  ctx.lineTo(tearX, ty + th - 24);
  ctx.stroke();
  ctx.restore();

  const ink = isLight ? "#0F172A" : "#FFFFFF";
  const mute = isLight ? "#64748B" : "#94A3B8";

  // Left main ticket face
  drawKMark(ctx, tx + 42, ty + 36, 36);
  ctx.fillStyle = "#10B981";
  ctx.font = `800 13px ${MONO_FONT}`;
  ctx.fillText(fitText(ctx, `OFFICIAL MATCH PASS · ${m.series}`, 560), tx + 92, ty + 52);
  ctx.fillStyle = mute;
  ctx.font = `600 13px ${SANS_FONT}`;
  ctx.fillText(m.venue, tx + 92, ty + 72);

  drawTeamCrest(ctx, tx + 82, ty + 148, 34, m.teamAShort, m.palA);
  ctx.fillStyle = ink;
  ctx.font = `900 28px ${DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, m.teamAName.toUpperCase(), 245), tx + 130, ty + 145);
  ctx.fillStyle = mute;
  ctx.font = `600 14.5px ${MONO_FONT}`;
  ctx.fillText(m.teamAInnText, tx + 130, ty + 170, 245);

  drawTeamCrest(ctx, tx + 436, ty + 148, 34, m.teamBShort, m.palB);
  ctx.fillStyle = ink;
  ctx.font = `900 28px ${DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, m.teamBName.toUpperCase(), 245), tx + 484, ty + 145);
  ctx.fillStyle = mute;
  ctx.font = `600 14.5px ${MONO_FONT}`;
  ctx.fillText(m.teamBInnText, tx + 484, ty + 170, 245);

  fillRR(
    ctx,
    tx + 42,
    ty + 206,
    tearX - tx - 84,
    198,
    20,
    isLight ? "#F8FAFC" : "rgba(255,255,255,0.04)",
    isLight ? "#E2E8F0" : "rgba(255,255,255,0.12)"
  );
  ctx.fillStyle = readableAccent(m.battingPal.primary, isLight);
  ctx.font = `800 13px ${MONO_FONT}`;
  ctx.fillText(`${m.battingName.toUpperCase()} · OVER ${m.battingOvers}`, tx + 70, ty + 242);

  ctx.fillStyle = ink;
  ctx.font = `900 104px ${DISPLAY_FONT}`;
  ctx.fillText(m.battingScore, tx + 68, ty + 344, 290);

  ctx.fillStyle = isLight ? "#059669" : "#10B981";
  ctx.font = `800 19px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, m.chaseText, tearX - tx - 130), tx + 70, ty + 382);

  drawBallChips(ctx, tearX - 310, ty + 300, m.lastBalls, 17, 9, !isLight);

  ctx.fillStyle = ink;
  ctx.font = `700 16px ${SANS_FONT}`;
  ctx.fillText(
    fitText(ctx, `★ Top Batter: ${m.topBatter.name} — ${m.topBatter.line}`, tearX - tx - 90),
    tx + 44,
    ty + 452
  );
  ctx.fillStyle = mute;
  ctx.font = `600 14px ${SANS_FONT}`;
  ctx.fillText(
    fitText(ctx, `Bowler: ${m.topBowler.name} (${m.topBowler.line})`, tearX - tx - 90),
    tx + 44,
    ty + 482
  );
  ctx.fillStyle = isLight ? "#059669" : "#10B981";
  ctx.font = `700 13px ${MONO_FONT}`;
  ctx.fillText("LIVE WEBSOCKET VERIFIED · KRIKBUZZ-LIVE.PRASUNNANDI.WORKERS.DEV", tx + 44, ty + 518);

  // Right Stub Face
  const sx = tearX + 28;
  fillRR(ctx, sx, ty + 38, 224, 34, 17, m.isFinal ? "#F59E0B" : "#EF4444");
  ctx.fillStyle = m.isFinal ? "#1C0F00" : "#FFFFFF";
  ctx.font = `900 12px ${MONO_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(`● ADMIT FAN · #${m.seq}`, sx + 112, ty + 59);
  ctx.textAlign = "left";

  ctx.fillStyle = mute;
  ctx.font = `700 11px ${MONO_FONT}`;
  ctx.fillText("SECTION / OVER", sx, ty + 112);
  ctx.fillStyle = ink;
  ctx.font = `900 30px ${DISPLAY_FONT}`;
  ctx.fillText(`${m.battingShort} · OV ${m.battingOvers}`, sx, ty + 148, 224);

  ctx.fillStyle = mute;
  ctx.font = `700 11px ${MONO_FONT}`;
  ctx.fillText(m.fanRank ? "PREDICTOR RANK" : "CURRENT RUN RATE", sx, ty + 194);
  ctx.fillStyle = isLight ? "#059669" : "#10B981";
  ctx.font = `800 22px ${SANS_FONT}`;
  ctx.fillText(
    fitText(ctx, m.fanRank ? m.fanRank.name : `${m.crr} RPO`, 224),
    sx,
    ty + 224
  );
  ctx.fillStyle = mute;
  ctx.font = `600 13px ${MONO_FONT}`;
  ctx.fillText(
    fitText(
      ctx,
      m.fanRank ? m.fanRank.sub : m.rrr ? `Required ${m.rrr} RRR` : `Cycle #${m.cycle} Live`,
      224
    ),
    sx,
    ty + 248
  );

  ctx.fillStyle = mute;
  ctx.font = `700 11px ${MONO_FONT}`;
  ctx.fillText("WIN PROBABILITY", sx, ty + 296);
  ctx.fillStyle = ink;
  ctx.font = `800 19px ${MONO_FONT}`;
  ctx.fillText(`${m.teamAShort} ${m.winProbA}% / ${m.teamBShort} ${m.winProbB}%`, sx, ty + 326, 224);

  drawBarcode(ctx, sx, ty + 382, 224, 96, isLight ? "#0F172A" : "rgba(255,255,255,0.78)");
  ctx.fillStyle = mute;
  ctx.font = `700 11px ${MONO_FONT}`;
  ctx.fillText(`PASS-C${m.cycle}-SEQ${m.seq}`, sx, ty + 506);
}

// ============================================================================
// TEMPLATE 01 · B/R DIAGONAL CLASH
// ============================================================================

function drawDiagonalClash(ctx: CanvasRenderingContext2D, m: CardRenderModel, isLight: boolean) {
  ctx.fillStyle = isLight ? "#FFFFFF" : "#0B0F1A";
  ctx.fillRect(0, 0, W, H);

  const splitTop = 640;
  const splitBot = 510;

  // Left half
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(splitTop, 0);
  ctx.lineTo(splitBot, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  const gL = ctx.createLinearGradient(0, 0, 560, H);
  gL.addColorStop(0, isLight ? hexAlpha(m.palA.primary, 0.14) : m.palA.secondary);
  gL.addColorStop(1, isLight ? "#FFFFFF" : "#0B0F1A");
  ctx.fillStyle = gL;
  ctx.fill();
  ctx.clip();
  drawHalftone(ctx, 20, 20, 620, H - 40, 22, 4.2, isLight ? hexAlpha(m.palA.primary, 0.12) : "rgba(0,0,0,0.28)");
  ctx.fillStyle = isLight ? hexAlpha(m.palA.primary, 0.08) : "rgba(255,255,255,0.08)";
  ctx.font = `italic 900 260px ${DISPLAY_FONT}`;
  ctx.fillText(m.teamAShort, 28, 360);
  ctx.restore();

  // Right half
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(splitTop, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, H);
  ctx.lineTo(splitBot, H);
  ctx.closePath();
  const gR = ctx.createLinearGradient(splitTop, 0, W, H);
  gR.addColorStop(0, isLight ? hexAlpha(m.palB.primary, 0.14) : m.palB.primary);
  gR.addColorStop(1, isLight ? "#F8FAFC" : "#120B08");
  ctx.fillStyle = gR;
  ctx.fill();
  ctx.clip();
  drawHalftone(ctx, 540, 20, 640, H - 40, 22, 4.2, isLight ? hexAlpha(m.palB.primary, 0.12) : "rgba(0,0,0,0.26)");
  ctx.fillStyle = isLight ? hexAlpha(m.palB.primary, 0.08) : "rgba(255,255,255,0.08)";
  ctx.font = `italic 900 260px ${DISPLAY_FONT}`;
  ctx.textAlign = "right";
  ctx.fillText(m.teamBShort, W - 26, 360);
  ctx.restore();

  ctx.strokeStyle = "#FACC15";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(splitTop, 0);
  ctx.lineTo(splitBot, H);
  ctx.stroke();

  fillRR(ctx, 44, 34, 440, 44, 22, "rgba(6, 10, 18, 0.88)", "rgba(255,255,255,0.2)");
  drawKMark(ctx, 52, 40, 32);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 12.5px ${MONO_FONT}`;
  ctx.fillText(fitText(ctx, `KRIKBUZZ LIVE · ${m.series}`, 360), 96, 60);

  fillRR(ctx, W - 260, 34, 216, 44, 22, m.isFinal ? "#F59E0B" : "#EF4444");
  ctx.fillStyle = m.isFinal ? "#1C0F00" : "#FFFFFF";
  ctx.font = `900 12px ${MONO_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(fitText(ctx, `● ${m.statusLabel}`, 194), W - 152, 60);
  ctx.textAlign = "left";

  drawTeamCrest(ctx, 112, 168, 46, m.teamAShort, m.palA);
  ctx.fillStyle = isLight ? "#0F172A" : "#FFFFFF";
  ctx.font = `italic 900 34px ${DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, m.teamAName.toUpperCase(), 350), 174, 166);
  ctx.fillStyle = isLight ? "#1E293B" : "rgba(255,255,255,0.85)";
  ctx.font = `700 17px ${MONO_FONT}`;
  ctx.fillText(m.teamAInnText, 174, 194, 330);

  drawTeamCrest(ctx, W - 112, 168, 46, m.teamBShort, m.palB);
  ctx.textAlign = "right";
  ctx.fillStyle = isLight ? "#0F172A" : "#FFFFFF";
  ctx.font = `italic 900 34px ${DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, m.teamBName.toUpperCase(), 350), W - 174, 166);
  ctx.fillStyle = isLight ? "#1E293B" : "rgba(255,255,255,0.88)";
  ctx.font = `700 17px ${MONO_FONT}`;
  ctx.fillText(m.teamBInnText, W - 174, 194, 330);
  ctx.textAlign = "left";

  fillRR(ctx, W / 2 - 34, 134, 68, 44, 12, "#FACC15");
  ctx.fillStyle = "#111827";
  ctx.font = `italic 900 24px ${DISPLAY_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("VS", W / 2, 164);
  ctx.textAlign = "left";

  fillRR(ctx, 44, 248, W - 88, 250, 26, "rgba(7, 11, 20, 0.92)", "rgba(255,255,255,0.22)", 2);
  ctx.fillStyle = m.battingPal.primary;
  ctx.fillRect(44, 280, 10, 186);

  ctx.fillStyle = "#FACC15";
  ctx.font = `800 14px ${MONO_FONT}`;
  ctx.fillText(`${m.battingName.toUpperCase()} · INNINGS ${m.inningsNum}`, 80, 290);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `italic 900 116px ${DISPLAY_FONT}`;
  ctx.fillText(m.battingScore, 76, 408, 360);
  const sw = Math.min(360, ctx.measureText(m.battingScore).width);

  ctx.fillStyle = "#94A3B8";
  ctx.font = `800 32px ${DISPLAY_FONT}`;
  ctx.fillText(`(${m.battingOvers} OV)`, 94 + sw, 404);

  ctx.fillStyle = "#34D399";
  ctx.font = `700 19px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, m.chaseText.toUpperCase(), 580), 80, 464);

  ctx.fillStyle = "#94A3B8";
  ctx.font = `700 13px ${MONO_FONT}`;
  ctx.fillText(`OVER ${m.overNum} LIVE FEED`, 710, 292);
  drawBallChips(ctx, 710, 336, m.lastBalls, 20, 12, true);

  fillRR(ctx, 710, 384, 412, 86, 16, "rgba(255,255,255,0.06)", "rgba(255,255,255,0.12)");
  ctx.fillStyle = "#FACC15";
  ctx.font = `800 12px ${MONO_FONT}`;
  ctx.fillText(fitText(ctx, `STAR PERFORMER · ${m.topBatter.name.toUpperCase()}`, 376), 730, 414);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = `700 16px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, m.topBatter.line, 376), 730, 446);

  fillRR(ctx, 44, 524, W - 88, 112, 20, "rgba(6, 10, 18, 0.94)", "rgba(255,255,255,0.14)");
  ctx.fillStyle = "#94A3B8";
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText("BOWLING LEADER", 72, 558);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 17px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, `${m.topBowler.name} · ${m.topBowler.line}`, 390), 72, 588);

  ctx.fillStyle = "#94A3B8";
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText(m.highlight.label, 490, 558);
  ctx.fillStyle = "#FCA5A5";
  ctx.font = `700 16px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, m.highlight.value, 390), 490, 588);

  ctx.textAlign = "right";
  ctx.fillStyle = "#34D399";
  ctx.font = `800 15px ${MONO_FONT}`;
  ctx.fillText("krikbuzz-live.workers.dev →", W - 72, 584);
  ctx.fillStyle = "#64748B";
  ctx.font = `600 12px ${SANS_FONT}`;
  ctx.fillText(`${m.venue} · Seq #${m.seq}`, W - 72, 610);
  ctx.textAlign = "left";
}

// ============================================================================
// TEMPLATE 03 · TOPPS NOW CHROME HOLO
// ============================================================================

function drawChromeHolo(ctx: CanvasRenderingContext2D, m: CardRenderModel, isLight: boolean) {
  const outer = ctx.createLinearGradient(0, 0, W, H);
  outer.addColorStop(0, "#E2E8F0");
  outer.addColorStop(0.25, "#38BDF8");
  outer.addColorStop(0.5, "#F472B6");
  outer.addColorStop(0.75, "#FACC15");
  outer.addColorStop(1, "#34D399");
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, W, H);

  fillRR(ctx, 18, 18, W - 36, H - 36, 26, isLight ? "#F8FAFC" : "#0A0E17", "rgba(255,255,255,0.65)", 3);

  ctx.save();
  rrPath(ctx, 18, 18, W - 36, H - 36, 26);
  ctx.clip();
  for (let i = -300; i < W + 400; i += 140) {
    const beam = ctx.createLinearGradient(i, 0, i + 120, H);
    beam.addColorStop(0, "rgba(255,255,255,0)");
    beam.addColorStop(0.5, isLight ? "rgba(56,189,248,0.11)" : "rgba(255,255,255,0.055)");
    beam.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 75, 0);
    ctx.lineTo(i - 180, H);
    ctx.lineTo(i - 255, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const ink = isLight ? "#0F172A" : "#FFFFFF";
  const sub = isLight ? "#475569" : "#94A3B8";

  fillRR(ctx, 48, 44, 240, 42, 10, "#111827", "#FACC15", 2);
  drawKMark(ctx, 56, 51, 28, "#FACC15", "#111827");
  ctx.fillStyle = "#FACC15";
  ctx.font = `900 14.5px ${DISPLAY_FONT}`;
  ctx.fillText("KRIKBUZZ NOW · CHROME", 94, 70);

  fillRR(ctx, W - 266, 44, 218, 42, 10, isLight ? "#0F172A" : "rgba(250,204,21,0.12)", "#FACC15", 1.5);
  ctx.fillStyle = "#FACC15";
  ctx.font = `800 13px ${MONO_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(`1/1 PARALLEL · #${m.seq}`, W - 157, 70);
  ctx.textAlign = "left";

  ctx.fillStyle = ink;
  ctx.font = `italic 900 40px ${DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, `${m.teamAName.toUpperCase()} vs ${m.teamBName.toUpperCase()}`, 1080), 48, 146);
  ctx.fillStyle = sub;
  ctx.font = `700 14.5px ${MONO_FONT}`;
  ctx.fillText(fitText(ctx, `${m.series} · ${m.venue.toUpperCase()}`, 1080), 48, 174);

  fillRR(ctx, 48, 204, 650, 326, 22, isLight ? "#FFFFFF" : "rgba(255,255,255,0.04)", "#FACC15", 2.5);
  ctx.fillStyle = "#D97706";
  ctx.font = `800 14px ${MONO_FONT}`;
  ctx.fillText(`MOMENT CARD · ${m.battingName.toUpperCase()}`, 78, 244);

  ctx.fillStyle = ink;
  ctx.font = `900 130px ${DISPLAY_FONT}`;
  ctx.fillText(m.battingScore, 76, 376, 330);

  fillRR(ctx, 430, 266, 236, 52, 14, hexAlpha(m.battingPal.primary, 0.2), m.battingPal.primary, 2);
  ctx.fillStyle = ink;
  ctx.font = `800 25px ${MONO_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(`${m.battingOvers} OV`, 548, 300);
  ctx.textAlign = "left";

  ctx.fillStyle = isLight ? "#047857" : "#34D399";
  ctx.font = `800 21px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, m.chaseText, 588), 78, 430);

  drawBallChips(ctx, 78, 486, m.lastBalls, 19, 10, !isLight);

  fillRR(ctx, 722, 204, 430, 152, 20, isLight ? "#FFFBEB" : "rgba(250,204,21,0.08)", "rgba(250,204,21,0.45)", 1.5);
  ctx.fillStyle = "#D97706";
  ctx.font = `800 12px ${MONO_FONT}`;
  ctx.fillText("CERTIFIED MVP STAT LINE", 748, 238);
  ctx.fillStyle = ink;
  ctx.font = `900 28px ${DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, m.topBatter.name.toUpperCase(), 378), 748, 276);
  ctx.fillStyle = sub;
  ctx.font = `700 15px ${MONO_FONT}`;
  ctx.fillText(fitText(ctx, m.topBatter.line, 378), 748, 308);
  ctx.fillStyle = isLight ? "#059669" : "#10B981";
  ctx.font = `700 13px ${MONO_FONT}`;
  ctx.fillText(
    fitText(
      ctx,
      m.fanRank ? `PREDICTOR: ${m.fanRank.name} (${m.fanRank.sub})` : `CRR: ${m.crr} RPO · WIN ${m.battingShort} ${m.battingShort === m.teamAShort ? m.winProbA : m.winProbB}%`,
      378
    ),
    748,
    338
  );

  fillRR(ctx, 722, 376, 430, 154, 20, isLight ? "#FFFFFF" : "rgba(255,255,255,0.04)", "rgba(148,163,184,0.3)", 1.5);
  ctx.fillStyle = sub;
  ctx.font = `800 12px ${MONO_FONT}`;
  ctx.fillText("OPPOSITION & BOWLING UNIT", 748, 410);
  ctx.fillStyle = ink;
  ctx.font = `800 21px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, `${m.teamAShort}: ${m.teamAInnText}`, 378), 748, 446);
  ctx.fillStyle = isLight ? "#0284C7" : "#38BDF8";
  ctx.font = `700 15px ${MONO_FONT}`;
  ctx.fillText(fitText(ctx, `${m.topBowler.name} · ${m.topBowler.line}`, 378), 748, 482);
  ctx.fillStyle = sub;
  ctx.font = `600 13px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, m.highlight.value, 378), 748, 510);

  fillRR(ctx, 48, 556, W - 96, 72, 16, isLight ? "#0F172A" : "rgba(255,255,255,0.06)");
  drawBarcode(ctx, 70, 572, 180, 40, "#FACC15");
  ctx.fillStyle = "#F8FAFC";
  ctx.font = `700 14px ${MONO_FONT}`;
  ctx.fillText(`AUTHENTICATED LIVE BALL FEED · CYCLE #${m.cycle}`, 276, 597);
  ctx.textAlign = "right";
  ctx.fillStyle = "#34D399";
  ctx.fillText("krikbuzz-live.prasunnandi.workers.dev", W - 74, 597);
  ctx.textAlign = "left";
}

// ============================================================================
// TEMPLATE 05 · STAR SPORTS GOLD ARENA
// ============================================================================

function drawGoldArena(ctx: CanvasRenderingContext2D, m: CardRenderModel, isLight: boolean) {
  const bg = ctx.createLinearGradient(0, 0, W, H);
  if (isLight) {
    bg.addColorStop(0, "#EEF2FF");
    bg.addColorStop(0.5, "#FFFFFF");
    bg.addColorStop(1, "#FEF3C7");
  } else {
    bg.addColorStop(0, "#090D24");
    bg.addColorStop(0.5, "#15193B");
    bg.addColorStop(1, "#090B1A");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  for (const bx of [180, W - 180]) {
    const beam = ctx.createRadialGradient(bx, -40, 20, bx, 260, 520);
    beam.addColorStop(0, isLight ? "rgba(245,158,11,0.18)" : "rgba(250,204,21,0.16)");
    beam.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, W, H);
  }

  // Championship top ribbon
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(240, 0);
  ctx.lineTo(W - 240, 0);
  ctx.lineTo(W - 280, 62);
  ctx.lineTo(280, 62);
  ctx.closePath();
  const gold = ctx.createLinearGradient(280, 0, W - 280, 62);
  gold.addColorStop(0, "#D97706");
  gold.addColorStop(0.5, "#FDE047");
  gold.addColorStop(1, "#D97706");
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.fillStyle = "#1E1B4B";
  ctx.font = `900 17px ${DISPLAY_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(fitText(ctx, `★ ${m.series} · ${m.statusLabel} ★`, 560), W / 2, 38);
  ctx.restore();

  const ink = isLight ? "#0F172A" : "#FFFFFF";
  const cardBg = isLight ? "rgba(255,255,255,0.92)" : "rgba(11, 16, 40, 0.88)";

  drawTeamCrest(ctx, 132, 146, 46, m.teamAShort, m.palA);
  ctx.fillStyle = ink;
  ctx.font = `italic 900 32px ${DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, m.teamAName.toUpperCase(), 350), 198, 144);
  ctx.fillStyle = isLight ? "#475569" : "#CBD5E1";
  ctx.font = `700 16px ${MONO_FONT}`;
  ctx.fillText(m.teamAInnText, 198, 174);

  drawTeamCrest(ctx, W - 132, 146, 46, m.teamBShort, m.palB);
  ctx.textAlign = "right";
  ctx.fillStyle = ink;
  ctx.font = `italic 900 32px ${DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, m.teamBName.toUpperCase(), 350), W - 198, 144);
  ctx.fillStyle = isLight ? "#475569" : "#CBD5E1";
  ctx.font = `700 16px ${MONO_FONT}`;
  ctx.fillText(m.teamBInnText, W - 198, 174);
  ctx.textAlign = "left";

  fillRR(ctx, 60, 224, W - 120, 232, 26, cardBg, "#FACC15", 2.5);
  ctx.fillStyle = m.battingPal.primary;
  ctx.fillRect(60, 224, W - 120, 8);

  ctx.fillStyle = isLight ? "#B45309" : "#FDE047";
  ctx.font = `800 14px ${MONO_FONT}`;
  ctx.fillText(`${m.battingName.toUpperCase()} BATTING · CRR ${m.crr}`, 96, 272);

  ctx.fillStyle = ink;
  ctx.font = `italic 900 120px ${DISPLAY_FONT}`;
  ctx.fillText(m.battingScore, 92, 396, 360);
  const mw = Math.min(360, ctx.measureText(m.battingScore).width);
  ctx.fillStyle = isLight ? "#475569" : "#94A3B8";
  ctx.font = `800 34px ${DISPLAY_FONT}`;
  ctx.fillText(`${m.battingOvers} OV`, 112 + mw, 392);

  fillRR(ctx, 640, 262, 464, 72, 16, isLight ? "#FEF3C7" : "rgba(250,204,21,0.14)", "#FACC15", 1.5);
  ctx.fillStyle = isLight ? "#92400E" : "#FEF08A";
  ctx.font = `800 20px ${SANS_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(fitText(ctx, m.chaseText, 428), 872, 305);
  ctx.textAlign = "left";

  ctx.fillStyle = isLight ? "#475569" : "#94A3B8";
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText("THIS OVER LIGHT ORBS", 644, 366);
  drawBallChips(ctx, 644, 408, m.lastBalls, 19, 12, !isLight);

  const panels = [
    { k: "STRIKER SPOTLIGHT", v: m.topBatter.name, sub: m.topBatter.line, acc: "#10B981" },
    { k: "BOWLING SPEARHEAD", v: m.topBowler.name, sub: m.topBowler.line, acc: "#0284C7" },
    { k: m.highlight.label, v: m.highlight.value, sub: m.venue, acc: "#F43F5E" },
  ];
  panels.forEach((p, i) => {
    const px = 60 + i * 366;
    fillRR(ctx, px, 480, 348, 120, 18, cardBg, "rgba(250,204,21,0.38)", 1.5);
    ctx.fillStyle = p.acc;
    ctx.font = `800 11px ${MONO_FONT}`;
    ctx.fillText(p.k, px + 20, 510);
    ctx.fillStyle = ink;
    ctx.font = `800 19px ${SANS_FONT}`;
    ctx.fillText(fitText(ctx, p.v, 308), px + 20, 544);
    ctx.fillStyle = isLight ? "#475569" : "#94A3B8";
    ctx.font = `600 13px ${MONO_FONT}`;
    ctx.fillText(fitText(ctx, p.sub, 308), px + 20, 574);
  });

  ctx.fillStyle = isLight ? "#475569" : "#94A3B8";
  ctx.font = `700 13px ${MONO_FONT}`;
  ctx.fillText(`KRIKBUZZ LIVE · SEQ #${m.seq}`, 60, 642);
  ctx.textAlign = "right";
  ctx.fillStyle = isLight ? "#059669" : "#10B981";
  ctx.fillText("krikbuzz-live.prasunnandi.workers.dev", W - 60, 642);
  ctx.textAlign = "left";
}

// ============================================================================
// TEMPLATE 07 · HAWK-EYE × F1 TELEMETRY HUD
// ============================================================================

function drawHawkeyeHud(ctx: CanvasRenderingContext2D, m: CardRenderModel, isLight: boolean) {
  ctx.fillStyle = isLight ? "#ECF2F8" : "#050A12";
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = isLight ? "rgba(14,165,233,0.10)" : "rgba(56,189,248,0.07)";
  ctx.lineWidth = 1;
  for (let gx = 0; gx < W; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy < H; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }
  ctx.restore();

  const ink = isLight ? "#0F172A" : "#E2E8F0";
  const mute = isLight ? "#475569" : "#94A3B8";
  const cyan = isLight ? "#0284C7" : "#38BDF8";
  const em = isLight ? "#059669" : "#10B981";
  const box = isLight ? "rgba(255,255,255,0.9)" : "rgba(8,15,29,0.88)";

  ctx.strokeStyle = em;
  ctx.lineWidth = 3;
  for (const [bx, by, sx, sy] of [
    [24, 24, 1, 1],
    [W - 24, 24, -1, 1],
    [24, H - 24, 1, -1],
    [W - 24, H - 24, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(bx, by + sy * 28);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + sx * 28, by);
    ctx.stroke();
  }

  drawKMark(ctx, 48, 42, 36, em, "#04130D");
  ctx.fillStyle = ink;
  ctx.font = `800 18px ${MONO_FONT}`;
  ctx.fillText(`HAWK-EYE LIVE TELEMETRY // ${m.teamAShort} vs ${m.teamBShort}`, 98, 66);
  ctx.textAlign = "right";
  ctx.fillStyle = m.isFinal ? "#D97706" : "#EF4444";
  ctx.fillText(`[● STREAM SEQ #${m.seq}]`, W - 48, 66);
  ctx.textAlign = "left";

  fillRR(ctx, 48, 102, 540, 326, 16, box, hexAlpha(cyan, 0.35), 1.5);
  ctx.fillStyle = cyan;
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText(`ACTIVE BATTING UNIT // ${m.battingName.toUpperCase()}`, 76, 138);
  ctx.fillStyle = ink;
  ctx.font = `800 112px ${MONO_FONT}`;
  ctx.fillText(m.battingScore, 72, 256, 480);

  ctx.fillStyle = em;
  ctx.font = `700 21px ${MONO_FONT}`;
  ctx.fillText(`OV ${m.battingOvers}   CRR ${m.crr}${m.rrr ? `   RRR ${m.rrr}` : ""}`, 76, 304);
  ctx.fillStyle = ink;
  ctx.font = `600 18px ${SANS_FONT}`;
  ctx.fillText(fitText(ctx, m.chaseText, 484), 76, 342);
  drawBallChips(ctx, 76, 390, m.lastBalls, 17, 10, !isLight);

  fillRR(ctx, 612, 102, 540, 326, 16, box, hexAlpha(em, 0.35), 1.5);
  ctx.fillStyle = em;
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText("OVER-BY-OVER RUN VECTOR (RUNS / OVER)", 640, 138);

  const bars = m.overRuns.slice(0, 10);
  const chartX = 644;
  const chartY = 340;
  const chartW = 476;
  const chartH = 165;
  ctx.strokeStyle = hexAlpha(mute, 0.3);
  ctx.beginPath();
  ctx.moveTo(chartX, chartY);
  ctx.lineTo(chartX + chartW, chartY);
  ctx.stroke();

  const maxRuns = Math.max(18, ...bars);
  const slotW = chartW / Math.max(bars.length, 6);
  bars.forEach((r, idx) => {
    const bw = Math.min(34, slotW * 0.62);
    const bx = chartX + idx * slotW + (slotW - bw) / 2;
    const bh = Math.max(10, (r / maxRuns) * chartH);
    const barGrad = ctx.createLinearGradient(bx, chartY - bh, bx, chartY);
    barGrad.addColorStop(0, idx === bars.length - 1 ? "#F59E0B" : em);
    barGrad.addColorStop(1, hexAlpha(cyan, 0.4));
    fillRR(ctx, bx, chartY - bh, bw, bh, 6, barGrad);
    ctx.fillStyle = ink;
    ctx.font = `700 12px ${MONO_FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(`${r}`, bx + bw / 2, chartY - bh - 8);
    ctx.fillStyle = mute;
    ctx.fillText(`Ov${idx + 1}`, bx + bw / 2, chartY + 20);
  });
  ctx.textAlign = "left";
  ctx.fillStyle = mute;
  ctx.font = `700 13px ${MONO_FONT}`;
  ctx.fillText(`WIN PROB VECTOR: ${m.teamAShort} ${m.winProbA}%  |  ${m.teamBShort} ${m.winProbB}%`, 640, 404);

  const cells = [
    { l: "STRIKER VELOCITY", v: m.topBatter.name, d: m.topBatter.line, c: em },
    { l: "SPEARHEAD TELEMETRY", v: m.topBowler.name, d: m.topBowler.line, c: cyan },
    { l: m.highlight.label, v: m.highlight.value, d: m.venue, c: "#F43F5E" },
  ];
  cells.forEach((c, idx) => {
    const cx = 48 + idx * 372;
    fillRR(ctx, cx, 452, 356, 134, 14, box, hexAlpha(c.c, 0.35), 1.5);
    ctx.fillStyle = c.c;
    ctx.font = `800 11px ${MONO_FONT}`;
    ctx.fillText(c.l, cx + 20, 484);
    ctx.fillStyle = ink;
    ctx.font = `800 19px ${SANS_FONT}`;
    ctx.fillText(fitText(ctx, c.v, 316), cx + 20, 518);
    ctx.fillStyle = mute;
    ctx.font = `600 12.5px ${MONO_FONT}`;
    ctx.fillText(fitText(ctx, c.d, 316), cx + 20, 554);
  });

  ctx.fillStyle = mute;
  ctx.font = `700 12px ${MONO_FONT}`;
  ctx.fillText(`${m.venue.toUpperCase()} · ZERO-GAP LEDGER`, 48, 626);
  ctx.textAlign = "right";
  ctx.fillStyle = em;
  ctx.fillText("krikbuzz-live.prasunnandi.workers.dev", W - 48, 626);
  ctx.textAlign = "left";
}

// ============================================================================
// TEMPLATE 11 · THE HUNDRED × FAN HYPE (PULSE CLASH)
// ============================================================================

function drawPulseClash(ctx: CanvasRenderingContext2D, m: CardRenderModel, isLight: boolean) {
  ctx.fillStyle = isLight ? "#FFFDF7" : "#0D0916";
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.fillStyle = isLight ? hexAlpha("#EC4899", 0.08) : hexAlpha("#EC4899", 0.14);
  ctx.beginPath();
  ctx.moveTo(860, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, 290);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = isLight ? hexAlpha("#10B981", 0.08) : hexAlpha("#10B981", 0.15);
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, 460);
  ctx.lineTo(320, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const ink = isLight ? "#111827" : "#FFFFFF";
  const mute = isLight ? "#4B5563" : "#A1A1AA";
  const card = isLight ? "#FFFFFF" : "#171226";
  const rim = isLight ? "#E5E7EB" : "rgba(255,255,255,0.12)";

  fillRR(ctx, 44, 34, 410, 46, 8, "#EC4899");
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `900 15px ${MONO_FONT}`;
  ctx.fillText(`★ ${m.teamAShort} vs ${m.teamBShort} · KRIKBUZZ PULSE`, 64, 62);

  fillRR(ctx, W - 260, 34, 216, 46, 8, "#10B981");
  ctx.fillStyle = "#04130D";
  ctx.font = `900 14px ${MONO_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(`● LIVE SEQ #${m.seq}`, W - 152, 62);
  ctx.textAlign = "left";

  fillRR(ctx, 44, 102, 540, 272, 18, card, rim, 2);
  ctx.fillStyle = "#EC4899";
  ctx.font = `900 14px ${MONO_FONT}`;
  ctx.fillText(`${m.battingName.toUpperCase()} SCOREBOARD`, 72, 138);
  ctx.fillStyle = ink;
  ctx.font = `900 120px ${DISPLAY_FONT}`;
  ctx.fillText(m.battingScore, 68, 256, 480);
  fillRR(ctx, 72, 286, 484, 58, 12, isLight ? "#0F172A" : "#FACC15");
  ctx.fillStyle = isLight ? "#FFFFFF" : "#111827";
  ctx.font = `900 17.5px ${MONO_FONT}`;
  ctx.fillText(fitText(ctx, `${m.battingOvers} OV  ·  ${m.chaseText.toUpperCase()}`, 448), 90, 321);

  const ballsMatch = m.chaseText.match(/(\d+)\s*ball/i);
  const runsMatch = m.chaseText.match(/(\d+)\s*run/i);
  const tow1 = runsMatch ? runsMatch[1] : m.crr;
  const tow1Label = runsMatch ? "RUNS NEEDED" : "CURRENT RR";
  const tow2 = ballsMatch ? ballsMatch[1] : m.battingOvers;
  const tow2Label = ballsMatch ? "BALLS LEFT" : "OVERS BOWLED";

  fillRR(ctx, 608, 102, 266, 174, 18, "#EC4899");
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 13px ${MONO_FONT}`;
  ctx.fillText(tow1Label, 634, 138);
  ctx.font = `900 84px ${DISPLAY_FONT}`;
  ctx.fillText(tow1, 634, 240, 214);

  fillRR(ctx, 894, 102, 262, 174, 18, "#F97316");
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `800 13px ${MONO_FONT}`;
  ctx.fillText(tow2Label, 920, 138);
  ctx.font = `900 84px ${DISPLAY_FONT}`;
  ctx.fillText(tow2, 920, 240, 210);

  fillRR(ctx, 608, 294, 548, 80, 18, card, rim, 1.5);
  ctx.fillStyle = mute;
  ctx.font = `800 11.5px ${MONO_FONT}`;
  ctx.fillText(
    `RUNS DNA · 6s (${m.shots.sixRuns})  4s (${m.shots.fourRuns})  1s/2s (${m.shots.runningRuns})`,
    634,
    322
  );
  const totS = Math.max(1, m.shots.sixRuns + m.shots.fourRuns + m.shots.runningRuns);
  const bx = 634;
  const bw = 496;
  const w6 = (m.shots.sixRuns / totS) * bw;
  const w4 = (m.shots.fourRuns / totS) * bw;
  const w1 = bw - w6 - w4;
  fillRR(ctx, bx, 338, Math.max(8, w6 - 4), 16, 6, "#F59E0B");
  fillRR(ctx, bx + w6, 338, Math.max(8, w4 - 4), 16, 6, "#10B981");
  fillRR(ctx, bx + w6 + w4, 338, Math.max(8, w1), 16, 6, "#38BDF8");

  fillRR(ctx, 44, 398, 540, 238, 20, card, rim, 1.5);
  ctx.fillStyle = isLight ? "#059669" : "#10B981";
  ctx.font = `800 12px ${MONO_FONT}`;
  ctx.fillText("LIVE MATCH IMPACT COUNTERS", 72, 434);

  const pulseTiles = [
    { count: m.shots.sixesCount, label: "SIXES" },
    { count: m.shots.foursCount, label: "FOURS" },
    { count: m.shots.dotsCount, label: "DOTS" },
    { count: m.chatCount, label: "FAN CHAT" },
  ];
  pulseTiles.forEach((h, idx) => {
    const rx = 72 + idx * 122;
    fillRR(ctx, rx, 456, 110, 92, 14, isLight ? "#F3F4F6" : "rgba(255,255,255,0.06)", rim);
    ctx.fillStyle = ink;
    ctx.font = `900 28px ${SANS_FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(`${h.count}`, rx + 55, 502);
    ctx.fillStyle = mute;
    ctx.font = `700 11.5px ${MONO_FONT}`;
    ctx.fillText(h.label, rx + 55, 532);
  });
  ctx.textAlign = "left";
  drawBallChips(ctx, 72, 594, m.lastBalls, 17, 11, !isLight);

  fillRR(ctx, 608, 398, 548, 238, 20, card, rim, 1.5);
  ctx.fillStyle = "#EC4899";
  ctx.font = `800 12px ${MONO_FONT}`;
  ctx.fillText(`LIVE FAN PULSE · ${m.liveQuote.author.toUpperCase()}`, 634, 434);
  ctx.fillStyle = ink;
  ctx.font = `italic 400 26px ${SERIF_FONT}`;
  const qWords = m.liveQuote.text.split(" ");
  let ql1 = "";
  let ql2 = "";
  for (const w of qWords) {
    if (ctx.measureText(`${ql1} ${w}`.trim()).width < 494 && ql2 === "") {
      ql1 = `${ql1} ${w}`.trim();
    } else {
      ql2 = `${ql2} ${w}`.trim();
    }
  }
  ctx.fillText(ql1, 634, 478);
  if (ql2) ctx.fillText(fitText(ctx, ql2, 494), 634, 512);

  ctx.fillStyle = mute;
  ctx.font = `700 14.5px ${MONO_FONT}`;
  ctx.fillText(fitText(ctx, `★ ${m.topBatter.name}: ${m.topBatter.line}`, 494), 634, 558);
  ctx.fillStyle = isLight ? "#059669" : "#10B981";
  ctx.font = `800 13px ${MONO_FONT}`;
  ctx.fillText("JOIN LIVE CHAT · krikbuzz-live.prasunnandi.workers.dev", 634, 602);
}

// ============================================================================
// PUBLIC RENDER & SHARE API
// ============================================================================

export async function renderMatchShareImageBlob(
  scorecard: MatchScorecard,
  match: MatchInfo | null,
  userRank?: LeaderboardEntry | null,
  variant: ShareCardVariant = "dark",
  template: ShareCardTemplate = "stadium-pass",
  extras?: ShareCardExtras
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const isLight = variant === "light";
    const model = buildCardModel(scorecard, match, userRank, extras);

    switch (template) {
      case "diagonal-clash":
        drawDiagonalClash(ctx, model, isLight);
        break;
      case "chrome-holo":
        drawChromeHolo(ctx, model, isLight);
        break;
      case "gold-arena":
        drawGoldArena(ctx, model, isLight);
        break;
      case "hawkeye-hud":
        drawHawkeyeHud(ctx, model, isLight);
        break;
      case "pulse-clash":
        drawPulseClash(ctx, model, isLight);
        break;
      case "stadium-pass":
      default:
        drawStadiumPass(ctx, model, isLight);
        break;
    }

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    });
  } catch {
    return null;
  }
}

export async function copyTextWithFallback(text: string): Promise<void> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
}

export async function shareMatchCard(
  scorecard: MatchScorecard,
  match: MatchInfo | null,
  shareUrl: string,
  userRank?: LeaderboardEntry | null,
  variant: ShareCardVariant = "dark",
  template: ShareCardTemplate = "stadium-pass",
  extras?: ShareCardExtras
): Promise<ShareCardResult> {
  const summaryText = buildMatchShareText(scorecard, match, shareUrl, userRank);
  const title = `${scorecard.teamA} vs ${scorecard.teamB} · Krikbuzz Live`;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const imageBlob = await renderMatchShareImageBlob(
        scorecard,
        match,
        userRank,
        variant,
        template,
        extras
      );
      if (imageBlob && typeof File !== "undefined") {
        const file = new File([imageBlob], `krikbuzz-${scorecard.matchId}-${template}.png`, {
          type: "image/png",
        });
        if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
          await navigator.share({ title, text: summaryText, url: shareUrl, files: [file] });
          return { method: "native-file", summaryText };
        }
      }
      await navigator.share({ title, text: summaryText, url: shareUrl });
      return { method: "native", summaryText };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
    }
  }

  await copyTextWithFallback(summaryText);
  return { method: "clipboard", summaryText };
}
