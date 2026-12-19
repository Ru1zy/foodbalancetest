"use client";

import type { SeasonalThemeId } from "@/lib/seasonal-theme";
import { useSeasonalTheme } from "@/components/seasonal/SeasonalThemeContext";

const DARK_ORBS: Record<SeasonalThemeId, string> = {
  default:
    "radial-gradient(60% 45% at 85% 8%, rgba(16, 185, 129, 0.16) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(20, 184, 166, 0.14) 0%, transparent 70%), radial-gradient(45% 45% at 50% 50%, rgba(99, 102, 241, 0.10) 0%, transparent 70%)",
  christmas:
    "radial-gradient(60% 45% at 85% 8%, rgba(56, 189, 248, 0.18) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(16, 185, 129, 0.17) 0%, transparent 70%), radial-gradient(45% 45% at 50% 45%, rgba(251, 191, 36, 0.12) 0%, transparent 70%)",
  easter:
    "radial-gradient(60% 45% at 85% 8%, rgba(244, 114, 182, 0.14) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(52, 211, 153, 0.15) 0%, transparent 70%), radial-gradient(45% 45% at 50% 50%, rgba(250, 204, 21, 0.12) 0%, transparent 70%)",
  halloween:
    "radial-gradient(60% 45% at 85% 8%, rgba(249, 115, 22, 0.18) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(168, 85, 247, 0.18) 0%, transparent 70%), radial-gradient(45% 45% at 50% 50%, rgba(217, 119, 6, 0.11) 0%, transparent 70%)",
};

const LIGHT_ORBS: Record<SeasonalThemeId, string> = {
  default:
    "radial-gradient(60% 45% at 85% 8%, rgba(52, 211, 153, 0.22) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(45, 212, 191, 0.18) 0%, transparent 70%), radial-gradient(45% 45% at 50% 50%, rgba(251, 191, 36, 0.14) 0%, transparent 70%)",
  christmas:
    "radial-gradient(60% 45% at 85% 8%, rgba(56, 189, 248, 0.24) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(52, 211, 153, 0.20) 0%, transparent 70%), radial-gradient(45% 45% at 50% 45%, rgba(251, 191, 36, 0.14) 0%, transparent 70%)",
  easter:
    "radial-gradient(60% 45% at 85% 8%, rgba(249, 168, 212, 0.26) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(110, 231, 183, 0.22) 0%, transparent 70%), radial-gradient(45% 45% at 50% 50%, rgba(253, 224, 71, 0.22) 0%, transparent 70%)",
  halloween:
    "radial-gradient(60% 45% at 85% 8%, rgba(251, 146, 60, 0.24) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(192, 132, 252, 0.22) 0%, transparent 70%), radial-gradient(45% 45% at 50% 50%, rgba(251, 191, 36, 0.14) 0%, transparent 70%)",
};

export default function GradientOrbs() {
  const { config, effectsEnabled } = useSeasonalTheme();
  const activeTheme: SeasonalThemeId = effectsEnabled ? config.theme : "default";

  return (
    <div aria-hidden="true" className="fixed-viewport-layer z-0 overflow-hidden pointer-events-none">
      {/* Base mesh gradient layer underneath orbs so glow orbs remain visible in dark & light modes */}
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-50/80 via-slate-50 to-teal-50/80 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950" />

      {/* Lightweight radial-gradient orbs without GPU blur-3xl compositing bugs on iOS Safari */}
      <div
        className="hidden dark:block absolute inset-0"
        style={{ backgroundImage: DARK_ORBS[activeTheme] }}
      />
      <div
        className="dark:hidden absolute inset-0"
        style={{ backgroundImage: LIGHT_ORBS[activeTheme] }}
      />

      {/* Subtle grid pattern */}
      <div
        className="absolute inset-0 opacity-[0.025] dark:opacity-[0.03]"
        style={{
          backgroundImage: `
            linear-gradient(to right, #888 1px, transparent 1px),
            linear-gradient(to bottom, #888 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px",
        }}
      />
    </div>
  );
}
