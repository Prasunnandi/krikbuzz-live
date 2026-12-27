import { useEffect, useState } from "react";
import { Check, Copy, Download, MessageCircle, Moon, Share2, Sparkles, Sun, X } from "lucide-react";
import type {
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchInfo,
  MatchScorecard,
} from "../../shared/types.ts";
import {
  buildMatchShareText,
  copyTextWithFallback,
  renderMatchShareImageBlob,
  SHARE_CARD_TEMPLATES,
  shareMatchCard,
  type ShareCardTemplate,
  type ShareCardVariant,
} from "../lib/shareCard.ts";

interface ShareCardModalProps {
  open: boolean;
  onClose: () => void;
  scorecard: MatchScorecard;
  match: MatchInfo | null;
  userRank?: LeaderboardEntry | null;
  latestChat?: ChatMessage | null;
  chatCount?: number;
  latestBall?: BallEvent | null;
  defaultVariant?: ShareCardVariant;
  onSharedToast?: (msg: string) => void;
}

export function ShareCardModal({
  open,
  onClose,
  scorecard,
  match,
  userRank,
  latestChat,
  chatCount,
  latestBall,
  defaultVariant = "dark",
  onSharedToast,
}: ShareCardModalProps) {
  const [variant, setVariant] = useState<ShareCardVariant>(defaultVariant);
  const [template, setTemplate] = useState<ShareCardTemplate>("stadium-pass");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  useEffect(() => {
    setVariant(defaultVariant);
  }, [defaultVariant, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let revoked = false;
    let objectUrl: string | null = null;

    void renderMatchShareImageBlob(scorecard, match, userRank, variant, template, {
      latestChat,
      chatCount,
      latestBall,
    }).then((blob) => {
      if (!blob || revoked) return;
      objectUrl = URL.createObjectURL(blob);
      setPreviewUrl(objectUrl);
    });

    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, scorecard, match, userRank, variant, template, latestChat, chatCount, latestBall]);

  if (!open) return null;

  const shareUrl = `${window.location.origin}/?view=live&match=${encodeURIComponent(scorecard.matchId)}`;
  const summaryText = buildMatchShareText(scorecard, match, shareUrl, userRank);

  const handleNativeShare = async () => {
    try {
      const res = await shareMatchCard(scorecard, match, shareUrl, userRank, variant, template, {
        latestChat,
        chatCount,
        latestBall,
      });
      onSharedToast?.(
        res.method === "clipboard"
          ? "Match summary card copied to clipboard!"
          : "Match card shared!"
      );
      if (res.method === "clipboard") {
        setCopiedText(true);
        window.setTimeout(() => setCopiedText(false), 2200);
      }
    } catch {
      // User dismissed share sheet
    }
  };

  const handleDownloadPng = async () => {
    const blob = await renderMatchShareImageBlob(scorecard, match, userRank, variant, template, {
      latestChat,
      chatCount,
      latestBall,
    });
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `krikbuzz-${scorecard.matchId}-${template}-seq${scorecard.latestSeq}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onSharedToast?.("Downloaded HD Match Card PNG!");
  };

  const handleCopySummary = async () => {
    await copyTextWithFallback(summaryText);
    setCopiedText(true);
    window.setTimeout(() => setCopiedText(false), 2200);
    onSharedToast?.("Formatted match summary copied!");
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(summaryText)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-card-title"
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="surface-card relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-4 shadow-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/40 pb-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Broadcast Match Card Studio</span>
            </div>
            <h2 id="share-card-title" className="mt-0.5 text-base font-bold">
              Share {scorecard.teamAShort} vs {scorecard.teamBShort} Live Card
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="surface-elevated inline-flex rounded-lg p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setVariant("dark")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
                  variant === "dark" ? "bg-emerald-500 text-slate-950" : "text-muted-token"
                }`}
              >
                <Moon className="h-3 w-3" />
                <span>Broadcast</span>
              </button>
              <button
                type="button"
                onClick={() => setVariant("light")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
                  variant === "light" ? "bg-emerald-500 text-slate-950" : "text-muted-token"
                }`}
              >
                <Sun className="h-3 w-3" />
                <span>Daylight</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close share card dialog"
              className="surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-token hover:text-rose-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Curated 6-Template Selector (08 Stadium Pass Default) */}
        <div
          className="mt-3 flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="Share card design templates"
        >
          {SHARE_CARD_TEMPLATES.map((item) => {
            const active = template === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTemplate(item.id)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                  active
                    ? "border-emerald-500 bg-emerald-500 text-slate-950 shadow-sm"
                    : "surface-elevated border-slate-700/30 text-muted-token hover:border-emerald-500/40"
                }`}
              >
                <span className="font-mono text-[10px] opacity-80">{item.code}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Live HD PNG Card Preview */}
        <div className="mt-3 overflow-hidden rounded-2xl border border-slate-700/35 bg-slate-950/30 shadow-lg">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`${scorecard.teamA} vs ${scorecard.teamB} live scorecard graphic`}
              className="aspect-[16/9] w-full object-contain"
            />
          ) : (
            <div className="flex aspect-[16/9] w-full items-center justify-center text-xs text-muted-token">
              Rendering 1200×675 Broadcast Card…
            </div>
          )}
        </div>

        {/* Action Strip */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share Card</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            className="surface-elevated inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition hover:border-emerald-500/40"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            <span>Download PNG</span>
          </button>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="surface-elevated inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition hover:border-emerald-500/40"
          >
            <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
            <span>WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="surface-elevated inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition hover:border-emerald-500/40"
          >
            {copiedText ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-muted-token" />
                <span>Copy Text</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
