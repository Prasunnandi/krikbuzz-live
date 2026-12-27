export type MobileLayoutId = "f1" | "f3";

export interface MobileLayoutOption {
  id: MobileLayoutId;
  shortLabel: string;
  name: string;
  subtitle: string;
  panes: [string, string, string, string];
}

export const DEFAULT_MOBILE_LAYOUT: MobileLayoutId = "f1";
export const MOBILE_LAYOUT_STORAGE_KEY = "krikbuzz_mobile_layout_v1";

export const MOBILE_LAYOUT_OPTIONS: MobileLayoutOption[] = [
  {
    id: "f1",
    shortLabel: "F1",
    name: "Broadcast Gesture Stage",
    subtitle: "M02 dark stage · M12 swipe · M09 AI FAB",
    panes: ["Feed", "Scorecard", "Predict", "Chat"],
  },
  {
    id: "f3",
    shortLabel: "F3",
    name: "Material Expressive Deck",
    subtitle: "24px tonal cards · Crease duel · Gesture dots",
    panes: ["Overview", "Charts", "Predict", "Lounge"],
  },
];

export function getMobileLayoutOption(id: string | null | undefined): MobileLayoutOption {
  return MOBILE_LAYOUT_OPTIONS.find((opt) => opt.id === id) ?? MOBILE_LAYOUT_OPTIONS[0];
}

/** Load persisted mobile layout choice (`f1` default), ignoring storage failures. */
export function loadSavedMobileLayout(): MobileLayoutId {
  if (typeof window === "undefined") return DEFAULT_MOBILE_LAYOUT;
  try {
    const saved = localStorage.getItem(MOBILE_LAYOUT_STORAGE_KEY);
    if (saved === "f1" || saved === "f3") return saved;
  } catch {
    // Ignore storage read restrictions.
  }
  return DEFAULT_MOBILE_LAYOUT;
}

/** Persist the selected mobile layout choice to localStorage. */
export function saveMobileLayout(layoutId: MobileLayoutId): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MOBILE_LAYOUT_STORAGE_KEY, layoutId);
  } catch {
    // Ignore storage write restrictions.
  }
}
