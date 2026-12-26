import { useEffect, useState } from "react";
import { Cpu, RefreshCw, ShieldCheck, Sparkles, Wifi, X } from "lucide-react";
import type { ConnectionState } from "../hooks/useMatchSocket.ts";
import { api } from "../lib/api.ts";

interface SystemInspectorModalProps {
  open: boolean;
  onClose: () => void;
  matchId: string;
  lastSeq: number;
  connectionState: ConnectionState;
  replayedCount: number;
}

type SystemPayload = Awaited<ReturnType<typeof api.getSystemDiagnostics>>;

export function SystemInspectorModal({
  open,
  onClose,
  matchId,
  lastSeq,
  connectionState,
  replayedCount,
}: SystemInspectorModalProps) {
  const [data, setData] = useState<SystemPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDiagnostics = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSystemDiagnostics(matchId);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to inspect system state");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadDiagnostics();
  }, [open, matchId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const fs = data?.factSheet as
    | {
        matchTitle?: string;
        status?: string;
        topScorerOverall?: { name: string; runs: number; balls: number } | null;
        topBowlerOverall?: { name: string; wickets: number; runs: number } | null;
        notTrackedFields?: string[];
        allowedNumbers?: number[];
      }
    | undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-inspector-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="surface-card relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/70 pb-3">
          <div>
            <div className="flex items-center gap-2 text-emerald-400">
              <Cpu className="h-4 w-4" />
              <span className="text-[11px] font-bold uppercase tracking-wider">
                Live Edge Architecture & AI Guardrails
              </span>
            </div>
            <h2 id="system-inspector-title" className="mt-0.5 text-base font-bold">
              System & Verification Inspector ({matchId})
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadDiagnostics()}
              disabled={loading}
              aria-label="Refresh system diagnostics"
              className="surface-elevated inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-muted-token transition hover:text-emerald-400"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspector"
              className="surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-token hover:text-rose-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="mt-4 space-y-4 text-xs">
          {/* WebSocket Hub Status */}
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="mb-2 flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-400">
              <Wifi className="h-3.5 w-3.5" />
              <span>Durable Object WebSocket Hub</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="surface-card rounded-lg p-2.5">
                <p className="text-[10px] uppercase text-muted-token">Active Sockets</p>
                <p className="mt-0.5 text-base font-extrabold tabular-nums">
                  {data ? data.connectedClients : "—"}
                </p>
              </div>
              <div className="surface-card rounded-lg p-2.5">
                <p className="text-[10px] uppercase text-muted-token">Hub Seq / Client</p>
                <p className="mt-0.5 text-base font-extrabold tabular-nums">
                  #{data ? data.latestSeq : "—"} / #{lastSeq}
                </p>
              </div>
              <div className="surface-card rounded-lg p-2.5">
                <p className="text-[10px] uppercase text-muted-token">Match Cycle</p>
                <p className="mt-0.5 text-base font-extrabold tabular-nums">
                  #{data ? data.matchCycle : "—"}
                </p>
              </div>
              <div className="surface-card rounded-lg p-2.5">
                <p className="text-[10px] uppercase text-muted-token">WS State / Replay</p>
                <p className="mt-0.5 text-sm font-bold capitalize text-emerald-400 tabular-nums">
                  {connectionState} · +{replayedCount}
                </p>
              </div>
            </div>
          </div>

          {/* AI Pipeline Models */}
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="mb-2 flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-400">
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Commentary & Moderation Pipeline</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="surface-card rounded-lg p-2.5">
                <p className="text-[10px] uppercase text-muted-token">Primary Commentary / Q&A</p>
                <p className="mt-0.5 truncate font-mono text-[11px] font-semibold">
                  {data?.aiPipeline.commentaryModel ?? "—"}
                </p>
              </div>
              <div className="surface-card rounded-lg p-2.5">
                <p className="text-[10px] uppercase text-muted-token">Chat Abuse Filter</p>
                <p className="mt-0.5 truncate font-mono text-[11px] font-semibold">
                  {data?.aiPipeline.moderationModel ?? "—"}
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  data?.aiPipeline.workersAiBound
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-slate-800/70 text-muted-token"
                }`}
              >
                Workers AI: {data?.aiPipeline.workersAiBound ? "Active" : "Offline"}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  data?.aiPipeline.geminiInteractionsConfigured
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-slate-800/70 text-muted-token"
                }`}
              >
                Gemini Interactions Failover:{" "}
                {data?.aiPipeline.geminiInteractionsConfigured ? "Ready" : "Unset"}
              </span>
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300">
                Cadence: {data ? `${(data.intervalMs / 1000).toFixed(1)}s` : "2.8s"}{" "}
                {data?.simPaused ? "(Paused)" : "(Streaming)"}
              </span>
            </div>
          </div>

          {/* Grounded AI Fact Sheet Preview */}
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="mb-2 flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Verified Fact Sheet & Numeric Grounding Whitelist</span>
            </div>
            <p className="text-[11px] text-muted-token">
              Every response from <span className="font-mono">/ask</span> is verified against{" "}
              <span className="font-semibold">allowedNumbers</span>; any number invented by an LLM
              outside this set triggers deterministic fallback, and queries mentioning{" "}
              <span className="font-semibold">notTrackedFields</span> are refused cleanly.
            </p>

            {fs && (
              <div className="mt-3 space-y-2.5">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="surface-card rounded-lg p-2.5">
                    <p className="text-[10px] uppercase text-muted-token">Top Scorer (Verified)</p>
                    <p className="mt-0.5 font-semibold">
                      {fs.topScorerOverall
                        ? `${fs.topScorerOverall.name} — ${fs.topScorerOverall.runs} (${fs.topScorerOverall.balls}b)`
                        : "Waiting for batter runs"}
                    </p>
                  </div>
                  <div className="surface-card rounded-lg p-2.5">
                    <p className="text-[10px] uppercase text-muted-token">Top Bowler (Verified)</p>
                    <p className="mt-0.5 font-semibold">
                      {fs.topBowlerOverall
                        ? `${fs.topBowlerOverall.name} — ${fs.topBowlerOverall.wickets}/${fs.topBowlerOverall.runs}`
                        : "Waiting for overs"}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-rose-400">
                    Untracked Telemetry Refusal Scope:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(fs.notTrackedFields ?? []).map((field) => (
                      <span
                        key={field}
                        className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-300"
                      >
                        {field}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-muted-token">
                    Sample Allowed Grounded Numbers:
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {(fs.allowedNumbers ?? []).slice(0, 22).map((n, idx) => (
                      <span
                        key={`${n}-${idx}`}
                        className="surface-card rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums"
                      >
                        {n}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
