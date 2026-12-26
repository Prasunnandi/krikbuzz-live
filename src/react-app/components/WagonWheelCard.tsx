import { motion } from "motion/react";
import { useState } from "react";
import { mapShotToSector } from "../../shared/cricket.ts";
import type { BallEvent, InningsScorecard } from "../../shared/types.ts";

interface WagonWheelCardProps {
  balls: BallEvent[];
  activeInnings: InningsScorecard;
}

export function WagonWheelCard({ balls, activeInnings }: WagonWheelCardProps) {
  const [selectedBatter, setSelectedBatter] = useState<string>("ALL");

  const innBalls = balls.filter(
    (b) => b.innings === activeInnings.innings && b.runsOffBat > 0
  );
  const filtered =
    selectedBatter === "ALL"
      ? innBalls
      : innBalls.filter((b) => b.striker === selectedBatter);

  const sectorTotals = new Map<string, number>();
  for (const b of filtered) {
    const { sector } = mapShotToSector(b.shotType, b.seq);
    sectorTotals.set(sector, (sectorTotals.get(sector) ?? 0) + b.runsOffBat);
  }
  const topSectors = Array.from(sectorTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  return (
    <div className="surface-elevated rounded-xl p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-token">
            Shot-Zone Wagon Wheel
          </p>
          <p className="text-[11px] text-muted-token">
            Derived from stored shot descriptions ({filtered.length} scoring shots)
          </p>
        </div>

        <select
          aria-label="Filter wagon wheel by batter"
          value={selectedBatter}
          onChange={(e) => setSelectedBatter(e.target.value)}
          className="surface-card rounded-lg px-2 py-1 text-xs font-medium"
        >
          <option value="ALL">All Batters ({activeInnings.battingTeam})</option>
          {activeInnings.batsmen.map((bat) => (
            <option key={bat.name} value={bat.name}>
              {bat.name} ({bat.runs})
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
        <div className="flex justify-center sm:col-span-6">
          <svg viewBox="0 0 220 220" className="h-44 w-44" aria-label="Cricket wagon wheel diagram">
            {/* Field oval */}
            <circle
              cx="110"
              cy="110"
              r="98"
              fill="rgba(16,185,129,0.08)"
              stroke="rgba(16,185,129,0.35)"
              strokeWidth="2"
            />
            <circle
              cx="110"
              cy="110"
              r="58"
              fill="none"
              stroke="rgba(148,163,184,0.22)"
              strokeDasharray="4 4"
            />
            <rect
              x="102"
              y="76"
              width="16"
              height="68"
              rx="3"
              fill="rgba(245,158,11,0.22)"
              stroke="rgba(245,158,11,0.45)"
            />

            {filtered.map((b) => {
              const { angleDeg } = mapShotToSector(b.shotType, b.seq);
              const rad = ((angleDeg - 90) * Math.PI) / 180;
              const length = b.runsOffBat === 6 ? 94 : b.runsOffBat === 4 ? 88 : 34 + b.runsOffBat * 14;
              const x2 = 110 + Math.cos(rad) * length;
              const y2 = 110 + Math.sin(rad) * length;
              const stroke =
                b.runsOffBat === 6
                  ? "#FBBF24"
                  : b.runsOffBat === 4
                    ? "#10B981"
                    : "#38BDF8";

              return (
                <g key={b.seq}>
                  <motion.line
                    x1="110"
                    y1="94"
                    x2={x2}
                    y2={y2}
                    stroke={stroke}
                    strokeWidth={b.runsOffBat >= 4 ? "2.4" : "1.5"}
                    strokeLinecap="round"
                    strokeOpacity={0.85}
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.35 }}
                  />
                  {b.runsOffBat >= 4 && (
                    <circle cx={x2} cy={y2} r="3" fill={stroke} />
                  )}
                </g>
              );
            })}
            <circle cx="110" cy="94" r="3.5" fill="#F8FAFC" />
          </svg>
        </div>

        <div className="space-y-2 sm:col-span-6">
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Sixes (6)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Fours (4)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              1s / 2s / 3s
            </span>
          </div>

          <div className="space-y-1.5">
            {topSectors.length === 0 ? (
              <p className="text-xs text-muted-token">No runs scored yet for this filter.</p>
            ) : (
              topSectors.map(([sector, runs]) => (
                <div
                  key={sector}
                  className="surface-card flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs tabular-nums"
                >
                  <span className="font-medium">{sector}</span>
                  <span className="font-bold text-emerald-400">{runs} runs</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
