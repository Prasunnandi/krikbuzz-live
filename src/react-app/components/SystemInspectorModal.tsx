import { useEffect, useRef, useState } from "react";
import { Activity, Cpu, Gauge, Lock, RefreshCw, ShieldCheck, Sparkles, Wifi, X } from "lucide-react";
import type { DeliverySlaTelemetry } from "../../shared/types.ts";
import type { ConnectionState, LedgerIntegrityStatus } from "../hooks/useMatchSocket.ts";
import { api } from "../lib/api.ts";

interface SystemInspectorModalProps {
  open: boolean;
  onClose: () => void;
  matchId: string;
  lastSeq: number;
  connectionState: ConnectionState;
  replayedCount: number;
  ledgerStatus?: LedgerIntegrityStatus;
  slaTelemetry?: DeliverySlaTelemetry;
  offlineCachedAt?: string | null;
}

type SystemPayload = Awaited<ReturnType<typeof api.getSystemDiagnostics>>;

interface BenchmarkResult {
  socketsTarget: number;
  connectedSockets: number;
  totalReplayedBalls: number;
  orderViolations: number;
  samples: number[];
  p50: number;
  p95: number;
  p99: number;
  max: number;
  shardsHit: string[];
  elapsedMs: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return Math.round(sorted[idx]);
}

