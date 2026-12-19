"use client";

import type { SeasonalThemeId } from "@/lib/seasonal-theme";
import { useSeasonalTheme } from "./SeasonalThemeContext";

const CHRISTMAS_COLORS = ["#f59e0b", "#ef4444", "#38bdf8", "#10b981"];
const EASTER_EGG_PALETTES = [
  { base: "#fde047", stripe: "#f59e0b" }, // butter yellow
  { base: "#f9a8d4", stripe: "#ec4899" }, // blush pink
  { base: "#6ee7b7", stripe: "#059669" }, // fresh mint
  { base: "#c4b5fd", stripe: "#7c3aed" }, // lavender
];

const SWAG_INDICES = Array.from({ length: 24 }, (_, idx) => idx);
const HALLOWEEN_INDICES = Array.from({ length: 16 }, (_, idx) => idx);

export function SeasonalGarlandGraphic({
  theme,
}: {
  theme: Exclude<SeasonalThemeId, "default">;
}) {
  if (theme === "easter") {
    return (
      <svg
        viewBox="0 0 1200 28"
        preserveAspectRatio="xMidYMin slice"
        className="h-6 w-full"
        aria-hidden="true"
      >
        {/* Soft sage-green spring vine */}
        <path
          d="M0,2 Q25,11 50,2 Q75,11 100,2 Q125,11 150,2 Q175,11 200,2 Q225,11 250,2 Q275,11 300,2 Q325,11 350,2 Q375,11 400,2 Q425,11 450,2 Q475,11 500,2 Q525,11 550,2 Q575,11 600,2 Q625,11 650,2 Q675,11 700,2 Q725,11 750,2 Q775,11 800,2 Q825,11 850,2 Q875,11 900,2 Q925,11 950,2 Q975,11 1000,2 Q1025,11 1050,2 Q1075,11 1100,2 Q1125,11 1150,2 Q1175,11 1200,2"
          fill="none"
          stroke="#4ade80"
          strokeOpacity="0.65"
          strokeWidth="1.4"
        />
        {SWAG_INDICES.map((idx) => {
          const x = idx * 50 + 25;
          const y = idx % 2 === 0 ? 15 : 17.5;
          const egg = EASTER_EGG_PALETTES[idx % EASTER_EGG_PALETTES.length];
          const delay = `${(idx % 6) * 0.45}s`;
          return (
            <g key={x}>
              {/* Small vine leaves */}
              <ellipse cx={x - 13} cy="5" rx="4" ry="1.8" transform={`rotate(-25 ${x - 13} 5)`} fill="#22c55e" opacity="0.65" />
              <ellipse cx={x + 13} cy="5" rx="4" ry="1.8" transform={`rotate(25 ${x + 13} 5)`} fill="#4ade80" opacity="0.65" />
              {/* String */}
              <line x1={x} y1="6.5" x2={x} y2={y - 6.5} stroke="#86efac" strokeWidth="1" opacity="0.8" />
              {/* Painted Easter egg (pysanka) */}
              <g className="animate-garland-twinkle" style={{ animationDelay: delay }}>
                <ellipse cx={x} cy={y} rx="5.2" ry="6.8" fill={egg.base} />
                <path
                  d={`M${x - 4.7},${y + 0.5} Q${x - 2.3},${y - 2} ${x},${y + 0.5} T${x + 4.7},${y + 0.5}`}
                  fill="none"
                  stroke={egg.stripe}
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
                <circle cx={x - 1.8} cy={y - 3.2} r="1.1" fill="#ffffff" opacity="0.8" />
                <circle cx={x} cy={y + 3.4} r="0.9" fill={egg.stripe} opacity="0.85" />
              </g>
            </g>
          );
        })}
      </svg>
    );
  }

  if (theme === "halloween") {
    return (
      <svg
        viewBox="0 0 1200 28"
        preserveAspectRatio="xMidYMin slice"
        className="h-6 w-full"
        aria-hidden="true"
      >
        {/* Subtle cobweb corner arcs */}
        {HALLOWEEN_INDICES.map((idx) => {
          const sx = idx * 75;
          return (
            <path
              key={`web-${sx}`}
              d={`M${sx},1 Q${sx + 37.5},13 ${sx + 75},1`}
              fill="none"
              stroke="#6b21a8"
              strokeOpacity="0.45"
              strokeWidth="1.6"
            />
          );
        })}
        {/* Dark gnarled thorny vine */}
        <path
          d="M0,3 Q18,9 37,4 T75,5 T112,3 T150,6 T187,3 T225,5 T262,3 T300,6 T337,3 T375,5 T412,3 T450,6 T487,3 T525,5 T562,3 T600,6 T637,3 T675,5 T712,3 T750,6 T787,3 T825,5 T862,3 T900,6 T937,3 T975,5 T1012,3 T1050,6 T1087,3 T1125,5 T1162,3 T1200,5"
          fill="none"
          stroke="#1e1b4b"
          strokeWidth="2.1"
        />
        {HALLOWEEN_INDICES.map((idx) => {
          const x = idx * 75 + 37.5;
          const isPumpkin = idx % 2 === 0;
          const delay = `${(idx % 5) * 0.5}s`;
          return (
            <g key={x}>
              {/* Thorns along vine */}
              <path
                d={`M${x - 18},5 L${x - 15},10 L${x - 13},5 Z M${x + 14},4 L${x + 17},9 L${x + 19},4 Z`}
                fill="#312e81"
                opacity="0.9"
              />
              {isPumpkin ? (
                <g className="animate-garland-twinkle" style={{ animationDelay: delay }}>
                  {/* Hanging stem */}
                  <line x1={x} y1="6.5" x2={x} y2="10.5" stroke="#166534" strokeWidth="1.4" />
                  {/* Warm spooky glow */}
                  <circle cx={x} cy="17" r="9.5" fill="#f97316" opacity="0.22" />
                  {/* Pumpkin body */}
                  <ellipse cx={x - 3} cy="17" rx="4.2" ry="5.6" fill="#ea580c" />
                  <ellipse cx={x + 3} cy="17" rx="4.2" ry="5.6" fill="#ea580c" />
                  <ellipse cx={x} cy="17" rx="3.4" ry="5.9" fill="#f97316" />
                  {/* Stem */}
                  <path d={`M${x - 0.8},11.2 Q${x},8.5 ${x + 2.2},9.5`} fill="none" stroke="#22c55e" strokeWidth="1.5" strokeLinecap="round" />
                  {/* Glowing Jack-o'-lantern eyes & grin */}
                  <polygon points={`${x - 3.2},15.8 ${x - 1.2},15.8 ${x - 2.2},14`} fill="#fef08a" />
                  <polygon points={`${x + 1.2},15.8 ${x + 3.2},15.8 ${x + 2.2},14`} fill="#fef08a" />
                  <path d={`M${x - 3},19.2 Q${x},21.2 ${x + 3},19.2`} fill="none" stroke="#fef08a" strokeWidth="1.2" strokeLinecap="round" />
                </g>
              ) : (
                <g className="animate-garland-twinkle" style={{ animationDelay: delay }}>
                  {/* Hanging thread */}
                  <line x1={x} y1="6.5" x2={x} y2="13" stroke="#64748b" strokeWidth="0.9" opacity="0.7" />
                  {/* Glowing violet ember + tiny bat silhouette */}
                  <circle cx={x} cy="16" r="6.5" fill="#a855f7" opacity="0.24" />
                  <path
                    d={`M${x},15.5 C${x - 2.5},12.5 ${x - 7},13 ${x - 9.5},15 C${x - 7},15.8 ${x - 6},17 ${x - 4.5},17.8 C${x - 3},16.5 ${x - 1.2},17 ${x},18.2 C${x + 1.2},17 ${x + 3},16.5 ${x + 4.5},17.8 C${x + 6},17 ${x + 7},15.8 ${x + 9.5},15 C${x + 7},13 ${x + 2.5},12.5 ${x},15.5 Z`}
                    fill="#1e1b4b"
                    stroke="#a855f7"
                    strokeWidth="0.7"
                  />
                  <circle cx={x - 1.1} cy="15.3" r="0.65" fill="#fbbf24" />
                  <circle cx={x + 1.1} cy="15.3" r="0.65" fill="#fbbf24" />
                </g>
              )}
            </g>
          );
        })}
      </svg>
    );
  }

  // Default: Christmas / New Year fairy lights garland
  return (
    <svg
      viewBox="0 0 1200 28"
      preserveAspectRatio="xMidYMin slice"
      className="h-6 w-full"
      aria-hidden="true"
    >
      <path
        d="M0,2 Q25,11 50,2 Q75,11 100,2 Q125,11 150,2 Q175,11 200,2 Q225,11 250,2 Q275,11 300,2 Q325,11 350,2 Q375,11 400,2 Q425,11 450,2 Q475,11 500,2 Q525,11 550,2 Q575,11 600,2 Q625,11 650,2 Q675,11 700,2 Q725,11 750,2 Q775,11 800,2 Q825,11 850,2 Q875,11 900,2 Q925,11 950,2 Q975,11 1000,2 Q1025,11 1050,2 Q1075,11 1100,2 Q1125,11 1150,2 Q1175,11 1200,2"
        fill="none"
        stroke="#065f46"
        strokeOpacity="0.65"
        strokeWidth="1.6"
      />
      {SWAG_INDICES.map((idx) => {
        const x = idx * 50 + 25;
        const y = idx % 2 === 0 ? 10 : 12;
        const color = CHRISTMAS_COLORS[idx % CHRISTMAS_COLORS.length];
        const delay = `${(idx % 6) * 0.4}s`;
        return (
          <g key={x} className="animate-garland-twinkle" style={{ animationDelay: delay }}>
            <rect x={x - 1.6} y={y - 5.2} width="3.2" height="2.4" rx="0.6" fill="#334155" />
            <circle cx={x} cy={y + 0.5} r="7.5" fill={color} opacity="0.22" />
            <circle cx={x} cy={y + 0.5} r="3.4" fill={color} />
            <circle cx={x - 0.9} cy={y - 0.5} r="1" fill="#ffffff" opacity="0.88" />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Pure SVG hanging seasonal decoration positioned just below the sticky header.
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
      className="pointer-events-none absolute inset-x-0 top-full h-6 overflow-hidden select-none"
    >
      <SeasonalGarlandGraphic theme={config.theme} />
    </div>
  );
}
