export type UiThemeId = "33" | "30" | "29" | "26" | "27" | "25" | "existing";

export interface UiThemeMeta {
  id: UiThemeId;
  shortLabel: string;
  name: string;
  badge: string;
}

export const DEFAULT_UI_THEME: UiThemeId = "33";
const THEME_STORAGE_KEY = "krikbuzz_ui_theme_v1";
const NIGHT_RED_STORAGE_KEY = "krikbuzz_night_red_v1";

export const UI_THEMES: readonly UiThemeMeta[] = [
  {
    id: "33",
    shortLabel: "33 · 27+30 (Default)",
    name: "Watch Ultra Night-Red × Star IPL AR × Fox × Duel",
    badge: "33",
  },
  {
    id: "30",
    shortLabel: "30 · Star AR Duel",
    name: "Dream11 Duel + Star IPL AR Stage + Fox Odometer",
    badge: "30",
  },
  {
    id: "29",
    shortLabel: "29 · Statcast 3D",
    name: "Statcast Corridor + Innings Butterfly + Hawk-Eye 3D",
    badge: "29",
  },
  {
    id: "26",
    shortLabel: "26 · Sky Tower 3D",
    name: "Hawk-Eye 3D Cam + Sky Sports Over Tower",
    badge: "26",
  },
  {
    id: "27",
    shortLabel: "27 · Watch Fox",
    name: "Titanium Watch Ultra Night-Red + Fox Elevation Lab",
    badge: "27",
  },
  {
    id: "25",
    shortLabel: "25 · Spidercam AR",
    name: "Spidercam 60fps Turf + Star AR + Jersey Floodlights",
    badge: "25",
  },
  {
    id: "existing",
    shortLabel: "Existing · Classic",
    name: "Classic Krikbuzz Emerald Match Centre",
    badge: "KB",
  },
] as const;

export const TEAM_COLORS: Record<string, { primary: string; glow: string }> = {
  IND: { primary: "#0A66C2", glow: "rgba(10, 102, 194, 0.35)" },
  AUS: { primary: "#EAB308", glow: "rgba(234, 179, 8, 0.35)" },
  RCB: { primary: "#DC2626", glow: "rgba(220, 38, 38, 0.35)" },
  KKR: { primary: "#7C3AED", glow: "rgba(124, 58, 237, 0.35)" },
  ENG: { primary: "#1D4ED8", glow: "rgba(29, 78, 216, 0.35)" },
  SA: { primary: "#16A34A", glow: "rgba(22, 163, 74, 0.35)" },
  MI: { primary: "#0284C7", glow: "rgba(2, 132, 199, 0.35)" },
  CSK: { primary: "#F59E0B", glow: "rgba(245, 158, 11, 0.35)" },
};

export function isValidUiTheme(value: unknown): value is UiThemeId {
  return (
    value === "33" ||
    value === "30" ||
    value === "29" ||
    value === "26" ||
    value === "27" ||
    value === "25" ||
    value === "existing"
  );
}

export function readStoredUiTheme(): UiThemeId {
  try {
    if (typeof window === "undefined") return DEFAULT_UI_THEME;
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidUiTheme(raw) ? raw : DEFAULT_UI_THEME;
  } catch {
    return DEFAULT_UI_THEME;
  }
}

export function saveStoredUiTheme(id: UiThemeId): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(THEME_STORAGE_KEY, id);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function readStoredNightRed(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(NIGHT_RED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveStoredNightRed(enabled: boolean): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(NIGHT_RED_STORAGE_KEY, enabled ? "1" : "0");
    }
  } catch {
    // Ignore
  }
}

export function getTeamColor(shortCode: string | undefined, fallback = "#10b981"): string {
  const key = (shortCode || "").toUpperCase();
  return TEAM_COLORS[key]?.primary ?? fallback;
}
