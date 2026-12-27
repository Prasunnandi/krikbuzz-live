import { useEffect, useRef, useState } from "react";
import { Bot, ChevronDown, ChevronUp, MessageSquare, Sparkles, Volume2 } from "lucide-react";
import type { ChatMessage, PublicUser } from "../../shared/types.ts";
import { AskMatchPanel } from "./AskMatchPanel.tsx";
import { FanChatPanel } from "./FanChatPanel.tsx";

interface DesktopMessagingDockProps {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onOpenAuth: () => void;
  chatOpen: boolean;
  onToggleChat: () => void;
  askOpen: boolean;
  onToggleAsk: () => void;
}

export function DesktopMessagingDock({
  matchId,
  messages,
  user,
  token,
  onOpenAuth,
  chatOpen,
  onToggleChat,
  askOpen,
  onToggleAsk,
}: DesktopMessagingDockProps) {
  const [unreadChat, setUnreadChat] = useState(0);
  const prevCountRef = useRef(messages.length);

  useEffect(() => {
    prevCountRef.current = messages.length;
    setUnreadChat(0);
  }, [matchId]);

  useEffect(() => {
    const added = Math.max(0, messages.length - prevCountRef.current);
    prevCountRef.current = messages.length;
    if (!chatOpen && added > 0) {
      setUnreadChat((prev) => prev + added);
    }
  }, [messages.length, chatOpen]);

  useEffect(() => {
    if (chatOpen) setUnreadChat(0);
  }, [chatOpen]);

  const handleToggleChat = () => {
    onToggleChat();
  };

  return (
    <aside
      aria-label="Match messaging and AI dock"
      className="pointer-events-none fixed bottom-0 right-5 z-40 hidden items-end gap-3 md:flex"
    >
      {/* LinkedIn-Style Ask Match AI Drawer */}
      <div
        className={`surface-card pointer-events-auto flex flex-col overflow-hidden rounded-t-xl border border-b-0 shadow-[0_-6px_28px_rgba(15,23,42,0.16)] transition-all duration-200 ${
          askOpen ? "h-[480px] w-[390px]" : "w-[250px]"
        }`}
      >
        <button
          type="button"
          onClick={onToggleAsk}
          aria-expanded={askOpen}
          className="flex h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-slate-500/15 px-3 text-left transition hover:bg-emerald-500/5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-400/20 text-emerald-500">
              <Bot className="h-4 w-4" />
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-600 dark:border-slate-900"
              />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-bold leading-tight">Ask Match AI</div>
              <div className="truncate text-[10px] text-muted-token">Grounded stats &amp; Voice</div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 text-muted-token">
            <Sparkles className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            {askOpen ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
        </button>

        {askOpen && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
            <AskMatchPanel matchId={matchId} fillHeight />
          </div>
        )}
      </div>

      {/* LinkedIn-Style Fan Messaging Drawer */}
      <div
        className={`surface-card pointer-events-auto flex flex-col overflow-hidden rounded-t-xl border border-b-0 shadow-[0_-6px_28px_rgba(15,23,42,0.16)] transition-all duration-200 ${
          chatOpen ? "h-[460px] w-[360px]" : "w-[260px]"
        }`}
      >
        <button
          type="button"
          onClick={handleToggleChat}
          aria-expanded={chatOpen}
          className="flex h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-slate-500/15 px-3 text-left transition hover:bg-emerald-500/5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-400/20 text-sky-500">
              <MessageSquare className="h-4 w-4" />
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-600 dark:border-slate-900"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[13px] font-bold leading-tight">Messaging</span>
                {unreadChat > 0 && (
                  <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-slate-950 tabular-nums">
                    {unreadChat > 99 ? "99+" : unreadChat}
                  </span>
                )}
              </div>
              <div className="truncate text-[10px] tabular-nums text-muted-token">
                Fan Chat · {messages.length} msgs
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-muted-token">
            {chatOpen ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
        </button>

        {chatOpen && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-3">
            <FanChatPanel
              matchId={matchId}
              messages={messages}
              user={user}
              token={token}
              onOpenAuth={onOpenAuth}
              fillHeight
            />
          </div>
        )}
      </div>
    </aside>
  );
}
