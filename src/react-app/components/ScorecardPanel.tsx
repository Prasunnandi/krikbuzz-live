import { memo, useState } from "react";
import type { BallEvent, MatchScorecard, MonteCarloForecast } from "../../shared/types.ts";
import { WagonWheelCard } from "./WagonWheelCard.tsx";

interface ScorecardPanelProps {
  scorecard: MatchScorecard;
  balls?: BallEvent[];
  monteCarlo?: MonteCarloForecast | null;
}

export const ScorecardPanel = memo(function ScorecardPanel({
  scorecard,
  balls = [],
  monteCarlo,
}: ScorecardPanelProps) {
  const [selectedInnings, setSelectedInnings] = useState<number>(scorecard.currentInnings);
  const activeInn =
    scorecard.innings.find((i) => i.innings === selectedInnings) ??
    scorecard.innings[scorecard.innings.length - 1];

  if (!activeInn) {
    return (
      <div className="surface-elevated rounded-xl p-6 text-center text-sm text-muted-token">
        Scorecard will populate as soon as play begins.
      </div>
    );
  }

  const maxOverRuns = Math.max(12, ...activeInn.oversList.map((o) => o.runs));

  const wormMaxOvers = Math.max(
    10,
    scorecard.oversLimit,
    ...scorecard.innings.map((i) => i.oversList.length)
  );
  const wormSeries = scorecard.innings.map((inn, idx) => {
    let cum = 0;
    const points = [{ over: 0, cum: 0, wickets: 0 }];
    for (const ov of inn.oversList) {
      cum += ov.runs;
      points.push({ over: ov.over, cum, wickets: ov.wickets });
    }
    return {
      innings: inn.innings,
      team: inn.battingTeam,
      color: idx === 0 ? "#10B981" : "#F59E0B",
      total: cum,
      points,
    };
  });
  const coneMaxRuns = monteCarlo?.overCones.reduce((m, c) => Math.max(m, c.p90), 0) ?? 0;
  const wormMaxRuns = Math.max(
    30,
    coneMaxRuns,
    ...wormSeries.flatMap((s) => s.points.map((p) => p.cum))
  );
  const wormX = (ov: number) => 24 + (ov / Math.max(1, wormMaxOvers)) * 356;
  const wormY = (runs: number) => 106 - (runs / Math.max(1, wormMaxRuns)) * 88;

  const activeSeries = wormSeries.find((s) => s.innings === scorecard.currentInnings);
  const activeAnchorPt = activeSeries?.points[activeSeries.points.length - 1] ?? { over: 0, cum: 0 };
  const coneCones = monteCarlo?.overCones.filter((c) => c.over > activeAnchorPt.over) ?? [];
  const coneTopPts = [activeAnchorPt, ...coneCones.map((c) => ({ over: c.over, cum: c.p90 }))];
  const coneBotPts = [...coneCones.map((c) => ({ over: c.over, cum: c.p10 })).reverse(), activeAnchorPt];
  const conePolygonPts =
    coneCones.length > 0
      ? [...coneTopPts, ...coneBotPts]
          .map((p) => `${wormX(p.over).toFixed(1)},${wormY(p.cum).toFixed(1)}`)
          .join(" ")
      : "";
  const coneMedianPts =
    coneCones.length > 0
      ? [activeAnchorPt, ...coneCones.map((c) => ({ over: c.over, cum: c.p50 }))]
          .map((p) => `${wormX(p.over).toFixed(1)},${wormY(p.cum).toFixed(1)}`)
          .join(" ")
      : "";

  // Desktop-only Scoring DNA & Match Phase analytics
  const sixRuns = activeInn.sixes * 6;
  const fourRuns = activeInn.fours * 4;
  const runningRuns = Math.max(0, activeInn.runs - sixRuns - fourRuns);
  const totalRunsDenom = Math.max(1, sixRuns + fourRuns + runningRuns);
  const boundaryPct = Math.round(((sixRuns + fourRuns) / totalRunsDenom) * 100);
  const ringCirc = 2 * Math.PI * 34;
  const sixDash = (sixRuns / totalRunsDenom) * ringCirc;
  const fourDash = (fourRuns / totalRunsDenom) * ringCirc;
  const runDash = Math.max(0, ringCirc - sixDash - fourDash);

  const phases = [
    { label: "Powerplay (Ov 1–3)", min: 1, max: 3, barClass: "bg-emerald-500" },
    { label: "Middle (Ov 4–7)", min: 4, max: 7, barClass: "bg-sky-500" },
    { label: "Death (Ov 8–10)", min: 8, max: Math.max(10, scorecard.oversLimit), barClass: "bg-amber-500" },
  ].map((ph) => {
    const ovs = activeInn.oversList.filter((o) => o.over >= ph.min && o.over <= ph.max);
    const runs = ovs.reduce((sum, o) => sum + o.runs, 0);
    const wkts = ovs.reduce((sum, o) => sum + o.wickets, 0);
    const ballsInPhase = ovs.reduce((sum, o) => sum + o.legalBalls, 0);
    const rpo = ballsInPhase > 0 ? ((runs / ballsInPhase) * 6).toFixed(2) : "—";
    return { ...ph, runs, wkts, ballsInPhase, rpo };
  });
  const maxPhaseRuns = Math.max(15, ...phases.map((p) => p.runs));

  const topContributors = [...activeInn.batsmen]
    .filter((b) => b.runs > 0 || b.balls > 0)
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 5);
  const fowList = activeInn.fallOfWickets ?? [];

  return (
    <div className="space-y-4">
      {/* Innings Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2" role="tablist" aria-label="Innings selector">
          {scorecard.innings.map((inn) => {
            const active = inn.innings === activeInn.innings;
            return (
              <button
                key={inn.innings}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedInnings(inn.innings)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                  active
                    ? "bg-emerald-500 text-slate-950"
                    : "surface-elevated text-muted-token hover:text-slate-100"
                }`}
              >
                {inn.battingTeam} · {inn.runs}/{inn.wickets} ({inn.overs})
              </button>
            );
          })}
        </div>

        <span className="text-xs tabular-nums text-muted-token">
          Extras: {activeInn.extras.total} (w {activeInn.extras.wides}, nb{" "}
          {activeInn.extras.noBalls}, b {activeInn.extras.byes}, lb {activeInn.extras.legByes})
        </span>
      </div>

      {/* Horizontal Desktop Bento Grid for Manhattan & Worm (single-column on mobile) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Over-by-Over Manhattan Chart */}
        {activeInn.oversList.length > 0 && (
          <div className="surface-elevated rounded-xl p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-token">
              <span>Manhattan · Runs Per Over</span>
              <span className="tabular-nums">
                {activeInn.fours} fours · {activeInn.sixes} sixes · {activeInn.dots} dots
              </span>
            </div>
            <div className="flex h-28 items-end gap-1.5 overflow-x-auto pb-1">
              {activeInn.oversList.map((ov) => {
                const barPx = Math.max(8, Math.round((ov.runs / maxOverRuns) * 72));
                return (
                  <div
                    key={ov.over}
                    className="flex h-full min-w-7 flex-1 flex-col items-center justify-end gap-1"
                    title={`Over ${ov.over}: ${ov.runs} runs, ${ov.wickets} wicket(s)`}
                  >
                    <span className="text-[10px] font-bold tabular-nums text-slate-300">
                      {ov.runs}
                    </span>
                    <div
                      className={`w-full max-w-8 rounded-t-md transition-all ${
                        ov.wickets > 0
                          ? "bg-gradient-to-t from-rose-600 to-rose-400"
                          : ov.runs >= 11
                            ? "bg-gradient-to-t from-amber-500 to-amber-300"
                            : "bg-gradient-to-t from-emerald-600 to-emerald-400"
                      }`}
                      style={{ height: `${barPx}px` }}
                    />
                    <span className="text-[10px] tabular-nums text-muted-token">
                      O{ov.over}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Cumulative Runs Worm Chart */}
        {wormSeries.some((s) => s.points.length > 1) && (
          <div className="surface-elevated rounded-xl p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-token">
              <span>Worm · Cumulative Runs Progression</span>
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                {wormSeries.map((s) => (
                  <span key={s.innings} className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    <span>
                      Inn {s.innings} ({s.team}): {s.total}
                    </span>
                  </span>
                ))}
                {coneCones.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-sky-400">
                    <span className="h-2 w-3 rounded-sm border border-sky-400/70 bg-sky-400/35" />
                    <span>P10-P90 Cone</span>
                  </span>
                )}
              </div>
            </div>

            <svg
              viewBox="0 0 400 124"
              className="h-28 w-full"
              role="img"
              aria-label="Cumulative runs worm chart comparing innings progression"
            >
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const y = wormY(wormMaxRuns * frac);
                return (
                  <g key={frac}>
                    <line
                      x1={24}
                      y1={y}
                      x2={380}
                      y2={y}
                      stroke="#64748B"
                      strokeOpacity="0.22"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={20}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="8"
                      fill="#94A3B8"
                    >
                      {Math.round(wormMaxRuns * frac)}
                    </text>
                  </g>
                );
              })}
              <line
                x1={24}
                y1={106}
                x2={380}
                y2={106}
                stroke="#64748B"
                strokeOpacity="0.35"
                strokeWidth="1"
              />
              {conePolygonPts && (
                <g>
                  <polygon points={conePolygonPts} fill="#38BDF8" fillOpacity="0.16" />
                  <polyline
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                    points={coneMedianPts}
                  />
                </g>
              )}
              {wormSeries.map((s) => {
                const polylinePts = s.points
                  .map((p) => `${wormX(p.over).toFixed(1)},${wormY(p.cum).toFixed(1)}`)
                  .join(" ");
                return (
                  <g key={s.innings}>
                    <polyline
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={polylinePts}
                    />
                    {s.points
                      .filter((p) => p.wickets > 0)
                      .map((p) => (
                        <circle
                          key={`w-${s.innings}-${p.over}`}
                          cx={wormX(p.over)}
                          cy={wormY(p.cum)}
                          r="3.5"
                          fill="#F43F5E"
                          stroke="#0F172A"
                          strokeWidth="1"
                        />
                      ))}
                  </g>
                );
              })}
              <text x={24} y={118} fontSize="8" fill="#94A3B8">
                0 ov
              </text>
              <text x={380} y={118} textAnchor="end" fontSize="8" fill="#94A3B8">
                {wormMaxOvers} ov
              </text>
            </svg>
          </div>
        )}
      </div>

      {/* Horizontal Analytics Row: Wagon Wheel + Desktop-Only Scoring DNA / Phase Impact + Batter Contribution */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <WagonWheelCard balls={balls} activeInnings={activeInn} />

        {/* Desktop-only Visual Analytics Card */}
        <div className="hidden space-y-3 md:block">
          {/* Visualization 1: Scoring DNA Donut & Phase Split */}
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="mb-2.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-token">
              <span>Scoring DNA &amp; Phase Split</span>
              <span className="tabular-nums">{activeInn.legalBalls} legal balls</span>
            </div>
            <div className="grid grid-cols-12 items-center gap-3">
              {/* SVG Donut */}
              <div className="col-span-5 flex items-center gap-2.5">
                <svg viewBox="0 0 92 92" className="h-20 w-20 shrink-0" role="img" aria-label="Boundary vs running runs donut">
                  <circle cx="46" cy="46" r="34" fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="10" />
                  {activeInn.runs > 0 && (
                    <g transform="rotate(-90 46 46)">
                      <circle
                        cx="46"
                        cy="46"
                        r="34"
                        fill="none"
                        stroke="#F59E0B"
                        strokeWidth="10"
                        strokeDasharray={`${sixDash} ${ringCirc}`}
                        strokeDashoffset="0"
                      />
                      <circle
                        cx="46"
                        cy="46"
                        r="34"
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="10"
                        strokeDasharray={`${fourDash} ${ringCirc}`}
                        strokeDashoffset={-sixDash}
                      />
                      <circle
                        cx="46"
                        cy="46"
                        r="34"
                        fill="none"
                        stroke="#38BDF8"
                        strokeWidth="10"
                        strokeDasharray={`${runDash} ${ringCirc}`}
                        strokeDashoffset={-(sixDash + fourDash)}
                      />
                    </g>
                  )}
                  <text x="46" y="44" textAnchor="middle" fontSize="13" fontWeight="800" fill="currentColor">
                    {boundaryPct}%
                  </text>
                  <text x="46" y="56" textAnchor="middle" fontSize="7" fill="#94A3B8">
                    BDRY
                  </text>
                </svg>
                <div className="space-y-1 text-[11px] tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span>6s: {sixRuns}r</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    <span>4s: {fourRuns}r</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-sky-400" />
                    <span>1s–3s: {runningRuns}r</span>
                  </div>
                </div>
              </div>

              {/* Phase Split Bars */}
              <div className="col-span-7 space-y-2 border-l border-slate-500/15 pl-3">
                {phases.map((ph) => {
                  const pct = Math.min(100, Math.round((ph.runs / maxPhaseRuns) * 100));
                  return (
                    <div key={ph.label} className="space-y-0.5 text-[11px] tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-muted-token">{ph.label}</span>
                        <span className="font-bold">
                          {ph.runs}/{ph.wkts} ({ph.rpo})
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-500/15">
                        <div
                          className={`h-full rounded-full ${ph.barClass} transition-all`}
                          style={{ width: `${ph.ballsInPhase > 0 ? Math.max(6, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Visualization 2: Batter Share & Fall of Wickets Track */}
          <div className="surface-elevated rounded-xl p-3.5">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-token">
              <span>Batter Share &amp; Fall of Wickets</span>
              <span className="tabular-nums">{fowList.length} wicket(s)</span>
            </div>
            {topContributors.length === 0 ? (
              <p className="text-xs text-muted-token">No batting impact data yet.</p>
            ) : (
              <div className="space-y-1.5">
                {topContributors.map((bat) => {
                  const pct = Math.max(
                    4,
                    Math.round((bat.runs / Math.max(1, activeInn.runs)) * 100)
                  );
                  return (
                    <div key={bat.name} className="space-y-0.5 text-[11px] tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="truncate font-semibold">
                          {bat.name}
                          {bat.isOnCrease ? "*" : ""}
                        </span>
                        <span className="text-muted-token">
                          {bat.runs}({bat.balls}b) · SR {bat.strikeRate.toFixed(0)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-500/15">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                          style={{ width: `${bat.runs > 0 ? pct : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {fowList.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-500/15 pt-2">
                {fowList.map((w) => (
                  <span
                    key={`${w.innings}-${w.wicketNumber}-${w.seq}`}
                    className="surface-card rounded-md px-2 py-0.5 text-[10px] font-semibold tabular-nums text-rose-400"
                  >
                    {w.wicketNumber}-{w.teamScore} ({w.batter.split(" ").slice(-1)[0]}, {w.overDisplay})
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Horizontal Batting & Bowling Tables (side-by-side on desktop) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Batting Table */}
        <div className="surface-elevated overflow-x-auto rounded-xl">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-muted-token">
              <tr>
                <th className="px-3 py-2.5">Batter</th>
                <th className="px-2 py-2.5 text-right">R</th>
                <th className="px-2 py-2.5 text-right">B</th>
                <th className="px-2 py-2.5 text-right">4s</th>
                <th className="px-2 py-2.5 text-right">6s</th>
                <th className="px-3 py-2.5 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {activeInn.batsmen.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-muted-token">
                    No batters have faced a ball yet.
                  </td>
                </tr>
              ) : (
                activeInn.batsmen.map((bat) => (
                  <tr key={bat.name} className={bat.isOnCrease ? "bg-emerald-500/5" : ""}>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-100">
                        {bat.name}
                        {bat.isOnCrease ? " *" : ""}
                      </div>
                      <div className="text-[11px] text-muted-token">
                        {bat.isOut ? bat.dismissal : "not out"}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right font-bold text-slate-100">{bat.runs}</td>
                    <td className="px-2 py-2 text-right text-muted-token">{bat.balls}</td>
                    <td className="px-2 py-2 text-right text-muted-token">{bat.fours}</td>
                    <td className="px-2 py-2 text-right text-muted-token">{bat.sixes}</td>
                    <td className="px-3 py-2 text-right text-muted-token">{bat.strikeRate.toFixed(1)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Bowling Table */}
        <div className="surface-elevated overflow-x-auto rounded-xl">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-muted-token">
              <tr>
                <th className="px-3 py-2.5">Bowler</th>
                <th className="px-2 py-2.5 text-right">O</th>
                <th className="px-2 py-2.5 text-right">M</th>
                <th className="px-2 py-2.5 text-right">R</th>
                <th className="px-2 py-2.5 text-right">W</th>
                <th className="px-3 py-2.5 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {activeInn.bowlers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-muted-token">
                    No deliveries bowled yet.
                  </td>
                </tr>
              ) : (
                activeInn.bowlers.map((bw) => (
                  <tr key={bw.name}>
                    <td className="px-3 py-2 font-semibold text-slate-100">{bw.name}</td>
                    <td className="px-2 py-2 text-right text-muted-token">{bw.overs}</td>
                    <td className="px-2 py-2 text-right text-muted-token">{bw.maidens}</td>
                    <td className="px-2 py-2 text-right text-muted-token">{bw.runs}</td>
                    <td className="px-2 py-2 text-right font-bold text-emerald-400">{bw.wickets}</td>
                    <td className="px-3 py-2 text-right text-muted-token">{bw.economy.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});
