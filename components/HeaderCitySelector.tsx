"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, MapPin, Check, Clock, Wrench } from "lucide-react";
import { SUPPORTED_CITIES, type CityConfig } from "@/lib/cities";
import { useCity } from "./CityContext";

export default function HeaderCitySelector() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { city: activeCity, canPreviewCities, isPreviewMode, selectCity } = useCity();

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectCity = (city: CityConfig) => {
    setIsOpen(false);
    selectCity(city.id);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        title={`Місто доставки: ${activeCity.name}${isPreviewMode ? " (Адмін-прев'ю)" : ""}`}
        className={`inline-flex h-8 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-xl border px-2 sm:px-3 text-xs font-bold transition shadow-2xs cursor-pointer whitespace-nowrap ${
          isPreviewMode
            ? "border-amber-400/80 dark:border-amber-600/80 bg-amber-50/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 hover:border-amber-500"
            : "border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300"
        }`}
      >
        <MapPin
          className={`w-3.5 h-3.5 shrink-0 ${
            isPreviewMode
              ? "text-amber-600 dark:text-amber-400"
              : "text-emerald-600 dark:text-emerald-400"
          }`}
        />
        <span className="md:hidden">{activeCity.shortName}</span>
        <span className="hidden md:inline">{activeCity.name}</span>
        {isPreviewMode && (
          <span className="hidden xl:inline-flex items-center rounded-full bg-amber-200/80 dark:bg-amber-900/80 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-amber-900 dark:text-amber-200">
            Тест
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Вибір міста доставки"
          className="absolute left-0 mt-2 w-68 max-w-[calc(100vw-4rem)] rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-2 shadow-xl z-50"
        >
          <div className="px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Місто доставки
          </div>
          <div className="space-y-1">
            {SUPPORTED_CITIES.map((city) => {
              const isSelected = city.id === activeCity.id;
              const isSoon = city.status === "coming_soon";
              const isAdminPreviewable = isSoon && canPreviewCities;
              return (
                <button
                  key={city.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelectCity(city)}
                  className={`w-full rounded-xl px-2.5 py-2 text-left transition flex items-start justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? isSoon
                        ? "bg-amber-50 dark:bg-amber-950/50 text-amber-950 dark:text-amber-100"
                        : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold">
                      <span>{city.name}</span>
                      {isAdminPreviewable ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-700/60 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:text-amber-300">
                          <Wrench className="w-2.5 h-2.5" />
                          Прев&apos;ю
                        </span>
                      ) : (
                        city.badge && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-700/60 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:text-amber-300">
                            <Clock className="w-2.5 h-2.5" />
                            {city.badge}
                          </span>
                        )
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {isAdminPreviewable
                        ? "Тестовий режим для адмінів (карта, адреси, чекаут)"
                        : city.deliveryNote}
                    </div>
                  </div>
                  {isSelected && (
                    <Check
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isSoon
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
