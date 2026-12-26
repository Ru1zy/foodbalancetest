"use client";

import { Wrench } from "lucide-react";
import { useCity } from "./CityContext";
import { DEFAULT_CITY_ID } from "@/lib/cities";

/**
 * Visible ONLY to admins who explicitly switched into a coming-soon city preview
 * (e.g. Dnipro). Regular users never see or enter preview mode.
 */
export default function CityPreviewBanner() {
  const { city, isPreviewMode, canPreviewCities, selectCity } = useCity();

  if (!isPreviewMode || !canPreviewCities) {
    return null;
  }

  return (
    <div className="w-full border-b border-amber-300/70 dark:border-amber-700/60 bg-amber-50/95 dark:bg-amber-950/60 text-amber-950 dark:text-amber-100">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
        <div className="flex items-center gap-1.5 min-w-0">
          <Wrench className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            Адмін-прев&apos;ю: <strong>{city.cityPrefixLabel}</strong>{" "}
            <span className="hidden sm:inline font-normal text-amber-800/90 dark:text-amber-200/80">
              (звичайні клієнти бачать заглушку «Скоро»)
            </span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => selectCity(DEFAULT_CITY_ID)}
          className="rounded-lg bg-amber-200/80 dark:bg-amber-900/70 hover:bg-amber-300/80 dark:hover:bg-amber-800 px-2.5 py-1 text-[11px] font-bold text-amber-950 dark:text-amber-100 transition cursor-pointer whitespace-nowrap"
        >
          Повернутись у Запоріжжя
        </button>
      </div>
    </div>
  );
}
