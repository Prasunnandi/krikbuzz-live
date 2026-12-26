import type { LeaderboardEntry, MatchInfo, MatchScorecard } from "../../shared/types.ts";

export interface ShareCardResult {
  method: "native-file" | "native" | "clipboard";
  summaryText: string;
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
    lines.push(`• ${inn1.battingTeam}: ${inn1.runs}/${inn1.wickets} (${inn1.overs} ov, CRR ${inn1.runRate.toFixed(2)})`);
  }
  if (inn2) {
    lines.push(`• ${inn2.battingTeam}: ${inn2.runs}/${inn2.wickets} (${inn2.overs} ov, CRR ${inn2.runRate.toFixed(2)})`);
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
    lines.push(`🔥 Top Scorer: ${topBat.name} ${topBat.runs}*(${topBat.balls}b)`.replace("*", topBat.isOut ? "" : "*"));
  }

  if (activeInn && scorecard.activeBowler) {
    const bw = activeInn.bowlers.find((b) => b.name === scorecard.activeBowler);
    if (bw) {
      lines.push(`🎯 Bowling: ${bw.name} ${bw.wickets}-${bw.runs} (${bw.overs} ov)`);
    }
  }

  if (userRank) {
    lines.push(`🥇 My Predictor Rank: #${userRank.rank} (${userRank.points} pts · ${userRank.exactHits} exact)`);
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

export async function renderMatchShareImageBlob(
  scorecard: MatchScorecard,
  match: MatchInfo | null,
  userRank?: LeaderboardEntry | null
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 420;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Dark broadcast backdrop
    const grad = ctx.createLinearGradient(0, 0, 800, 420);
    grad.addColorStop(0, "#070b14");
    grad.addColorStop(1, "#0f1c33");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 800, 420);

    // Subtle emerald glow
    ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
    ctx.beginPath();
    ctx.arc(690, 80, 170, 0, Math.PI * 2);
    ctx.fill();

    // Inner card border
    ctx.strokeStyle = "rgba(16, 185, 129, 0.45)";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 24, 24, 752, 372, 22);
    ctx.stroke();

    // Top badge & fixture title
    ctx.fillStyle = "#10b981";
    ctx.font = "700 18px Inter, system-ui, sans-serif";
    ctx.fillText("KRIKBUZZ LIVE · REAL-TIME MATCH CARD", 52, 68);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 16px Inter, system-ui, sans-serif";
    ctx.fillText(
      `${match?.venue ?? "Stadium"} · Cycle #${scorecard.matchCycle} · #seq ${scorecard.latestSeq}`,
      52,
      98
    );

    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 30px Inter, system-ui, sans-serif";
    ctx.fillText(`${scorecard.teamA} vs ${scorecard.teamB}`, 52, 142);

    const inn1 = scorecard.innings.find((i) => i.innings === 1);
    const inn2 = scorecard.innings.find((i) => i.innings === 2);
    const activeInn =
      scorecard.innings.find((i) => i.innings === scorecard.currentInnings) ?? inn1;

    // Score pill
    ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
    drawRoundedRect(ctx, 52, 170, 696, 124, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.stroke();

    ctx.fillStyle = "#10b981";
    ctx.font = "700 16px Inter, system-ui, sans-serif";
    ctx.fillText((activeInn?.battingTeam ?? scorecard.teamA).toUpperCase(), 76, 206);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 44px Inter, system-ui, sans-serif";
    ctx.fillText(
      `${activeInn?.runs ?? 0}/${activeInn?.wickets ?? 0} (${activeInn?.overs ?? "0.0"} ov)`,
      76,
      258
    );

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 17px Inter, system-ui, sans-serif";
    const statusLine = scorecard.resultText
      ? scorecard.resultText
      : scorecard.target !== null && scorecard.requiredRuns !== null
        ? `Target ${scorecard.target} · Need ${scorecard.requiredRuns} in ${scorecard.ballsRemaining ?? 0}b`
        : inn1
          ? `CRR ${activeInn?.runRate.toFixed(2) ?? "0.00"}`
          : "Match starting";
    ctx.fillText(statusLine, 430, 212);

    if (inn1 && inn2) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 15px Inter, system-ui, sans-serif";
      ctx.fillText(
        `1st Inn: ${inn1.battingTeam} ${inn1.runs}/${inn1.wickets} (${inn1.overs} ov)`,
        430,
        248
      );
    }

    // Footer highlights
    const topBat = [...scorecard.innings.flatMap((i) => i.batsmen)].sort(
      (a, b) => b.runs - a.runs || a.balls - b.balls
    )[0];
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 16px Inter, system-ui, sans-serif";
    const batNote = topBat
      ? `Top Scorer: ${topBat.name} ${topBat.runs}(${topBat.balls})`
      : "Live ball-by-ball synced";
    const rankNote = userRank
      ? `My Rank #${userRank.rank} (${userRank.points} pts)`
      : "krikbuzz-live.prasunnandi.workers.dev";
    ctx.fillText(batNote, 52, 348);
    ctx.fillStyle = "#34d399";
    ctx.fillText(rankNote, 450, 348);

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    });
  } catch {
    return null;
  }
}

async function copyTextWithFallback(text: string): Promise<void> {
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
  userRank?: LeaderboardEntry | null
): Promise<ShareCardResult> {
  const summaryText = buildMatchShareText(scorecard, match, shareUrl, userRank);
  const title = `${scorecard.teamA} vs ${scorecard.teamB} · Krikbuzz Live`;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const imageBlob = await renderMatchShareImageBlob(scorecard, match, userRank);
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
      // Fall through cleanly to clipboard if share sheet is blocked in desktop/webview
    }
  }

  await copyTextWithFallback(summaryText);
  return { method: "clipboard", summaryText };
}
