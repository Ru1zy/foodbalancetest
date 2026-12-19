"use client";

import { SEASONAL_THEME_PRESETS } from "@/lib/seasonal-theme";
import { useSeasonalTheme } from "./SeasonalThemeContext";

/**
 * Compact 1-tap client toggle rendered next to ThemeToggle in the header.
 * Lets visitors turn falling holiday particles & garland off for zero lag / battery saving.
 */
export default function SeasonalEffectsToggle() {
  const { config, effectsEnabled, toggleEffects } = useSeasonalTheme();

  if (config.theme === "default" || (!config.particlesEnabled && !config.garlandEnabled)) {
    return null;
  }

  const preset = SEASONAL_THEME_PRESETS[config.theme];
  const label = effectsEnabled
    ? `Вимкнути святкові ефекти (${preset.label})`
    : `Увімкнути святкові ефекти (${preset.label})`;

  return (
    <button
      type="button"
      onClick={toggleEffects}
      aria-label={label}
      aria-pressed={effectsEnabled}
      title={label}
      className={`relative flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border text-sm sm:text-base transition shrink-0 cursor-pointer ${
        effectsEnabled
          ? "border-sky-300/80 dark:border-sky-700/70 bg-sky-50/90 dark:bg-sky-950/50 text-sky-700 dark:text-sky-200 shadow-2xs hover:bg-sky-100/90 dark:hover:bg-sky-900/60"
          : "border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-slate-400 opacity-75 hover:opacity-100"
      }`}
    >
      <span className={effectsEnabled ? "" : "grayscale opacity-65"}>{preset.icon}</span>
      {!effectsEnabled && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span className="h-[2px] w-5 rotate-[-45deg] rounded-full bg-slate-500/80 dark:bg-slate-300/80" />
        </span>
      )}
    </button>
  );
}
