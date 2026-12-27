import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Mic,
  RefreshCw,
  Share2,
  Shield,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import { computeCurrentPartnership, computeWinProbability } from "../../shared/cricket.ts";
import type {
  BallEvent,
  ChatMessage,
  ChatReactionEmoji,
  DeliverySlaTelemetry,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchInfo,
  MatchScorecard,
  MonteCarloForecast,
  PublicUser,
} from "../../shared/types.ts";
import type { FloatingReaction } from "../hooks/useMatchSocket.ts";
import { getMobileLayoutOption, type MobileLayoutId } from "../lib/mobileLayout.ts";
import { AdminControls } from "./AdminControls.tsx";
import { AskMatchPanel } from "./AskMatchPanel.tsx";
import { BallFeed } from "./BallFeed.tsx";
import { FanChatPanel } from "./FanChatPanel.tsx";
import { PredictionsPanel } from "./PredictionsPanel.tsx";
import { ScorecardPanel } from "./ScorecardPanel.tsx";

interface MobileMatchShellProps {
  match: MatchInfo | null;
  matchId: string;
  scorecard: MatchScorecard;
  balls: BallEvent[];
  inningsSummaries: InningsSummaryRecord[];
  leaderboard: LeaderboardEntry[];
  chat: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  loading: boolean;
  offlineCachedAt: string | null;
  isOffline: boolean;
  onRetryConnection: () => void;
  floatingReactions: FloatingReaction[];
  onSendReaction: (emoji: ChatReactionEmoji) => void;
  monteCarlo: MonteCarloForecast | null;
  slaTelemetry: DeliverySlaTelemetry;
  sfxEnabled: boolean;
  onToggleSfx: () => void;
  onShareCard: () => void;
  onOpenSystemModal: () => void;
  onOpenAuth: () => void;
  onAfterSimulate: () => void;
  predictionRefresh: number;
  mobileLayout: MobileLayoutId;
  onSelectMobileLayout: (layout: MobileLayoutId) => void;
  mobilePage: number;
  onChangeMobilePage: (page: number) => void;
  askDrawerOpen: boolean;
  onSetAskDrawerOpen: (open: boolean) => void;
}

const CROWD_REACTIONS: ChatReactionEmoji[] = ["🔥", "🏏", "👏", "😱"];

function shouldIgnoreSwipe(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("button, input, textarea, select, a, .overflow-x-auto, table"));
}

function getShortBattingTeam(scorecard: MatchScorecard, battingTeam?: string): string {
  if (!battingTeam) return scorecard.teamAShort;
  if (battingTeam === scorecard.teamA) return scorecard.teamAShort;
  if (battingTeam === scorecard.teamB) return scorecard.teamBShort;
  return battingTeam;
}

function stageBallDotClass(label: string, isWicket: boolean, isBoundary: boolean): string {
  if (isWicket) return "bg-rose-500 text-white";
  if (label === "6") return "bg-amber-400 text-slate-950 font-black";
  if (isBoundary) return "bg-emerald-400 text-slate-950 font-black";
  if (label.includes("wd") || label.includes("nb")) return "bg-amber-400/25 text-amber-200";
  return "bg-white/15 text-white";
}

/**
 * Mobile-only (<768px) match experience implementing both selectable architectures:
 * - F1: Broadcast Gesture Stage (M02 collapsible dark stadium hero + M12 4-pane swipe deck + M09 Ask AI FAB)
 * - F3: Material 3 Expressive Gesture Deck (24px padded hero, tonal surfaces, Crease Duel card)
 */
