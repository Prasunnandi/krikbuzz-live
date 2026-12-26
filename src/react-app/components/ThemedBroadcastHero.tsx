import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Sparkles, Trophy, Zap } from "lucide-react";
import { computeWinProbability, formatBallBadge } from "../../shared/cricket.ts";
import type {
  BallEvent,
  ChatReactionEmoji,
  InningsSummaryRecord,
  MatchInfo,
  MatchScorecard,
  MonteCarloForecast,
} from "../../shared/types.ts";
import type { FloatingReaction } from "../hooks/useMatchSocket.ts";
import { getTeamColor, type UiThemeId } from "../lib/themes.ts";
import { HawkEyePitchCanvas } from "./BroadcastThemeCanvas.tsx";

interface ThemedBroadcastHeroProps {
  themeId: Exclude<UiThemeId, "existing">;
  match: MatchInfo | null;
  scorecard: MatchScorecard;
  balls?: BallEvent[];
  inningsSummaries: InningsSummaryRecord[];
  offlineCachedAt: string | null;
  floatingReactions?: FloatingReaction[];
  onSendReaction?: (emoji: ChatReactionEmoji) => void;
  monteCarlo?: MonteCarloForecast | null;
  nightRed: boolean;
  onToggleNightRed: () => void;
}

const CROWD_REACTIONS: ChatReactionEmoji[] = ["🔥", "🏏", "👏", "😱"];

function computeFantasyPts(
  runs = 0,
  fours = 0,
  sixes = 0,
  wickets = 0,
  maidens = 0,
  isBowler = false
): number {
  if (isBowler) return wickets * 25 + maidens * 12 + 4;
  return runs + fours * 1 + sixes * 2 + (runs >= 30 ? 8 : 0) + (runs >= 50 ? 16 : 0);
}

/**
 * Renders themes 33, 30, 29, 26, 27, and 25 cleanly from real live match telemetry,
 * adapting between full desktop hardware/canvas layouts and mobile-first thumb screens.
 */
