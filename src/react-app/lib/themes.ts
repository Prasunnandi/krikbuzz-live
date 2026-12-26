export type ThemeId = "light" | "pavilion" | "skyline" | "dark" | "royal" | "neon";

export interface ThemeOption {
  id: ThemeId;
  name: string;
  subtitle: string;
  mode: "light" | "dark";
  canvasHex: string;
  cardHex: string;
  accentHex: string;
}

export const DEFAULT_THEME_ID: ThemeId = "light";
export const THEME_STORAGE_KEY = "krikbuzz_theme_v2";

export const APP_THEMES: ThemeOption[] = [
  {
    id: "light",
    name: "Daylight Crisp",
    subtitle: "Default stadium light",
    mode: "light",
    canvasHex: "#F4F7FB",
    cardHex: "#FFFFFF",
    accentHex: "#059669",
  },
  {
    id: "pavilion",
    name: "Pavilion Ivory",
    subtitle: "Heritage cream & green",
    mode: "light",
    canvasHex: "#FAF5EB",
    cardHex: "#FFFDF8",
    accentHex: "#047857",
  },
  {
    id: "skyline",
    name: "Super Over Sky",
    subtitle: "Ice azure & sapphire",
    mode: "light",
    canvasHex: "#EFF6FF",
    cardHex: "#FFFFFF",
    accentHex: "#0284C7",
  },
  {
    id: "dark",
    name: "Floodlight Night",
    subtitle: "Classic midnight emerald",
    mode: "dark",
    canvasHex: "#070B14",
    cardHex: "#0E1627",
    accentHex: "#10B981",
  },
  {
    id: "royal",
    name: "Royal Gold Night",
    subtitle: "Sapphire & championship gold",
    mode: "dark",
    canvasHex: "#070D1F",
    cardHex: "#0F1A38",
    accentHex: "#F59E0B",
  },
  {
    id: "neon",
    name: "Wankhede Dusk",
    subtitle: "Deep indigo & electric mint",
    mode: "dark",
    canvasHex: "#0C0818",
    cardHex: "#17102E",
    accentHex: "#2DD4BF",
  },
];

export function getThemeOption(id: string | null | undefined): ThemeOption {
  return APP_THEMES.find((t) => t.id === id) ?? APP_THEMES[0];
}

export function loadSavedTheme(): ThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME_ID;
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && APP_THEMES.some((t) => t.id === saved)) {
      return saved as ThemeId;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_THEME_ID;
}

export function applyDocumentTheme(themeId: ThemeId): void {
  if (typeof document === "undefined") return;
  const option = getThemeOption(themeId);
  const root = document.documentElement;
  root.classList.toggle("light", option.mode === "light");
  root.classList.toggle("dark", option.mode === "dark");
  root.setAttribute("data-theme", option.id);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", option.canvasHex);
  }

  try {
    localStorage.setItem(THEME_STORAGE_KEY, option.id);
  } catch {
    // ignore storage errors
  }
}
