import { useEffect } from "react";
import { CheckCircle2, Download, Monitor, Share, Smartphone, WifiOff, X } from "lucide-react";

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  isInstalled: boolean;
  isIos: boolean;
  canNativeInstall: boolean;
  statusNote: string | null;
  onRetryNativePrompt: () => void;
}

/**
 * Accessible modal providing one-click native install retry or exact device-specific steps
 * for iOS Safari ("Add to Home Screen"), Android Chrome, and Desktop Chrome/Edge.
 */
export function InstallAppModal({
  open,
  onClose,
  isInstalled,
  isIos,
  canNativeInstall,
  statusNote,
  onRetryNativePrompt,
}: InstallAppModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-app-title"
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="surface-card relative w-full max-w-md rounded-2xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/70 pb-3">
          <div className="flex items-center gap-3">
            <img
              src="/icon-192.png"
              alt="Krikbuzz Live App Icon"
              className="h-11 w-11 rounded-xl border border-emerald-500/35"
            />
            <div>
              <h2 id="install-app-title" className="text-base font-bold">
                Download Krikbuzz Live App
              </h2>
              <p className="text-xs text-muted-token">
                Install as a standalone app with offline scorecard support
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="surface-elevated inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-token hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          {isInstalled ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Krikbuzz Live is already installed on this device! Launch it from your App Drawer or
                Home Screen.
              </span>
            </div>
          ) : canNativeInstall ? (
            <button
              type="button"
              onClick={onRetryNativePrompt}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400"
            >
              <Download className="h-4 w-4" />
              <span>Install App Now</span>
            </button>
          ) : null}

          {statusNote && !isInstalled && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-amber-200">
              {statusNote}
            </div>
          )}

          {isIos ? (
            <div className="surface-elevated space-y-2 rounded-xl p-3.5">
              <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                <Smartphone className="h-4 w-4" />
                <span>iPhone / iPad (Safari) Install Steps</span>
              </div>
              <ol className="list-inside list-decimal space-y-1.5 text-muted-token">
                <li>
                  Tap the <Share className="mx-1 inline h-3.5 w-3.5 text-sky-400" />
                  <strong>Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> in the top-right to install Krikbuzz Live as an app.
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="surface-elevated space-y-1.5 rounded-xl p-3.5">
                <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                  <Monitor className="h-4 w-4" />
                  <span>Desktop (Chrome / Edge)</span>
                </div>
                <p className="text-muted-token">
                  Click the <strong>Install icon</strong> on the right side of the browser address bar
                  (or open menu <strong>⋮ → Cast, save, and share → Install Krikbuzz Live</strong>).
                </p>
              </div>

              <div className="surface-elevated space-y-1.5 rounded-xl p-3.5">
                <div className="flex items-center gap-1.5 font-bold text-sky-400">
                  <Smartphone className="h-4 w-4" />
                  <span>Android (Chrome)</span>
                </div>
                <p className="text-muted-token">
                  Tap <strong>⋮ Menu → Add to Home screen → Install app</strong> to add Krikbuzz Live
                  as a standalone Android app.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-xl border border-slate-800/70 px-3 py-2.5 text-[11px] text-muted-token">
            <WifiOff className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              Includes Service Worker app shell caching (v2) + offline live scorecard persistence.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
