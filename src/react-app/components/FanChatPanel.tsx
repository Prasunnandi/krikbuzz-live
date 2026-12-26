import { useEffect, useRef, useState } from "react";
import { AlertTriangle, MessageSquare, Send, Shield } from "lucide-react";
import type { ChatMessage, PublicUser } from "../../shared/types.ts";
import { ApiError, api } from "../lib/api.ts";

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onOpenAuth: () => void;
}

export function FanChatPanel({
  matchId,
  messages,
  user,
  token,
  onOpenAuth,
}: FanChatPanelProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentTimestamps, setRecentTimestamps] = useState<number[]>([]);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length]);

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

  return (
    <div className="flex h-[460px] flex-col surface-elevated rounded-xl p-3.5">
      <div className="flex items-center justify-between border-b border-slate-800/70 pb-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <MessageSquare className="h-4 w-4 text-emerald-400" />
          <span>Live Fan Chat</span>
        </div>
        <span className="text-[11px] tabular-nums text-muted-token">
          AI Moderated · {Math.max(0, 5 - recentTimestamps.length)}/5 msgs left (10s)
        </span>
      </div>

      {/* Message list */}
      <div className="my-3 flex-1 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center text-xs text-muted-token">
            No fan chat yet. Drop the first cheer for your side!
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl px-3 py-2 text-xs ${
                m.userId === user?.id
                  ? "border border-emerald-500/30 bg-emerald-500/10"
                  : "surface-card"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                  {m.role === "admin" && <Shield className="h-3 w-3 text-amber-400" />}
                  {m.name}
                </span>
                <span className="text-[10px] tabular-nums text-muted-token">
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </span>
              </div>
              <p className="mt-1 break-words leading-relaxed text-slate-200">{m.text}</p>
            </div>
          ))
        )}
        <div ref={listEndRef} />
      </div>

      {error && (
        <div
          role="alert"
          className="mb-2 flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-300"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {user ? (
        <form onSubmit={handleSubmit} className="flex w-full min-w-0 gap-2">
          <label htmlFor="fan-chat-input" className="sr-only">
            Send a chat message
          </label>
          <input
            id="fan-chat-input"
            type="text"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Cheer, banter, or call next shot..."
            className="surface-card min-w-0 flex-1 rounded-xl px-3 py-2 text-base placeholder:text-slate-500 sm:text-xs"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            aria-label="Send message"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={onOpenAuth}
          className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
        >
          Sign in to join Live Fan Chat
        </button>
      )}
    </div>
  );
}
