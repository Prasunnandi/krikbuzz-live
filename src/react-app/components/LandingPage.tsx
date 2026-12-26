import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Download,
  MessageSquare,
  Moon,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  Wifi,
  Zap,
} from "lucide-react";
import { mapShotToSector } from "../../shared/cricket.ts";
import type { BallEvent, MatchInfo, MatchScorecard } from "../../shared/types.ts";
import type { ConnectionState } from "../hooks/useMatchSocket.ts";
import { BrandLogo } from "./BrandLogo.tsx";

interface LandingPageProps {
  matches: MatchInfo[];
  scorecard: MatchScorecard | null;
  balls: BallEvent[];
  connectionState: ConnectionState;
  lastSeq: number;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onEnterMatch: (matchId?: string, panel?: "live" | "scorecard" | "predict" | "chat" | "ask") => void;
  onInstallApp?: () => void;
  isAppInstalled?: boolean;
}

const TICKER_ITEMS = [
  "SUB-SECOND WEBSOCKET FAN-OUT (<250ms EDGE)",
  "LOSSLESS RECONNECT REPLAY (?since=seq)",
  "ZERO-HALLUCINATION GROUNDED AI",
  "OVER PREDICTIONS (+10 EXACT · +3 ADJACENT)",
  "AI-MODERATED FAN CHAT (5 MSG / 10s)",
  "ALWAYS-LIVE 2.8s MATCH SIMULATOR",
  "OFFLINE PWA SCORECARD + VOICE ASK",
  "DURABLE OBJECTS + REDIS PUB/SUB READY",
];

