import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, Bot, MessageSquare, Mic, Send, Shield, ShieldCheck } from "lucide-react";
import type { ChatMessage, PublicUser } from "../../shared/types.ts";
import { ApiError, api } from "../lib/api.ts";

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onOpenAuth: () => void;
  fillHeight?: boolean;
  variant?: "default" | "linkedin-mobile";
  onOpenAskAi?: () => void;
}

const DEFAULT_CHAT_WINDOW = 50;

const FAN_PALETTES = [
  { avatar: "bg-emerald-500/20 text-emerald-300 border-emerald-500/35", handle: "text-emerald-400" },
  { avatar: "bg-sky-500/20 text-sky-300 border-sky-500/35", handle: "text-sky-400" },
  { avatar: "bg-amber-500/20 text-amber-300 border-amber-500/35", handle: "text-amber-400" },
  { avatar: "bg-violet-500/20 text-violet-300 border-violet-500/35", handle: "text-violet-400" },
  { avatar: "bg-rose-500/20 text-rose-300 border-rose-500/35", handle: "text-rose-400" },
  { avatar: "bg-teal-500/20 text-teal-300 border-teal-500/35", handle: "text-teal-400" },
];

function pickFanPalette(seedStr: string) {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return FAN_PALETTES[hash % FAN_PALETTES.length];
}

