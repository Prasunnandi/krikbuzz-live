import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Share2,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
} from "lucide-react";
import { computeCurrentPartnership, computeWinProbability } from "../../shared/cricket.ts";
import type {
  BallEvent,
  ChatReactionEmoji,
  DeliverySlaTelemetry,
  InningsSummaryRecord,
  MatchInfo,
  MatchScorecard,
  MonteCarloForecast,
} from "../../shared/types.ts";
import type { FloatingReaction } from "../hooks/useMatchSocket.ts";

interface ScoreboardHeroProps {
  match: MatchInfo | null;
  scorecard: MatchScorecard;
  balls?: BallEvent[];
  inningsSummaries: InningsSummaryRecord[];
  offlineCachedAt: string | null;
  isOffline?: boolean;
  onRetryConnection?: () => void;
  floatingReactions?: FloatingReaction[];
  onSendReaction?: (emoji: ChatReactionEmoji) => void;
  monteCarlo?: MonteCarloForecast | null;
  compact?: boolean;
  onToggleCompact?: () => void;
  sfxEnabled?: boolean;
  onToggleSfx?: () => void;
  onShareCard?: () => void;
  shareFeedback?: string | null;
  slaTelemetry?: DeliverySlaTelemetry;
  onOpenSystemModal?: () => void;
}

const CROWD_REACTIONS: ChatReactionEmoji[] = ["🔥", "🏏", "👏", "😱"];

