import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  ClipboardList,
  MessageSquare,
  RefreshCw,
  Shield,
  Target,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { runMonteCarloMatchSim } from "../shared/cricket.ts";
import type { BallEvent, MatchInfo, PublicUser } from "../shared/types.ts";
import { AdminControls } from "./components/AdminControls.tsx";
import { AskMatchPanel } from "./components/AskMatchPanel.tsx";
import { AuthModal } from "./components/AuthModal.tsx";
import { BallFeed } from "./components/BallFeed.tsx";
import { SpidercamBackgroundCanvas } from "./components/BroadcastThemeCanvas.tsx";
import { FanChatPanel } from "./components/FanChatPanel.tsx";
import { HeaderBar } from "./components/HeaderBar.tsx";
import { LandingPage } from "./components/LandingPage.tsx";
import { PredictionsPanel } from "./components/PredictionsPanel.tsx";
import { ScorecardPanel } from "./components/ScorecardPanel.tsx";
import { ScoreboardHero } from "./components/ScoreboardHero.tsx";
import { SystemInspectorModal } from "./components/SystemInspectorModal.tsx";
import { ThemedBroadcastHero } from "./components/ThemedBroadcastHero.tsx";
import { useMatchSocket } from "./hooks/useMatchSocket.ts";
import { api, loadStoredAuth, saveStoredAuth } from "./lib/api.ts";
import {
  getTeamColor,
  readStoredNightRed,
  readStoredUiTheme,
  saveStoredNightRed,
  saveStoredUiTheme,
  type UiThemeId,
} from "./lib/themes.ts";

type MobileTab = "live" | "scorecard" | "predict" | "chat" | "ask";
type LeftDesktopTab = "live" | "scorecard" | "admin";
type RightDesktopTab = "predict" | "chat" | "ask";

