import { computeWinProbability, formatBallBadge } from "../../shared/cricket.ts";
import type { LeaderboardEntry, MatchInfo, MatchScorecard } from "../../shared/types.ts";

export type ShareCardVariant = "dark" | "light";

export interface ShareCardResult {
  method: "native-file" | "native" | "clipboard";
  summaryText: string;
}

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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawKShieldEmblem(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 36;
  ctx.scale(s, s);

  const grad = ctx.createLinearGradient(0, 0, 36, 36);
  grad.addColorStop(0, "#10B981");
  grad.addColorStop(1, "#059669");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(18, 2);
  ctx.lineTo(32, 8);
  ctx.lineTo(32, 19);
  ctx.quadraticCurveTo(32, 29, 18, 34);
  ctx.quadraticCurveTo(4, 29, 4, 19);
  ctx.lineTo(4, 8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#04120E";
  ctx.font = "900 20px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("K", 18, 19);
  ctx.restore();
}

function drawTeamCrest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  shortCode: string,
  palette: { primary: string; secondary: string }
) {
  ctx.save();
  const g = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  g.addColorStop(0, palette.primary);
  g.addColorStop(1, palette.secondary);

  ctx.shadowColor = palette.primary;
  ctx.shadowBlur = 22;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Inner metallic ring
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `900 ${Math.round(radius * 0.64)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(shortCode.slice(0, 4).toUpperCase(), cx, cy + 1);
  ctx.restore();
}

export async function renderMatchShareImageBlob(
  scorecard: MatchScorecard,
  match: MatchInfo | null,
  userRank?: LeaderboardEntry | null,
  variant: ShareCardVariant = "dark"
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  try {
    const W = 1200;
    const H = 675;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const isLight = variant === "light";
    const palA = getTeamPalette(scorecard.teamAShort, 0);
    const palB = getTeamPalette(scorecard.teamBShort, 1);

    // 1. Rich Broadcast Canvas Background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    if (isLight) {
      bg.addColorStop(0, "#F8FAFC");
      bg.addColorStop(0.5, "#F1F5F9");
      bg.addColorStop(1, "#E2E8F0");
    } else {
      bg.addColorStop(0, "#050914");
      bg.addColorStop(0.55, "#0B1426");
      bg.addColorStop(1, "#091A2E");
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Team-tinted stadium spotlights
    const spotA = ctx.createRadialGradient(200, 120, 10, 200, 120, 420);
    spotA.addColorStop(0, isLight ? `${palA.primary}22` : `${palA.primary}38`);
    spotA.addColorStop(1, "transparent");
    ctx.fillStyle = spotA;
    ctx.fillRect(0, 0, W, H);

    const spotB = ctx.createRadialGradient(1020, 140, 10, 1020, 140, 420);
    spotB.addColorStop(0, isLight ? `${palB.primary}22` : `${palB.primary}33`);
    spotB.addColorStop(1, "transparent");
    ctx.fillStyle = spotB;
    ctx.fillRect(0, 0, W, H);

    // Subtle stadium diagonal pitch grid lines
    ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.035)" : "rgba(255, 255, 255, 0.035)";
    ctx.lineWidth = 1;
    for (let x = -H; x < W + H; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + H * 0.6, H);
      ctx.stroke();
    }

    // Main outer card frame
    ctx.fillStyle = isLight ? "rgba(255, 255, 255, 0.88)" : "rgba(12, 20, 38, 0.82)";
    drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 28);
    ctx.fill();
    ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.1)" : "rgba(148, 163, 184, 0.18)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glowing top accent hairline gradient across card top
    ctx.save();
    drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 28);
    ctx.clip();
    const topBar = ctx.createLinearGradient(28, 28, W - 28, 28);
    topBar.addColorStop(0, palA.primary);
    topBar.addColorStop(0.5, "#10B981");
    topBar.addColorStop(1, palB.primary);
    ctx.fillStyle = topBar;
    ctx.fillRect(28, 28, W - 56, 6);
    ctx.restore();

    // 2. Top Header Strip (Brand Shield + Live Pill)
    drawKShieldEmblem(ctx, 64, 58, 38);

    ctx.fillStyle = isLight ? "#0F172A" : "#F8FAFC";
    ctx.font = "900 22px Inter, system-ui, sans-serif";
    ctx.fillText("Krikbuzz", 114, 83);
    ctx.fillStyle = "#10B981";
    ctx.fillText("LIVE", 216, 83);

    ctx.fillStyle = isLight ? "#64748B" : "#94A3B8";
    ctx.font = "600 14px Inter, system-ui, sans-serif";
    ctx.fillText(
      `${match?.series ?? "Champions Series"} · Cycle #${scorecard.matchCycle} · Seq #${scorecard.latestSeq}`,
      286,
      82
    );

    // Top-right LIVE/FINAL pill
    const pillW = scorecard.isMatchCompleted ? 148 : 132;
    const pillX = W - 64 - pillW;
    ctx.fillStyle = scorecard.isMatchCompleted
      ? isLight
        ? "rgba(245, 158, 11, 0.16)"
        : "rgba(245, 158, 11, 0.18)"
      : isLight
        ? "rgba(239, 68, 68, 0.12)"
        : "rgba(239, 68, 68, 0.18)";
    drawRoundedRect(ctx, pillX, 58, pillW, 34, 17);
    ctx.fill();
    ctx.strokeStyle = scorecard.isMatchCompleted
      ? "rgba(245, 158, 11, 0.45)"
      : "rgba(244, 63, 94, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = scorecard.isMatchCompleted ? "#F59E0B" : "#F43F5E";
    ctx.beginPath();
    ctx.arc(pillX + 20, 75, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = scorecard.isMatchCompleted
      ? isLight
        ? "#B45309"
        : "#FBBF24"
      : isLight
        ? "#BE123C"
        : "#FB7185";
    ctx.font = "800 14px Inter, system-ui, sans-serif";
    ctx.fillText(scorecard.isMatchCompleted ? "FINAL" : "LIVE FEED", pillX + 34, 80);

    // 3. Team Crest Matchup Strip (Left Crest — VS — Right Crest)
    drawTeamCrest(ctx, 102, 156, 36, scorecard.teamAShort, palA);
    ctx.fillStyle = isLight ? "#0F172A" : "#F8FAFC";
    ctx.font = "800 28px Inter, system-ui, sans-serif";
    ctx.fillText(scorecard.teamA, 154, 152);
    ctx.fillStyle = isLight ? "#64748B" : "#94A3B8";
    ctx.font = "600 14px Inter, system-ui, sans-serif";
    const inn1 = scorecard.innings.find((i) => i.innings === 1);
    const inn2 = scorecard.innings.find((i) => i.innings === 2);
    const teamAInn = scorecard.innings.find((i) => i.battingTeam === scorecard.teamA);
    const teamBInn = scorecard.innings.find((i) => i.battingTeam === scorecard.teamB);
    ctx.fillText(
      teamAInn ? `${teamAInn.runs}/${teamAInn.wickets} (${teamAInn.overs} ov)` : "Yet to bat",
      154,
      176
    );

    // Center VS badge
    ctx.fillStyle = isLight ? "#E2E8F0" : "rgba(30, 41, 59, 0.9)";
    ctx.beginPath();
    ctx.arc(W / 2, 156, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isLight ? "rgba(15,23,42,0.12)" : "rgba(148,163,184,0.28)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = isLight ? "#334155" : "#CBD5E1";
    ctx.font = "900 14px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("VS", W / 2, 161);
    ctx.textAlign = "left";

    // Right Team Crest & aligned name
    drawTeamCrest(ctx, W - 102, 156, 36, scorecard.teamBShort, palB);
    ctx.textAlign = "right";
    ctx.fillStyle = isLight ? "#0F172A" : "#F8FAFC";
    ctx.font = "800 28px Inter, system-ui, sans-serif";
    ctx.fillText(scorecard.teamB, W - 154, 152);
    ctx.fillStyle = isLight ? "#64748B" : "#94A3B8";
    ctx.font = "600 14px Inter, system-ui, sans-serif";
    ctx.fillText(
      teamBInn ? `${teamBInn.runs}/${teamBInn.wickets} (${teamBInn.overs} ov)` : "Yet to bat",
      W - 154,
      176
    );
    ctx.textAlign = "left";

    // 4. Bento Hero Scoreboard Module
    const boxX = 64;
    const boxY = 212;
    const boxW = W - 128;
    const boxH = 204;

    const bentoBg = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
    if (isLight) {
      bentoBg.addColorStop(0, "#FFFFFF");
      bentoBg.addColorStop(1, "#F8FAFC");
    } else {
      bentoBg.addColorStop(0, "rgba(15, 25, 48, 0.92)");
      bentoBg.addColorStop(1, "rgba(19, 34, 62, 0.88)");
    }
    ctx.fillStyle = bentoBg;
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 22);
    ctx.fill();
    ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.1)" : "rgba(16, 185, 129, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const activeInn =
      scorecard.innings.find((i) => i.innings === scorecard.currentInnings) ?? inn1;

    // Left hero score
    ctx.fillStyle = "#10B981";
    ctx.font = "800 15px Inter, system-ui, sans-serif";
    const eyebrow =
      scorecard.currentInnings === 2 && scorecard.target !== null
        ? `${(activeInn?.battingTeam ?? scorecard.teamB).toUpperCase()} · CHASING ${scorecard.target}`
        : `${(activeInn?.battingTeam ?? scorecard.teamA).toUpperCase()} · INNINGS ${scorecard.currentInnings}`;
    ctx.fillText(eyebrow, boxX + 30, boxY + 40);

    const scoreText = `${activeInn?.runs ?? 0}/${activeInn?.wickets ?? 0}`;
    ctx.fillStyle = isLight ? "#0F172A" : "#FFFFFF";
    ctx.font = "900 72px Inter, system-ui, sans-serif";
    ctx.fillText(scoreText, boxX + 30, boxY + 116);
    const scoreW = ctx.measureText(scoreText).width;

    ctx.fillStyle = isLight ? "#475569" : "#94A3B8";
    ctx.font = "700 26px Inter, system-ui, sans-serif";
    ctx.fillText(`(${activeInn?.overs ?? "0.0"} ov)`, boxX + 46 + scoreW, boxY + 110);

    // Rate pills + equation bottom-left inside bento
    ctx.fillStyle = isLight ? "#047857" : "#34D399";
    ctx.font = "700 17px Inter, system-ui, sans-serif";
    const equation = scorecard.resultText
      ? `🏆 ${scorecard.resultText}`
      : scorecard.target !== null && scorecard.requiredRuns !== null
        ? `Need ${scorecard.requiredRuns} runs in ${scorecard.ballsRemaining ?? 0} balls · CRR ${activeInn?.runRate.toFixed(2) ?? "0.00"} · RRR ${scorecard.requiredRunRate?.toFixed(2) ?? "—"}`
        : `CRR ${activeInn?.runRate.toFixed(2) ?? "0.00"} · ${activeInn?.fours ?? 0} Fours · ${activeInn?.sixes ?? 0} Sixes`;
    ctx.fillText(equation, boxX + 30, boxY + 168);

    // Vertical subtle divider inside bento
    ctx.strokeStyle = isLight ? "rgba(15, 23, 42, 0.08)" : "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(boxX + 610, boxY + 26);
    ctx.lineTo(boxX + 610, boxY + boxH - 26);
    ctx.stroke();

    // Right side of bento: This Over Ball Chips + 1st Innings Ref
    const rightX = boxX + 642;
    ctx.fillStyle = isLight ? "#64748B" : "#94A3B8";
    ctx.font = "700 13px Inter, system-ui, sans-serif";
    ctx.fillText(`OVER ${scorecard.currentOver} BALL-BY-BALL`, rightX, boxY + 42);

    const overBalls = scorecard.currentOverBalls.slice(-7);
    if (overBalls.length === 0) {
      ctx.fillStyle = isLight ? "#475569" : "#CBD5E1";
      ctx.font = "600 16px Inter, system-ui, sans-serif";
      ctx.fillText("New over about to begin", rightX, boxY + 90);
    } else {
      overBalls.forEach((b, idx) => {
        const cx = rightX + 21 + idx * 54;
        const cy = boxY + 86;
        const r = 21;
        const isSix = b.label === "6";
        ctx.fillStyle = b.isWicket
          ? "#F43F5E"
          : isSix
            ? "#F59E0B"
            : b.isBoundary
              ? "#10B981"
              : isLight
                ? "#E2E8F0"
                : "#1E293B";
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = b.isWicket
          ? "#FFFFFF"
          : isSix || b.isBoundary
            ? "#050A14"
            : isLight
              ? "#0F172A"
              : "#E2E8F0";
        ctx.font = "800 15px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(b.label, cx, cy + 1);
      });
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
    }

    // Subline under Over Balls
    ctx.fillStyle = isLight ? "#334155" : "#CBD5E1";
    ctx.font = "600 15px Inter, system-ui, sans-serif";
    if (inn1 && inn2) {
      ctx.fillText(
        `1st Innings: ${inn1.battingTeam} ${inn1.runs}/${inn1.wickets} (${inn1.overs} ov)`,
        rightX,
        boxY + 168
      );
    } else {
      ctx.fillText(
        `Bowler: ${scorecard.activeBowler ?? "—"}`,
        rightX,
        boxY + 168
      );
    }

    // 5. Win Probability Split Bar
    const winProb = computeWinProbability(scorecard);
    const barX = 64;
    const barY = 434;
    const barW = W - 128;

    ctx.fillStyle = isLight ? "#334155" : "#CBD5E1";
    ctx.font = "800 13px Inter, system-ui, sans-serif";
    ctx.fillText(`${scorecard.teamAShort} ${winProb.teamAProb}%`, barX, barY + 12);

    ctx.textAlign = "center";
    ctx.fillStyle = isLight ? "#64748B" : "#94A3B8";
    ctx.font = "700 12px Inter, system-ui, sans-serif";
    ctx.fillText("WIN PROBABILITY · LIVE ENGINE", W / 2, barY + 12);

    ctx.textAlign = "right";
    ctx.fillStyle = isLight ? "#334155" : "#CBD5E1";
    ctx.font = "800 13px Inter, system-ui, sans-serif";
    ctx.fillText(`${scorecard.teamBShort} ${winProb.teamBProb}%`, barX + barW, barY + 12);
    ctx.textAlign = "left";

    const splitY = barY + 22;
    const splitW = (barW * winProb.teamAProb) / 100;
    ctx.fillStyle = isLight ? "#E2E8F0" : "#1E293B";
    drawRoundedRect(ctx, barX, splitY, barW, 10, 5);
    ctx.fill();

    ctx.save();
    drawRoundedRect(ctx, barX, splitY, barW, 10, 5);
    ctx.clip();
    ctx.fillStyle = palA.primary;
    ctx.fillRect(barX, splitY, splitW - 2, 10);
    ctx.fillStyle = palB.primary;
    ctx.fillRect(barX + splitW + 2, splitY, barW - splitW - 2, 10);
    ctx.restore();

    // 6. Three Bottom Stat Tiles
    const allBatters = scorecard.innings.flatMap((i) => i.batsmen);
    const topBat = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    const allBowlers = scorecard.innings.flatMap((i) => i.bowlers);
    const topBowl = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];

    const tiles = [
      {
        label: "TOP BATTER",
        value: topBat ? `${topBat.name}` : "Innings Starting",
        sub: topBat
          ? `${topBat.runs}${topBat.isOut ? "" : "*"} (${topBat.balls}b) · ${topBat.fours}×4 ${topBat.sixes}×6 · SR ${topBat.strikeRate}`
          : "Waiting for deliveries",
        accent: "#10B981",
      },
      {
        label: "TOP BOWLER",
        value: topBowl ? `${topBowl.name}` : scorecard.activeBowler ?? "—",
        sub: topBowl
          ? `${topBowl.wickets}/${topBowl.runs} (${topBowl.overs} ov) · Econ ${topBowl.economy}`
          : "Waiting for overs",
        accent: "#38BDF8",
      },
      {
        label: userRank ? "MY PREDICTOR RANK" : "LAST WICKET / BOUNDARIES",
        value: userRank
          ? `#${userRank.rank} · ${userRank.points} pts`
          : scorecard.lastWicket
            ? `${scorecard.lastWicket.batter} (${scorecard.lastWicket.overDisplay})`
            : `${(inn1?.fours ?? 0) + (inn2?.fours ?? 0)} Fours · ${(inn1?.sixes ?? 0) + (inn2?.sixes ?? 0)} Sixes`,
        sub: userRank
          ? `${userRank.exactHits} Exact · ${userRank.nearHits} Near Hits`
          : scorecard.lastWicket
            ? `${scorecard.lastWicket.dismissal} at ${scorecard.lastWicket.teamScore}/${scorecard.lastWicket.wicketNumber}`
            : `Zero-gap SHA-256 verified feed`,
        accent: "#F59E0B",
      },
    ];

    const tileGap = 18;
    const tileW = (barW - tileGap * 2) / 3;
    const tileY = 486;
    const tileH = 88;

    tiles.forEach((tile, i) => {
      const tx = barX + i * (tileW + tileGap);
      ctx.fillStyle = isLight ? "#FFFFFF" : "rgba(15, 23, 42, 0.72)";
      drawRoundedRect(ctx, tx, tileY, tileW, tileH, 16);
      ctx.fill();
      ctx.strokeStyle = isLight ? "rgba(15,23,42,0.08)" : "rgba(148,163,184,0.16)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = tile.accent;
      ctx.font = "800 11px Inter, system-ui, sans-serif";
      ctx.fillText(tile.label, tx + 18, tileY + 24);

      ctx.fillStyle = isLight ? "#0F172A" : "#F8FAFC";
      ctx.font = "800 19px Inter, system-ui, sans-serif";
      ctx.fillText(tile.value.slice(0, 26), tx + 18, tileY + 51);

      ctx.fillStyle = isLight ? "#475569" : "#94A3B8";
      ctx.font = "600 13px Inter, system-ui, sans-serif";
      ctx.fillText(tile.sub.slice(0, 42), tx + 18, tileY + 73);
    });

    // 7. Bottom Footer Bar
    ctx.fillStyle = isLight ? "#64748B" : "#94A3B8";
    ctx.font = "600 14px Inter, system-ui, sans-serif";
    ctx.fillText(match?.venue ?? "Wankhede Stadium, Mumbai", barX, 616);

    ctx.textAlign = "right";
    ctx.fillStyle = isLight ? "#059669" : "#34D399";
    ctx.font = "800 15px Inter, system-ui, sans-serif";
    ctx.fillText("krikbuzz-live.prasunnandi.workers.dev  →", barX + barW, 616);
    ctx.textAlign = "left";

    // Keep formatBallBadge imported intentionally if needed by future extensions
    void formatBallBadge;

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
  variant: ShareCardVariant = "dark"
): Promise<ShareCardResult> {
  const summaryText = buildMatchShareText(scorecard, match, shareUrl, userRank);
  const title = `${scorecard.teamA} vs ${scorecard.teamB} · Krikbuzz Live`;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const imageBlob = await renderMatchShareImageBlob(scorecard, match, userRank, variant);
      if (imageBlob && typeof File !== "undefined") {
        const file = new File([imageBlob], `krikbuzz-${scorecard.matchId}.png`, {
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
