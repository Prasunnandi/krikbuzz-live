import { useCallback, useEffect, useRef, useState } from "react";
import { buildMatchScorecard, computeBallSha256, summarizeLatencySla } from "../../shared/cricket.ts";
import type {
  BallEvent,
  ChatMessage,
  ChatReactionEmoji,
  DeliverySlaTelemetry,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchInfo,
  MatchScorecard,
  WsServerMessage,
} from "../../shared/types.ts";
import {
  api,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  type MatchSnapshotPayload,
} from "../lib/api.ts";

export type ConnectionState = "connecting" | "live" | "reconnecting" | "offline";

export interface FloatingReaction {
  id: string;
  emoji: ChatReactionEmoji;
  sender: string;
  xPct: number;
}

export interface ReplayBanner {
  replayed: number;
  fromSeq: number;
  toSeq: number;
}

export interface LedgerIntegrityStatus {
  valid: boolean;
  verifiedLinks: number;
  latestHash: string | null;
  checkedUpToSeq: number;
}

interface UseMatchSocketOptions {
  matchId: string;
  onBall?: (ball: BallEvent) => void;
  onWicket?: (ball: BallEvent) => void;
  onOverSettled?: (innings: number, over: number) => void;
}

const EMPTY_SLA_TELEMETRY: DeliverySlaTelemetry = {
  p50Ms: null,
  p95Ms: null,
  maxMs: null,
  lastMs: null,
  rttMs: null,
  samples: [],
  liveFrames: 0,
  replayedFrames: 0,
  sequenceGaps: 0,
  outOfOrderFrames: 0,
  duplicateFramesDropped: 0,
};

