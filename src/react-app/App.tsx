import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Maximize2,
  Minimize2,
  RefreshCw,
  Shield,
  Target,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { formatBallBadge, runMonteCarloMatchSim } from "../shared/cricket.ts";
import type { BallEvent, MatchInfo, PublicUser } from "../shared/types.ts";
import { AdminControls } from "./components/AdminControls.tsx";
import { BallFeed } from "./components/BallFeed.tsx";
import { HeaderBar } from "./components/HeaderBar.tsx";
import { MobileMatchShell } from "./components/MobileMatchShell.tsx";
import { PredictionsPanel } from "./components/PredictionsPanel.tsx";
import { ScorecardPanel } from "./components/ScorecardPanel.tsx";
import { ScoreboardHero } from "./components/ScoreboardHero.tsx";
import { useMatchSocket } from "./hooks/useMatchSocket.ts";
import { usePwaInstall } from "./hooks/usePwaInstall.ts";
import {
  api,
  loadOfflineMatches,
  loadStoredAuth,
  saveOfflineMatches,
  saveStoredAuth,
} from "./lib/api.ts";
import { playBallSfx, playSfxTogglePing, preloadCricketSfx } from "./lib/cricketSfx.ts";
import { applyDocumentTheme, getThemeOption, loadSavedTheme, type ThemeId } from "./lib/themes.ts";

const LandingPage = lazy(() =>
  import("./components/LandingPage.tsx").then((m) => ({ default: m.LandingPage }))
);
const AuthModal = lazy(() =>
  import("./components/AuthModal.tsx").then((m) => ({ default: m.AuthModal }))
);
const DesktopMessagingDock = lazy(() =>
  import("./components/DesktopMessagingDock.tsx").then((m) => ({
    default: m.DesktopMessagingDock,
  }))
);
const InstallAppModal = lazy(() =>
  import("./components/InstallAppModal.tsx").then((m) => ({ default: m.InstallAppModal }))
);
const ShareCardModal = lazy(() =>
  import("./components/ShareCardModal.tsx").then((m) => ({ default: m.ShareCardModal }))
);
const SystemInspectorModal = lazy(() =>
  import("./components/SystemInspectorModal.tsx").then((m) => ({
    default: m.SystemInspectorModal,
  }))
);

type LeftDesktopTab = "scorecard" | "admin";

const WICKET_ALERTS_KEY = "krikbuzz_wicket_alerts_v1";
const SFX_KEY = "krikbuzz_sfx_v1";

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buf = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buf);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return buf;
}