function getInitials(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9 _-]/g, "").trim();
  if (!clean) return "F";
  const parts = clean.split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export const FanChatPanel = memo(function FanChatPanel({
  matchId,
  messages,
  user,
  token,
  onOpenAuth,
  fillHeight = false,
  variant = "default",
  onOpenAskAi,
}: FanChatPanelProps) {
  const inputId = useId();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [showAllMessages, setShowAllMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentTimestamps, setRecentTimestamps] = useState<number[]>([]);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);
  const [unseenCount, setUnseenCount] = useState(0);
  const listContainerRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(true);
  const prevCountRef = useRef(messages.length);
  const isLinkedInMobile = variant === "linkedin-mobile";
  const visibleMessages = useMemo(
    () => (showAllMessages ? messages : messages.slice(-DEFAULT_CHAT_WINDOW)),
    [messages, showAllMessages]
  );

  const scrollToBottomInternal = () => {
    const el = listContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    pinnedRef.current = true;
    setPinnedToBottom(true);
    setUnseenCount(0);
  };

  useEffect(() => {
    const added = Math.max(0, messages.length - prevCountRef.current);
    prevCountRef.current = messages.length;
    const el = listContainerRef.current;
    if (!el) return;
    if (pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    } else if (added > 0) {
      setUnseenCount((n) => n + added);
    }
  }, [messages.length]);

  useEffect(() => {
    scrollToBottomInternal();
  }, [matchId]);

  const handleListScroll = () => {
    const el = listContainerRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 56;
    pinnedRef.current = nearBottom;
    setPinnedToBottom(nearBottom);
    if (nearBottom) setUnseenCount(0);
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setRecentTimestamps((prev) => prev.filter((ts) => now - ts < 10_000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) {
      onOpenAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError(null);
    pinnedRef.current = true;
    setPinnedToBottom(true);
    try {
      await api.postChat(matchId, token, trimmed);
      setText("");
      const now = Date.now();
      setRecentTimestamps((prev) => [...prev.filter((t) => now - t < 10_000), now]);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setError(`Blocked by AI Moderation (HTTP 422): ${err.message}`);
        } else if (err.status === 429) {
          setError(`Slow down (HTTP 429): ${err.message}`);
        } else {
          setError(err.message);
        }
      } else {
        setError("Failed to send chat message");
      }
    } finally {
      setSending(false);
    }
  };

  const rateLimitChip = user ? `${Math.max(0, 5 - recentTimestamps.length)}/5 · 10s` : "AI Mod";

  const scrollPillButton = !pinnedToBottom && (
    <button
      type="button"
      onClick={scrollToBottomInternal}
      className="absolute bottom-14 right-4 z-10 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3 py-1 text-[11px] font-bold text-slate-950 shadow-lg transition hover:bg-emerald-400"
    >
      <ArrowDown className="h-3 w-3" />
      <span>{unseenCount > 0 ? `${unseenCount} new` : "Latest"}</span>
    </button>
  );

  const chatComposer = user ? (
    <form
      onSubmit={handleSubmit}
      className={
        isLinkedInMobile
          ? "flex w-full min-w-0 shrink-0 items-center gap-2 border-t border-slate-500/15 px-3 py-2"
          : "flex w-full min-w-0 shrink-0 items-center gap-2 pt-1"
      }
    >
      <label htmlFor={inputId} className="sr-only">
        Send a chat message
      </label>
      <input
        id={inputId}
        type="text"
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={isLinkedInMobile ? "Write a message..." : "Drop a cheer, meme, or hot take..."}
        className={
          isLinkedInMobile
            ? "surface-elevated h-10 min-w-0 flex-1 rounded-full px-4 text-[14px] placeholder:text-slate-500"
            : "surface-card h-10 min-w-0 flex-1 rounded-full px-3.5 text-base placeholder:text-slate-500 sm:h-9 sm:text-xs"
        }
      />
      <button
        type="submit"
        disabled={sending || !text.trim()}
        aria-label="Send message"
        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50 sm:h-9"
      >
        <Send className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
        <span className={isLinkedInMobile ? "sr-only" : "hidden sm:inline"}>Send</span>
      </button>
    </form>
  ) : (
    <div className={isLinkedInMobile ? "border-t border-slate-500/15 px-3 py-2" : ""}>
      <button
        type="button"
        onClick={onOpenAuth}
        className="w-full shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-semibold text-emerald-400 transition hover:bg-emerald-500/20"
      >
        Sign in to join Live Fan Chat
      </button>
    </div>
  );

  if (isLinkedInMobile) {
    return (
      <div className="surface-card relative flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-[22px]">
        {/* Slim Single LinkedIn Mobile Lounge Header + Inline Ask AI Trigger */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-500/15 px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-bold leading-tight">Stadium Lounge</div>
              <div className="truncate text-[10px] font-medium tabular-nums text-muted-token">
                {messages.length} msgs · {rateLimitChip}
              </div>
            </div>
          </div>

          {onOpenAskAi && (
            <button
              type="button"
              onClick={onOpenAskAi}
              aria-label="Ask AI — open Ask the Match and Voice"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-400 transition active:scale-95"
            >
              <Bot className="h-3.5 w-3.5" />
              <span>Ask AI</span>
              <Mic className="h-3 w-3 opacity-85" />
            </button>
          )}
        </div>

        {/* Edge-to-Edge LinkedIn Mobile Stream */}
        <div
          ref={listContainerRef}
          onScroll={handleListScroll}
          className="thin-scrollbar relative flex-1 min-h-0 space-y-3 overflow-y-auto overscroll-contain px-3.5 py-2.5"
        >
          {messages.length > DEFAULT_CHAT_WINDOW && !showAllMessages && (
            <button
              type="button"
              onClick={() => setShowAllMessages(true)}
              className="surface-elevated w-full rounded-full py-1 text-[11px] font-semibold text-emerald-400"
            >
              Load {messages.length - DEFAULT_CHAT_WINDOW} earlier messages
            </button>
          )}

          <div className="flex items-center gap-2.5 py-0.5">
            <span className="h-px flex-1 bg-slate-500/20" />
            <span className="font-mono text-[9.5px] font-bold uppercase tracking-widest text-muted-token">
              Live Lounge
            </span>
            <span className="h-px flex-1 bg-slate-500/20" />
          </div>

          {visibleMessages.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center gap-1.5 text-center text-xs text-muted-token">
              <MessageSquare className="h-5 w-5 text-emerald-400/70" />
              <span>Stadium lounge tuning in… say hello!</span>
            </div>
          ) : (
            visibleMessages.map((m) => {
              const isOwn = Boolean(user?.id && m.userId === user.id);
              const palette = pickFanPalette(m.name || m.userId);
              const timeLabel = new Date(m.createdAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <div key={m.id} className="flex items-start gap-2.5">
                  <div
                    aria-hidden="true"
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tracking-tight ${palette.avatar}`}
                  >
                    {getInitials(isOwn ? user?.name || m.name : m.name)}
                  </div>
                  <div
                    className={`min-w-0 flex-1 ${
                      isOwn ? "border-l-2 border-emerald-500/50 pl-2.5" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-bold text-slate-100">
                        {isOwn ? `${user?.name || m.name} (You)` : m.name}
                      </span>
                      {m.role === "admin" && (
                        <ShieldCheck
                          aria-label="Verified moderator"
                          className="h-3.5 w-3.5 text-emerald-400"
                        />
                      )}
                      <span className="text-[11px] tabular-nums text-muted-token">
                        · {timeLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-[13px] leading-[1.45] text-slate-200">
                      {m.text}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {scrollPillButton}

        {error && (
          <div
            role="alert"
            className="mx-3 mb-2 flex shrink-0 items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-300"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {chatComposer}
      </div>
    );
  }

  return (
    <div
      className={
        fillHeight
          ? "surface-elevated relative flex h-full min-h-0 flex-1 flex-col rounded-2xl p-2.5 sm:p-3"
          : "surface-elevated relative flex h-[480px] flex-col rounded-2xl p-3.5"
      }
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800/70 pb-2">
        <div className="flex items-center gap-2 text-xs font-bold">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
            <MessageSquare className="h-3.5 w-3.5" />
          </span>
          <span>Live Fan Chat</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-400">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            Live
          </span>
        </div>
        <span className="rounded-full border border-slate-700/60 bg-slate-900/40 px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted-token">
          {user ? `${Math.max(0, 5 - recentTimestamps.length)}/5 · 10s` : "Hinglish · AI Mod"}
        </span>
      </div>

      {/* Strictly internal-scrolling stadium chat stream */}
      <div
        ref={listContainerRef}
        onScroll={handleListScroll}
        className="thin-scrollbar relative my-2 flex-1 min-h-0 space-y-2 overflow-y-auto overscroll-contain pr-1.5"
      >
        {messages.length > DEFAULT_CHAT_WINDOW && !showAllMessages && (
          <button
            type="button"
            onClick={() => setShowAllMessages(true)}
            className="surface-card w-full rounded-lg py-1 text-[10.5px] font-semibold text-emerald-400"
          >
            Load {messages.length - DEFAULT_CHAT_WINDOW} earlier messages
          </button>
        )}

        {visibleMessages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center text-xs text-muted-token">
            <MessageSquare className="h-5 w-5 text-emerald-400/70" />
            <span>Stadium chat tuning in… drop the first cheer!</span>
          </div>
        ) : (
          visibleMessages.map((m) => {
            const isOwn = Boolean(user?.id && m.userId === user.id);
            const palette = pickFanPalette(m.name || m.userId);
            const timeLabel = new Date(m.createdAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });

            if (isOwn) {
              return (
                <div key={m.id} className="flex justify-end pl-8">
                  <div className="max-w-[88%] rounded-2xl rounded-br-sm border border-emerald-500/35 bg-emerald-500/15 px-3 py-2 text-xs">
                    <div className="flex items-center justify-end gap-1.5 text-[10px] text-emerald-300">
                      <span className="font-bold">You</span>
                      <span className="text-muted-token tabular-nums">{timeLabel}</span>
                    </div>
                    <p className="mt-0.5 break-words text-[12.5px] leading-[1.45] text-slate-100">
                      {m.text}
                    </p>
                  </div>
                </div>
              );
            }

            return (
              <div key={m.id} className="flex items-start gap-2 pr-3">
                <div
                  aria-hidden="true"
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold tracking-tight ${palette.avatar}`}
                >
                  {getInitials(m.name)}
                </div>
                <div className="chat-bubble-fan min-w-0 max-w-[88%] rounded-2xl rounded-tl-sm px-3 py-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className={`font-bold ${palette.handle}`}>{m.name}</span>
                    {m.role === "admin" && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1 py-0.2 text-[9px] font-bold uppercase text-amber-300">
                        <Shield className="h-2.5 w-2.5" />
                        Mod
                      </span>
                    )}
                    <span className="text-[10px] tabular-nums text-muted-token">{timeLabel}</span>
                  </div>
                  <p className="mt-0.5 break-words text-[12.5px] leading-[1.45] text-slate-200">
                    {m.text}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {scrollPillButton}

      {error && (
        <div
          role="alert"
          className="mb-2 flex shrink-0 items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {chatComposer}
    </div>
  );
});
