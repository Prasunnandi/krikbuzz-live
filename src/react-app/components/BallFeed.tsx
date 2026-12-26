import { Sparkles } from "lucide-react";
import { formatBallBadge } from "../../shared/cricket.ts";
import type { BallEvent } from "../../shared/types.ts";

interface BallFeedProps {
  balls: BallEvent[];
  loading: boolean;
}

export function BallFeed({ balls, loading }: BallFeedProps) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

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
      {ordered.map((ball) => {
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
            className={`surface-elevated animate-ball-pop flex items-start gap-3 rounded-xl p-3 transition ${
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
                </div>
              </div>

              <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                {ball.commentary}
              </p>
            </div>
          </article>
        );
      })}
    </div>
  );
}
