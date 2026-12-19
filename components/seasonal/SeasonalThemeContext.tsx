"use client";

import { createContext, useCallback, useContext, useSyncExternalStore } from "react";
import {
  DEFAULT_SEASONAL_THEME_CONFIG,
  type SeasonalThemeConfig,
} from "@/lib/seasonal-theme";

const STORAGE_KEY = "fb_seasonal_effects";
const EFFECTS_EVENT = "fb-seasonal-effects-change";

interface SeasonalThemeContextValue {
  config: SeasonalThemeConfig;
  effectsEnabled: boolean;
  toggleEffects: () => void;
}

const SeasonalThemeContext = createContext<SeasonalThemeContextValue>({
  config: DEFAULT_SEASONAL_THEME_CONFIG,
  effectsEnabled: false,
  toggleEffects: () => {},
});

function subscribeEffectsPreference(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(EFFECTS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EFFECTS_EVENT, callback);
  };
}

function readEffectsSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "0" || saved === "false") return false;
    if (saved === "1" || saved === "true") return true;
  } catch {
    // Ignore storage access errors in restricted webviews.
  }

  // Respect reduced motion and legacy browser fallback on first visit.
  if (document.documentElement.classList.contains("legacy-browser")) {
    return false;
  }
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }
  return true;
}

function getServerEffectsSnapshot(): boolean {
  return false;
}

export function SeasonalThemeProvider({
  config,
  children,
}: {
  config: SeasonalThemeConfig;
  children: React.ReactNode;
}) {
  const effectsEnabled = useSyncExternalStore(
    subscribeEffectsPreference,
    readEffectsSnapshot,
    getServerEffectsSnapshot,
  );

  const toggleEffects = useCallback(() => {
    const current = readEffectsSnapshot();
    try {
      window.localStorage.setItem(STORAGE_KEY, current ? "0" : "1");
    } catch {
      // Ignore storage access errors.
    }
    window.dispatchEvent(new Event(EFFECTS_EVENT));
  }, []);

  return (
    <SeasonalThemeContext.Provider value={{ config, effectsEnabled, toggleEffects }}>
      {children}
    </SeasonalThemeContext.Provider>
  );
}

export function useSeasonalTheme(): SeasonalThemeContextValue {
  return useContext(SeasonalThemeContext);
}