export function LandingPage({
  matches,
  scorecard,
  balls,
  connectionState,
  lastSeq,
  theme,
  onToggleTheme,
  onEnterMatch,
  onInstallApp,
  isAppInstalled = false,
}: LandingPageProps) {
  const activeInn =
    scorecard?.innings.find((i) => i.innings === scorecard.currentInnings) ??
    scorecard?.innings[0];
  const latestBall = balls[balls.length - 1] ?? null;
  const recentBoundaries = balls
    .filter((b) => b.innings === (scorecard?.currentInnings ?? 1) && b.runsOffBat >= 1)
    .slice(-8);

  const trajectoryColor = latestBall?.isWicket
    ? "#F43F5E"
    : latestBall?.runsOffBat === 6
      ? "#FBBF24"
      : latestBall?.runsOffBat === 4
        ? "#10B981"
        : "#38BDF8";

  const trajectoryPath =
    latestBall?.runsOffBat === 6
      ? "M 150 158 Q 220 26 275 44"
      : latestBall?.runsOffBat === 4
        ? "M 150 158 Q 230 92 268 128"
        : latestBall?.isWicket
          ? "M 150 52 Q 152 108 150 162"
          : "M 150 158 Q 112 102 74 114";

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen overflow-hidden">
        {/* Ambient Animated Stadium Glow Backdrop */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <motion.div
            animate={{
              scale: [1, 1.12, 1],
              opacity: [0.32, 0.5, 0.32],
              rotate: [0, 15, 0],
            }}
            transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -left-32 -top-36 h-[460px] w-[460px] rounded-full bg-emerald-500/20 blur-[120px]"
          />
          <motion.div
            animate={{
              scale: [1.08, 0.96, 1.08],
              opacity: [0.22, 0.38, 0.22],
              rotate: [0, -18, 0],
            }}
            transition={{ duration: 15, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -right-28 top-24 h-[420px] w-[420px] rounded-full bg-amber-400/15 blur-[130px]"
          />
          <div className="stadium-grid-overlay absolute inset-0 opacity-30" />
        </div>

        {/* Landing Navigation */}
        <header className="header-glass sticky top-0 z-40 border-b backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <BrandLogo size={36} animated />
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-1.5 text-sm font-black tracking-tight sm:text-base">
                  <span className="truncate">Krikbuzz</span>
                  <span className="shrink-0 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                    Live
                  </span>
                </div>
                <p className="hidden text-[11px] text-muted-token sm:block">
                  Real-Time AI Match Centre
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-emerald-400 sm:inline-flex">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>{connectionState === "live" ? "WS LIVE" : "SYNCING"}</span>
                <span>· #{lastSeq}</span>
              </span>

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                className="surface-elevated inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted-token transition hover:border-emerald-500/40"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              {onInstallApp && (
                <button
                  type="button"
                  onClick={onInstallApp}
                  aria-label={isAppInstalled ? "App installed" : "Download Krikbuzz Live App"}
                  title={isAppInstalled ? "App installed on device" : "Download / Install as App"}
                  className="surface-elevated inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-emerald-400 transition hover:border-emerald-500/45 sm:px-3"
                >
                  {isAppInstalled ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">
                    {isAppInstalled ? "Installed" : "Install App"}
                  </span>
                </button>
              )}

              <motion.button
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => onEnterMatch("demo", "live")}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400 sm:px-3.5"
              >
                <span className="sm:hidden">Match Centre</span>
                <span className="hidden sm:inline">Open Match Centre</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </motion.button>
            </div>
          </div>
        </header>

        {/* Hero Section */}
        <main className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:pt-12">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left Copy & CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: "easeOut" }}
              className="space-y-6 lg:col-span-6"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.1, duration: 0.4 }}
                className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-400"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>ALWAYS-LIVE · SUB-SECOND WEBSOCKET HUB</span>
              </motion.div>

              <h1 className="text-4xl font-black tracking-tight sm:text-5xl lg:text-[54px] lg:leading-[1.06]">
                Every Ball.{" "}
                <span className="hero-gradient-text bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 bg-clip-text text-transparent">
                  Zero Latency.
                </span>{" "}
                Pure Cricket Intelligence.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-muted-token sm:text-base">
                Watch every delivery land in under a second, catch up seamlessly after network drops
                via monotonic sequence replay, predict overs for live leaderboard points, and ask
                a zero-hallucination AI analyst grounded strictly in stored ball data.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <motion.button
                  whileHover={{ scale: 1.02, y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={() => onEnterMatch("demo", "live")}
                  className="group relative inline-flex items-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 px-6 py-3.5 text-sm font-black text-slate-950 shadow-xl shadow-emerald-500/25 transition"
                >
                  <span className="relative z-10 flex items-center gap-2">
                    <Radio className="h-4 w-4 animate-pulse" />
                    <span>Enter Live Match Centre</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </motion.button>

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={() => onEnterMatch("demo", "ask")}
                  className="surface-card inline-flex items-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold transition hover:border-emerald-500/50"
                >
                  <Bot className="h-4 w-4 text-emerald-400" />
                  <span>Ask the Match AI</span>
                </motion.button>

                {onInstallApp && (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={onInstallApp}
                    className="surface-card inline-flex items-center gap-2 rounded-2xl border-emerald-500/35 px-5 py-3.5 text-sm font-bold text-emerald-400 transition hover:border-emerald-400"
                  >
                    {isAppInstalled ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    <span>{isAppInstalled ? "App Installed" : "Download App"}</span>
                  </motion.button>
                )}
              </div>

              {/* Micro KPI Strip */}
              <div className="grid grid-cols-3 gap-3 pt-2">
                {[
                  { value: "2.8s", label: "Auto Ball Cadence" },
                  { value: "50+", label: "Edge WS Clients <1s" },
                  { value: "0", label: "Missed Balls on Drop" },
                ].map((stat, idx) => (
                  <motion.div
                    key={stat.label}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.25 + idx * 0.08 }}
                    className="surface-card rounded-2xl p-3"
                  >
                    <div className="text-xl font-black tabular-nums text-emerald-400 sm:text-2xl">
                      {stat.value}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-muted-token">
                      {stat.label}
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>

            {/* Right Motion Graphics: Interactive Live Match Pitch Telemetry Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.12 }}
              className="lg:col-span-6"
            >
              <div className="surface-card relative overflow-hidden rounded-3xl p-5 shadow-2xl shadow-emerald-950/30">
                {/* Top Telemetry Bar */}
                <div className="flex items-center justify-between border-b border-slate-800/70 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-400">
                      <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                      LIVE TELEMETRY
                    </span>
                    <span className="text-xs font-semibold text-muted-token">
                      {scorecard ? `${scorecard.teamAShort} vs ${scorecard.teamBShort}` : "IND vs AUS"}
                    </span>
                  </div>
                  <span className="rounded-lg bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold tabular-nums text-emerald-400">
                    seq #{lastSeq}
                  </span>
                </div>

                {/* Live Animated SVG Stadium Pitch & Ball Trajectory Radar */}
                <div className="pitch-radar-box relative my-4 flex flex-col items-center justify-center rounded-2xl border border-emerald-500/25 bg-gradient-to-b from-[#0A1F24] via-[#0B1628] to-[#08101E] p-4 text-white">
                  <svg
                    viewBox="0 0 300 200"
                    className="h-44 w-full max-w-[320px]"
                    aria-label="Live cricket stadium ball trajectory animation"
                  >
                    {/* Outer Boundary Rope */}
                    <motion.ellipse
                      cx="150"
                      cy="104"
                      rx="132"
                      ry="84"
                      stroke="#10B981"
                      strokeOpacity="0.32"
                      strokeWidth="2"
                      strokeDasharray="6 4"
                      fill="rgba(16,185,129,0.06)"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 1.4, ease: "easeInOut" }}
                    />
                    {/* 30-yard Inner Circle */}
                    <ellipse
                      cx="150"
                      cy="104"
                      rx="76"
                      ry="48"
                      stroke="#94A3B8"
                      strokeOpacity="0.22"
                      strokeWidth="1.2"
                      fill="none"
                    />
                    {/* Pitch Strip */}
                    <rect
                      x="138"
                      y="58"
                      width="24"
                      height="92"
                      rx="4"
                      fill="#D97706"
                      fillOpacity="0.26"
                      stroke="#FBBF24"
                      strokeOpacity="0.45"
                      strokeWidth="1"
                    />
                    {/* Pulsing Crease Beacon */}
                    <motion.circle
                      cx="150"
                      cy="144"
                      r="7"
                      stroke={trajectoryColor}
                      strokeWidth="1.5"
                      fill="none"
                      animate={{ r: [6, 22], opacity: [0.85, 0] }}
                      transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }}
                    />

                    {/* Recent Shot Spokes inside Hero Radar */}
                    {recentBoundaries.map((b) => {
                      const { angleDeg } = mapShotToSector(b.shotType, b.seq);
                      const rad = ((angleDeg - 90) * Math.PI) / 180;
                      const scale = b.runsOffBat === 6 ? 0.96 : b.runsOffBat === 4 ? 0.88 : 0.52;
                      const x2 = 150 + Math.cos(rad) * 124 * scale;
                      const y2 = 104 + Math.sin(rad) * 76 * scale;
                      const spokeColor =
                        b.runsOffBat === 6 ? "#FBBF24" : b.runsOffBat === 4 ? "#10B981" : "#38BDF8";
                      return (
                        <line
                          key={`hero-spoke-${b.seq}`}
                          x1="150"
                          y1="142"
                          x2={x2}
                          y2={y2}
                          stroke={spokeColor}
                          strokeOpacity={0.32}
                          strokeWidth={b.runsOffBat >= 4 ? "1.6" : "1"}
                          strokeLinecap="round"
                        />
                      );
                    })}

                    {/* Kinetic Ball Flight Arc re-triggered per seq */}
                    <motion.path
                      key={`arc-${latestBall?.seq ?? 0}`}
                      d={trajectoryPath}
                      stroke={trajectoryColor}
                      strokeWidth="3"
                      strokeLinecap="round"
                      fill="none"
                      initial={{ pathLength: 0, opacity: 0.4 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ duration: 0.65, ease: "easeOut" }}
                    />

                    {/* Bowler & Crease Dots */}
                    <circle cx="150" cy="60" r="4" fill="#38BDF8" />
                    <circle cx="150" cy="146" r="4.5" fill="#10B981" />

                    {/* Animated Ball Marker */}
                    <motion.circle
                      key={`ball-dot-${latestBall?.seq ?? 0}`}
                      cx={latestBall?.runsOffBat === 6 ? 275 : latestBall?.runsOffBat === 4 ? 268 : latestBall?.isWicket ? 150 : 74}
                      cy={latestBall?.runsOffBat === 6 ? 44 : latestBall?.runsOffBat === 4 ? 128 : latestBall?.isWicket ? 162 : 114}
                      r="6"
                      fill={trajectoryColor}
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: [0, 1.35, 1], opacity: 1 }}
                      transition={{ delay: 0.45, duration: 0.4 }}
                    />
                  </svg>

                  {/* Live Score Overlay */}
                  <div className="mt-1 flex w-full flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                        {activeInn?.battingTeam ?? "India"} · Innings {scorecard?.currentInnings ?? 1}
                      </div>
                      <AnimatePresence mode="popLayout">
                        <motion.div
                          key={`${activeInn?.runs ?? 0}-${activeInn?.wickets ?? 0}-${activeInn?.overs ?? "0.0"}`}
                          initial={{ y: -6, opacity: 0 }}
                          animate={{ y: 0, opacity: 1 }}
                          exit={{ y: 6, opacity: 0 }}
                          transition={{ duration: 0.22 }}
                          className="flex items-baseline gap-2 tabular-nums"
                        >
                          <span className="text-3xl font-black">
                            {activeInn ? `${activeInn.runs}/${activeInn.wickets}` : "Live"}
                          </span>
                          <span className="text-xs text-slate-300">
                            ({activeInn?.overs ?? "0.0"} ov · CRR {activeInn?.runRate.toFixed(2) ?? "0.00"})
                          </span>
                        </motion.div>
                      </AnimatePresence>
                    </div>

                    <button
                      type="button"
                      onClick={() => onEnterMatch("demo", "live")}
                      className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-emerald-500 hover:text-slate-950"
                    >
                      Watch Ball-by-Ball →
                    </button>
                  </div>
                </div>

                {/* Latest Live Delivery Line */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={latestBall?.seq ?? "init"}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    transition={{ duration: 0.22 }}
                    className="surface-elevated flex items-start gap-2.5 rounded-xl p-3 text-xs"
                  >
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <p className="leading-relaxed">
                      {latestBall
                        ? latestBall.commentary
                        : "Connecting to live match stream via WebSocket..."}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          </div>

          {/* Infinite Scrolling Broadcast Ticker */}
          <div className="surface-card my-12 overflow-hidden rounded-2xl py-3">
            <div className="marquee-track flex w-max items-center gap-8 px-4 text-xs font-bold tracking-wider text-emerald-400">
              {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
                <span key={idx} className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  <span>{item}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Animated Bento Architecture Showcase */}
          <section aria-label="Core capabilities" className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                  Engineered for Match-Day Scale
                </p>
                <h2 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">
                  Built for 50+ Clients Now, Architected for 100k Fans
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onEnterMatch("demo", "live")}
                className="text-xs font-bold text-emerald-400 hover:underline"
              >
                Explore live workspace →
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  icon: RefreshCw,
                  title: "Lossless Replay (?since)",
                  desc: "Lose signal in a tunnel? Reconnect sends your last seq and replays missed balls in order before live pushes resume.",
                  tag: "M3 · Zero Gaps",
                  panel: "live" as const,
                },
                {
                  icon: Target,
                  title: "Over Predictions",
                  desc: "Lock 0–5, 6–10, or 11+ before each over starts. +10 exact, +3 adjacent, updated live on the leaderboard.",
                  tag: "M4 · Auto-Settled",
                  panel: "predict" as const,
                },
                {
                  icon: ShieldCheck,
                  title: "Zero-Hallucination AI",
                  desc: "Every commentary line & Ask-the-Match reply is verified against stored SQLite deliveries; unrecorded stats are refused.",
                  tag: "M6 · Grounded",
                  panel: "ask" as const,
                },
                {
                  icon: MessageSquare,
                  title: "Moderated Fan Chat",
                  desc: "Real-time fan rooms protected by a 5 msg / 10s rate limit and LLM safety moderation (HTTP 422 on abuse).",
                  tag: "M5 · Guarded",
                  panel: "chat" as const,
                },
              ].map((card, i) => {
                const Icon = card.icon;
                return (
                  <motion.button
                    key={card.title}
                    type="button"
                    onClick={() => onEnterMatch("demo", card.panel)}
                    initial={{ opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.25 }}
                    transition={{ duration: 0.4, delay: i * 0.07 }}
                    whileHover={{ y: -4, transition: { duration: 0.18 } }}
                    className="surface-card group flex flex-col justify-between rounded-2xl p-5 text-left transition hover:border-emerald-500/50"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 transition group-hover:scale-110">
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="rounded-full bg-slate-800/70 px-2.5 py-0.5 text-[10px] font-bold uppercase text-muted-token">
                          {card.tag}
                        </span>
                      </div>
                      <h3 className="mt-4 text-base font-bold">{card.title}</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-muted-token">
                        {card.desc}
                      </p>
                    </div>
                    <div className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                      <span>Try live</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </section>

          {/* Active Matches Launchpad */}
          <section aria-label="Live matches" className="mt-12 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-400">
              <Wifi className="h-4 w-4" />
              <span>Live Matches Ready to Watch</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(matches.length > 0
                ? matches
                : [
                    {
                      id: "demo",
                      title: "Always-Live Demo Match",
                      series: "Krikbuzz Champions Series",
                      venue: "Wankhede Stadium, Mumbai",
                      teamA: "India",
                      teamB: "Australia",
                      teamAShort: "IND",
                      teamBShort: "AUS",
                      isAlwaysLive: true,
                    } as MatchInfo,
                  ]
              ).map((m) => (
                <motion.button
                  key={m.id}
                  type="button"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => onEnterMatch(m.id, "live")}
                  className="surface-card flex items-center justify-between gap-4 rounded-2xl p-4 text-left transition hover:border-emerald-500/50"
                >
                  <div>
                    <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-400">
                      <Activity className="h-3.5 w-3.5" />
                      <span>{m.isAlwaysLive ? "ALWAYS LIVE · 2.8s LOOP" : "LIVE MATCH"}</span>
                      <span className="text-muted-token">· {m.id}</span>
                    </div>
                    <div className="mt-1 text-base font-extrabold">
                      {m.teamA} vs {m.teamB}
                    </div>
                    <div className="text-xs text-muted-token">
                      {m.series} · {m.venue}
                    </div>
                    {m.scoreSummary?.innings1 && (
                      <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] font-bold tabular-nums text-emerald-400">
                        <span>
                          {m.scoreSummary.innings1.team} {m.scoreSummary.innings1.runs}/
                          {m.scoreSummary.innings1.wickets} ({m.scoreSummary.innings1.overs})
                        </span>
                        {m.scoreSummary.innings2 && (
                          <span className="text-amber-400">
                            · {m.scoreSummary.innings2.team} {m.scoreSummary.innings2.runs}/
                            {m.scoreSummary.innings2.wickets} ({m.scoreSummary.innings2.overs})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </motion.button>
              ))}
            </div>
          </section>
        </main>
      </div>
    </MotionConfig>
  );
}
