import {
  Bell,
  BellOff,
  CheckCircle2,
  Cpu,
  Download,
  LogIn,
  LogOut,
  Radio,
  RefreshCw,
  Shield,
  WifiOff,
} from "lucide-react";
import type { MatchInfo, PublicUser } from "../../shared/types.ts";
import type { ConnectionState } from "../hooks/useMatchSocket.ts";
import type { MobileLayoutId } from "../lib/mobileLayout.ts";
import type { ThemeId } from "../lib/themes.ts";
import { BrandLogo } from "./BrandLogo.tsx";
import { ThemePicker } from "./ThemePicker.tsx";

interface HeaderBarProps {
  matches: MatchInfo[];
  selectedMatchId: string;
  onSelectMatch: (id: string) => void;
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
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  mobileLayout?: MobileLayoutId;
  onSelectMobileLayout?: (layout: MobileLayoutId) => void;
  onInstallApp?: () => void;
  isAppInstalled?: boolean;
  user: PublicUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function HeaderBar({
  matches,
  selectedMatchId,
  onSelectMatch,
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
  onSelectTheme,
  mobileLayout,
  onSelectMobileLayout,
  onInstallApp,
  isAppInstalled = false,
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
    <header className="header-glass sticky top-0 z-40 border-b backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-1.5 px-3 py-2 sm:px-5 lg:max-w-[1440px] lg:flex-row lg:items-center lg:justify-between lg:py-2.5">
        {/* Row 1 on Mobile / Left on Desktop: Brand + Match Selector + Mobile Sign-in */}
        <div className="flex w-full min-w-0 items-center justify-between gap-2 lg:w-auto lg:justify-start">
          <div className="flex min-w-0 flex-1 items-center gap-2 lg:flex-initial">
            <button
              type="button"
              onClick={onGoHome}
              title="Back to Krikbuzz Live overview"
              className="flex shrink-0 items-center gap-1.5 rounded-xl text-left transition hover:opacity-90"
            >
              <BrandLogo size={28} />
              <div className="leading-tight">
                <div className="flex items-center gap-1 text-sm font-bold tracking-tight">
                  <span>Krikbuzz</span>
                  <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-400">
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
              className="surface-elevated min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-xs font-medium lg:ml-1 lg:w-[220px] lg:flex-initial"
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
          </div>

          <div className="shrink-0 lg:hidden">
            {user ? (
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title={`Signed in as ${user.name} (${user.role}) — tap to sign out`}
                className="surface-elevated inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-muted-token transition hover:text-rose-400"
              >
                <span className="max-w-[58px] truncate text-slate-200">
                  {user.role === "admin" ? "Admin" : user.name.split(" ")[0]}
                </span>
                <LogOut className="h-3.5 w-3.5 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>

        {/* Row 2 on Mobile / Right on Desktop: Live WS Status + Tools */}
        <div className="flex w-full items-center justify-between gap-1.5 border-t border-slate-800/50 pt-1.5 lg:w-auto lg:justify-end lg:gap-2 lg:border-t-0 lg:pt-0">
          <button
            type="button"
            onClick={onReconnect}
            title={`WebSocket status: ${statusConfig.label}. Last seq #${lastSeq}${replayedCount > 0 ? ` (${replayedCount} replayed)` : ""}. Click to resync.`}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums transition hover:opacity-90 ${statusConfig.pillClass}`}
          >
            {connectionState === "offline" ? (
              <WifiOff className="h-3 w-3" />
            ) : (
              <span className={`h-2 w-2 rounded-full ${statusConfig.dotClass}`} />
            )}
            <span>{connectionState === "live" ? "LIVE" : statusConfig.label}</span>
            <span className="opacity-80">· #{lastSeq}</span>
            {connectionState === "reconnecting" && <RefreshCw className="h-3 w-3 animate-spin" />}
          </button>

          <div className="flex items-center gap-1 sm:gap-1.5">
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

            <ThemePicker
              theme={theme}
              onSelectTheme={onSelectTheme}
              mobileLayout={mobileLayout}
              onSelectMobileLayout={onSelectMobileLayout}
            />

            {onInstallApp && (
              <button
                type="button"
                onClick={onInstallApp}
                aria-label={isAppInstalled ? "App installed" : "Download Krikbuzz Live App"}
                title={isAppInstalled ? "Installed as App" : "Download / Install as App"}
                className="surface-elevated inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-emerald-400 transition hover:border-emerald-500/40"
              >
                {isAppInstalled ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span className="hidden xl:inline">{isAppInstalled ? "Installed" : "Get App"}</span>
              </button>
            )}

            <div className="hidden lg:flex lg:items-center lg:gap-1.5">
              {user ? (
                <>
                  <span className="surface-elevated inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium">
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
                    <span>Sign out</span>
                  </button>
                </>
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
        </div>
      </div>
    </header>
  );
}