export function SystemInspectorModal({
  open,
  onClose,
  matchId,
  lastSeq,
  connectionState,
  replayedCount,
  ledgerStatus,
  slaTelemetry,
  offlineCachedAt,
}: SystemInspectorModalProps) {
  const [data, setData] = useState<SystemPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [benchRunning, setBenchRunning] = useState(false);
  const [benchResult, setBenchResult] = useState<BenchmarkResult | null>(null);
  const activeBenchSocketsRef = useRef<WebSocket[]>([]);

  const closeBenchSockets = () => {
    for (const ws of activeBenchSocketsRef.current) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    activeBenchSocketsRef.current = [];
  };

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
    if (!open) {
      closeBenchSockets();
      return;
    }
    void loadDiagnostics();
    return () => closeBenchSockets();
  }, [open, matchId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const runEdgeLoadBenchmark = async () => {
    if (benchRunning) return;
    closeBenchSockets();
    setBenchRunning(true);
    setBenchResult(null);

    const socketsTarget = 16;
    const started = performance.now();
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const targetSinceBase = Math.max(0, (data?.latestSeq ?? lastSeq) - 3);

    const rtts: number[] = [];
    let connected = 0;
    let totalReplayed = 0;
    let orderViolations = 0;
    const shardsHit = new Set<string>();

    try {
      await Promise.all(
        Array.from({ length: socketsTarget }, (_, idx) => {
          const shardName = `relay-${idx % 4}`;
          shardsHit.add(shardName);
          const sinceArg = idx % 2 === 0 ? targetSinceBase : Math.max(0, data?.latestSeq ?? lastSeq);
          const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${sinceArg}&shard=${shardName}`;

          return new Promise<void>((resolve) => {
            const ws = new WebSocket(url);
            activeBenchSocketsRef.current.push(ws);
            let prevSeq = sinceArg;
            let pingSentAt = 0;
            let pongsReceived = 0;

            const timeout = window.setTimeout(() => {
              try {
                ws.close();
              } catch {
                // ignore
              }
              resolve();
            }, 4500);

            ws.onopen = () => {
              connected += 1;
              pingSentAt = performance.now();
              ws.send(JSON.stringify({ type: "ping" }));
            };

            ws.onmessage = (ev) => {
              if (typeof ev.data !== "string") return;
              try {
                const msg = JSON.parse(ev.data) as { type?: string; seq?: number };
                if (msg.type === "ball" && typeof msg.seq === "number") {
                  totalReplayed += 1;
                  if (msg.seq <= prevSeq) orderViolations += 1;
                  prevSeq = msg.seq;
                } else if (msg.type === "pong") {
                  const rtt = Math.max(1, performance.now() - pingSentAt);
                  rtts.push(rtt);
                  pongsReceived += 1;
                  if (pongsReceived < 2) {
                    pingSentAt = performance.now();
                    ws.send(JSON.stringify({ type: "ping" }));
                  } else {
                    window.clearTimeout(timeout);
                    ws.close();
                    resolve();
                  }
                }
              } catch {
                // ignore
              }
            };

            ws.onerror = () => {
              window.clearTimeout(timeout);
              resolve();
            };
          });
        })
      );

      const sorted = [...rtts].sort((a, b) => a - b);
      setBenchResult({
        socketsTarget,
        connectedSockets: connected,
        totalReplayedBalls: totalReplayed,
        orderViolations,
        samples: rtts,
        p50: percentile(sorted, 0.5),
        p95: percentile(sorted, 0.95),
        p99: percentile(sorted, 0.99),
        max: sorted.length > 0 ? Math.round(sorted[sorted.length - 1]) : 0,
        shardsHit: Array.from(shardsHit).sort(),
        elapsedMs: Math.round(performance.now() - started),
      });
      void loadDiagnostics();
    } finally {
      closeBenchSockets();
      setBenchRunning(false);
    }
  };

  if (!open) return null;

  const fs = data?.factSheet as
    | {
        topScorerOverall?: { name: string; runs: number; balls: number } | null;
        topBowlerOverall?: { name: string; wickets: number; runs: number } | null;
        notTrackedFields?: string[];
        allowedNumbers?: string[];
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
                Sharded Edge Architecture, SHA-256 Ledger & AI Guardrails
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
          {/* Real-Time Delivery SLA & Zero-Gap Sequence Monitor */}
          {slaTelemetry && (
            <div className="surface-elevated rounded-xl p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-400">
                  <Activity className="h-3.5 w-3.5" />
                  <span>Real-Time Delivery SLA &amp; Zero-Gap Monitor</span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    slaTelemetry.sequenceGaps === 0 && slaTelemetry.outOfOrderFrames === 0
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {slaTelemetry.sequenceGaps === 0 && slaTelemetry.outOfOrderFrames === 0
                    ? "0 Gaps · In-Order Verified"
                    : `${slaTelemetry.sequenceGaps} Gaps · ${slaTelemetry.outOfOrderFrames} Out-of-Order`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="surface-card rounded-lg p-2">
                  <p className="text-[10px] uppercase text-muted-token">P50 Delivery</p>
                  <p className="mt-0.5 font-extrabold tabular-nums text-emerald-400">
                    {slaTelemetry.p50Ms !== null ? `${slaTelemetry.p50Ms} ms` : "Waiting ball"}
                  </p>
                </div>
                <div className="surface-card rounded-lg p-2">
                  <p className="text-[10px] uppercase text-muted-token">P95 / Max</p>
                  <p className="mt-0.5 font-extrabold tabular-nums">
                    {slaTelemetry.p95Ms !== null
                      ? `${slaTelemetry.p95Ms} / ${slaTelemetry.maxMs ?? slaTelemetry.p95Ms} ms`
                      : "—"}
                  </p>
                </div>
                <div className="surface-card rounded-lg p-2">
                  <p className="text-[10px] uppercase text-muted-token">WS Calibrated RTT</p>
                  <p className="mt-0.5 font-extrabold tabular-nums">
                    {slaTelemetry.rttMs !== null ? `${slaTelemetry.rttMs} ms` : "—"}
                  </p>
                </div>
                <div className="surface-card rounded-lg p-2">
                  <p className="text-[10px] uppercase text-muted-token">Live / Replayed</p>
                  <p className="mt-0.5 font-extrabold tabular-nums">
                    {slaTelemetry.liveFrames} / {slaTelemetry.replayedFrames}
                  </p>
                </div>
                <div className="surface-card rounded-lg p-2">
                  <p className="text-[10px] uppercase text-muted-token">PWA Offline Cache</p>
                  <p className="mt-0.5 font-bold text-sky-300">
                    {offlineCachedAt ? "Active (Offline)" : "Synced Ready"}
                  </p>
                </div>
              </div>

              {slaTelemetry.samples.length > 0 && (
                <div className="mt-2.5">
                  <div className="mb-1 flex items-center justify-between text-[10px] text-muted-token tabular-nums">
                    <span>
                      Last {slaTelemetry.samples.length} live deliveries (NTP-calibrated clock offset; deduped:{" "}
                      {slaTelemetry.duplicateFramesDropped})
                    </span>
                    <span>Latest: {slaTelemetry.lastMs}ms</span>
                  </div>
                  <div className="flex h-7 items-end gap-0.5">
                    {slaTelemetry.samples.map((ms, idx) => {
                      const denom = Math.max(40, slaTelemetry.maxMs ?? 100);
                      const pct = Math.max(14, Math.min(100, (ms / denom) * 100));
                      return (
                        <div
                          key={idx}
                          title={`${ms} ms`}
                          className={`flex-1 rounded-t-sm ${
                            ms > 600 ? "bg-rose-400" : ms > 250 ? "bg-amber-400" : "bg-emerald-400"
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Multi-Tier Sharded Edge WebSocket Topology */}
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-400">
                <Wifi className="h-3.5 w-3.5" />
                <span>Multi-Tier Sharded Edge WebSocket Topology</span>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-400">
                {data?.topology?.mode ?? "sharded-edge-relay"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="surface-card rounded-lg p-2.5">
                <p className="text-[10px] uppercase text-muted-token">Total Sockets</p>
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

            {data?.topology?.shards && data.topology.shards.length > 0 && (
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {data.topology.shards.map((sh) => (
                  <div key={sh.shardId} className="surface-card rounded-lg p-2 text-[11px] tabular-nums">
                    <div className="flex items-center justify-between font-bold">
                      <span className="text-emerald-400">{sh.shardId}</span>
                      <span>{sh.sockets} ws</span>
                    </div>
                    <div className="text-[10px] text-muted-token">{sh.pushedCount} pushes</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Interactive 16-Socket Edge Benchmark */}
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-sky-300">
                  <Gauge className="h-3.5 w-3.5" />
                  <span>Live Browser P50 / P95 / P99 Edge Benchmark</span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-token">
                  Spawns 16 concurrent WebSockets across RelayHub shards (50% with ?since= gap
                  replay) and measures true Relay RTT.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void runEdgeLoadBenchmark()}
                disabled={benchRunning}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Activity className={`h-3.5 w-3.5 ${benchRunning ? "animate-spin" : ""}`} />
                <span>{benchRunning ? "Probing 16 Sockets..." : "Run 16-Socket Benchmark"}</span>
              </button>
            </div>

            {benchResult && (
              <div className="mt-3 space-y-2.5 border-t border-slate-800/60 pt-2.5">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  <div className="surface-card rounded-lg p-2">
                    <p className="text-[10px] uppercase text-muted-token">Connected</p>
                    <p className="font-extrabold tabular-nums text-emerald-400">
                      {benchResult.connectedSockets}/{benchResult.socketsTarget}
                    </p>
                  </div>
                  <div className="surface-card rounded-lg p-2">
                    <p className="text-[10px] uppercase text-muted-token">P50 RTT</p>
                    <p className="font-extrabold tabular-nums">{benchResult.p50} ms</p>
                  </div>
                  <div className="surface-card rounded-lg p-2">
                    <p className="text-[10px] uppercase text-muted-token">P95 / P99</p>
                    <p className="font-extrabold tabular-nums">
                      {benchResult.p95} / {benchResult.p99} ms
                    </p>
                  </div>
                  <div className="surface-card rounded-lg p-2">
                    <p className="text-[10px] uppercase text-muted-token">Replayed</p>
                    <p className="font-extrabold tabular-nums">
                      {benchResult.totalReplayedBalls} balls
                    </p>
                  </div>
                  <div className="surface-card rounded-lg p-2">
                    <p className="text-[10px] uppercase text-muted-token">Order Errors</p>
                    <p
                      className={`font-extrabold tabular-nums ${
                        benchResult.orderViolations === 0 ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {benchResult.orderViolations}
                    </p>
                  </div>
                </div>

                {/* RTT Sample Sparkbars */}
                {benchResult.samples.length > 0 && (
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px] text-muted-token tabular-nums">
                      <span>Sample RTT Distribution ({benchResult.samples.length} pings across {benchResult.shardsHit.join(", ")})</span>
                      <span>Total probe: {benchResult.elapsedMs}ms</span>
                    </div>
                    <div className="flex h-8 items-end gap-0.5">
                      {benchResult.samples.slice(0, 32).map((ms, i) => {
                        const pct = Math.max(12, Math.min(100, (ms / Math.max(30, benchResult.max)) * 100));
                        return (
                          <div
                            key={i}
                            title={`${Math.round(ms)} ms`}
                            className={`flex-1 rounded-t-sm ${
                              ms > 500 ? "bg-rose-400" : ms > 250 ? "bg-amber-400" : "bg-emerald-400"
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Cryptographic SHA-256 Delivery Ledger */}
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-400">
                <Lock className="h-3.5 w-3.5" />
                <span>SHA-256 Cryptographic Delivery Hash Chain</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  ledgerStatus?.valid !== false
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-rose-500/15 text-rose-400"
                }`}
              >
                {ledgerStatus && ledgerStatus.verifiedLinks > 0
                  ? `${ledgerStatus.valid ? "Verified" : "Mismatch"} (${ledgerStatus.verifiedLinks} chained)`
                  : "WebCrypto Ready"}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-token">
              <span>
                Every ball links <code>prevHash | seq | cycle | runs | wicket | score</code> via{" "}
                <code>crypto.subtle.digest</code>.
              </span>
              {(data?.latestHash || ledgerStatus?.latestHash) && (
                <code className="surface-card rounded px-2 py-0.5 font-mono text-[10px] text-emerald-400">
                  Tip: {(ledgerStatus?.latestHash ?? data?.latestHash ?? "GENESIS").slice(0, 16)}…
                </code>
              )}
            </div>
          </div>

          {/* AI Pipeline Models & Fact Sheet */}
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

          <div className="surface-elevated rounded-xl p-3.5">
            <div className="mb-2 flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Verified Fact Sheet & Numeric Grounding Whitelist</span>
            </div>
            {fs && (
              <div className="space-y-2.5">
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
                    {(fs.allowedNumbers ?? []).slice(0, 20).map((n, idx) => (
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