export function ScoreboardHero({
  match,
  scorecard,
  balls = [],
  inningsSummaries,
  offlineCachedAt,
  isOffline = false,
  onRetryConnection,
  floatingReactions = [],
  onSendReaction,
  monteCarlo,
  compact = false,
  onToggleCompact,
  sfxEnabled = false,
  onToggleSfx,
  onShareCard,
  shareFeedback = null,
  slaTelemetry,
  onOpenSystemModal,
}: ScoreboardHeroProps) {
  const activeInn =
    scorecard.innings.find((i) => i.innings === scorecard.currentInnings) ??
    scorecard.innings[0];
  const inn1 = scorecard.innings.find((i) => i.innings === 1);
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
  const partnership = computeCurrentPartnership(balls, scorecard.currentInnings);

  const badgeTone = (label: string, isWicket: boolean, isBoundary: boolean) => {
    if (isWicket) return "bg-rose-500 text-white border-rose-400";
    if (label === "6") return "bg-amber-400 text-slate-950 border-amber-300 font-extrabold";
    if (isBoundary) return "bg-emerald-400 text-slate-950 border-emerald-300 font-extrabold";
    if (label.includes("wd") || label.includes("nb"))
      return "bg-amber-400/25 text-amber-200 border-amber-400/45";
    return "bg-white/15 text-white border-white/15";
  };

  const showOfflineBanner = isOffline || Boolean(offlineCachedAt);
  const offlineTimeLabel = offlineCachedAt
    ? new Date(offlineCachedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "cached snapshot";

  const slaBadgeText = slaTelemetry
    ? slaTelemetry.p50Ms !== null
      ? `SLA P50 ${slaTelemetry.p50Ms}ms · P95 ${slaTelemetry.p95Ms ?? slaTelemetry.p50Ms}ms · ${slaTelemetry.sequenceGaps} Gaps`
      : slaTelemetry.rttMs !== null
        ? `RTT ${slaTelemetry.rttMs}ms · ${slaTelemetry.sequenceGaps} Gaps`
        : `${slaTelemetry.sequenceGaps} Gaps · #${scorecard.latestSeq}`
    : null;

  if (compact) {
    return (
      <section aria-label="Compact live match scoreboard" className="shrink-0 space-y-1.5">
        {showOfflineBanner && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-medium text-amber-200"
          >
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <WifiOff className="h-3 w-3 shrink-0 text-amber-300" />
              <span className="truncate">
                Offline PWA Scorecard · Cached #{scorecard.latestSeq} ({offlineTimeLabel})
              </span>
            </span>
            {onRetryConnection && (
              <button
                type="button"
                onClick={onRetryConnection}
                className="shrink-0 rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/35"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <div className="surface-card flex items-center justify-between gap-2 rounded-xl px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-token">
              <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                <Zap className="h-3 w-3" />
                {scorecard.teamAShort} vs {scorecard.teamBShort}
              </span>
              {scorecard.resultText ? (
                <span className="truncate font-semibold text-amber-300">· {scorecard.resultText}</span>
              ) : scorecard.target !== null && scorecard.requiredRuns !== null ? (
                <span className="truncate tabular-nums text-emerald-300">
                  · Target {scorecard.target} (Need {scorecard.requiredRuns} in{" "}
                  {scorecard.ballsRemaining}b)
                </span>
              ) : (
                <span className="truncate">· 1st Inn</span>
              )}
            </div>

            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
              <span className="text-lg font-black tracking-tight">
                {activeInn
                  ? activeInn.battingTeam === scorecard.teamA
                    ? scorecard.teamAShort
                    : activeInn.battingTeam === scorecard.teamB
                      ? scorecard.teamBShort
                      : activeInn.battingTeam
                  : scorecard.teamAShort}{" "}
                {activeInn?.runs ?? 0}/{activeInn?.wickets ?? 0}
              </span>
              <span className="text-xs font-semibold text-slate-300">
                ({activeInn?.overs ?? "0.0"} ov)
              </span>
              <span className="text-[11px] text-muted-token">
                CRR {activeInn?.runRate.toFixed(2) ?? "0.00"}
                {scorecard.requiredRunRate !== null ? ` · RRR ${scorecard.requiredRunRate.toFixed(2)}` : ""}
              </span>
            </div>

            {scorecard.activeStriker && (
              <p className="truncate text-[10px] tabular-nums text-muted-token">
                {scorecard.activeStriker} {strikerStats ? `${strikerStats.runs}(${strikerStats.balls})` : ""}
                {scorecard.activeBowler ? ` · ${scorecard.activeBowler} ${bowlerStats ? `${bowlerStats.wickets}-${bowlerStats.runs}` : ""}` : ""}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {onToggleSfx && (
              <button
                type="button"
                onClick={onToggleSfx}
                aria-pressed={sfxEnabled}
                aria-label={sfxEnabled ? "Mute cricket sound effects" : "Enable cricket sound effects"}
                title={sfxEnabled ? "Cricket Audio SFX ON" : "Cricket Audio SFX OFF"}
                className={`surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-lg transition hover:border-emerald-500/40 ${
                  sfxEnabled ? "text-emerald-400" : "text-muted-token"
                }`}
              >
                {sfxEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              </button>
            )}
            {onShareCard && (
              <button
                type="button"
                onClick={onShareCard}
                aria-label="Share live match scorecard"
                title="One-tap Share Match Card"
                className="surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-token transition hover:border-emerald-500/40 hover:text-emerald-400"
              >
                {shareFeedback ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}
            {onToggleCompact && (
              <button
                type="button"
                onClick={onToggleCompact}
                aria-expanded={false}
                aria-label="Expand full scoreboard and match details"
                className="surface-elevated inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-emerald-400 transition hover:border-emerald-500/40"
              >
                <span>More</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Live match scoreboard" className="space-y-3">
      {showOfflineBanner && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs text-amber-200 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              <strong>Offline PWA Scorecard Mode</strong> · Viewing cached match (#{scorecard.latestSeq}, synced{" "}
              {offlineTimeLabel}). Card &amp; Ball-by-Ball work completely offline.
            </span>
          </div>
          {onRetryConnection && (
            <button
              type="button"
              onClick={onRetryConnection}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500/25 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/35"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry Live</span>
            </button>
          )}
        </div>
      )}

      <div className="m02-stadium-stage relative overflow-hidden rounded-[24px] p-4 shadow-xl shadow-emerald-950/20 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-400/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-12 bottom-0 h-36 w-36 rounded-full bg-teal-400/10 blur-3xl"
        />

        {/* Floating Live Crowd Reactions */}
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

        {/* Match Title & Meta */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="m02-mint-ink inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                <Zap className="h-3 w-3" />
                {match?.isAlwaysLive ? "Always Live" : "Live"}
              </span>
              <span className="m02-muted-ink">
                {match?.series ?? "Krikbuzz Series"} · Cycle #{scorecard.matchCycle}
              </span>
              {slaBadgeText && (
                <button
                  type="button"
                  onClick={onOpenSystemModal}
                  title="Real-Time Delivery SLA & Zero-Gap Sequence Monitor (Click for P50/P95/Max Telemetry)"
                  className="m02-pill-btn m02-mint-ink inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold tabular-nums transition"
                >
                  <Activity className="h-2.5 w-2.5" />
                  <span>{slaBadgeText}</span>
                </button>
              )}
            </div>
            <h1 className="m02-white-ink mt-1 text-base font-bold tracking-tight sm:text-lg">
              {scorecard.teamA} vs {scorecard.teamB}
            </h1>
            <p className="m02-muted-ink text-xs">
              {match?.venue ?? "Stadium"} · {scorecard.oversLimit}-Over Match
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5 text-right sm:gap-2">
            {onToggleSfx && (
              <button
                type="button"
                onClick={onToggleSfx}
                aria-pressed={sfxEnabled}
                aria-label={sfxEnabled ? "Mute cricket sound effects" : "Enable cricket sound effects"}
                title={sfxEnabled ? "Zero-Byte Cricket Audio SFX ON (Click to mute)" : "Enable Zero-Byte Cricket Sound Effects"}
                className={`m02-pill-btn inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition ${
                  sfxEnabled ? "m02-mint-ink" : "m02-muted-ink"
                }`}
              >
                {sfxEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{sfxEnabled ? "SFX On" : "SFX"}</span>
              </button>
            )}
            {onShareCard && (
              <button
                type="button"
                onClick={onShareCard}
                aria-label="Share match scorecard"
                title="One-tap Share Match Scorecard & Rank"
                className="m02-pill-btn m02-mint-ink inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition"
              >
                {shareFeedback ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{shareFeedback}</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share</span>
                  </>
                )}
              </button>
            )}
            {onToggleCompact && (
              <button
                type="button"
                onClick={onToggleCompact}
                aria-expanded={true}
                aria-label="Collapse scoreboard details"
                className="m02-pill-btn m02-mint-ink inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition lg:hidden"
              >
                <span>Less</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            )}
            {scorecard.resultText ? (
              <div className="m02-amber-ink inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/15 px-3 py-1.5 text-xs font-bold">
                <Trophy className="h-4 w-4" />
                <span>{scorecard.resultText}</span>
              </div>
            ) : scorecard.target !== null ? (
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-400/15 px-3 py-1.5 text-xs">
                <span className="m02-muted-ink">Target </span>
                <span className="m02-mint-ink font-bold tabular-nums">
                  {scorecard.target}
                </span>
                {scorecard.requiredRuns !== null && (
                  <span className="m02-sub-ink ml-2 font-semibold tabular-nums">
                    · Need {scorecard.requiredRuns} in {scorecard.ballsRemaining}b
                  </span>
                )}
              </div>
            ) : (
              <div className="m02-panel m02-muted-ink rounded-xl px-3 py-1.5 text-xs font-medium">
                1st Innings in progress
              </div>
            )}
          </div>
        </div>

        {/* Main Score Row (aria-live for screen readers) */}
        <div
          aria-live="polite"
          className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center"
        >
          <div className="lg:col-span-5">
            <div className="flex items-baseline gap-3">
              <span className="m02-mint-ink rounded-lg border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide">
                {activeInn?.battingTeam}
              </span>
              <span className="m02-muted-ink text-xs">
                Innings {scorecard.currentInnings}
              </span>
            </div>

            <div className="mt-1.5 flex items-baseline gap-3">
              <span className="m02-score-display m02-white-ink text-5xl tracking-tight tabular-nums sm:text-6xl">
                {activeInn?.runs ?? 0}/{activeInn?.wickets ?? 0}
              </span>
              <div className="m02-muted-ink text-sm tabular-nums">
                <span className="m02-white-ink font-semibold">
                  ({activeInn?.overs ?? "0.0"} ov)
                </span>
                <span className="ml-2">CRR {activeInn?.runRate.toFixed(2) ?? "0.00"}</span>
                {scorecard.requiredRunRate !== null && (
                  <span className="m02-amber-ink ml-2 font-semibold">
                    · RRR {scorecard.requiredRunRate.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            {scorecard.currentInnings === 2 && inn1 && (
              <p className="m02-sub-ink mt-1 text-xs font-medium tabular-nums">
                {inn1.battingTeam} 1st Inn: {inn1.runs}/{inn1.wickets} ({inn1.overs} ov)
              </p>
            )}
          </div>

          {/* Batters & Bowler */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:col-span-7">
            <div className="m02-panel rounded-2xl p-3.5">
              <p className="m02-muted-ink text-[10px] font-bold uppercase tracking-wider">
                Batters on Crease
              </p>
              <div className="mt-1.5 space-y-1 text-xs tabular-nums">
                <div className="m02-white-ink flex items-center justify-between font-semibold">
                  <span className="truncate">
                    {scorecard.activeStriker ? `${scorecard.activeStriker} *` : "Waiting..."}
                  </span>
                  <span>
                    {strikerStats
                      ? `${strikerStats.runs} (${strikerStats.balls}) · SR ${strikerStats.strikeRate}`
                      : "0 (0)"}
                  </span>
                </div>
                <div className="m02-muted-ink flex items-center justify-between">
                  <span className="truncate">{scorecard.activeNonStriker ?? "—"}</span>
                  <span>
                    {nonStrikerStats
                      ? `${nonStrikerStats.runs} (${nonStrikerStats.balls}) · SR ${nonStrikerStats.strikeRate}`
                      : "0 (0)"}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between border-t border-white/12 pt-1.5 text-[11px] tabular-nums">
                  <span className="m02-muted-ink inline-flex items-center gap-1">
                    <Users className="m02-mint-ink h-3 w-3" />
                    <span>Partnership</span>
                  </span>
                  <span className="m02-mint-ink font-bold">
                    {partnership.runs} ({partnership.balls}b) · {partnership.fours}×4{" "}
                    {partnership.sixes}×6
                  </span>
                </div>
              </div>
            </div>

            <div className="m02-panel rounded-2xl p-3.5">
              <p className="m02-muted-ink text-[10px] font-bold uppercase tracking-wider">
                Current Bowler & Over {scorecard.currentOver}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-xs tabular-nums">
                <span className="m02-white-ink truncate font-semibold">
                  {scorecard.activeBowler ?? "Waiting..."}
                </span>
                <span className="m02-muted-ink">
                  {bowlerStats
                    ? `${bowlerStats.wickets}-${bowlerStats.runs} (${bowlerStats.overs}) · Ec ${bowlerStats.economy}`
                    : "0-0 (0.0)"}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="m02-muted-ink text-[10px] font-semibold uppercase">
                  This Over:
                </span>
                {scorecard.currentOverBalls.length === 0 ? (
                  <span className="m02-muted-ink text-[11px]">Ready</span>
                ) : (
                  scorecard.currentOverBalls.map((b) => (
                    <span
                      key={b.seq}
                      className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-[11px] font-semibold tabular-nums ${badgeTone(b.label, b.isWicket, b.isBoundary)}`}
                    >
                      {b.label}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Win Probability Split Bar + Live Crowd Pulse Reactions */}
        <div className="mt-4 flex flex-col gap-3 border-t border-white/12 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
              <span className="m02-mint-ink">
                {scorecard.teamAShort} {winProb.teamAProb}%
              </span>
              <span className="m02-muted-ink text-[10px] uppercase tracking-wider">
                {monteCarlo ? `Monte Carlo (${monteCarlo.trials.toLocaleString()})` : "Win Prob"} ·{" "}
                {winProb.favoredTeam} ahead
                {monteCarlo && !scorecard.isMatchCompleted
                  ? ` · Proj ${monteCarlo.projectedFinal.p50} (${monteCarlo.projectedFinal.p10}-${monteCarlo.projectedFinal.p90})`
                  : ""}
              </span>
              <span className="m02-amber-ink">
                {scorecard.teamBShort} {winProb.teamBProb}%
              </span>
            </div>
            <div
              role="meter"
              aria-label={`Win probability: ${scorecard.teamA} ${winProb.teamAProb}%, ${scorecard.teamB} ${winProb.teamBProb}%`}
              aria-valuenow={winProb.teamAProb}
              aria-valuemin={0}
              aria-valuemax={100}
              className="flex h-2 w-full overflow-hidden rounded-full bg-white/15"
            >
              <motion.div
                className="h-full bg-gradient-to-r from-emerald-400 to-teal-300"
                initial={false}
                animate={{ width: `${winProb.teamAProb}%` }}
                transition={{ duration: 0.45, ease: "easeOut" }}
              />
              <div className="h-full flex-1 bg-gradient-to-r from-amber-400 to-orange-500" />
            </div>
          </div>

          {onSendReaction && (
            <div className="flex items-center gap-1.5">
              <span className="m02-muted-ink mr-1 text-[10px] font-bold uppercase tracking-wider">
                Crowd Pulse
              </span>
              {CROWD_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onSendReaction(emoji)}
                  aria-label={`Send live ${emoji} crowd reaction`}
                  className="m02-pill-btn inline-flex h-8 w-8 items-center justify-center rounded-xl text-sm transition hover:scale-105 active:scale-95"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* G2: AI Innings Summary Card with 3 Highlights */}
      {inningsSummaries.length > 0 && (
        <div className="surface-card rounded-2xl border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-transparent to-teal-500/10 p-4">
          {inningsSummaries.map((sum) => (
            <div key={sum.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>AI Innings {sum.innings} Summary · {sum.battingTeam}</span>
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
