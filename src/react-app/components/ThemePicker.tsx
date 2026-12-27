import { useEffect, useRef, useState } from "react";
import { Check, Palette, Smartphone } from "lucide-react";
import { MOBILE_LAYOUT_OPTIONS, type MobileLayoutId } from "../lib/mobileLayout.ts";
import { APP_THEMES, getThemeOption, type ThemeId } from "../lib/themes.ts";

interface ThemePickerProps {
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  mobileLayout?: MobileLayoutId;
  onSelectMobileLayout?: (layout: MobileLayoutId) => void;
  compactOnMobile?: boolean;
}

export function ThemePicker({
  theme,
  onSelectTheme,
  mobileLayout,
  onSelectMobileLayout,
  compactOnMobile = true,
}: ThemePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const current = getThemeOption(theme);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const lightThemes = APP_THEMES.filter((t) => t.mode === "light");
  const darkThemes = APP_THEMES.filter((t) => t.mode === "dark");

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Change color theme (current: ${current.name})`}
        title={`Theme: ${current.name} — click to switch color themes`}
        className="surface-elevated inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold text-muted-token transition hover:border-emerald-500/40 hover:text-emerald-400"
      >
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/30"
          style={{ backgroundColor: current.accentHex }}
        />
        <Palette className="h-3.5 w-3.5 shrink-0" />
        <span className={compactOnMobile ? "hidden xl:inline" : "inline"}>{current.name}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Color themes"
          className="surface-card absolute right-0 top-10 z-50 w-64 rounded-2xl p-2.5 shadow-2xl"
        >
          <div className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-muted-token">
            Light Themes
          </div>
          <div className="space-y-1">
            {lightThemes.map((opt) => {
              const active = opt.id === theme;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onSelectTheme(opt.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? "bg-emerald-500/15 font-bold text-emerald-400"
                      : "hover:bg-slate-500/10"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-400/40 shadow-inner"
                      style={{ backgroundColor: opt.canvasHex }}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: opt.accentHex }}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{opt.name}</span>
                      <span className="block truncate text-[10px] font-normal text-muted-token">
                        {opt.subtitle}
                      </span>
                    </span>
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                </button>
              );
            })}
          </div>

          <div className="my-2 border-t border-slate-800/40" />
          <div className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-muted-token">
            Dark Themes
          </div>
          <div className="space-y-1">
            {darkThemes.map((opt) => {
              const active = opt.id === theme;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onSelectTheme(opt.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? "bg-emerald-500/15 font-bold text-emerald-400"
                      : "hover:bg-slate-500/10"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-500/40 shadow-inner"
                      style={{ backgroundColor: opt.canvasHex }}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: opt.accentHex }}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{opt.name}</span>
                      <span className="block truncate text-[10px] font-normal text-muted-token">
                        {opt.subtitle}
                      </span>
                    </span>
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                </button>
              );
            })}
          </div>

          {mobileLayout && onSelectMobileLayout && (
            <div className="md:hidden">
              <div className="my-2 border-t border-slate-800/40" />
              <div className="mb-1.5 flex items-center gap-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-muted-token">
                <Smartphone className="h-3 w-3 text-emerald-400" />
                <span>Mobile Layout</span>
              </div>
              <div className="space-y-1">
                {MOBILE_LAYOUT_OPTIONS.map((opt) => {
                  const active = opt.id === mobileLayout;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        onSelectMobileLayout(opt.id);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                        active
                          ? "bg-emerald-500/15 font-bold text-emerald-400"
                          : "hover:bg-slate-500/10"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold text-emerald-400">
                            {opt.shortLabel}
                          </span>
                          <span className="truncate">{opt.name}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] font-normal text-muted-token">
                          {opt.subtitle}
                        </span>
                      </span>
                      {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