export function ThemedBroadcastHero({
  themeId,
  match,
  scorecard,
  balls = [],
  inningsSummaries,
  offlineCachedAt,
  floatingReactions = [],
  onSendReaction,
  monteCarlo,
  nightRed,
  onToggleNightRed,
}: ThemedBroadcastHeroProps) {
  const activeInn =
    scorecard.innings.find((i) => i.innings === scorecard.currentInnings) ?? scorecard.innings[0];
  const inn1 = scorecard.innings.find((i) => i.innings === 1);
  const inn2 = scorecard.innings.find((i) => i.innings === 2);
  const strikerStats = activeInn?.batsmen.find((b) => b.name === scorecard.activeStriker);
  const nonStrikerStats = activeInn?.batsmen.find((b) => b.name === scorecard.activeNonStriker);
  const bowlerStats = activeInn?.bowlers.find((b) => b.name === scorecard.activeBowler);

  const heuristicProb = computeWinProbability(scorecard);
  const winProb = monteCarlo
    ? {
        teamAProb: monteCarlo.winProbA,
        teamBProb: monteCarlo.winProbB,
        favoredTeam: monteCarlo.winProbA >= monteCarlo.winProbB ? scorecard.teamA : scorecard.teamB,
      }
    : heuristicProb;

  const latestBall = balls[balls.length - 1] ?? null;
  const runs = activeInn?.runs ?? 0;
  const wickets = activeInn?.wickets ?? 0;
  const overs = activeInn?.overs ?? "0.0";
  const crr = activeInn?.runRate ?? 0;
  const crrStr = crr.toFixed(2);
  const strikerPts = computeFantasyPts(
    strikerStats?.runs ?? 0,
    strikerStats?.fours ?? 0,
    strikerStats?.sixes ?? 0
  );
  const bowlerPts = computeFantasyPts(
    0,
    0,
    0,
    bowlerStats?.wickets ?? 0,
    bowlerStats?.maidens ?? 0,
    true
  );

  // Brief non-blocking AR celebration overlay for boundary/wicket on AR-enabled themes
  const [arBanner, setArBanner] = useState<{ label: string; isWicket: boolean } | null>(null);
  const [lastBurstSeq, setLastBurstSeq] = useState<number>(latestBall?.seq ?? 0);

  useEffect(() => {
    const seq = latestBall?.seq ?? 0;
    if (!latestBall || seq === lastBurstSeq) return;
    setLastBurstSeq(seq);
    if (latestBall.isWicket || latestBall.runsOffBat >= 4) {
      const label = latestBall.isWicket
        ? "OUT! WICKET!"
        : latestBall.runsOffBat === 6
          ? "MAXIMUM SIX!"
          : "CRACKING FOUR!";
      setArBanner({ label, isWicket: latestBall.isWicket });
      const timer = window.setTimeout(() => setArBanner(null), 1050);
      return () => window.clearTimeout(timer);
    }
  }, [latestBall, lastBurstSeq]);

  const showArOverlay =
    Boolean(arBanner) && (themeId === "33" || themeId === "30" || themeId === "25");

  const needText = scorecard.resultText
    ? scorecard.resultText
    : scorecard.target !== null
      ? `Target ${scorecard.target} · Need ${scorecard.requiredRuns ?? 0} off ${scorecard.ballsRemaining ?? 0}b`
      : `1st Innings · Cycle #${scorecard.matchCycle}`;

  const colorA = getTeamColor(scorecard.teamAShort, "#0A66C2");
  const colorB = getTeamColor(scorecard.teamBShort, "#EAB308");
  const winDash = 264 - (264 * winProb.teamAProb) / 100;
  const rrDash = 188 - 188 * Math.min(1, crr / 16);

  const watchCardDesktop = (
    <aside className="hidden lg:block">
      <div className="relative w-[272px] rounded-[52px] bg-gradient-to-br from-zinc-400 via-zinc-600 to-zinc-500 p-3.5 shadow-2xl">
        <button
          type="button"
          onClick={onToggleNightRed}
          aria-label="Action button: Toggle Night Red Mode"
          title="Action Button: Toggle Night Red Mode"
          className="absolute -left-[7px] top-28 h-14 w-[7px] cursor-pointer rounded-l bg-orange-500 transition hover:bg-orange-400"
        />
        <div className="flex min-h-[344px] flex-col justify-between rounded-[40px] border-2 border-zinc-900 bg-black p-4 text-white">
          <div className="flex items-center justify-between font-mono text-[11px] font-bold text-orange-500">
            <span>
              {scorecard.teamAShort} · {scorecard.teamBShort}
            </span>
            <span>● LIVE</span>
          </div>

          <div className="my-1 flex justify-center">
            <svg width="112" height="112" viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="42" fill="none" stroke="#1f2937" strokeWidth="8" />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke={nightRed ? "#ff453a" : "#32d74b"}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray="264"
                strokeDashoffset={winDash}
                transform="rotate(-90 50 50)"
                className="transition-all duration-300"
              />
              <circle cx="50" cy="50" r="30" fill="none" stroke="#1f2937" strokeWidth="8" />
              <circle
                cx="50"
                cy="50"
                r="30"
                fill="none"
                stroke="#ff6a00"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray="188"
                strokeDashoffset={rrDash}
                transform="rotate(-90 50 50)"
                className="transition-all duration-300"
              />
              <text
                x="50"
                y="54"
                textAnchor="middle"
                fill="#fff"
                fontSize="14"
                fontWeight="800"
              >
                {winProb.teamAProb}%
              </text>
            </svg>
          </div>

          <div className="text-center tabular-nums">
            <div className="text-4xl font-black leading-none">
              {runs}/{wickets}
            </div>
            <div className="mt-1 text-[11px] text-zinc-400">
              {overs} OV · CRR {crrStr}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleNightRed}
            aria-pressed={nightRed}
            className={`w-full rounded-full px-3 py-2 text-[11px] font-extrabold transition ${
              nightRed
                ? "bg-rose-600 text-white"
                : "bg-zinc-900 text-orange-400 hover:bg-zinc-800"
            }`}
          >
            {nightRed ? "Night-Red: ON" : "Action: Night Red Mode"}
          </button>
        </div>
      </div>
    </aside>
  );

  // Mobile-first compact Watch strip (prevents a 360px watch frame from pushing scores off mobile viewports)
  const watchBarMobile = (
    <div className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-700/70 bg-zinc-950/90 px-3 py-2 lg:hidden">
      <div className="flex items-center gap-2.5">
        <svg width="34" height="34" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="40" fill="none" stroke="#1f2937" strokeWidth="10" />
          <circle
            cx="50"
            cy="50"
            r="40"
            fill="none"
            stroke={nightRed ? "#ff453a" : "#32d74b"}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray="251"
            strokeDashoffset={251 - (251 * winProb.teamAProb) / 100}
            transform="rotate(-90 50 50)"
          />
          <text x="50" y="56" textAnchor="middle" fill="#fff" fontSize="22" fontWeight="800">
            {winProb.teamAProb}
          </text>
        </svg>
        <div className="text-[11px] leading-tight">
          <div className="font-bold text-orange-400">
            WATCH ULTRA · {scorecard.teamAShort} {winProb.teamAProb}%
          </div>
          <div className="text-muted-token tabular-nums">
            CRR {crrStr}
            {scorecard.requiredRunRate ? ` · RRR ${scorecard.requiredRunRate.toFixed(2)}` : ""}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleNightRed}
        aria-pressed={nightRed}
        className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
          nightRed
            ? "bg-rose-600 text-white"
            : "border border-orange-500/40 bg-orange-500/15 text-orange-300"
        }`}
      >
        {nightRed ? "Night-Red ON" : "Night Red"}
      </button>
    </div>
  );

  const foxArcSvg = (() => {
    const is6 = latestBall?.runsOffBat === 6;
    const is4 = latestBall?.runsOffBat === 4;
    const isW = Boolean(latestBall?.isWicket);
    const peak = is6 ? 10 : is4 ? 46 : isW ? 66 : 60;
    const dist = is6 ? 635 : is4 ? 565 : isW ? 210 : 390;
    const col = isW ? "#ff1e6e" : is6 ? "#ffb800" : "#ff5000";
    const shotLabel = latestBall
      ? `${latestBall.overDisplay} [${formatBallBadge(latestBall)}] · ${latestBall.shotType}`
      : "READY FOR DELIVERY";
    return (
      <div className="rounded-xl border border-white/10 bg-[#080d1a]/90 px-3 py-2.5">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
          <span className="font-bold tracking-wider text-amber-400">
            FOX BALLISTIC LAUNCH TRAJECTORY
          </span>
          <span className="text-sky-300">{shotLabel}</span>
        </div>
        <svg viewBox="0 0 680 82" className="h-16 w-full sm:h-20" aria-hidden="true">
          <line
            x1="20"
            y1="70"
            x2="660"
            y2="70"
            stroke="rgba(255,255,255,0.18)"
            strokeDasharray="4 4"
          />
          <path
            d={`M 24 70 Q ${dist * 0.52} ${peak} ${dist} 70`}
            fill="none"
            stroke={col}
            strokeWidth="3.5"
          />
          <circle cx={dist} cy="70" r="5" fill={col} />
        </svg>
      </div>
    );
  })();

  const overSummaries = activeInn?.oversList ?? [];
  const inn1Overs = inn1?.oversList ?? [];
  const inn2Overs = inn2?.oversList ?? [];

  const crowdAndReactionsBar = (
    <div className="relative mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
        <span className="font-semibold text-muted-token">This Over:</span>
        {scorecard.currentOverBalls.length === 0 ? (
          <span className="text-muted-token">Ready</span>
        ) : (
          scorecard.currentOverBalls.map((b) => (
            <span
              key={b.seq}
              className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md border px-1.5 text-[11px] font-bold ${
                b.isWicket
                  ? "border-rose-400 bg-rose-500 text-white"
                  : b.label === "6"
                    ? "border-amber-300 bg-amber-400 text-slate-950"
                    : b.isBoundary
                      ? "border-emerald-400 bg-emerald-500 text-slate-950"
                      : "surface-elevated"
              }`}
            >
              {b.label}
            </span>
          ))
        )}
      </div>

      {onSendReaction && (
        <div className="flex items-center gap-1.5">
          <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-token">
            Pulse
          </span>
          {CROWD_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSendReaction(emoji)}
              aria-label={`Send live ${emoji} crowd reaction`}
              className="surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-lg text-sm transition hover:scale-105 active:scale-95"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const floatingOverlay = (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-4 top-0 z-20 overflow-hidden"
    >
      <AnimatePresence>
        {floatingReactions.map((reaction) => (
          <motion.div
            key={reaction.id}
            initial={{ y: 20, opacity: 0, scale: 0.6 }}
            animate={{ y: -155, opacity: [0, 1, 1, 0], scale: [0.7, 1.25, 1] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 2.3, ease: "easeOut" }}
            style={{ left: `${reaction.xPct}%` }}
            className="absolute bottom-3 flex flex-col items-center"
          >
            <span className="text-2xl drop-shadow-md">{reaction.emoji}</span>
            <span className="rounded-full bg-slate-950/75 px-1.5 py-0.5 text-[9px] font-semibold text-white">
              {reaction.sender}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );

  const dualHeaderMeta = (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
          <Zap className="h-3 w-3" />
          {match?.isAlwaysLive ? "Always Live" : "Live"}
        </span>
        <span className="font-semibold">
          {scorecard.teamA} vs {scorecard.teamB}
        </span>
        <span className="hidden text-muted-token sm:inline">· {match?.venue ?? "Stadium"}</span>
      </div>
      <div className="flex items-center gap-2 font-mono text-[11px] text-amber-300 tabular-nums">
        <Trophy className="h-3.5 w-3.5" />
        <span>{needText}</span>
      </div>
    </div>
  );

  const duelPanels = (
    <div className="grid grid-cols-1 items-center gap-3 text-center lg:grid-cols-[minmax(0,1fr)_minmax(230px,1.08fr)_minmax(0,1fr)]">
      {/* Striker Fantasy Card */}
      <div className="rounded-2xl border border-amber-400/35 bg-[#060b18]/75 p-3.5 backdrop-blur-md">
        <div className="font-mono text-[10px] font-bold tracking-widest text-emerald-400">
          STRIKER · FANTASY
        </div>
        <div className="mt-1 truncate text-lg font-black sm:text-xl">
          {scorecard.activeStriker ?? "Waiting"}
        </div>
        <div className="font-mono text-xs text-slate-300 tabular-nums">
          {strikerStats
            ? `${strikerStats.runs}*(${strikerStats.balls}) · SR ${strikerStats.strikeRate}`
            : "0*(0)"}
        </div>
        {nonStrikerStats && (
          <div className="mt-0.5 truncate text-[11px] text-muted-token tabular-nums">
            Partner: {nonStrikerStats.name} {nonStrikerStats.runs}({nonStrikerStats.balls})
          </div>
        )}
        <div className="mt-1 font-mono text-xl font-black text-amber-400 tabular-nums">
          {strikerPts} PTS
        </div>
      </div>

      {/* Center 86px Fox Flap Odometer */}
      <div aria-live="polite" className="min-w-0 py-1">
        <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-300">
          {activeInn?.battingTeam ?? scorecard.teamA} · INNINGS {scorecard.currentInnings}
        </div>
        <div
          key={`${runs}-${wickets}`}
          className="animate-fox-flap font-teko mt-1 inline-block rounded-2xl border-2 border-amber-400 bg-[#060912] px-6 py-1 text-6xl font-bold leading-[0.88] text-amber-400 shadow-lg tabular-nums sm:text-[82px]"
        >
          {runs}/{wickets}
        </div>
        <div className="mt-2 font-mono text-xs text-slate-200 tabular-nums">
          {overs} ov · CRR {crrStr}
          {scorecard.requiredRunRate !== null
            ? ` · RRR ${scorecard.requiredRunRate.toFixed(2)}`
            : ""}
        </div>
      </div>

      {/* Bowler Fantasy Card */}
      <div className="rounded-2xl border border-rose-500/40 bg-[#060b18]/75 p-3.5 backdrop-blur-md">
        <div className="font-mono text-[10px] font-bold tracking-widest text-rose-400">
          BOWLER · THREAT
        </div>
        <div className="mt-1 truncate text-lg font-black sm:text-xl">
          {scorecard.activeBowler ?? "Waiting"}
        </div>
        <div className="font-mono text-xs text-slate-300 tabular-nums">
          {bowlerStats
            ? `${bowlerStats.wickets}-${bowlerStats.runs} (${bowlerStats.overs}) · Ec ${bowlerStats.economy}`
            : "0-0 (0.0)"}
        </div>
        <div className="mt-1 font-mono text-xl font-black text-sky-400 tabular-nums">
          {bowlerPts} PTS
        </div>
      </div>
    </div>
  );

  return (
    <section aria-label="Live match scoreboard" className="space-y-3">
      {offlineCachedAt && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
        >
          <span>
            Offline PWA Mode · Viewing cached scorecard from{" "}
            {new Date(offlineCachedAt).toLocaleTimeString()}
          </span>
        </div>
      )}

      <div className="broadcast-dark-stage">
      {/* THEME 33: 27+30 Watch Ultra Night-Red x Star IPL AR x Fox Flap x Duel (DEFAULT) */}
      {themeId === "33" && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[276px_minmax(0,1fr)]">
          {watchCardDesktop}
          <div className="min-w-0 space-y-2.5">
            {watchBarMobile}
            <div className="font-outfit relative overflow-hidden rounded-3xl border border-amber-400/45 border-l-[6px] border-l-orange-500 bg-gradient-to-br from-blue-900/35 via-[#0d152b] to-rose-900/25 p-4 shadow-2xl sm:p-5">
              {floatingOverlay}
              {showArOverlay && arBanner && (
                <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-[#060b18]/85 backdrop-blur-md">
                  <span
                    className={`font-outfit text-center text-4xl font-black tracking-wider sm:text-6xl ${
                      arBanner.isWicket ? "text-rose-400" : "text-amber-400"
                    }`}
                  >
                    {arBanner.label}
                  </span>
                </div>
              )}
              {dualHeaderMeta}
              <div className="mt-3 space-y-3">
                {duelPanels}
                {foxArcSvg}
              </div>
              {crowdAndReactionsBar}
            </div>
          </div>
        </div>
      )}

      {/* THEME 30: C6 Dream11 Duel + Star IPL AR Stage + Fox 86px Odometer */}
      {themeId === "30" && (
        <div className="font-outfit relative overflow-hidden rounded-3xl border border-amber-400/45 bg-gradient-to-br from-blue-900/40 via-[#0d152b] to-pink-900/25 p-4 shadow-2xl sm:p-6">
          {floatingOverlay}
          {showArOverlay && arBanner && (
            <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-[#060b18]/85 backdrop-blur-md">
              <span
                className={`font-outfit text-center text-4xl font-black tracking-wider sm:text-6xl ${
                  arBanner.isWicket ? "text-rose-400" : "text-amber-400"
                }`}
              >
                {arBanner.label}
              </span>
            </div>
          )}
          {dualHeaderMeta}
          <div className="mt-4">{duelPanels}</div>
          {crowdAndReactionsBar}
        </div>
      )}

      {/* THEME 29: C5 Statcast Corridor Twin + Hawk-Eye 3D Stump Cam */}
      {themeId === "29" && (
        <div className="font-space relative space-y-3 overflow-hidden rounded-2xl border border-sky-400/25 bg-[#0d1626] p-4 shadow-xl sm:p-5">
          {floatingOverlay}
          {dualHeaderMeta}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
            <div className="space-y-3 lg:col-span-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-4xl font-bold text-white tabular-nums sm:text-5xl">
                    {runs}/{wickets}
                  </span>
                  <span className="font-mono text-sm text-sky-300 tabular-nums">
                    {overs} ov · CRR {crrStr}
                  </span>
                </div>
                <span className="font-mono text-xs text-amber-300 tabular-nums">
                  {scorecard.activeStriker ?? "Batter"}{" "}
                  {strikerStats ? `${strikerStats.runs}*(${strikerStats.balls})` : ""}
                </span>
              </div>
              <HawkEyePitchCanvas latestBall={latestBall} />
            </div>

            <div className="space-y-3 lg:col-span-5">
              {/* Stump-Corridor Strike Zone Matrix derived from recent real deliveries */}
              <div className="rounded-xl border border-sky-900 bg-[#060b14] p-3">
                <div className="mb-2 flex items-center justify-between font-mono text-[10px]">
                  <span className="font-bold text-sky-300">STUMP-CORRIDOR STRIKE ZONE</span>
                  <span className="text-rose-400">{latestBall?.shotType ?? "READY"}</span>
                </div>
                <div className="relative h-40 overflow-hidden rounded-lg border border-sky-800/70 bg-gradient-to-b from-sky-500/10 to-slate-950">
                  <div className="absolute bottom-2 left-1/2 flex h-20 w-14 -translate-x-1/2 justify-between border border-b-0 border-dashed border-white/35 px-1.5">
                    <span className="h-full w-0.5 bg-amber-400/65" />
                    <span className="h-full w-0.5 bg-amber-400/65" />
                    <span className="h-full w-0.5 bg-amber-400/65" />
                  </div>
                  {balls.slice(-6).map((b, idx) => {
                    const leftPct = 28 + ((b.seq * 19) % 44);
                    const topPct = b.isWicket ? 28 : b.runsOffBat >= 4 ? 46 : 64;
                    return (
                      <div
                        key={b.seq}
                        title={`${b.overDisplay}: ${formatBallBadge(b)}`}
                        style={{ left: `${leftPct}%`, top: `${topPct}%`, opacity: 0.55 + idx * 0.08 }}
                        className={`absolute grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border text-[9px] font-extrabold ${
                          b.isWicket
                            ? "border-rose-300 bg-rose-600 text-white"
                            : b.runsOffBat >= 4
                              ? "border-sky-300 bg-sky-600 text-white"
                              : "border-slate-400 bg-slate-800 text-slate-200"
                        }`}
                      >
                        {formatBallBadge(b)}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Dual-Innings Statcast Over Butterfly Comparison */}
              <div className="rounded-xl border border-sky-900 bg-[#060b14] p-3">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-sky-300">
                  <span>INNINGS 1 VS 2 BUTTERFLY</span>
                  <span>RUNS / OVER</span>
                </div>
                <div className="space-y-1.5">
                  {[1, 2, 3, 4, 5, 6].map((ovNum) => {
                    const o1 = inn1Overs.find((o) => o.over === ovNum)?.runs ?? 0;
                    const o2 = inn2Overs.find((o) => o.over === ovNum)?.runs ?? 0;
                    return (
                      <div
                        key={ovNum}
                        className="grid grid-cols-[1fr_30px_1fr] items-center gap-1.5 font-mono text-[10px] tabular-nums"
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="text-slate-400">{o1}</span>
                          <div
                            className="h-2 rounded bg-slate-500 transition-all"
                            style={{ width: `${Math.min(100, o1 * 5)}%` }}
                          />
                        </div>
                        <span className="text-center font-bold text-sky-400">O{ovNum}</span>
                        <div className="flex items-center gap-1.5">
                          <div
                            className="h-2 rounded bg-sky-400 transition-all"
                            style={{ width: `${Math.min(100, o2 * 5)}%` }}
                          />
                          <span>{o2}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
          {crowdAndReactionsBar}
        </div>
      )}

      {/* THEME 26: C2 Hawk-Eye 3D Cam + Sky Sports Over Tower */}
      {themeId === "26" && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[88px_minmax(0,1fr)]">
          {/* Sky Vertical Tower on desktop, horizontal over rail on mobile */}
          <aside
            aria-label="Sky Sports over tower"
            className="flex flex-row gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-[#101724] p-2 lg:flex-col"
          >
            <div className="font-cond shrink-0 self-center px-1 text-center text-xs font-extrabold tracking-wider text-sky-300">
              OVER<br className="hidden lg:inline" /> TOWER
            </div>
            {(overSummaries.length > 0 ? overSummaries.slice(-7) : [{ over: scorecard.currentOver, runs: 0, wickets: 0 }]).map(
              (ov) => {
                const isNow = ov.over === scorecard.currentOver;
                return (
                  <div
                    key={ov.over}
                    className={`min-w-[54px] shrink-0 rounded-lg border px-2 py-1.5 text-center font-mono text-[10px] tabular-nums lg:min-w-0 ${
                      isNow
                        ? "border-rose-500 bg-rose-600/20 text-white"
                        : "border-white/10 bg-[#090e16] text-slate-300"
                    }`}
                  >
                    <div>OV {ov.over}</div>
                    <strong className="text-sky-300">
                      {ov.runs}/{ov.wickets}
                    </strong>
                  </div>
                );
              }
            )}
          </aside>

          <div className="relative min-w-0 space-y-3 overflow-hidden rounded-2xl border border-white/10 border-t-[3px] border-t-rose-600 bg-gradient-to-r from-[#0072c9]/35 via-[#141f33] to-[#0f1522] p-4 shadow-xl">
            {floatingOverlay}
            {dualHeaderMeta}
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-3">
                <span className="font-cond text-5xl font-extrabold leading-none tabular-nums sm:text-6xl">
                  {scorecard.teamAShort} {runs}-{wickets}
                </span>
                <span className="font-mono text-sm text-slate-200 tabular-nums">
                  {overs} OV · CRR {crrStr}
                </span>
              </div>
              <div className="font-mono text-xs text-sky-300 tabular-nums">
                {scorecard.activeStriker ?? "Batter"}{" "}
                {strikerStats ? `${strikerStats.runs}*(${strikerStats.balls})` : ""} ·{" "}
                {scorecard.activeBowler ?? "Bowler"}{" "}
                {bowlerStats ? `${bowlerStats.wickets}-${bowlerStats.runs}` : ""}
              </div>
            </div>

            <HawkEyePitchCanvas latestBall={latestBall} />

            <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
              <div className="rounded-lg border border-white/10 bg-[#060a10] p-2 text-center">
                <div className="text-[9px] text-slate-400">PITCHING</div>
                <strong className="text-emerald-400">IN-LINE</strong>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#060a10] p-2 text-center">
                <div className="text-[9px] text-slate-400">SHOT</div>
                <strong className="truncate text-cyan-300">
                  {latestBall?.shotType ?? "READY"}
                </strong>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#060a10] p-2 text-center">
                <div className="text-[9px] text-slate-400">WICKETS</div>
                <strong className={latestBall?.isWicket ? "text-rose-400" : "text-emerald-400"}>
                  {latestBall?.isWicket ? "HITTING MIDDLE!" : "CLEAR / BAT"}
                </strong>
              </div>
            </div>
            {crowdAndReactionsBar}
          </div>
        </div>
      )}

      {/* THEME 27: C3 Titanium Watch Ultra Night-Red + Fox Lab Elevation & Flap */}
      {themeId === "27" && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[276px_minmax(0,1fr)]">
          {watchCardDesktop}
          <div className="min-w-0 space-y-2.5">
            {watchBarMobile}
            <div className="relative space-y-3 overflow-hidden rounded-2xl border border-white/10 border-l-[6px] border-l-orange-500 border-b-2 border-b-amber-400 bg-gradient-to-r from-[#1f2533] via-[#12151e] to-[#2a140d] p-4 shadow-xl sm:p-5">
              {floatingOverlay}
              {dualHeaderMeta}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div
                    key={`${runs}-${wickets}`}
                    className="animate-fox-flap font-teko rounded-xl border border-amber-400/40 bg-[#090b0f] px-4 py-1 text-6xl font-bold leading-[0.88] text-amber-400 tabular-nums"
                  >
                    {runs}/{wickets}
                  </div>
                  <div>
                    <div className="text-base font-bold sm:text-lg">
                      {overs} OVERS · {scorecard.teamAShort} {winProb.teamAProb}%
                    </div>
                    <div className="font-mono text-xs text-amber-300 tabular-nums">
                      CRR {crrStr}
                      {scorecard.requiredRuns !== null
                        ? ` · Need ${scorecard.requiredRuns} in ${scorecard.ballsRemaining}b`
                        : ""}
                    </div>
                  </div>
                </div>
                <div className="font-mono text-xs text-slate-300 tabular-nums">
                  {scorecard.activeStriker ?? "Batter"}{" "}
                  {strikerStats ? `${strikerStats.runs}*(${strikerStats.balls})` : ""} ·{" "}
                  {scorecard.activeBowler ?? "Bowler"}{" "}
                  {bowlerStats ? `${bowlerStats.wickets}-${bowlerStats.runs}` : ""}
                </div>
              </div>
              {foxArcSvg}
              {crowdAndReactionsBar}
            </div>
          </div>
        </div>
      )}

      {/* THEME 25: C1 Spidercam 60fps Turf + Star IPL AR + Jersey Floodlights */}
      {themeId === "25" && (
        <div
          style={{
            background: `linear-gradient(135deg, ${colorA}2e, rgba(6,11,24,0.88), ${colorB}28)`,
          }}
          className="font-outfit relative overflow-hidden rounded-3xl border border-amber-400/40 p-4 backdrop-blur-xl shadow-2xl sm:p-6"
        >
          {floatingOverlay}
          {showArOverlay && arBanner && (
            <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-[#060b18]/85 backdrop-blur-md">
              <span
                className={`font-outfit text-center text-4xl font-black tracking-wider sm:text-6xl ${
                  arBanner.isWicket ? "text-rose-400" : "text-amber-400"
                }`}
              >
                {arBanner.label}
              </span>
            </div>
          )}

          {dualHeaderMeta}

          <div className="mt-4 grid grid-cols-1 items-center gap-4 text-center sm:grid-cols-[auto_1fr_auto]">
            <div className="hidden sm:block">
              <div
                style={{ borderColor: colorA }}
                className="mx-auto grid h-16 w-16 place-items-center rounded-full border-2 bg-amber-400/10 text-lg font-black"
              >
                {scorecard.teamAShort}
              </div>
              <div className="mt-1 font-mono text-xs text-amber-300">{winProb.teamAProb}% WIN</div>
            </div>

            <div>
              <div className="font-mono text-[10px] tracking-[0.16em] text-amber-300">
                SPIDERCAM 60FPS TURF · AR LIVE
              </div>
              <div className="mt-1 text-5xl font-black leading-none tabular-nums sm:text-7xl">
                {runs}/{wickets}
              </div>
              <div className="mt-2 font-mono text-xs text-slate-200 tabular-nums sm:text-sm">
                {overs} ov · CRR {crrStr} · {scorecard.activeStriker ?? "Batter"}{" "}
                {strikerStats ? `${strikerStats.runs}*(${strikerStats.balls})` : ""}
              </div>
            </div>

            <div className="hidden sm:block">
              <div
                style={{ borderColor: colorB }}
                className="mx-auto grid h-16 w-16 place-items-center rounded-full border-2 bg-rose-500/10 text-lg font-black"
              >
                {scorecard.teamBShort}
              </div>
              <div className="mt-1 font-mono text-xs text-rose-300">{winProb.teamBProb}% WIN</div>
            </div>
          </div>

          {crowdAndReactionsBar}
        </div>
      )}
      </div>

      {/* G2: AI Innings Summary Card with 3 Highlights (shared consistently across all themes) */}
      {inningsSummaries.length > 0 && (
        <div className="surface-card rounded-2xl border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-transparent to-teal-500/10 p-4">
          {inningsSummaries.map((sum) => (
            <div key={sum.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    AI Innings {sum.innings} Summary · {sum.battingTeam}
                  </span>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold tabular-nums text-emerald-300">
                  {sum.score} ({sum.overs} ov)
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-200">{sum.summary}</p>
              <ul className="grid gap-1.5 sm:grid-cols-3">
                {sum.highlights.map((h, i) => (
                  <li
                    key={i}
                    className="surface-elevated rounded-lg p-2.5 text-[11px] leading-relaxed text-slate-300"
                  >
                    <span className="mr-1 font-bold text-emerald-400">#{i + 1}</span>
                    {h}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
