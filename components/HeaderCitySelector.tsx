"use client";

import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { ChevronDown, MapPin, Check, Clock } from "lucide-react";
import {
  DEFAULT_CITY_ID,
  getCityConfig,
  SUPPORTED_CITIES,
  type CityConfig,
} from "@/lib/cities";

export default function HeaderCitySelector() {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeCity = getCityConfig(DEFAULT_CITY_ID);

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
    if (city.status === "coming_soon") {
      toast(
        `🚀 Доставка у м. ${city.name} скоро відкриється! Наразі замовлення доступні по м. ${activeCity.name}.`,
        { duration: 4500 },
      );
      return;
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        title={`Місто доставки: ${activeCity.name}`}
        className="inline-flex h-8 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 px-2 sm:px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition shadow-2xs cursor-pointer whitespace-nowrap"
      >
        <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span className="sm:hidden">{activeCity.shortName}</span>
        <span className="hidden sm:inline">{activeCity.name}</span>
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
          className="absolute left-0 mt-2 w-64 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-2 shadow-xl z-50"
        >
          <div className="px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Місто доставки
          </div>
          <div className="space-y-1">
            {SUPPORTED_CITIES.map((city) => {
              const isSelected = city.id === activeCity.id;
              const isSoon = city.status === "coming_soon";
              return (
                <button
                  key={city.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelectCity(city)}
                  className={`w-full rounded-xl px-2.5 py-2 text-left transition flex items-start justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold">
                      <span>{city.name}</span>
                      {city.badge && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-700/60 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:text-amber-300">
                          <Clock className="w-2.5 h-2.5" />
                          {city.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {city.deliveryNote}
                    </div>
                  </div>
                  {isSelected && !isSoon && (
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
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