export function MobileMatchShell({
  match,
  matchId,
  scorecard,
  balls,
  inningsSummaries,
  leaderboard,
  chat,
  user,
  token,
  loading,
  offlineCachedAt,
  isOffline,
  onRetryConnection,
  floatingReactions,
  onSendReaction,
  monteCarlo,
  slaTelemetry,
  sfxEnabled,
  onToggleSfx,
  onShareCard,
  onOpenSystemModal,
  onOpenAuth,
  onAfterSimulate,
  predictionRefresh,
  mobileLayout,
  onSelectMobileLayout,
  mobilePage,
  onChangeMobilePage,
  askDrawerOpen,
  onSetAskDrawerOpen,
}: MobileMatchShellProps) {
  const [stageCollapsedManual, setStageCollapsedManual] = useState(false);
  const [chatStageExpanded, setChatStageExpanded] = useState(false);
  const [inningsOpen, setInningsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const layoutConfig = getMobileLayoutOption(mobileLayout);
  const isF3 = mobileLayout === "f3";
  const isChatPane = mobilePage === 3;
  const stageCompact = isChatPane ? !chatStageExpanded : stageCollapsedManual;

  const activeInn =
    scorecard.innings.find((i) => i.innings === scorecard.currentInnings) ?? scorecard.innings[0];
  const inn1 = scorecard.innings.find((i) => i.innings === 1);
  const strikerStats = activeInn?.batsmen.find((b) => b.name === scorecard.activeStriker);
  const nonStrikerStats = activeInn?.batsmen.find((b) => b.name === scorecard.activeNonStriker);
  const bowlerStats = activeInn?.bowlers.find((b) => b.name === scorecard.activeBowler);
  const partnership = computeCurrentPartnership(balls, scorecard.currentInnings);

  const heuristicProb = computeWinProbability(scorecard);
  const winProb = monteCarlo
    ? {
        teamAProb: monteCarlo.winProbA,
        teamBProb: monteCarlo.winProbB,
        favoredTeam: monteCarlo.winProbA >= monteCarlo.winProbB ? scorecard.teamA : scorecard.teamB,
      }
    : heuristicProb;

  const battingShort = getShortBattingTeam(scorecard, activeInn?.battingTeam);
  const projText = monteCarlo
    ? `Proj ${monteCarlo.projectedFinal.p50} (${monteCarlo.projectedFinal.p10}–${monteCarlo.projectedFinal.p90})`
    : `Ov ${scorecard.oversLimit}`;
  const needText = scorecard.resultText
    ? scorecard.resultText
    : scorecard.target !== null && scorecard.requiredRuns !== null
      ? `Need ${scorecard.requiredRuns} in ${scorecard.ballsRemaining}b · Target ${scorecard.target}`
      : inn1 && scorecard.currentInnings === 2
        ? `${scorecard.teamAShort} 1st Inn: ${inn1.runs}/${inn1.wickets}`
        : `1st Innings · ${Math.max(0, scorecard.oversLimit * 6 - (activeInn?.legalBalls ?? 0))}b left`;

  const showOfflineBanner = isOffline || Boolean(offlineCachedAt);
  const offlineTimeLabel = offlineCachedAt
    ? new Date(offlineCachedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "cached";

  useEffect(() => {
    if (!askDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSetAskDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [askDrawerOpen, onSetAskDrawerOpen]);

  const handleToggleStageCompact = () => {
    if (isChatPane) {
      setChatStageExpanded((prev) => !prev);
    } else {
      setStageCollapsedManual((prev) => !prev);
    }
  };

  const handleStepPage = (dir: -1 | 1) => {
    onChangeMobilePage((mobilePage + dir + 4) % 4);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (shouldIgnoreSwipe(e.target) || e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.changedTouches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      if (dx < 0 && mobilePage < 3) onChangeMobilePage(mobilePage + 1);
      else if (dx > 0 && mobilePage > 0) onChangeMobilePage(mobilePage - 1);
    }
  };

  const stageActionButtons = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={onToggleSfx}
        aria-pressed={sfxEnabled}
        aria-label={sfxEnabled ? "Mute cricket sound effects" : "Enable cricket sound effects"}
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition active:scale-95"
      >
        {sfxEnabled ? <Volume2 className="m02-mint-ink h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
      </button>
      <button
        type="button"
        onClick={onShareCard}
        aria-label="Share match card"
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition active:scale-95"
      >
        <Share2 className="m02-mint-ink h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={handleToggleStageCompact}
        aria-expanded={!stageCompact}
        aria-label={stageCompact ? "Expand broadcast stage" : "Collapse broadcast stage"}
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition active:scale-95"
      >
        {stageCompact ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
      </button>
    </div>
  );

  const stageBlock = (
    <section
      aria-label="Live mobile broadcast stage"
      className={isF3 && !stageCompact ? "shrink-0 px-2.5 pt-2" : "shrink-0"}
    >
      <div
        className={`m02-stadium-stage relative overflow-hidden ${
          isF3 && !stageCompact
            ? "rounded-[24px] px-3.5 py-2.5 shadow-lg shadow-emerald-950/20"
            : "border-b border-white/10 px-3.5 py-2.5"
        }`}
      >
        {/* Floating Live Crowd Burst Reactions */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-2 top-0 z-20 overflow-hidden"
        >
          <AnimatePresence>
            {floatingReactions.map((r) => (
              <motion.div
                key={r.id}
                initial={{ y: 16, opacity: 0, scale: 0.6 }}
                animate={{ y: -110, opacity: [0, 1, 1, 0], scale: [0.7, 1.2, 1] }}
                exit={{ opacity: 0 }}
                transition={{ duration: 2.1, ease: "easeOut" }}
                style={{ left: `${r.xPct}%` }}
                className="absolute bottom-2 flex flex-col items-center"
              >
                <span className="text-xl drop-shadow">{r.emoji}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {stageCompact ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 tabular-nums">
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
              <span className="m02-score-display m02-white-ink text-xl leading-none">
                {battingShort} {activeInn?.runs ?? 0}/{activeInn?.wickets ?? 0}
              </span>
              <span className="m02-muted-ink truncate font-mono text-[11px] font-semibold">
                ({activeInn?.overs ?? "0.0"}) · CRR {activeInn?.runRate.toFixed(2) ?? "0.00"}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <div className="flex items-center gap-1">
                {scorecard.currentOverBalls.slice(-3).map((b) => (
                  <span
                    key={b.seq}
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[9.5px] font-extrabold ${stageBallDotClass(b.label, b.isWicket, b.isBoundary)}`}
                  >
                    {b.label}
                  </span>
                ))}
              </div>
              {stageActionButtons}
            </div>
          </div>
        ) : (
          <>
            {/* Top Status Row */}
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold">
              <button
                type="button"
                onClick={onOpenSystemModal}
                title="View Zero-Gap SLA & Sequence Telemetry"
                className="m02-mint-ink inline-flex min-w-0 items-center gap-1.5 truncate uppercase tracking-wider"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span className="truncate">
                  {match?.isAlwaysLive ? "LIVE STAGE" : "LIVE"} · {scorecard.teamAShort} vs {scorecard.teamBShort}
                </span>
                {slaTelemetry.p50Ms !== null && (
                  <span className="rounded bg-white/10 px-1 py-0.5 text-[9px] text-white/85">
                    {slaTelemetry.p50Ms}ms
                  </span>
                )}
              </button>
              <div className="flex shrink-0 items-center gap-2">
                <span className="m02-muted-ink hidden text-[10px] min-[375px]:inline">{projText}</span>
                {stageActionButtons}
              </div>
            </div>

            {/* Hero Score + Reactions */}
            <div className="mt-1.5 flex items-end justify-between gap-2" aria-live="polite">
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span className="m02-score-display m02-white-ink text-[34px] leading-[0.95]">
                    {battingShort} {activeInn?.runs ?? 0}/{activeInn?.wickets ?? 0}
                  </span>
                  <span className="m02-muted-ink text-sm font-semibold">
                    ({activeInn?.overs ?? "0.0"})
                  </span>
                </div>
                <p className="m02-sub-ink mt-0.5 truncate text-[11px] font-semibold tabular-nums">
                  {needText}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1">
                <div className="m02-white-ink font-mono text-[10px] font-bold tabular-nums opacity-90">
                  CRR {activeInn?.runRate.toFixed(2) ?? "0.00"}
                  {scorecard.requiredRunRate !== null ? ` · RRR ${scorecard.requiredRunRate.toFixed(2)}` : ""}
                </div>
                <div className="flex items-center gap-1">
                  {CROWD_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => onSendReaction(emoji)}
                      aria-label={`Send live ${emoji} crowd reaction`}
                      className="inline-flex h-6 w-7 items-center justify-center rounded-full border border-white/15 bg-white/10 text-xs transition active:scale-90"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Monte Carlo Win Probability Bar */}
            <div className="mt-2">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-300"
                  style={{ width: `${winProb.teamAProb}%` }}
                />
                <div className="h-full flex-1 bg-gradient-to-r from-amber-400 to-orange-500" />
              </div>
              <div className="m02-muted-ink mt-1 flex items-center justify-between font-mono text-[9px] font-bold tabular-nums">
                <span>
                  {scorecard.teamAShort} {winProb.teamAProb}% WIN
                </span>
                <span>{monteCarlo ? `MC ${monteCarlo.trials.toLocaleString()}` : "WIN PROB"}</span>
                <span>
                  {scorecard.teamBShort} {winProb.teamBProb}%
                </span>
              </div>
            </div>

            {/* Crease Summary & Current Over Balls */}
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/12 pt-1.5 text-[10.5px] tabular-nums">
              <span className="m02-white-ink min-w-0 truncate opacity-90">
                {scorecard.activeStriker
                  ? `${scorecard.activeStriker}* ${strikerStats ? `${strikerStats.runs}(${strikerStats.balls})` : ""}`
                  : "Waiting"}
                {scorecard.activeBowler
                  ? ` · ${scorecard.activeBowler} ${bowlerStats ? `${bowlerStats.wickets}-${bowlerStats.runs}` : ""}`
                  : ""}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                {scorecard.currentOverBalls.length === 0 ? (
                  <span className="m02-muted-ink text-[10px]">Over {scorecard.currentOver}</span>
                ) : (
                  scorecard.currentOverBalls.slice(-6).map((b) => (
                    <span
                      key={b.seq}
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-extrabold ${stageBallDotClass(b.label, b.isWicket, b.isBoundary)}`}
                    >
                      {b.label}
                    </span>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );

  return (
    <div
      className={`relative flex flex-1 min-h-0 flex-col overflow-hidden ${
        isF3 ? "mobile-f3-shell" : ""
      }`}
    >
      {/* Offline PWA Scorecard Banner */}
      {showOfflineBanner && (
        <div
          role="status"
          aria-live="polite"
          className="mx-2.5 mt-1.5 flex shrink-0 items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-medium text-amber-200"
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate">
              Offline PWA · Cached #{scorecard.latestSeq} ({offlineTimeLabel})
            </span>
          </span>
          <button
            type="button"
            onClick={onRetryConnection}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold text-amber-200"
          >
            <RefreshCw className="h-2.5 w-2.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* M02 Broadcast Stage (F1 full-bleed / F3 rounded-24px) */}
      {stageBlock}

      {/* AI Innings Highlights Expandable Strip (G2) */}
      {inningsSummaries.length > 0 && (
        <div className="surface-elevated mx-2.5 mt-1.5 shrink-0 rounded-xl px-2.5 py-1.5">
          <button
            type="button"
            onClick={() => setInningsOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 text-left text-[10.5px] font-bold text-emerald-400"
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Sparkles className="h-3 w-3 shrink-0" />
              <span className="truncate">
                AI Innings {inningsSummaries[0].innings} Summary ({inningsSummaries[0].score})
              </span>
            </span>
            {inningsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {inningsOpen && (
            <div className="mt-1.5 space-y-1 border-t border-slate-500/20 pt-1.5 text-[11px]">
              {inningsSummaries[0].highlights.map((h, idx) => (
                <p key={idx} className="leading-snug text-muted-token">
                  <span className="mr-1 font-bold text-emerald-400">#{idx + 1}</span>
                  {h}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* M12 Pane Switcher Strip + F1 / F3 Mode Toggle */}
      <div className="surface-card mx-0 flex shrink-0 items-center justify-between gap-1 border-x-0 border-t-0 px-2 py-1.5">
        <button
          type="button"
          onClick={() => handleStepPage(-1)}
          aria-label="Previous section"
          className="surface-elevated inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-token transition active:scale-95 sm:h-7 sm:w-7"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <div
          role="tablist"
          aria-label="Match sections"
          className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-0.5 sm:gap-1"
        >
          {layoutConfig.panes.map((label, idx) => {
            const active = mobilePage === idx;
            return (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeMobilePage(idx)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") handleStepPage(1);
                  else if (e.key === "ArrowLeft") handleStepPage(-1);
                }}
                className={`mx-auto whitespace-nowrap rounded-full px-2 py-1 text-[10.5px] font-bold transition sm:px-2.5 sm:text-[11px] ${
                  active
                    ? "bg-emerald-500 text-slate-950 shadow-sm"
                    : "text-muted-token hover:text-emerald-400"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => handleStepPage(1)}
          aria-label="Next section"
          className="surface-elevated inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-token transition active:scale-95 sm:h-7 sm:w-7"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onSelectMobileLayout(isF3 ? "f1" : "f3")}
          aria-label={`Switch mobile layout (current: ${layoutConfig.name})`}
          title={`Switch between F1 Broadcast Stage & F3 Material Expressive (Current: ${layoutConfig.name})`}
          className={`ml-0.5 inline-flex h-6 shrink-0 items-center rounded-full border px-2 font-mono text-[10px] font-extrabold transition active:scale-95 sm:h-7 ${
            isF3
              ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-400"
              : "surface-elevated text-muted-token"
          }`}
        >
          {layoutConfig.shortLabel}
        </button>
      </div>

      {/* M12 Horizontal 4-Pane Gesture Deck */}
      <div
        className="relative flex-1 min-h-0 overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex h-full w-[400%] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          style={{ transform: `translate3d(-${mobilePage * 25}%, 0, 0)` }}
        >
          {/* Pane 0: Feed (F1) / Expressive Overview + Crease Duel (F3) */}
          <div
            role="tabpanel"
            aria-label={layoutConfig.panes[0]}
            className="thin-scrollbar h-full w-1/4 shrink-0 overflow-y-auto px-3 pt-2.5 pb-20 space-y-2.5"
          >
            {isF3 && (
              <div className="m3-tonal-surface rounded-[22px] p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                    Crease Duel · Expressive Card
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 tabular-nums">
                    <Users className="h-3 w-3" />
                    {partnership.runs}({partnership.balls}b)
                  </span>
                </div>
                <div className="space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between font-bold">
                    <span className="truncate">
                      {scorecard.activeStriker ? `${scorecard.activeStriker} *` : "Waiting..."}
                    </span>
                    <span className="text-emerald-400">
                      {strikerStats
                        ? `${strikerStats.runs}(${strikerStats.balls}) · SR ${strikerStats.strikeRate}`
                        : "0(0)"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-muted-token">
                    <span className="truncate">{scorecard.activeNonStriker ?? "—"}</span>
                    <span>
                      {nonStrikerStats ? `${nonStrikerStats.runs}(${nonStrikerStats.balls})` : "0(0)"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-500/20 pt-1 text-[11px] text-muted-token">
                    <span className="truncate">Bowl: {scorecard.activeBowler ?? "—"}</span>
                    <span>
                      {bowlerStats
                        ? `${bowlerStats.wickets}-${bowlerStats.runs} (${bowlerStats.overs})`
                        : "0-0"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <BallFeed balls={balls} loading={loading} />

            {/* Compact Admin / Ball Simulator Accordion inside Feed */}
            <div className="surface-card rounded-2xl p-2.5">
              <button
                type="button"
                onClick={() => setAdminOpen((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-amber-400" />
                  <span>Admin Ball Simulator</span>
                  {user?.role === "admin" && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-400">
                      Unlocked
                    </span>
                  )}
                </span>
                {adminOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {adminOpen && (
                <div className="mt-2.5 border-t border-slate-500/20 pt-2.5">
                  <AdminControls
                    matchId={matchId}
                    scorecard={scorecard}
                    user={user}
                    token={token}
                    onOpenAuth={onOpenAuth}
                    onAfterSimulate={onAfterSimulate}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Pane 1: Scorecard + Visualizations */}
          <div
            role="tabpanel"
            aria-label={layoutConfig.panes[1]}
            className="thin-scrollbar h-full w-1/4 shrink-0 overflow-y-auto px-3 pt-2.5 pb-20"
          >
            <div className="surface-card rounded-2xl p-3">
              <ScorecardPanel scorecard={scorecard} balls={balls} monteCarlo={monteCarlo} />
            </div>
          </div>

          {/* Pane 2: Over Predictions + Leaderboard */}
          <div
            role="tabpanel"
            aria-label={layoutConfig.panes[2]}
            className="thin-scrollbar h-full w-1/4 shrink-0 overflow-y-auto px-3 pt-2.5 pb-20"
          >
            <div className="surface-card rounded-2xl p-3">
              <PredictionsPanel
                matchId={matchId}
                scorecard={scorecard}
                leaderboard={leaderboard}
                user={user}
                token={token}
                onOpenAuth={onOpenAuth}
                refreshTrigger={predictionRefresh}
                monteCarlo={monteCarlo}
              />
            </div>
          </div>

          {/* Pane 3: Fan Chat (Strictly internal scroll, no outer scroll) */}
          <div
            role="tabpanel"
            aria-label={layoutConfig.panes[3]}
            className="flex h-full w-1/4 shrink-0 flex-col overflow-hidden px-3 pt-2 pb-2"
          >
            <div className="surface-card flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl p-2.5">
              <div className="mb-1.5 flex shrink-0 items-center justify-between border-b border-slate-500/20 pb-1.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                  <Activity className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{isF3 ? "Stadium Lounge" : "Live Fan Chat"}</span>
                </span>
                <span className="font-mono text-[10px] font-semibold text-muted-token">
                  {chat.length} msgs · AI Mod
                </span>
              </div>
              <div className="flex-1 min-h-0">
                <FanChatPanel
                  matchId={matchId}
                  messages={chat}
                  user={user}
                  token={token}
                  onOpenAuth={onOpenAuth}
                  fillHeight
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* M12 Bottom Animated Pill-Dot Indicator (Zero Bottom Tab Clutter) */}
      <nav
        aria-label="Swipe page indicator"
        className="surface-card flex shrink-0 items-center justify-center gap-2 border-x-0 border-b-0 py-2"
      >
        {layoutConfig.panes.map((label, idx) => {
          const active = mobilePage === idx;
          return (
            <button
              key={label}
              type="button"
              onClick={() => onChangeMobilePage(idx)}
              aria-label={`Jump to ${label}`}
              aria-current={active ? "page" : undefined}
              className={`h-2 rounded-full transition-all duration-200 ${
                active ? "w-6 bg-emerald-500" : "w-2 bg-slate-400/45 hover:bg-slate-400/75"
              }`}
            />
          );
        })}
        <span className="ml-1 font-mono text-[10px] font-bold text-muted-token">
          {layoutConfig.panes[mobilePage]}
        </span>
      </nav>

      {/* M09 Expressive Floating Ask AI + Voice Squircle FAB */}
      <button
        type="button"
        onClick={() => onSetAskDrawerOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={askDrawerOpen}
        aria-label="Open Ask the Match AI & Voice assistant"
        className={`fixed right-3.5 z-30 inline-flex h-11 items-center gap-1.5 rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-500 px-3.5 text-xs font-extrabold text-white shadow-lg shadow-emerald-600/35 transition-all duration-200 active:scale-95 ${
          isChatPane ? "bottom-[86px]" : "bottom-10"
        }`}
      >
        <Bot className="h-4 w-4" />
        <span>Ask AI</span>
        <Mic className="h-3.5 w-3.5 opacity-90" />
      </button>

      {/* M09 Material 3 Ask Match + Voice Bottom Sheet Drawer */}
      <AnimatePresence>
        {askDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) onSetAskDrawerOpen(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Ask Match AI and Voice Assistant"
            className="fixed inset-0 z-50 flex items-end bg-slate-950/60 backdrop-blur-[3px]"
          >
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="surface-card flex h-[78dvh] max-h-[85dvh] w-full flex-col rounded-t-[26px] border-b-0 px-3.5 pt-2 pb-4 shadow-2xl"
            >
              <div className="mx-auto mb-2 h-1 w-10 shrink-0 rounded-full bg-slate-400/45" />
              <div className="mb-2 flex shrink-0 items-center justify-between border-b border-slate-500/20 pb-2">
                <div>
                  <div className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                    Grounded AI · Voice Enabled
                  </div>
                  <h2 className="text-sm font-bold">Ask the Match</h2>
                </div>
                <button
                  type="button"
                  onClick={() => onSetAskDrawerOpen(false)}
                  aria-label="Close Ask Match drawer"
                  className="surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-token"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <AskMatchPanel matchId={matchId} fillHeight />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