export function useMatchSocket({ matchId, onBall, onWicket, onOverSettled }: UseMatchSocketOptions) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineCachedAt, setOfflineCachedAt] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>("connecting");
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummaryRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [lastSeq, setLastSeq] = useState(0);
  const [replayedCount, setReplayedCount] = useState(0);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [isSimulatingDrop, setIsSimulatingDrop] = useState(false);
  const [dropCountdownSec, setDropCountdownSec] = useState(0);
  const [replayBanner, setReplayBanner] = useState<ReplayBanner | null>(null);
  const [ledgerStatus, setLedgerStatus] = useState<LedgerIntegrityStatus>({
    valid: true,
    verifiedLinks: 0,
    latestHash: null,
    checkedUpToSeq: 0,
  });
  const [slaTelemetry, setSlaTelemetry] = useState<DeliverySlaTelemetry>(EMPTY_SLA_TELEMETRY);

  const lastSeqRef = useRef(0);
  const ballsRef = useRef<BallEvent[]>([]);
  const matchRef = useRef<MatchInfo | null>(null);
  const scorecardRef = useRef<MatchScorecard | null>(null);
  const summariesRef = useRef<InningsSummaryRecord[]>([]);
  const leaderboardRef = useRef<LeaderboardEntry[]>([]);
  const chatRef = useRef<ChatMessage[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef(0);
  const suppressReconnectRef = useRef(false);
  const simulatedDropSeqRef = useRef<number | null>(null);
  const connectFnRef = useRef<(() => void) | null>(null);
  const onBallRef = useRef(onBall);
  const onWicketRef = useRef(onWicket);
  const onOverSettledRef = useRef(onOverSettled);

  const syncCompletedRef = useRef(false);
  const cacheSaveTimerRef = useRef<number | null>(null);
  const ledgerProgressRef = useRef({
    matchId: "",
    cycle: -1,
    checkedSeq: 0,
    verifiedLinks: 0,
    valid: true,
    latestHash: null as string | null,
  });
  const slaSamplesRef = useRef<number[]>([]);
  const rttMsRef = useRef<number | null>(null);
  const clockOffsetMsRef = useRef(0);
  const hasClockCalRef = useRef(false);
  const liveFramesRef = useRef(0);
  const replayedFramesRef = useRef(0);
  const sequenceGapsRef = useRef(0);
  const outOfOrderRef = useRef(0);
  const duplicateDroppedRef = useRef(0);

  onBallRef.current = onBall;
  onWicketRef.current = onWicket;
  onOverSettledRef.current = onOverSettled;

  const publishSla = useCallback(() => {
    const summary = summarizeLatencySla(slaSamplesRef.current);
    setSlaTelemetry({
      ...summary,
      rttMs: rttMsRef.current,
      samples: [...slaSamplesRef.current],
      liveFrames: liveFramesRef.current,
      replayedFrames: replayedFramesRef.current,
      sequenceGaps: sequenceGapsRef.current,
      outOfOrderFrames: outOfOrderRef.current,
      duplicateFramesDropped: duplicateDroppedRef.current,
    });
  }, []);

  const persistCurrentCache = useCallback(
    (nextScorecard: MatchScorecard, nextBalls: BallEvent[]) => {
      if (!matchRef.current || typeof window === "undefined") return;
      if (cacheSaveTimerRef.current !== null) {
        window.clearTimeout(cacheSaveTimerRef.current);
      }
      const snapshotMatch = matchRef.current;
      const slicedBalls = nextBalls.slice(-120);
      const cachedSummaries = summariesRef.current;
      const cachedLeaderboard = leaderboardRef.current;
      const cachedChat = chatRef.current;
      cacheSaveTimerRef.current = window.setTimeout(() => {
        cacheSaveTimerRef.current = null;
        saveOfflineSnapshot(matchId, {
          match: snapshotMatch,
          scorecard: nextScorecard,
          recentBalls: slicedBalls,
          inningsSummaries: cachedSummaries,
          leaderboard: cachedLeaderboard,
          chat: cachedChat,
          connectedClients: 0,
        });
      }, 300);
    },
    [matchId]
  );

  const applySnapshot = useCallback((snap: MatchSnapshotPayload, isOfflineCache: boolean) => {
    matchRef.current = snap.match;
    scorecardRef.current = snap.scorecard;
    ballsRef.current = snap.recentBalls;
    summariesRef.current = snap.inningsSummaries;
    leaderboardRef.current = snap.leaderboard;
    chatRef.current = snap.chat;

    const maxSeq = Math.max(
      snap.scorecard.latestSeq,
      snap.recentBalls[snap.recentBalls.length - 1]?.seq ?? 0
    );
    lastSeqRef.current = maxSeq;

    setMatch(snap.match);
    setScorecard(snap.scorecard);
    setBalls(snap.recentBalls);
    setInningsSummaries(snap.inningsSummaries);
    setLeaderboard(snap.leaderboard);
    setChat(snap.chat);
    setLastSeq(maxSeq);
    setOfflineCachedAt(isOfflineCache ? (snap.cachedAt ?? new Date().toISOString()) : null);
  }, []);

  const refreshSnapshot = useCallback(async () => {
    try {
      setError(null);
      const snap = await api.getMatchSnapshot(matchId);
      applySnapshot(snap, false);
      saveOfflineSnapshot(matchId, snap);
      return snap;
    } catch (err) {
      const cached = loadOfflineSnapshot(matchId);
      if (cached) {
        applySnapshot(cached, true);
        setConnectionState("offline");
        return cached;
      }
      setError(err instanceof Error ? err.message : "Failed to load match");
      return null;
    } finally {
      setLoading(false);
    }
  }, [applySnapshot, matchId]);

  useEffect(() => {
    let active = true;
    setError(null);
    setReplayedCount(0);
    setReplayBanner(null);
    setIsSimulatingDrop(false);
    suppressReconnectRef.current = false;
    simulatedDropSeqRef.current = null;
    syncCompletedRef.current = false;
    slaSamplesRef.current = [];
    rttMsRef.current = null;
    hasClockCalRef.current = false;
    liveFramesRef.current = 0;
    replayedFramesRef.current = 0;
    sequenceGapsRef.current = 0;
    outOfOrderRef.current = 0;
    duplicateDroppedRef.current = 0;
    setSlaTelemetry(EMPTY_SLA_TELEMETRY);

    // Instant cold-boot offline hydration from localStorage before hitting the network
    const preCached = loadOfflineSnapshot(matchId);
    if (preCached) {
      applySnapshot(preCached, typeof navigator !== "undefined" && !navigator.onLine);
      setLoading(false);
    } else {
      setLoading(true);
      setBalls([]);
      ballsRef.current = [];
      lastSeqRef.current = 0;
      setLastSeq(0);
    }

    let pingIntervalId: number | null = null;
    const clearTimer = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pingIntervalId !== null) {
        window.clearInterval(pingIntervalId);
        pingIntervalId = null;
      }
    };

    const connectWs = () => {
      if (!active || suppressReconnectRef.current) return;
      if (!navigator.onLine) {
        setConnectionState("offline");
        setOfflineCachedAt((prev) => prev ?? new Date().toISOString());
        return;
      }
      clearTimer();

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const since = lastSeqRef.current;
      const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}&shard=auto`;
      setConnectionState(since > 0 ? "reconnecting" : "connecting");
      syncCompletedRef.current = false;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const sendCalibratedPing = () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping", clientTs: Date.now() }));
        }
      };

      ws.onopen = () => {
        if (!active) return;
        retryAttemptRef.current = 0;
        setConnectionState("live");
        setOfflineCachedAt(null);
        sendCalibratedPing();
        pingIntervalId = window.setInterval(sendCalibratedPing, 15_000);
      };

      ws.onmessage = (event) => {
        if (!active || typeof event.data !== "string") return;
        let msg: WsServerMessage;
        try {
          msg = JSON.parse(event.data) as WsServerMessage;
        } catch {
          return;
        }

        if (msg.type === "pong") {
          if (typeof msg.clientTs === "number") {
            const now = Date.now();
            const rtt = Math.max(1, Math.round(now - msg.clientTs));
            rttMsRef.current = rtt;
            clockOffsetMsRef.current = msg.ts - (msg.clientTs + rtt / 2);
            hasClockCalRef.current = true;
            publishSla();
          }
          return;
        }

        if (msg.type === "ball") {
          const prevCycle = scorecardRef.current?.matchCycle ?? msg.matchCycle;
          const prevHighest = lastSeqRef.current;
          let currentList = ballsRef.current;
          if (msg.matchCycle !== prevCycle) {
            currentList = [];
            summariesRef.current = [];
            setInningsSummaries([]);
          }
          if (currentList.some((b) => b.seq === msg.seq)) {
            duplicateDroppedRef.current += 1;
            publishSla();
            return;
          }

          const isReplayFrame = !syncCompletedRef.current && typeof msg.serverEmittedAtMs !== "number";
          if (isReplayFrame) {
            replayedFramesRef.current += 1;
          } else {
            liveFramesRef.current += 1;
            if (prevHighest > 0 && msg.seq > prevHighest + 1) {
              sequenceGapsRef.current += msg.seq - prevHighest - 1;
            } else if (msg.seq < prevHighest) {
              outOfOrderRef.current += 1;
            }
            if (typeof msg.serverEmittedAtMs === "number") {
              const now = Date.now();
              const estimatedEmitClientClock = hasClockCalRef.current
                ? msg.serverEmittedAtMs - clockOffsetMsRef.current
                : msg.serverEmittedAtMs;
              const deliveryMs = Math.max(
                1,
                Math.min(5000, Math.round(now - estimatedEmitClientClock))
              );
              slaSamplesRef.current = [...slaSamplesRef.current.slice(-39), deliveryMs];
            }
          }

          const updatedBalls = [...currentList, msg].sort((a, b) => a.seq - b.seq);
          ballsRef.current = updatedBalls;
          lastSeqRef.current = Math.max(lastSeqRef.current, msg.seq);
          setLastSeq(lastSeqRef.current);
          setBalls(updatedBalls);

          const meta = scorecardRef.current;
          const nextScorecard = buildMatchScorecard(updatedBalls, {
            matchId,
            matchCycle: msg.matchCycle,
            oversLimit: meta?.oversLimit ?? matchRef.current?.oversLimit ?? 10,
            teamA: msg.innings === 1 ? msg.battingTeam : (meta?.teamA ?? msg.bowlingTeam),
            teamB: msg.innings === 1 ? msg.bowlingTeam : (meta?.teamB ?? msg.battingTeam),
            teamAShort: meta?.teamAShort ?? msg.battingTeam.slice(0, 3).toUpperCase(),
            teamBShort: meta?.teamBShort ?? msg.bowlingTeam.slice(0, 3).toUpperCase(),
            simPaused: meta?.simPaused ?? false,
          });
          scorecardRef.current = nextScorecard;
          setScorecard(nextScorecard);
          persistCurrentCache(nextScorecard, updatedBalls);
          publishSla();

          if (!isReplayFrame && onBallRef.current) {
            onBallRef.current(msg);
          }
          if (msg.isWicket && onWicketRef.current) {
            onWicketRef.current(msg);
          }
        } else if (msg.type === "commentary") {
          let changed = false;
          const updated = ballsRef.current.map((b) => {
            if (b.seq !== msg.seq) return b;
            if (b.commentary === msg.commentary && b.aiCommentary === msg.aiCommentary) {
              return b;
            }
            changed = true;
            return { ...b, commentary: msg.commentary, aiCommentary: msg.aiCommentary };
          });
          if (changed) {
            ballsRef.current = updated;
            setBalls(updated);
          }
        } else if (msg.type === "chat") {
          setChat((prev) => {
            const next = prev.some((m) => m.id === msg.message.id)
              ? prev
              : [...prev.slice(-79), msg.message];
            chatRef.current = next;
            return next;
          });
        } else if (msg.type === "reaction") {
          const item: FloatingReaction = {
            id: msg.id,
            emoji: msg.emoji,
            sender: msg.sender,
            xPct: 12 + Math.floor(Math.random() * 76),
          };
          setFloatingReactions((prev) => [...prev.slice(-14), item]);
          window.setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== item.id));
          }, 2300);
        } else if (msg.type === "leaderboard") {
          leaderboardRef.current = msg.leaderboard;
          setLeaderboard(msg.leaderboard);
        } else if (msg.type === "prediction_settled") {
          leaderboardRef.current = msg.leaderboard;
          setLeaderboard(msg.leaderboard);
          if (onOverSettledRef.current) {
            onOverSettledRef.current(msg.innings, msg.over);
          }
        } else if (msg.type === "innings_summary") {
          setInningsSummaries((prev) => {
            const others = prev.filter((s) => s.innings !== msg.summary.innings);
            const next = [...others, msg.summary].sort((a, b) => a.innings - b.innings);
            summariesRef.current = next;
            return next;
          });
        } else if (msg.type === "match_reset") {
          ballsRef.current = [];
          summariesRef.current = [];
          setBalls([]);
          setInningsSummaries([]);
          void refreshSnapshot();
        } else if (msg.type === "sync_complete") {
          syncCompletedRef.current = true;
          setConnectionState("live");
          if (msg.replayed > 0) {
            setReplayedCount(msg.replayed);
            if (simulatedDropSeqRef.current !== null) {
              const droppedAt = simulatedDropSeqRef.current;
              simulatedDropSeqRef.current = null;
              setReplayBanner({
                replayed: msg.replayed,
                fromSeq: droppedAt + 1,
                toSeq: msg.latestSeq,
              });
              window.setTimeout(() => setReplayBanner(null), 7000);
            }
          } else if (simulatedDropSeqRef.current !== null) {
            simulatedDropSeqRef.current = null;
          }
          if (msg.latestSeq > lastSeqRef.current) {
            lastSeqRef.current = msg.latestSeq;
            setLastSeq(msg.latestSeq);
          }
          publishSla();
        }
      };

      ws.onclose = () => {
        if (!active) return;
        clearTimer();
        wsRef.current = null;
        if (suppressReconnectRef.current) {
          setConnectionState("offline");
          return;
        }
        if (!navigator.onLine) {
          setConnectionState("offline");
          setOfflineCachedAt((prev) => prev ?? new Date().toISOString());
          return;
        }
        setConnectionState("reconnecting");
        const delay = Math.min(5000, 500 * Math.pow(2, retryAttemptRef.current));
        retryAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connectWs, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connectFnRef.current = connectWs;

    const handleOnline = () => {
      if (!active || suppressReconnectRef.current) return;
      void refreshSnapshot().then(() => {
        if (!wsRef.current) connectWs();
      });
    };

    const handleOffline = () => {
      if (!active) return;
      clearTimer();
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      setConnectionState("offline");
      setOfflineCachedAt((prev) => prev ?? new Date().toISOString());
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    if (typeof navigator !== "undefined" && !navigator.onLine && preCached) {
      setConnectionState("offline");
    } else {
      void refreshSnapshot().then((snap) => {
        if (active && snap && (typeof navigator === "undefined" || navigator.onLine)) {
          connectWs();
        }
      });
    }

    return () => {
      active = false;
      connectFnRef.current = null;
      clearTimer();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [applySnapshot, matchId, persistCurrentCache, publishSla, refreshSnapshot]);

  const reconnectNow = useCallback(() => {
    if (suppressReconnectRef.current) return;
    if (wsRef.current) {
      wsRef.current.close();
    } else {
      void refreshSnapshot();
    }
  }, [refreshSnapshot]);

  const simulateNetworkDrop = useCallback((durationSec = 6) => {
    if (suppressReconnectRef.current) return;
    suppressReconnectRef.current = true;
    simulatedDropSeqRef.current = lastSeqRef.current;
    setReplayBanner(null);
    setIsSimulatingDrop(true);
    setDropCountdownSec(durationSec);
    setConnectionState("offline");

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    let remaining = durationSec;
    const interval = window.setInterval(() => {
      remaining -= 1;
      setDropCountdownSec(Math.max(0, remaining));
      if (remaining <= 0) {
        window.clearInterval(interval);
        suppressReconnectRef.current = false;
        setIsSimulatingDrop(false);
        connectFnRef.current?.();
      }
    }, 1000);
  }, []);

  const sendReaction = useCallback((emoji: ChatReactionEmoji, sender = "Fan") => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "reaction", emoji, sender }));
    }
  }, []);

  useEffect(() => {
    return () => {
      if (cacheSaveTimerRef.current !== null) {
        window.clearTimeout(cacheSaveTimerRef.current);
        cacheSaveTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (balls.length === 0 || typeof globalThis.crypto?.subtle === "undefined") {
      ledgerProgressRef.current = {
        matchId,
        cycle: -1,
        checkedSeq: 0,
        verifiedLinks: 0,
        valid: true,
        latestHash: null,
      };
      setLedgerStatus({ valid: true, verifiedLinks: 0, latestHash: null, checkedUpToSeq: 0 });
      return;
    }

    const cycle = balls[balls.length - 1]?.matchCycle ?? 0;
    const progress = ledgerProgressRef.current;
    const highestSeq = balls[balls.length - 1]?.seq ?? 0;
    if (progress.matchId === matchId && progress.cycle === cycle && highestSeq <= progress.checkedSeq) {
      return;
    }

    let cancelled = false;
    const verifyIncremental = async () => {
      const sorted = [...balls].sort((a, b) => a.seq - b.seq);
      const resetRequired =
        progress.matchId !== matchId ||
        progress.cycle !== cycle ||
        (sorted[0]?.seq ?? 0) > progress.checkedSeq + 1;

      let valid = resetRequired ? true : progress.valid;
      let verifiedLinks = resetRequired ? 0 : progress.verifiedLinks;
      let latestHash = resetRequired ? null : progress.latestHash;
      let checkedSeq = resetRequired ? 0 : progress.checkedSeq;

      for (let i = 0; i < sorted.length; i++) {
        if (!valid) break;
        const curr = sorted[i];
        if (curr.seq <= checkedSeq) continue;
        if (!curr.ballHash || !curr.prevHash) continue;
        const expected = await computeBallSha256(curr, curr.prevHash);
        if (expected !== curr.ballHash) {
          valid = false;
          break;
        }
        const prev = i > 0 ? sorted[i - 1] : null;
        if (prev && prev.seq + 1 === curr.seq && prev.ballHash && curr.prevHash !== prev.ballHash) {
          valid = false;
          break;
        }
        verifiedLinks += 1;
        latestHash = curr.ballHash;
        checkedSeq = curr.seq;
      }

      ledgerProgressRef.current = {
        matchId,
        cycle,
        checkedSeq,
        verifiedLinks,
        valid,
        latestHash,
      };

      if (!cancelled) {
        setLedgerStatus({
          valid,
          verifiedLinks,
          latestHash,
          checkedUpToSeq: checkedSeq,
        });
      }
    };
    void verifyIncremental();
    return () => {
      cancelled = true;
    };
  }, [balls, matchId]);

  return {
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
    dismissReplayBanner: () => setReplayBanner(null),
    simulateNetworkDrop,
    sendReaction,
    refreshSnapshot,
    reconnectNow,
  };
}
