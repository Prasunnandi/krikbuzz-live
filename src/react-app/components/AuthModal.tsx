import { useEffect, useState } from "react";
import { Shield, UserCheck, X } from "lucide-react";
import type { PublicUser } from "../../shared/types.ts";
import { ApiError, api } from "../lib/api.ts";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: (token: string, user: PublicUser) => void;
}

export function AuthModal({ open, onClose, onAuthSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res =
        mode === "signup"
          ? await api.signup({ email, password, name })
          : await api.login({ email, password });
      onAuthSuccess(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPass: string) => {
    setMode("login");
    setEmail(demoEmail);
    setPassword(demoPass);
    setLoading(true);
    setError(null);
    try {
      const res = await api.login({ email: demoEmail, password: demoPass });
      onAuthSuccess(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demo login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="surface-card relative w-full max-w-md rounded-2xl p-5 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="surface-elevated absolute right-4 top-4 rounded-lg p-1.5 text-muted-token hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 id="auth-modal-title" className="text-base font-bold">
          {mode === "login" ? "Sign in to Krikbuzz Live" : "Create a Fan Account"}
        </h2>
        <p className="mt-1 text-xs text-muted-token">
          Predict overs, climb the leaderboard, and join live match chat.
        </p>

        {/* Mode toggle */}
        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-900/70 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              mode === "login" ? "bg-emerald-500 text-slate-950" : "text-muted-token"
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              mode === "signup" ? "bg-emerald-500 text-slate-950" : "text-muted-token"
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === "signup" && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-medium">
                Display Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rohit Fan"
                className="surface-elevated w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-medium">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@krikbuzz.live"
              className="surface-elevated w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-medium">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="surface-elevated w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading ? "Please wait..." : mode === "login" ? "Log in" : "Create Fan Account"}
          </button>
        </form>

        {/* Quick Demo Logins */}
        <div className="mt-4 border-t border-slate-800/70 pt-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-token">
            Instant Demo Accounts
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void quickLogin("fan@krikbuzz.live", "FanPass#2026")}
              className="surface-elevated inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-emerald-400 hover:border-emerald-500/40"
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>Demo Fan</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void quickLogin("admin@krikbuzz.live", "KrikbuzzAdmin#2026")}
              className="surface-elevated inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-amber-300 hover:border-amber-500/40"
            >
              <Shield className="h-3.5 w-3.5" />
              <span>Demo Admin</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
