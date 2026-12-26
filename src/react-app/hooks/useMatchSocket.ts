import { useCallback, useEffect, useRef, useState } from "react";
import { buildMatchScorecard, computeBallSha256 } from "../../shared/cricket.ts";
import type {
  BallEvent,
  ChatMessage,
  ChatReactionEmoji,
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
  onWicket?: (ball: BallEvent) => void;
  onOverSettled?: (innings: number, over: number) => void;
}

export function useMatchSocket({ matchId, onWicket, onOverSettled }: UseMatchSocketOptions) {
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
  const onWicketRef = useRef(onWicket);
  const onOverSettledRef = useRef(onOverSettled);

  onWicketRef.current = onWicket;
  onOverSettledRef.current = onOverSettled;

  const persistCurrentCache = useCallback(
    (nextScorecard: MatchScorecard, nextBalls: BallEvent[]) => {
      if (!matchRef.current) return;
      saveOfflineSnapshot(matchId, {
        match: matchRef.current,
        scorecard: nextScorecard,
        recentBalls: nextBalls.slice(-300),
        inningsSummaries: summariesRef.current,
        leaderboard: leaderboardRef.current,
        chat: chatRef.current,
        connectedClients: 0,
      });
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
    setLoading(true);
    setError(null);
    setReplayedCount(0);
    setReplayBanner(null);
    setIsSimulatingDrop(false);
    suppressReconnectRef.current = false;
    simulatedDropSeqRef.current = null;
    setBalls([]);
    ballsRef.current = [];
    lastSeqRef.current = 0;
    setLastSeq(0);

    const clearTimer = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const connectWs = () => {
      if (!active || suppressReconnectRef.current) return;
      if (!navigator.onLine) {
        setConnectionState("offline");
        return;
      }
      clearTimer();

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const since = lastSeqRef.current;
      const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}&shard=auto`;
      setConnectionState(since > 0 ? "reconnecting" : "connecting");

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        retryAttemptRef.current = 0;
        setConnectionState("live");
        setOfflineCachedAt(null);
      };

      ws.onmessage = (event) => {
        if (!active || typeof event.data !== "string") return;
        let msg: WsServerMessage;
        try {
          msg = JSON.parse(event.data) as WsServerMessage;
        } catch {
          return;
        }

        if (msg.type === "ball") {
          const prevCycle = scorecardRef.current?.matchCycle ?? msg.matchCycle;
          let currentList = ballsRef.current;
          if (msg.matchCycle !== prevCycle) {
            currentList = [];
            summariesRef.current = [];
            setInningsSummaries([]);
          }
          if (currentList.some((b) => b.seq === msg.seq)) {
            return;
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

          if (msg.isWicket && onWicketRef.current) {
            onWicketRef.current(msg);
          }
        } else if (msg.type === "commentary") {
          const updated = ballsRef.current.map((b) =>
            b.seq === msg.seq
              ? { ...b, commentary: msg.commentary, aiCommentary: msg.aiCommentary }
              : b
          );
          ballsRef.current = updated;
          setBalls(updated);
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
        }
      };

      ws.onclose = () => {
        if (!active) return;
        wsRef.current = null;
        if (suppressReconnectRef.current) {
          setConnectionState("offline");
          return;
        }
        if (!navigator.onLine) {
          setConnectionState("offline");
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
      setConnectionState("offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    void refreshSnapshot().then((snap) => {
      if (active && snap) {
        connectWs();
      }
    });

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
  }, [matchId, persistCurrentCache, refreshSnapshot]);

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
    if (balls.length === 0 || typeof globalThis.crypto?.subtle === "undefined") {
      setLedgerStatus({ valid: true, verifiedLinks: 0, latestHash: null, checkedUpToSeq: 0 });
      return;
    }
    let cancelled = false;
    const verify = async () => {
      const sorted = [...balls].sort((a, b) => a.seq - b.seq);
      let valid = true;
      let verifiedLinks = 0;
      let latestHash: string | null = null;
      let checkedUpToSeq = 0;

      for (let i = 0; i < sorted.length; i++) {
        const curr = sorted[i];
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
        checkedUpToSeq = curr.seq;
      }

      if (!cancelled) {
        setLedgerStatus({ valid, verifiedLinks, latestHash, checkedUpToSeq });
      }
    };
    void verify();
    return () => {
      cancelled = true;
    };
  }, [balls]);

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
    dismissReplayBanner: () => setReplayBanner(null),
    simulateNetworkDrop,
    sendReaction,
    refreshSnapshot,
    reconnectNow,
  };
}