export function App() {
  const [view, setView] = useState<"landing" | "match">(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.get("view") === "live" || window.location.hash === "#live") return "match";
    }
    return "landing";
  });
  const [matches, setMatches] = useState<MatchInfo[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string>("demo");
  const [user, setUser] = useState<PublicUser | null>(() => loadStoredAuth().user);
  const [token, setToken] = useState<string | null>(() => loadStoredAuth().token);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [systemModalOpen, setSystemModalOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [uiTheme, setUiTheme] = useState<UiThemeId>(() => readStoredUiTheme());
  const [nightRed, setNightRed] = useState<boolean>(() => readStoredNightRed());
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);
  const [wicketToast, setWicketToast] = useState<string | null>(null);
  const [predictionRefresh, setPredictionRefresh] = useState(0);

  const [mobileTab, setMobileTab] = useState<MobileTab>("live");
  const [leftTab, setLeftTab] = useState<LeftDesktopTab>("live");
  const [rightTab, setRightTab] = useState<RightDesktopTab>("predict");

  useEffect(() => {
    document.documentElement.classList.toggle("light", theme === "light");
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    saveStoredUiTheme(uiTheme);
    document.documentElement.setAttribute("data-ui-theme", view === "match" ? uiTheme : "existing");
  }, [uiTheme, view]);

  useEffect(() => {
    saveStoredNightRed(nightRed);
    const activeNight =
      view === "match" && nightRed && (uiTheme === "33" || uiTheme === "27" || uiTheme === "25");
    document.documentElement.setAttribute("data-night-red", activeNight ? "true" : "false");
  }, [nightRed, uiTheme, view]);

  // Verify stored JWT on boot
  useEffect(() => {
    if (!token) return;
    api
      .me(token)
      .then((res) => {
        setUser(res.user);
        saveStoredAuth(token, res.user);
      })
      .catch(() => {
        setUser(null);
        setToken(null);
        saveStoredAuth(null, null);
      });
  }, [token]);

  useEffect(() => {
    api
      .listMatches()
      .then((res) => setMatches(res.matches))
      .catch(() => {});
  }, [selectedMatchId]);

  const handleWicket = useCallback(
    (ball: BallEvent) => {
      const alertText = `WICKET! ${ball.dismissedBatter ?? ball.striker} (${ball.wicketType ?? "out"}) by ${ball.bowler} — ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}`;
      setWicketToast(alertText);
      window.setTimeout(() => setWicketToast(null), 5500);

      if (!wicketAlertsEnabled) return;
      if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: "WICKET_ALERT",
          seq: ball.seq,
          title: `WICKET! ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}`,
          body: alertText,
        });
      } else if ("Notification" in window && Notification.permission === "granted") {
        new Notification(`WICKET! ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}`, {
          body: alertText,
          icon: "/icon.svg",
        });
      }
    },
    [wicketAlertsEnabled]
  );

  const handleOverSettled = useCallback(() => {
    setPredictionRefresh((n) => n + 1);
  }, []);

  const {
    loading,
    error,
    offlineCachedAt,
    connectionState,
    match,
    scorecard,
    balls,
    inningsSummaries,
    leaderboard,
    chat,
    lastSeq,
    replayedCount,
    floatingReactions,
    isSimulatingDrop,
    dropCountdownSec,
    replayBanner,
    ledgerStatus,
    dismissReplayBanner,
    simulateNetworkDrop,
    sendReaction,
    refreshSnapshot,
    reconnectNow,
  } = useMatchSocket({
    matchId: selectedMatchId,
    onWicket: handleWicket,
    onOverSettled: handleOverSettled,
  });

  const monteCarlo = useMemo(
    () => (scorecard ? runMonteCarloMatchSim(scorecard, 1500) : null),
    [scorecard]
  );

  const syncedMatches = matches.map((m) =>
    m.id === selectedMatchId && scorecard
      ? {
          ...m,
          teamA: scorecard.teamA,
          teamB: scorecard.teamB,
          teamAShort: scorecard.teamAShort,
          teamBShort: scorecard.teamBShort,
        }
      : m
  );

  const handleToggleWicketAlerts = async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      return;
    }
    if (!("Notification" in window)) {
      setWicketToast("Browser notifications are unavailable; in-app wicket banners remain active.");
      setWicketAlertsEnabled(true);
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      setWicketAlertsEnabled(true);
      const endpoint = `local-sw://${window.location.host}/${selectedMatchId}/${Date.now()}`;
      void api.subscribePush(selectedMatchId, endpoint, token).catch(() => {});
    } else {
      setWicketToast("Notification permission denied; using in-app wicket alerts instead.");
      window.setTimeout(() => setWicketToast(null), 4000);
    }
  };

  const handleAuthSuccess = (nextToken: string, nextUser: PublicUser) => {
    setToken(nextToken);
    setUser(nextUser);
    saveStoredAuth(nextToken, nextUser);
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    saveStoredAuth(null, null);
  };

  const handleEnterMatch = useCallback(
    (matchId?: string, panel?: "live" | "scorecard" | "predict" | "chat" | "ask") => {
      if (matchId) setSelectedMatchId(matchId);
      if (panel === "scorecard") {
        setLeftTab("scorecard");
        setMobileTab("scorecard");
      } else if (panel === "predict") {
        setRightTab("predict");
        setMobileTab("predict");
      } else if (panel === "chat") {
        setRightTab("chat");
        setMobileTab("chat");
      } else if (panel === "ask") {
        setRightTab("ask");
        setMobileTab("ask");
      } else {
        setLeftTab("live");
        setMobileTab("live");
      }
      setView("match");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    []
  );

  if (view === "landing") {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="landing"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <LandingPage
            matches={syncedMatches}
            scorecard={scorecard}
            balls={balls}
            connectionState={connectionState}
            lastSeq={lastSeq}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            onEnterMatch={handleEnterMatch}
          />
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <motion.div
      key="match-centre"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="relative min-h-screen pb-20 lg:pb-8"
    >
      {uiTheme === "25" && (
        <SpidercamBackgroundCanvas
          latestBall={balls[balls.length - 1] ?? null}
          colorA={getTeamColor(scorecard?.teamAShort, "#0A66C2")}
          colorB={getTeamColor(scorecard?.teamBShort, "#EAB308")}
          nightRed={nightRed}
        />
      )}
      <HeaderBar
        matches={syncedMatches}
        selectedMatchId={selectedMatchId}
        onSelectMatch={setSelectedMatchId}
        uiTheme={uiTheme}
        onSelectUiTheme={setUiTheme}
        onGoHome={() => setView("landing")}
        connectionState={connectionState}
        lastSeq={lastSeq}
        replayedCount={replayedCount}
        onReconnect={reconnectNow}
        onSimulateDrop={() => void simulateNetworkDrop(6)}
        isSimulatingDrop={isSimulatingDrop}
        dropCountdownSec={dropCountdownSec}
        onOpenSystemModal={() => setSystemModalOpen(true)}
        ledgerVerified={ledgerStatus.valid && ledgerStatus.verifiedLinks > 0}
        wicketAlertsEnabled={wicketAlertsEnabled}
        onToggleWicketAlerts={() => void handleToggleWicketAlerts()}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      {replayBanner && (
        <div
          role="status"
          aria-live="polite"
          className="relative z-10 mx-auto mt-3 max-w-7xl px-3 sm:px-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-300 shadow-lg">
            <span>
              Lossless Replay Complete: Recovered {replayBanner.replayed} missed ball(s) (#
              {replayBanner.fromSeq} -&gt; #{replayBanner.toSeq}) in order via /ws?since=seq
            </span>
            <button
              type="button"
              onClick={dismissReplayBanner}
              className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold hover:bg-emerald-500/30"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {wicketToast && (
        <div
          role="status"
          aria-live="assertive"
          className="relative z-10 mx-auto mt-3 max-w-7xl px-3 sm:px-5"
        >
          <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200 shadow-lg">
            {wicketToast}
          </div>
        </div>
      )}

      <main className="relative z-10 mx-auto mt-4 max-w-7xl space-y-4 px-3 sm:px-5">
        {loading && !scorecard ? (
          <div className="space-y-3">
            <div className="surface-card h-44 animate-pulse rounded-2xl" />
            <div className="surface-card h-72 animate-pulse rounded-2xl" />
          </div>
        ) : error && !scorecard ? (
          <div
            role="alert"
            className="surface-card flex flex-col items-center justify-center gap-3 rounded-2xl p-8 text-center"
          >
            <p className="text-sm font-semibold text-rose-400">{error}</p>
            <button
              type="button"
              onClick={() => void refreshSnapshot()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : scorecard ? (
          <>
            {uiTheme === "existing" ? (
              <ScoreboardHero
                match={match}
                scorecard={scorecard}
                balls={balls}
                inningsSummaries={inningsSummaries}
                offlineCachedAt={offlineCachedAt}
                floatingReactions={floatingReactions}
                onSendReaction={(emoji) => sendReaction(emoji, user?.name ?? "Fan")}
                monteCarlo={monteCarlo}
              />
            ) : (
              <ThemedBroadcastHero
                themeId={uiTheme}
                match={match}
                scorecard={scorecard}
                balls={balls}
                inningsSummaries={inningsSummaries}
                offlineCachedAt={offlineCachedAt}
                floatingReactions={floatingReactions}
                onSendReaction={(emoji) => sendReaction(emoji, user?.name ?? "Fan")}
                monteCarlo={monteCarlo}
                nightRed={nightRed}
                onToggleNightRed={() => setNightRed((v) => !v)}
              />
            )}

            {/* Desktop Bento Split (lg+) */}
            <div className="hidden gap-4 lg:grid lg:grid-cols-12">
              {/* Left 7 cols: Live Commentary / Scorecard / Admin */}
              <div className="surface-card rounded-2xl p-4 lg:col-span-7">
                <div className="mb-3 flex items-center justify-between border-b border-slate-800/70 pb-2.5">
                  <div className="flex gap-1.5" role="tablist" aria-label="Match centre view">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={leftTab === "live"}
                      onClick={() => setLeftTab("live")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        leftTab === "live"
                          ? "bg-emerald-500 text-slate-950"
                          : "surface-elevated text-muted-token hover:text-slate-100"
                      }`}
                    >
                      <Activity className="h-3.5 w-3.5" />
                      <span>Ball-by-Ball</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={leftTab === "scorecard"}
                      onClick={() => setLeftTab("scorecard")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        leftTab === "scorecard"
                          ? "bg-emerald-500 text-slate-950"
                          : "surface-elevated text-muted-token hover:text-slate-100"
                      }`}
                    >
                      <ClipboardList className="h-3.5 w-3.5" />
                      <span>Scorecard</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={leftTab === "admin"}
                      onClick={() => setLeftTab("admin")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        leftTab === "admin"
                          ? "bg-amber-400 text-slate-950"
                          : "surface-elevated text-muted-token hover:text-slate-100"
                      }`}
                    >
                      <Shield className="h-3.5 w-3.5" />
                      <span>Simulator</span>
                    </button>
                  </div>
                  <span className="text-[11px] tabular-nums text-muted-token">
                    {balls.length} balls in cycle
                  </span>
                </div>

                <div className="max-h-[540px] overflow-y-auto pr-1">
                  {leftTab === "live" && <BallFeed balls={balls} loading={loading} />}
                  {leftTab === "scorecard" && (
                    <ScorecardPanel scorecard={scorecard} balls={balls} monteCarlo={monteCarlo} />
                  )}
                  {leftTab === "admin" && (
                    <AdminControls
                      matchId={selectedMatchId}
                      scorecard={scorecard}
                      user={user}
                      token={token}
                      onOpenAuth={() => setAuthModalOpen(true)}
                      onAfterSimulate={() => void refreshSnapshot()}
                    />
                  )}
                </div>
              </div>

              {/* Right 5 cols: Predictions / Chat / Ask the Match */}
              <div className="surface-card rounded-2xl p-4 lg:col-span-5">
                <div className="mb-3 flex gap-1.5 border-b border-slate-800/70 pb-2.5" role="tablist" aria-label="Interactive fan panels">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === "predict"}
                    onClick={() => setRightTab("predict")}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      rightTab === "predict"
                        ? "bg-emerald-500 text-slate-950"
                        : "surface-elevated text-muted-token hover:text-slate-100"
                    }`}
                  >
                    <Target className="h-3.5 w-3.5" />
                    <span>Predict</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === "chat"}
                    onClick={() => setRightTab("chat")}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      rightTab === "chat"
                        ? "bg-emerald-500 text-slate-950"
                        : "surface-elevated text-muted-token hover:text-slate-100"
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Fan Chat</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === "ask"}
                    onClick={() => setRightTab("ask")}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      rightTab === "ask"
                        ? "bg-emerald-500 text-slate-950"
                        : "surface-elevated text-muted-token hover:text-slate-100"
                    }`}
                  >
                    <Bot className="h-3.5 w-3.5" />
                    <span>Ask Match</span>
                  </button>
                </div>

                {rightTab === "predict" && (
                  <PredictionsPanel
                    matchId={selectedMatchId}
                    scorecard={scorecard}
                    leaderboard={leaderboard}
                    user={user}
                    token={token}
                    onOpenAuth={() => setAuthModalOpen(true)}
                    refreshTrigger={predictionRefresh}
                    monteCarlo={monteCarlo}
                  />
                )}
                {rightTab === "chat" && (
                  <FanChatPanel
                    matchId={selectedMatchId}
                    messages={chat}
                    user={user}
                    token={token}
                    onOpenAuth={() => setAuthModalOpen(true)}
                  />
                )}
                {rightTab === "ask" && <AskMatchPanel matchId={selectedMatchId} />}
              </div>
            </div>

            {/* Mobile View (< lg) */}
            <div className="surface-card rounded-2xl p-3.5 lg:hidden">
              {mobileTab === "live" && (
                <div className="space-y-4">
                  <BallFeed balls={balls} loading={loading} />
                  <AdminControls
                    matchId={selectedMatchId}
                    scorecard={scorecard}
                    user={user}
                    token={token}
                    onOpenAuth={() => setAuthModalOpen(true)}
                    onAfterSimulate={() => void refreshSnapshot()}
                  />
                </div>
              )}
              {mobileTab === "scorecard" && (
                <ScorecardPanel scorecard={scorecard} balls={balls} monteCarlo={monteCarlo} />
              )}
              {mobileTab === "predict" && (
                <PredictionsPanel
                  matchId={selectedMatchId}
                  scorecard={scorecard}
                  leaderboard={leaderboard}
                  user={user}
                  token={token}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  refreshTrigger={predictionRefresh}
                  monteCarlo={monteCarlo}
                />
              )}
              {mobileTab === "chat" && (
                <FanChatPanel
                  matchId={selectedMatchId}
                  messages={chat}
                  user={user}
                  token={token}
                  onOpenAuth={() => setAuthModalOpen(true)}
                />
              )}
              {mobileTab === "ask" && <AskMatchPanel matchId={selectedMatchId} />}
            </div>
          </>
        ) : null}
      </main>

      {/* Mobile Sticky Bottom Navigation */}
      <nav
        aria-label="Mobile sections"
        className="header-glass fixed inset-x-0 bottom-0 z-40 border-t px-2 py-1.5 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {(
            [
              { id: "live", label: "Live", icon: Activity },
              { id: "scorecard", label: "Card", icon: ClipboardList },
              { id: "predict", label: "Predict", icon: Target },
              { id: "chat", label: "Chat", icon: MessageSquare },
              { id: "ask", label: "Ask AI", icon: Bot },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMobileTab(item.id)}
                className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-semibold transition ${
                  active ? "bg-emerald-500/15 text-emerald-400" : "text-muted-token"
                }`}
              >
                <Icon className="mb-0.5 h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
      <SystemInspectorModal
        open={systemModalOpen}
        onClose={() => setSystemModalOpen(false)}
        matchId={selectedMatchId}
        lastSeq={lastSeq}
        connectionState={connectionState}
        replayedCount={replayedCount}
        ledgerStatus={ledgerStatus}
      />
    </motion.div>
  );
}
export default App;
