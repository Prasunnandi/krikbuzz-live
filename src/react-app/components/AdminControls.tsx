import { useState } from "react";
import { FastForward, Pause, Play, RotateCcw, Shield } from "lucide-react";
import type { MatchScorecard, PublicUser } from "../../shared/types.ts";
import { ApiError, api } from "../lib/api.ts";

interface AdminControlsProps {
  matchId: string;
  scorecard: MatchScorecard;
  user: PublicUser | null;
  token: string | null;
  onOpenAuth: () => void;
  onAfterSimulate: () => void;
}

export function AdminControls({
  matchId,
  scorecard,
  user,
  token,
  onOpenAuth,
  onAfterSimulate,
}: AdminControlsProps) {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const runSim = async (payload: Record<string, unknown>, label: string) => {
    if (!token || !user) {
      onOpenAuth();
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      await api.simulate(matchId, token, payload);
      setStatusMsg(`Executed: ${label}`);
      onAfterSimulate();
    } catch (err) {
      setStatusMsg(err instanceof ApiError ? `HTTP ${err.status}: ${err.message}` : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  if (!user || user.role !== "admin") {
    return (
      <div className="surface-elevated rounded-xl p-4 text-xs text-muted-token">
        <div className="flex items-center gap-2 font-semibold text-slate-200">
          <Shield className="h-4 w-4 text-amber-400" />
          <span>Admin Simulator Controls</span>
        </div>
        <p className="mt-1.5 leading-relaxed">
          <code>POST /api/matches/{matchId}/simulate</code> is enforced server-side for{" "}
          <strong>admin</strong> role only (returns HTTP 401/403 for fans).
        </p>
        {!user && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-2.5 rounded-lg bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-300 hover:bg-amber-500/25"
          >
            Sign in as Demo Admin
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="surface-elevated space-y-3 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
          <Shield className="h-4 w-4" />
          <span>Admin Simulator Console ({matchId})</span>
        </div>
        <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
          {scorecard.simPaused ? "Paused" : "Auto-Loop Active"}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({}, "Next random ball")}
          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          +1 Ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({ count: 6 }, "Simulated 6 balls")}
          className="surface-card inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold hover:border-emerald-500/40 disabled:opacity-50"
        >
          <FastForward className="h-3.5 w-3.5" />
          <span>+1 Over (6b)</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({ runs: 4 }, "FOUR")}
          className="surface-card rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-400 disabled:opacity-50"
        >
          4
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({ runs: 6 }, "SIX")}
          className="surface-card rounded-lg px-2.5 py-1.5 text-xs font-bold text-amber-400 disabled:opacity-50"
        >
          6
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({ isWicket: true, wicketType: "bowled" }, "WICKET")}
          className="surface-card rounded-lg px-2.5 py-1.5 text-xs font-bold text-rose-400 disabled:opacity-50"
        >
          Wicket
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({ extraType: "wide", extras: 1 }, "Wide")}
          className="surface-card rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50"
        >
          Wide
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void runSim(
              { action: scorecard.simPaused ? "resume" : "pause" },
              scorecard.simPaused ? "Resumed loop" : "Paused loop"
            )
          }
          className="surface-card inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50"
        >
          {scorecard.simPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          <span>{scorecard.simPaused ? "Resume" : "Pause"}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void runSim({ action: "reset" }, "Reset cycle")}
          className="surface-card inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-300 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>New Cycle</span>
        </button>
      </div>

      {statusMsg && <p className="text-[11px] text-emerald-400">{statusMsg}</p>}
    </div>
  );
}
