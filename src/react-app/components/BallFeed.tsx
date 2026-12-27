import { memo, useMemo, useState } from "react";
import { ShieldCheck, Sparkles } from "lucide-react";
import { formatBallBadge } from "../../shared/cricket.ts";
import type { BallEvent } from "../../shared/types.ts";

interface BallFeedProps {
  balls: BallEvent[];
  loading: boolean;
}

type FeedFilter = "all" | "boundaries" | "wickets" | "extras";
const DEFAULT_VISIBLE_LIMIT = 30;

export const BallFeed = memo(function BallFeed({ balls, loading }: BallFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [showAll, setShowAll] = useState(false);

  const ordered = useMemo(() => [...balls].sort((a, b) => b.seq - a.seq), [balls]);
  const boundariesCount = useMemo(
    () => ordered.filter((b) => b.runsOffBat === 4 || b.runsOffBat === 6).length,
    [ordered]
  );
  const wicketsCount = useMemo(() => ordered.filter((b) => b.isWicket).length, [ordered]);
  const extrasCount = useMemo(
    () => ordered.filter((b) => b.extraType !== null || b.extras > 0).length,
    [ordered]
  );

  const filteredBalls = useMemo(
    () =>
      ordered.filter((b) => {
        if (filter === "boundaries") return b.runsOffBat === 4 || b.runsOffBat === 6;
        if (filter === "wickets") return b.isWicket;
        if (filter === "extras") return b.extraType !== null || b.extras > 0;
        return true;
      }),
    [ordered, filter]
  );

  const visibleBalls = useMemo(
    () => (showAll ? filteredBalls : filteredBalls.slice(0, DEFAULT_VISIBLE_LIMIT)),
    [filteredBalls, showAll]
  );

  if (loading && ordered.length === 0) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="surface-elevated h-16 animate-pulse rounded-xl" />
        ))}
      </div>
    );
  }

  if (ordered.length === 0) {
    return (
      <div className="surface-elevated rounded-xl p-6 text-center text-sm text-muted-token">
        Waiting for the first delivery to be bowled...
      </div>
    );
  }

  return (
    <div className="space-y-2.5" aria-label="Ball-by-ball live feed">
      {/* Phase & Event Filters */}
      <div className="flex flex-wrap items-center gap-1.5 pb-1">
        {(
          [
            { id: "all", label: `All (${ordered.length})` },
            { id: "boundaries", label: `4s & 6s (${boundariesCount})` },
            { id: "wickets", label: `Wickets (${wicketsCount})` },
            { id: "extras", label: `Extras (${extrasCount})` },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold tabular-nums transition ${
                active
                  ? "bg-emerald-500 text-slate-950"
                  : "surface-elevated text-muted-token hover:text-emerald-400"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {visibleBalls.length === 0 ? (
        <div className="surface-elevated rounded-xl p-5 text-center text-xs text-muted-token">
          No deliveries match the &quot;{filter}&quot; filter in the current cycle yet.
        </div>
      ) : (
        <>
          {visibleBalls.map((ball, idx) => {
            const badge = formatBallBadge(ball);
            const isSix = ball.runsOffBat === 6;
            const isFour = ball.runsOffBat === 4;
            const badgeClasses = ball.isWicket
              ? "bg-rose-500 text-white shadow-sm shadow-rose-500/30"
              : isSix
                ? "bg-amber-400 text-slate-950 font-black shadow-sm shadow-amber-400/30"
                : isFour
                  ? "bg-emerald-500 text-slate-950 font-black"
                  : ball.extraType
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : "surface-elevated text-slate-300";

            return (
              <article
                key={ball.seq}
                className={`surface-elevated flex items-start gap-3 rounded-xl p-3 transition ${
                  idx === 0 ? "animate-ball-pop" : ""
                } ${
                  ball.isWicket
                    ? "border-rose-500/40 bg-rose-500/5"
                    : isSix
                      ? "border-amber-400/35 bg-amber-400/5"
                      : ""
                }`}
              >
                <div className="flex flex-col items-center gap-1 pt-0.5">
                  <span
                    className={`inline-flex h-8 min-w-9 items-center justify-center rounded-lg px-1.5 text-xs font-bold tabular-nums ${badgeClasses}`}
                  >
                    {badge}
                  </span>
                  <span className="text-[10px] font-semibold tabular-nums text-muted-token">
                    {ball.overDisplay}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className="font-semibold text-slate-200">
                      {ball.bowler} to {ball.striker}
                    </span>
                    <div className="flex items-center gap-2 text-[11px] tabular-nums text-muted-token">
                      {ball.aiCommentary && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                          <Sparkles className="h-2.5 w-2.5" />
                          AI
                        </span>
                      )}
                      <span>
                        {ball.teamScore}/{ball.teamWickets}
                      </span>
                      <span className="opacity-60">#{ball.seq}</span>
                      {ball.ballHash && (
                        <span
                          title={`SHA-256 Chain Digest: ${ball.ballHash}`}
                          className="hidden items-center gap-0.5 rounded bg-slate-800/60 px-1 py-0.5 font-mono text-[9px] text-emerald-400 sm:inline-flex"
                        >
                          <ShieldCheck className="h-2.5 w-2.5" />
                          {ball.ballHash.slice(0, 6)}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                    {ball.commentary}
                  </p>
                </div>
              </article>
            );
          })}
          {filteredBalls.length > DEFAULT_VISIBLE_LIMIT && (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="surface-elevated w-full rounded-xl py-2 text-xs font-semibold text-emerald-400 transition hover:border-emerald-500/40"
            >
              {showAll
                ? "Show latest 30 deliveries"
                : `Show all ${filteredBalls.length} deliveries (${filteredBalls.length - DEFAULT_VISIBLE_LIMIT} older)`}
            </button>
          )}
        </>
      )}
    </div>
  );
});