export function App() {
  const [view, setView] = useState<"landing" | "match">(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.get("view") === "live" || window.location.hash === "#live") return "match";
    }
    return "landing";
  });
  const [matches, setMatches] = useState<MatchInfo[]>(() => loadOfflineMatches());
  const [selectedMatchId, setSelectedMatchId] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const m = new URLSearchParams(window.location.search).get("match");
      if (m && m.trim()) return m.trim();
    }
    return "demo";
  });
  const [user, setUser] = useState<PublicUser | null>(() => loadStoredAuth().user);
  const [token, setToken] = useState<string | null>(() => loadStoredAuth().token);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [systemModalOpen, setSystemModalOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeId>(() => loadSavedTheme());
  const [sfxEnabled, setSfxEnabled] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(SFX_KEY) === "1";
  });
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(() => {
    if (typeof window === "undefined") return false;
    return (
      "Notification" in window &&
      Notification.permission === "granted" &&
      localStorage.getItem(WICKET_ALERTS_KEY) === "1"
    );
  });
  const [wicketToast, setWicketToast] = useState<string | null>(null);
  const [predictionRefresh, setPredictionRefresh] = useState(0);

  const [mobilePage, setMobilePage] = useState<number>(0);
  const [mobileAskOpen, setMobileAskOpen] = useState<boolean>(false);
  const [leftTab, setLeftTab] = useState<LeftDesktopTab>("scorecard");
  const [desktopBallFeedOpen, setDesktopBallFeedOpen] = useState(false);
  const [desktopScorecardWide, setDesktopScorecardWide] = useState(false);
  const [dockChatOpen, setDockChatOpen] = useState(false);
  const [dockAskOpen, setDockAskOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 768px)").matches : true
  );
  const pwaInstall = usePwaInstall();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (ev: MediaQueryListEvent) => setIsDesktop(ev.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    applyDocumentTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (sfxEnabled) {
      preloadCricketSfx();
    }
  }, [sfxEnabled]);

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
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    api
      .listMatches()
      .then((res) => {
        setMatches(res.matches);
        saveOfflineMatches(res.matches);
      })
      .catch(() => {});
  }, [selectedMatchId]);

  const handleLiveBall = useCallback(
    (ball: BallEvent) => {
      if (sfxEnabled) {
        playBallSfx(ball);
      }
    },
    [sfxEnabled]
  );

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
          tag: `wicket-${ball.seq}`,
          url: `/?view=live&match=${encodeURIComponent(selectedMatchId)}`,
          title: `WICKET! ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}`,
          body: alertText,
        });
      } else if ("Notification" in window && Notification.permission === "granted") {
        new Notification(`WICKET! ${ball.battingTeam} ${ball.teamScore}/${ball.teamWickets}`, {
          body: alertText,
          icon: "/icon-192.png",
          tag: `wicket-${ball.seq}`,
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
    slaTelemetry,
    dismissReplayBanner,
    simulateNetworkDrop,
    sendReaction,
    refreshSnapshot,
    reconnectNow,
  } = useMatchSocket({
    matchId: selectedMatchId,
    onBall: handleLiveBall,
    onWicket: handleWicket,
    onOverSettled: handleOverSettled,
  });

  const handleToggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    if (next) {
      localStorage.setItem(SFX_KEY, "1");
      playSfxTogglePing();
    } else {
      localStorage.removeItem(SFX_KEY);
    }
  };

  const monteCarlo = useMemo(
    () => (scorecard ? runMonteCarloMatchSim(scorecard, isDesktop ? 800 : 400) : null),
    [scorecard, isDesktop]
  );

  const syncedMatches = useMemo(
    () =>
      matches.map((m) =>
        m.id === selectedMatchId && scorecard
          ? {
              ...m,
              teamA: scorecard.teamA,
              teamB: scorecard.teamB,
              teamAShort: scorecard.teamAShort,
              teamBShort: scorecard.teamBShort,
            }
          : m
      ),
    [matches, selectedMatchId, scorecard]
  );

  const showWicketToast = useCallback((msg: string, durationMs = 4500) => {
    setWicketToast(msg);
    window.setTimeout(() => setWicketToast(null), durationMs);
  }, []);

  // Keep active Web Push subscription synced to whichever match the user is following
  useEffect(() => {
    if (!wicketAlertsEnabled || typeof window === "undefined") return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (!sub) return;
        const json = sub.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;
        return api.subscribePush(
          selectedMatchId,
          { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
          token
        );
      })
      .catch(() => {});
  }, [wicketAlertsEnabled, selectedMatchId, token]);

  const handleToggleWicketAlerts = async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      localStorage.removeItem(WICKET_ALERTS_KEY);
      try {
        if ("serviceWorker" in navigator && "PushManager" in window) {
          const reg = await navigator.serviceWorker.ready;
          const existing = await reg.pushManager.getSubscription();
          if (existing) {
            await api.unsubscribePush(existing.endpoint).catch(() => {});
            await existing.unsubscribe().catch(() => {});
          }
        }
      } catch {
        // Ignore cleanup failure
      }
      showWicketToast("Wicket push notifications disabled.", 3000);
      return;
    }

    if (!("Notification" in window)) {
      showWicketToast("Browser notifications unavailable here; in-app wicket banners remain active.");
      setWicketAlertsEnabled(true);
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      showWicketToast("Notification permission denied; using in-app wicket alerts instead.", 4000);
      return;
    }

    setWicketAlertsEnabled(true);
    localStorage.setItem(WICKET_ALERTS_KEY, "1");

    if ("serviceWorker" in navigator && "PushManager" in window) {
      try {
        const [reg, vapid] = await Promise.all([
          navigator.serviceWorker.ready,
          api.getVapidPublicKey(),
        ]);
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
          });
        }
        const json = sub.toJSON();
        if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
          await api.subscribePush(
            selectedMatchId,
            {
              endpoint: json.endpoint,
              keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
            },
            token
          );
          showWicketToast(
            `Background Web Push active for ${selectedMatchId.toUpperCase()} wickets (works even if tab is closed).`,
            5000
          );
          return;
        }
      } catch {
        // Fall through to local service-worker notification mode if push service rejects (e.g. restrictive profile)
      }
    }

    const endpoint = `local-sw://${window.location.host}/${selectedMatchId}/${Date.now()}`;
    void api.subscribePush(selectedMatchId, endpoint, token).catch(() => {});
    const isIosSafariTab =
      pwaInstall.isIos && !pwaInstall.isInstalled;
    showWicketToast(
      isIosSafariTab
        ? "In-app & SW wicket alerts ON. On iPhone/iPad, tap Share -> Add to Home Screen for closed-app Web Push."
        : "Active-tab Service Worker wicket notifications ON.",
      5000
    );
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
      setLeftTab("scorecard");
      if (panel === "scorecard") {
        setMobilePage(1);
        setMobileAskOpen(false);
      } else if (panel === "predict") {
        setMobilePage(2);
        setMobileAskOpen(false);
      } else if (panel === "chat") {
        setDockChatOpen(true);
        setMobilePage(3);
        setMobileAskOpen(false);
      } else if (panel === "ask") {
        setDockAskOpen(true);
        setMobilePage(0);
        setMobileAskOpen(true);
      } else {
        setMobilePage(0);
        setMobileAskOpen(false);
      }
      setView("match");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    []
  );

  const installModal = pwaInstall.installModalOpen ? (
    <Suspense fallback={null}>
      <InstallAppModal
        open={pwaInstall.installModalOpen}
        onClose={() => pwaInstall.setInstallModalOpen(false)}
        isInstalled={pwaInstall.isInstalled}
        isIos={pwaInstall.isIos}
        canNativeInstall={pwaInstall.canNativeInstall}
        statusNote={pwaInstall.installStatusNote}
        onRetryNativePrompt={() => void pwaInstall.triggerInstall()}
      />
    </Suspense>
  ) : null;

  if (view === "landing") {
    return (
      <>
        <AnimatePresence mode="wait">
          <motion.div
            key="landing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Suspense fallback={<div className="min-h-screen" />}>
              <LandingPage
                matches={syncedMatches}
                scorecard={scorecard}
                balls={balls}
                connectionState={connectionState}
                lastSeq={lastSeq}
                theme={theme}
                onSelectTheme={setTheme}
                onEnterMatch={handleEnterMatch}
                onInstallApp={() => void pwaInstall.triggerInstall()}
                isAppInstalled={pwaInstall.isInstalled}
              />
            </Suspense>
          </motion.div>
        </AnimatePresence>
        {installModal}
      </>
    );
  }

  const isMobileMatchLock = !isDesktop && Boolean(scorecard);

  return (
    <motion.div
      key="match-centre"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className={
        isMobileMatchLock
          ? "flex h-[100dvh] flex-col overflow-hidden"
          : "min-h-screen pb-8 md:pb-16"
      }
    >
      <HeaderBar
        matches={syncedMatches}
        selectedMatchId={selectedMatchId}
        onSelectMatch={setSelectedMatchId}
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
        onSelectTheme={setTheme}
        onInstallApp={() => void pwaInstall.triggerInstall()}
        isAppInstalled={pwaInstall.isInstalled}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      {replayBanner && (
        <div
          role="status"
          aria-live="polite"
          className="mx-auto mt-2 w-full max-w-7xl shrink-0 px-3 sm:mt-3 sm:px-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 shadow-lg">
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
          className="mx-auto mt-2 w-full max-w-7xl shrink-0 px-3 sm:mt-3 sm:px-5"
        >
          <div className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-200 shadow-lg">
            {wicketToast}
          </div>
        </div>
      )}

      <main
        className={
          isMobileMatchLock
            ? "flex w-full flex-1 min-h-0 flex-col overflow-hidden"
            : "mx-auto mt-3 max-w-7xl space-y-3 px-3 sm:mt-4 sm:space-y-4 sm:px-5 md:max-w-[1440px]"
        }
      >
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
            {/* Desktop View (md+): Unchanged ScoreboardHero + Collapsible Ball-by-Ball + Expanded Scorecard */}
            <div className="hidden space-y-4 md:block">
              <ScoreboardHero
                match={match}
                scorecard={scorecard}
                balls={balls}
                inningsSummaries={inningsSummaries}
                offlineCachedAt={offlineCachedAt}
                isOffline={connectionState === "offline"}
                onRetryConnection={() => {
                  void refreshSnapshot().then(() => reconnectNow());
                }}
                floatingReactions={floatingReactions}
                onSendReaction={(emoji) => sendReaction(emoji, user?.name ?? "Fan")}
                monteCarlo={monteCarlo}
                sfxEnabled={sfxEnabled}
                onToggleSfx={handleToggleSfx}
                onShareCard={() => setShareModalOpen(true)}
                slaTelemetry={slaTelemetry}
                onOpenSystemModal={() => setSystemModalOpen(true)}
              />

              {/* Collapsible Ball-by-Ball Strip (default collapsed) */}
              <section
                aria-label="Collapsible ball-by-ball feed"
                className="surface-card rounded-2xl px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => setDesktopBallFeedOpen((prev) => !prev)}
                  aria-expanded={desktopBallFeedOpen}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-400">
                      <Activity className="h-3.5 w-3.5" />
                      <span>Ball-by-Ball</span>
                    </span>
                    {balls.length > 0 ? (
                      (() => {
                        const latest = balls[balls.length - 1];
                        return (
                          <p className="min-w-0 truncate text-xs text-muted-token">
                            <span className="font-mono font-bold text-emerald-400">
                              {latest.overDisplay}
                            </span>{" "}
                            <span className="mx-1 rounded bg-slate-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold">
                              {formatBallBadge(latest)}
                            </span>
                            <span>
                              {latest.bowler} to {latest.striker} — {latest.commentary}
                            </span>
                          </p>
                        );
                      })()
                    ) : (
                      <span className="text-xs text-muted-token">
                        Waiting for live deliveries…
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2 text-xs font-semibold text-muted-token">
                    <span className="tabular-nums">{balls.length} balls</span>
                    <span className="surface-elevated inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px]">
                      <span>{desktopBallFeedOpen ? "Collapse" : "Expand Feed"}</span>
                      {desktopBallFeedOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </span>
                  </div>
                </button>

                {desktopBallFeedOpen && (
                  <div className="mt-3 max-h-[420px] overflow-y-auto border-t border-slate-500/15 pt-3 pr-1">
                    <BallFeed balls={balls} loading={loading} />
                  </div>
                )}
              </section>

              {/* Horizontally Expanded Scorecard (Default Open) + Predict Rail */}
              <div className="grid grid-cols-12 gap-4">
                <div
                  className={`surface-card rounded-2xl p-4 ${
                    desktopScorecardWide ? "col-span-12" : "col-span-8"
                  }`}
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/35 pb-2.5">
                    <div className="flex gap-1.5" role="tablist" aria-label="Match centre view">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={leftTab === "scorecard"}
                        onClick={() => setLeftTab("scorecard")}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          leftTab === "scorecard"
                            ? "bg-emerald-500 text-slate-950"
                            : "surface-elevated text-muted-token hover:text-emerald-400"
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
                            : "surface-elevated text-muted-token hover:text-amber-300"
                        }`}
                      >
                        <Shield className="h-3.5 w-3.5" />
                        <span>Simulator</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] tabular-nums text-muted-token">
                        {balls.length} balls in cycle
                      </span>
                      <button
                        type="button"
                        onClick={() => setDesktopScorecardWide((prev) => !prev)}
                        className="surface-elevated inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition hover:border-emerald-500/40"
                        title={
                          desktopScorecardWide
                            ? "Restore side-by-side layout with Predictions"
                            : "Expand Scorecard across full horizontal width"
                        }
                      >
                        {desktopScorecardWide ? (
                          <>
                            <Minimize2 className="h-3 w-3 text-emerald-400" />
                            <span>Split View</span>
                          </>
                        ) : (
                          <>
                            <Maximize2 className="h-3 w-3 text-emerald-400" />
                            <span>Expand Full Width</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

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

                {/* Live Over Predictions & Leaderboard Rail */}
                <div
                  className={`surface-card rounded-2xl p-4 ${
                    desktopScorecardWide ? "col-span-12" : "col-span-4"
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between border-b border-slate-800/35 pb-2.5">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <Target className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Over Predictions &amp; Leaderboard</span>
                    </div>
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                      LIVE ARENA
                    </span>
                  </div>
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
                </div>
              </div>
            </div>

            {/* Mobile View (< md): F1 Broadcast Stage & F3 Material Expressive Switchable Architectures */}
            <div className="flex flex-1 min-h-0 flex-col overflow-hidden md:hidden">
              <MobileMatchShell
                match={match}
                matchId={selectedMatchId}
                scorecard={scorecard}
                balls={balls}
                inningsSummaries={inningsSummaries}
                leaderboard={leaderboard}
                chat={chat}
                user={user}
                token={token}
                loading={loading}
                offlineCachedAt={offlineCachedAt}
                isOffline={connectionState === "offline"}
                onRetryConnection={() => {
                  void refreshSnapshot().then(() => reconnectNow());
                }}
                floatingReactions={floatingReactions}
                onSendReaction={(emoji) => sendReaction(emoji, user?.name ?? "Fan")}
                monteCarlo={monteCarlo}
                slaTelemetry={slaTelemetry}
                sfxEnabled={sfxEnabled}
                onToggleSfx={handleToggleSfx}
                onShareCard={() => setShareModalOpen(true)}
                onOpenSystemModal={() => setSystemModalOpen(true)}
                onOpenAuth={() => setAuthModalOpen(true)}
                onAfterSimulate={() => void refreshSnapshot()}
                predictionRefresh={predictionRefresh}
                mobilePage={mobilePage}
                onChangeMobilePage={setMobilePage}
                askDrawerOpen={mobileAskOpen}
                onSetAskDrawerOpen={setMobileAskOpen}
              />
            </div>
          </>
        ) : null}
      </main>

      {/* LinkedIn-Style Bottom-Right Messaging & Ask AI Dock (Desktop md+ only) */}
      {isDesktop && scorecard && (
        <Suspense fallback={null}>
          <DesktopMessagingDock
            matchId={selectedMatchId}
            messages={chat}
            user={user}
            token={token}
            onOpenAuth={() => setAuthModalOpen(true)}
            chatOpen={dockChatOpen}
            onToggleChat={() => setDockChatOpen((prev) => !prev)}
            askOpen={dockAskOpen}
            onToggleAsk={() => setDockAskOpen((prev) => !prev)}
          />
        </Suspense>
      )}

      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            onAuthSuccess={handleAuthSuccess}
          />
        </Suspense>
      )}
      {systemModalOpen && (
        <Suspense fallback={null}>
          <SystemInspectorModal
            open={systemModalOpen}
            onClose={() => setSystemModalOpen(false)}
            matchId={selectedMatchId}
            lastSeq={lastSeq}
            connectionState={connectionState}
            replayedCount={replayedCount}
            ledgerStatus={ledgerStatus}
            slaTelemetry={slaTelemetry}
            offlineCachedAt={offlineCachedAt}
          />
        </Suspense>
      )}
      {shareModalOpen && scorecard && (
        <Suspense fallback={null}>
          <ShareCardModal
            open={shareModalOpen}
            onClose={() => setShareModalOpen(false)}
            scorecard={scorecard}
            match={match}
            userRank={user ? leaderboard.find((e) => e.userId === user.id) ?? null : null}
            latestChat={chat.length > 0 ? chat[chat.length - 1] : null}
            chatCount={chat.length}
            latestBall={balls.length > 0 ? balls[balls.length - 1] : null}
            defaultVariant={getThemeOption(theme).mode}
            onSharedToast={(msg) => showWicketToast(msg, 3000)}
          />
        </Suspense>
      )}
      {installModal}
    </motion.div>
  );
}
export default App;
