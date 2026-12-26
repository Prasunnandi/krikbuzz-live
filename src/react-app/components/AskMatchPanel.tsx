import { useState } from "react";
import { Bot, Mic, MicOff, Send, ShieldCheck, Volume2, VolumeX } from "lucide-react";
import { ApiError, api } from "../lib/api.ts";

interface AskMatchPanelProps {
  matchId: string;
}

interface QaItem {
  id: string;
  question: string;
  answer: string;
  provider: string;
}

const QUICK_PROMPTS = [
  "Who is the top scorer?",
  "Who has the most wickets?",
  "What is the current run rate?",
  "What was the fastest ball speed?",
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [history, setHistory] = useState<QaItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const speechCtor =
    typeof window !== "undefined"
      ? ((window as unknown as Record<string, unknown>).SpeechRecognition ||
          (window as unknown as Record<string, unknown>).webkitSpeechRecognition)
      : undefined;

  const submitQuestion = async (rawQ: string) => {
    const trimmed = rawQ.trim();
    if (!trimmed) return;
    setAsking(true);
    setError(null);
    try {
      const res = await api.askMatch(matchId, trimmed);
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: res.answer,
          provider: res.provider,
        },
        ...prev.slice(0, 12),
      ]);
      setQuestion("");
      if (speakReplies && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(res.answer));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to ask the match");
    } finally {
      setAsking(false);
    }
  };

  const handleVoiceAsk = () => {
    if (!speechCtor || listening) return;
    const Rec = speechCtor as new () => SpeechRecognitionInstance;
    const recognition = new Rec();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);
    setError(null);

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError("Could not capture voice input. Try typing or check mic permissions.");
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  return (
    <div className="flex h-[460px] flex-col surface-elevated rounded-xl p-3.5">
      <div className="flex items-center justify-between border-b border-slate-800/70 pb-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Bot className="h-4 w-4 text-emerald-400" />
          <span>Ask the Match (AI + Grounded)</span>
        </div>
        <button
          type="button"
          onClick={() => setSpeakReplies((v) => !v)}
          aria-pressed={speakReplies}
          title={speakReplies ? "Voice readout ON" : "Voice readout OFF"}
          className="surface-card inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-muted-token hover:text-slate-100"
        >
          {speakReplies ? (
            <Volume2 className="h-3 w-3 text-emerald-400" />
          ) : (
            <VolumeX className="h-3 w-3" />
          )}
          <span>TTS</span>
        </button>
      </div>

      {/* Suggestion chips */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={asking}
            onClick={() => void submitQuestion(prompt)}
            className="surface-card rounded-full px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Answers feed */}
      <div className="my-3 flex-1 space-y-2.5 overflow-y-auto pr-1">
        {history.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700/80 p-4 text-center text-xs text-muted-token">
            <ShieldCheck className="mx-auto mb-1.5 h-5 w-5 text-emerald-400" />
            Every answer is strictly grounded in stored ball-by-ball SQLite data. Unrecorded
            metrics (like bowling speed or weather) are honestly refused.
          </div>
        ) : (
          history.map((item) => (
            <div key={item.id} className="surface-card space-y-1.5 rounded-xl p-3 text-xs">
              <div className="font-semibold text-emerald-400">Q: {item.question}</div>
              <p className="leading-relaxed text-slate-200">{item.answer}</p>
              <div className="flex items-center gap-1 text-[10px] text-muted-token">
                <ShieldCheck className="h-3 w-3 text-emerald-400" />
                <span>Verified from stored deliveries · {item.provider}</span>
              </div>
            </div>
          ))
        )}
      </div>

      {error && (
        <p role="alert" className="mb-2 text-[11px] text-rose-400">
          {error}
        </p>
      )}

      {/* Input + Voice */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="flex gap-2"
      >
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-match-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about scorers, wickets, run rate..."
          className="surface-card flex-1 rounded-xl px-3 py-2 text-xs placeholder:text-slate-500"
        />
        <button
          type="button"
          onClick={handleVoiceAsk}
          disabled={!speechCtor || asking}
          aria-label="Voice ask the match"
          title={speechCtor ? "Ask by voice" : "Voice recognition unsupported in this browser"}
          className={`surface-card inline-flex h-9 w-9 items-center justify-center rounded-xl transition ${
            listening
              ? "border-rose-500 bg-rose-500/20 text-rose-300 animate-pulse"
              : "text-muted-token hover:text-emerald-400 disabled:opacity-40"
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <button
          type="submit"
          disabled={asking || !question.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{asking ? "..." : "Ask"}</span>
        </button>
      </form>
    </div>
  );
}
