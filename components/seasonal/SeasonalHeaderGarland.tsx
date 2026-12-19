"use client";

import type { SeasonalThemeId } from "@/lib/seasonal-theme";
import { useSeasonalTheme } from "./SeasonalThemeContext";

const GARLAND_PALETTES: Record<Exclude<SeasonalThemeId, "default">, string[]> = {
  christmas: ["#f59e0b", "#ef4444", "#38bdf8", "#10b981"],
  easter: ["#facc15", "#c084fc", "#34d399", "#fb7185"],
  halloween: ["#f97316", "#a855f7", "#fbbf24", "#ec4899"],
};

const BULB_POSITIONS = Array.from({ length: 24 }, (_, idx) => {
  const x = idx * 50 + 25;
  const sag = idx % 2 === 0 ? 7 : 10;
  return { x, y: sag, idx };
});

export function SeasonalGarlandGraphic({
  theme,
}: {
  theme: Exclude<SeasonalThemeId, "default">;
}) {
  const palette = GARLAND_PALETTES[theme];

  return (
    <svg
      viewBox="0 0 1200 18"
      preserveAspectRatio="xMidYMin slice"
      className="h-4 w-full"
      aria-hidden="true"
    >
      <path
        d="M0,1 Q25,9 50,1 Q75,9 100,1 Q125,9 150,1 Q175,9 200,1 Q225,9 250,1 Q275,9 300,1 Q325,9 350,1 Q375,9 400,1 Q425,9 450,1 Q475,9 500,1 Q525,9 550,1 Q575,9 600,1 Q625,9 650,1 Q675,9 700,1 Q725,9 750,1 Q775,9 800,1 Q825,9 850,1 Q875,9 900,1 Q925,9 950,1 Q975,9 1000,1 Q1025,9 1050,1 Q1075,9 1100,1 Q1125,9 1150,1 Q1175,9 1200,1"
        fill="none"
        stroke="currentColor"
        className="text-slate-400/55 dark:text-slate-600/75"
        strokeWidth="1.2"
      />
      {BULB_POSITIONS.map(({ x, y, idx }) => {
        const color = palette[idx % palette.length];
        const delay = `${(idx % 6) * 0.4}s`;
        return (
          <g key={x} className="animate-garland-twinkle" style={{ animationDelay: delay }}>
            <circle cx={x} cy={y} r="6.5" fill={color} opacity="0.24" />
            <circle cx={x} cy={y} r="3.1" fill={color} />
            <circle cx={x - 0.8} cy={y - 0.9} r="0.9" fill="#ffffff" opacity="0.85" />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Pure SVG hanging garland positioned just below the sticky header.
 * Pointer-events-none and zero layout height shift.
 */
export default function SeasonalHeaderGarland() {
  const { config, effectsEnabled } = useSeasonalTheme();

  if (config.theme === "default" || !config.garlandEnabled || !effectsEnabled) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-full h-4 overflow-hidden select-none"
    >
      <SeasonalGarlandGraphic theme={config.theme} />
    </div>
  );
}
