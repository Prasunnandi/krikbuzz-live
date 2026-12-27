import { memo, useEffect, useState } from "react";
import { Award, CheckCircle2, Lock, Target, Trophy } from "lucide-react";
import { isOverLockedForPrediction, VALID_BUCKETS } from "../../shared/cricket.ts";
import type {
  LeaderboardEntry,
  MatchScorecard,
  MonteCarloForecast,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
} from "../../shared/types.ts";
import { ApiError, api } from "../lib/api.ts";

interface PredictionsPanelProps {
  matchId: string;
  scorecard: MatchScorecard;
  leaderboard: LeaderboardEntry[];
  user: PublicUser | null;
  token: string | null;
  onOpenAuth: () => void;
  refreshTrigger: number;
  monteCarlo?: MonteCarloForecast | null;
}

export const PredictionsPanel = memo(function PredictionsPanel({
  matchId,
  scorecard,
  leaderboard,
  user,
  token,
  onOpenAuth,
  refreshTrigger,
  monteCarlo,
}: PredictionsPanelProps) {
  const [selectedInnings, setSelectedInnings] = useState(scorecard.currentInnings);
  const [selectedOver, setSelectedOver] = useState(scorecard.nextPredictableOver);
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [submitting, setSubmitting] = useState<PredictionBucket | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setSelectedInnings(scorecard.currentInnings);
    // Keep selection on an open over automatically as overs advance
    const check = isOverLockedForPrediction(scorecard, scorecard.currentInnings, selectedOver);
    if (check.locked) {
      if (scorecard.overStarted && scorecard.currentOver >= scorecard.oversLimit && scorecard.currentInnings === 1) {
        setSelectedInnings(2);
        setSelectedOver(1);
      } else {
        setSelectedOver(scorecard.nextPredictableOver);
      }
    }
  }, [scorecard.currentInnings, scorecard.currentOver, scorecard.nextPredictableOver, scorecard.overStarted, scorecard.oversLimit]);

  useEffect(() => {
    if (!token || !user) {
      setPredictions([]);
      return;
    }
    let active = true;
    api
      .getPredictions(matchId, token)
      .then((res) => {
        if (active) setPredictions(res.predictions);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [matchId, token, user, refreshTrigger, scorecard.matchCycle]);

  const lockState = isOverLockedForPrediction(scorecard, selectedInnings, selectedOver);
  const existingForSlot = predictions.find(
    (p) => p.innings === selectedInnings && p.over === selectedOver
  );
  const activeInn = scorecard.innings.find((i) => i.innings === scorecard.currentInnings);
  const ballsInCurrentOver = activeInn ? activeInn.legalBalls % 6 : 0;
  const ballsLeftInOver = scorecard.overStarted ? Math.max(0, 6 - ballsInCurrentOver) : 6;
  const approxSecLeft = ballsLeftInOver * 3;
  const overProgressPct = scorecard.overStarted ? Math.round((ballsInCurrentOver / 6) * 100) : 0;

  const handlePredict = async (bucket: PredictionBucket) => {
    if (!token || !user) {
      onOpenAuth();
      return;
    }
    setSubmitting(bucket);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(matchId, token, {
        innings: selectedInnings,
        over: selectedOver,
        bucket,
      });
      setPredictions((prev) => [...prev, res.prediction]);
      setFeedback({
        type: "ok",
        text: `Locked in "${bucket}" for Innings ${selectedInnings}, Over ${selectedOver}.`,
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Failed to submit prediction";
      setFeedback({ type: "err", text: msg });
    } finally {
      setSubmitting(null);
    }
  };

  const bucketDescriptions: Record<PredictionBucket, string> = {
    "0-5": "Tight over · 0 to 5 runs",
    "6-10": "Balanced over · 6 to 10 runs",
    "11+": "Big over · 11 or more runs",
  };

  return (
    <div className="space-y-4">
      {/* Predictor Card */}
      <div className="surface-elevated rounded-xl p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Target className="h-4 w-4 text-emerald-400" />
            <span>Next-Over Runs Predictor</span>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
            +10 Exact · +3 Adjacent
          </span>
        </div>

        {/* Live Over-Lock Countdown Progress Bar */}
        <div className="surface-card mt-2.5 rounded-lg p-2.5">
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <span className="font-semibold text-muted-token">
              Inn {scorecard.currentInnings} · Over {scorecard.currentOver} ({ballsInCurrentOver}/6
              balls)
            </span>
            <span className="font-bold text-amber-300">
              {scorecard.overStarted
                ? `Over ${scorecard.nextPredictableOver} locks in ~${approxSecLeft}s`
                : `Over ${scorecard.currentOver} opens on next ball`}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/70">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all duration-300"
              style={{ width: `${overProgressPct}%` }}
            />
          </div>
        </div>

        {/* Slot selectors */}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="pred-innings" className="text-muted-token">
            Innings
          </label>
          <select
            id="pred-innings"
            value={selectedInnings}
            onChange={(e) => setSelectedInnings(Number(e.target.value))}
            className="surface-card rounded-lg px-2 py-1 text-xs font-semibold"
          >
            <option value={1}>Innings 1</option>
            <option value={2}>Innings 2</option>
          </select>

          <label htmlFor="pred-over" className="ml-1 text-muted-token">
            Over
          </label>
          <select
            id="pred-over"
            value={selectedOver}
            onChange={(e) => setSelectedOver(Number(e.target.value))}
            className="surface-card rounded-lg px-2 py-1 text-xs font-semibold tabular-nums"
          >
            {Array.from({ length: scorecard.oversLimit }, (_, idx) => idx + 1).map((ov) => {
              const st = isOverLockedForPrediction(scorecard, selectedInnings, ov);
              return (
                <option key={ov} value={ov}>
                  Over {ov} {st.locked ? "(Locked)" : "(Open)"}
                </option>
              );
            })}
          </select>
        </div>

        {/* Lock / Existing status */}
        <div className="mt-2.5">
          {existingForSlot ? (
            <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Predicted <strong>{existingForSlot.bucket}</strong> for Inn {selectedInnings} Over{" "}
                {selectedOver}
              </span>
              <span className="font-bold tabular-nums">
                {existingForSlot.points !== null ? `+${existingForSlot.points} pts` : "Pending"}
              </span>
            </div>
          ) : lockState.locked ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>{lockState.reason}</span>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {VALID_BUCKETS.map((bucket) => {
                const fc = monteCarlo?.nextOverForecast.find((f) => f.bucket === bucket);
                return (
                  <button
                    key={bucket}
                    type="button"
                    disabled={submitting !== null}
                    onClick={() => void handlePredict(bucket)}
                    className="surface-card group flex flex-col items-center rounded-xl p-2.5 text-center transition hover:border-emerald-500/60 hover:bg-emerald-500/10 disabled:opacity-50"
                  >
                    <span className="text-sm font-black tabular-nums text-emerald-400 group-hover:scale-105 transition">
                      {submitting === bucket ? "..." : bucket}
                    </span>
                    <span className="mt-0.5 text-[10px] leading-tight text-muted-token">
                      {bucketDescriptions[bucket].split("·")[0]}
                    </span>
                    {fc && (
                      <span className="mt-1 rounded bg-slate-800/70 px-1.5 py-0.5 text-[9px] font-semibold tabular-nums text-sky-300">
                        {fc.probPct}% · EV {fc.expectedPoints}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {!user && (
          <p className="mt-2 text-[11px] text-muted-token">
            <button
              type="button"
              onClick={onOpenAuth}
              className="font-semibold text-emerald-400 underline underline-offset-2"
            >
              Sign in
            </button>{" "}
            to submit predictions and climb the live leaderboard.
          </p>
        )}

        {feedback && (
          <p
            role="status"
            className={`mt-2 text-xs ${
              feedback.type === "ok" ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>

      {/* Recent Fan Predictions */}
      {predictions.length > 0 && (
        <div className="surface-elevated rounded-xl p-3">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-token">
            Your Cycle #{scorecard.matchCycle} Picks
          </p>
          <div className="flex flex-wrap gap-1.5">
            {predictions.map((p) => (
              <div
                key={p.id}
                className={`rounded-lg border px-2.5 py-1 text-[11px] tabular-nums ${
                  p.points === 10
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : p.points === 3
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                      : p.points === 0
                        ? "border-slate-700 bg-slate-800/60 text-slate-400"
                        : "border-sky-500/35 bg-sky-500/10 text-sky-300"
                }`}
              >
                I{p.innings}·O{p.over}: <strong>{p.bucket}</strong>{" "}
                {p.points !== null
                  ? `(${p.actualRuns}r → +${p.points})`
                  : "(Live)"}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Leaderboard */}
      <div className="surface-elevated rounded-xl p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span>Live Prediction Leaderboard</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Live / over
            </span>
            <span className="text-[11px] text-muted-token tabular-nums">
              {leaderboard.length} ranked
            </span>
          </div>
        </div>

        {leaderboard.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700/80 p-4 text-center text-xs text-muted-token">
            <Award className="mx-auto mb-1.5 h-5 w-5 text-slate-500" />
            No settled predictions yet. Predict the next over to claim #1!
          </div>
        ) : (
          <div className="thin-scrollbar max-h-[340px] overflow-x-auto overflow-y-auto overscroll-contain pr-1">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="sticky top-0 z-10 border-b border-slate-800 bg-[var(--bg-elevated)] text-[10px] uppercase tracking-wider text-muted-token">
                <tr>
                  <th className="py-1.5 pr-2">#</th>
                  <th className="py-1.5 pr-2">Fan</th>
                  <th className="hidden py-1.5 px-2 text-right sm:table-cell">Picks</th>
                  <th className="py-1.5 px-2 text-right">Exact</th>
                  <th className="py-1.5 px-2 text-right">Near</th>
                  <th className="py-1.5 pl-2 text-right">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {leaderboard.map((entry) => {
                  const rankBadge =
                    entry.rank === 1
                      ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                      : entry.rank === 2
                        ? "bg-slate-400/20 text-slate-200 border-slate-400/40"
                        : entry.rank === 3
                          ? "bg-orange-500/20 text-orange-300 border-orange-500/40"
                          : "border-transparent text-muted-token";
                  return (
                    <tr
                      key={entry.userId}
                      className={entry.userId === user?.id ? "bg-emerald-500/10" : ""}
                    >
                      <td className="py-2 pr-2">
                        <span
                          className={`inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded border px-1 text-[11px] font-bold ${rankBadge}`}
                        >
                          {entry.rank}
                        </span>
                      </td>
                      <td className="py-2 pr-2 font-medium">
                        {entry.name}
                        {entry.userId === user?.id && (
                          <span className="ml-1.5 rounded bg-emerald-500/20 px-1 py-0.5 text-[10px] text-emerald-300">
                            You
                          </span>
                        )}
                      </td>
                      <td className="hidden py-2 px-2 text-right text-muted-token sm:table-cell">
                        {entry.totalPredictions}
                      </td>
                      <td className="py-2 px-2 text-right text-muted-token">{entry.exactHits}</td>
                      <td className="py-2 px-2 text-right text-muted-token">{entry.nearHits}</td>
                      <td className="py-2 pl-2 text-right font-black text-emerald-400">
                        {entry.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
});
