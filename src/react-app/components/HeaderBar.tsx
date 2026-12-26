import {
  Bell,
  BellOff,
  Cpu,
  LogIn,
  LogOut,
  Moon,
  Palette,
  Radio,
  RefreshCw,
  Shield,
  Sun,
  WifiOff,
} from "lucide-react";
import type { MatchInfo, PublicUser } from "../../shared/types.ts";
import type { ConnectionState } from "../hooks/useMatchSocket.ts";
import { UI_THEMES, type UiThemeId } from "../lib/themes.ts";
import { BrandLogo } from "./BrandLogo.tsx";

interface HeaderBarProps {
  matches: MatchInfo[];
  selectedMatchId: string;
  onSelectMatch: (id: string) => void;
  uiTheme: UiThemeId;
  onSelectUiTheme: (id: UiThemeId) => void;
  onGoHome?: () => void;
  connectionState: ConnectionState;
  lastSeq: number;
  replayedCount: number;
  onReconnect: () => void;
  onSimulateDrop?: () => void;
  isSimulatingDrop?: boolean;
  dropCountdownSec?: number;
  onOpenSystemModal?: () => void;
  ledgerVerified?: boolean;
  wicketAlertsEnabled: boolean;
  onToggleWicketAlerts: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  user: PublicUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function HeaderBar({
  matches,
  selectedMatchId,
  onSelectMatch,
  uiTheme,
  onSelectUiTheme,
  onGoHome,
  connectionState,
  lastSeq,
  replayedCount,
  onReconnect,
  onSimulateDrop,
  isSimulatingDrop = false,
  dropCountdownSec = 0,
  onOpenSystemModal,
  ledgerVerified = false,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
  theme,
  onToggleTheme,
  user,
  onOpenAuth,
  onLogout,
}: HeaderBarProps) {
  const statusConfig = {
    live: {
      label: "LIVE WS",
      dotClass: "bg-emerald-400 animate-pulse",
      pillClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    },
    connecting: {
      label: "CONNECTING",
      dotClass: "bg-amber-400 animate-ping",
      pillClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    reconnecting: {
      label: "REPLAYING",
      dotClass: "bg-amber-400 animate-pulse",
      pillClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    offline: {
      label: "OFFLINE",
      dotClass: "bg-rose-400",
      pillClass: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    },
  }[connectionState];

  return (
    <header className="header-glass sticky top-0 z-40 overflow-x-hidden border-b backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* Brand + Match Selector */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onGoHome}
            title="Back to Krikbuzz Live overview"
            className="flex shrink-0 items-center gap-2 rounded-xl text-left transition hover:opacity-90"
          >
            <BrandLogo size={34} />
            <div className="leading-tight">
              <div className="flex items-center gap-1.5 text-sm font-bold tracking-tight">
                <span>Krikbuzz</span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                  Live
                </span>
              </div>
              <p className="hidden text-[11px] text-muted-token sm:block">
                Sub-second match centre
              </p>
            </div>
          </button>

          <label htmlFor="match-select" className="sr-only">
            Select match
          </label>
          <select
            id="match-select"
            value={selectedMatchId}
            onChange={(e) => onSelectMatch(e.target.value)}
            className="surface-elevated max-w-[116px] truncate rounded-lg px-2 py-1.5 text-xs font-medium sm:ml-1 sm:max-w-[200px] sm:px-2.5"
          >
            {matches.length === 0 ? (
              <option value="demo">India vs Australia (demo)</option>
            ) : (
              matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.isAlwaysLive ? "🔴 " : ""}
                  {m.teamAShort} vs {m.teamBShort} ({m.id})
                </option>
              ))
            )}
          </select>

          {/* Multi-Theme Switcher (33 Default, 30, 29, 26, 27, 25, Existing) */}
          <div className="surface-elevated inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg px-2 py-1">
            <Palette className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
            <label htmlFor="ui-theme-select" className="sr-only">
              Select broadcast UI theme
            </label>
            <select
              id="ui-theme-select"
              value={uiTheme}
              onChange={(e) => onSelectUiTheme(e.target.value as UiThemeId)}
              aria-label="Broadcast UI theme"
              title="Switch match centre UI theme"
              className="max-w-[105px] truncate bg-transparent text-xs font-semibold focus:outline-none sm:max-w-[175px]"
            >
              {UI_THEMES.map((t) => (
                <option key={t.id} value={t.id} className="bg-slate-900 text-slate-100">
                  {t.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status + Actions */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onReconnect}
            title={`WebSocket status: ${statusConfig.label}. Last seq #${lastSeq}${replayedCount > 0 ? ` (${replayedCount} replayed)` : ""}. Click to resync.`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums transition hover:opacity-90 ${statusConfig.pillClass}`}
          >
            {connectionState === "offline" ? (
              <WifiOff className="h-3 w-3" />
            ) : (
              <span className={`h-2 w-2 rounded-full ${statusConfig.dotClass}`} />
            )}
            <span>{statusConfig.label}</span>
            <span className="opacity-80">· #{lastSeq}</span>
            {connectionState === "reconnecting" && <RefreshCw className="h-3 w-3 animate-spin" />}
          </button>

          {onSimulateDrop && (
            <button
              type="button"
              onClick={onSimulateDrop}
              disabled={isSimulatingDrop}
              aria-label={
                isSimulatingDrop
                  ? `Simulating socket drop for ${dropCountdownSec}s`
                  : "Simulate 6s network drop and replay"
              }
              title="Simulate a 6s network disconnect, miss ~2 live balls, then replay missed seq in order"
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition ${
                isSimulatingDrop
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                  : "surface-elevated text-muted-token hover:border-emerald-500/40 hover:text-emerald-400"
              }`}
            >
              {isSimulatingDrop ? (
                <>
                  <WifiOff className="h-3.5 w-3.5 animate-pulse" />
                  <span className="tabular-nums">Drop {dropCountdownSec}s</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Test Replay</span>
                </>
              )}
            </button>
          )}

          {onOpenSystemModal && (
            <button
              type="button"
              onClick={onOpenSystemModal}
              aria-label="Inspect system, sharding, and AI guardrails"
              title={
                ledgerVerified
                  ? "SHA-256 Ledger Verified · Open System, Edge Shards & Load Benchmark"
                  : "System, Edge Shards & AI Guardrail Inspector"
              }
              className="surface-elevated inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-muted-token transition hover:border-emerald-500/40 hover:text-emerald-400"
            >
              <Cpu className={`h-3.5 w-3.5 ${ledgerVerified ? "text-emerald-400" : ""}`} />
              <span className="hidden lg:inline">System</span>
              {ledgerVerified && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleWicketAlerts}
            aria-pressed={wicketAlertsEnabled}
            aria-label={wicketAlertsEnabled ? "Disable wicket alerts" : "Enable wicket push alerts"}
            title={wicketAlertsEnabled ? "Wicket Push Alerts ON" : "Enable Wicket Push Alerts"}
            className={`surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-lg transition hover:border-emerald-500/40 ${
              wicketAlertsEnabled ? "text-emerald-400" : "text-muted-token"
            }`}
          >
            {wicketAlertsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            className="surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-token transition hover:border-emerald-500/40"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <span className="surface-elevated hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium sm:inline-flex">
                {user.role === "admin" ? (
                  <Shield className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Radio className="h-3.5 w-3.5 text-emerald-400" />
                )}
                <span className="max-w-[100px] truncate">{user.name}</span>
                <span className="rounded bg-slate-700/70 px-1.5 py-0.5 text-[10px] uppercase text-slate-200">
                  {user.role}
                </span>
              </span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="surface-elevated inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-muted-token transition hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
