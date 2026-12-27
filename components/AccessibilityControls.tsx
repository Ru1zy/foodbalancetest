"use client";

import { Contrast, RotateCcw, Sparkles, Type } from "lucide-react";
import { FONT_SCALE_OPTIONS } from "@/lib/accessibility";
import { useAccessibility } from "@/components/AccessibilityContext";

/**
 * Reusable accessibility controls block (font size A / A+ / A++, high contrast,
 * reduced motion) embedded inside HeaderAppearanceMenu and AdminAccessibilityButton.
 */
export default function AccessibilityControls() {
  const {
    prefs,
    isDefault,
    setFontScale,
    toggleHighContrast,
    toggleReduceMotion,
    resetPrefs,
  } = useAccessibility();

  return (
    <div className="space-y-3">
      {/* Font size switcher */}
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Type className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Розмір шрифту</span>
          </span>
          {!isDefault && (
            <button
              type="button"
              onClick={resetPrefs}
              title="Скинути налаштування доступності до стандартних"
              className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Скинути</span>
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Вибір розміру шрифту"
          className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1"
        >
          {FONT_SCALE_OPTIONS.map((opt) => {
            const active = prefs.fontScale === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFontScale(opt.id)}
                aria-pressed={active}
                aria-label={opt.ariaLabel}
                title={opt.ariaLabel}
                className={`flex flex-col items-center justify-center rounded-lg py-1.5 transition cursor-pointer ${
                  active
                    ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs ring-1 ring-emerald-500/40"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <span className="text-xs font-black leading-none">{opt.shortLabel}</span>
                <span className="text-[10px] font-semibold opacity-75 mt-0.5">
                  {opt.pctLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* High contrast toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Contrast className="h-3.5 w-3.5 text-amber-500 shrink-0" aria-hidden="true" />
            <span className="truncate">Високий контраст</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
            Чіткіший текст, межі й фокус
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.highContrast}
          aria-label="Перемкнути високий контраст"
          title="Увімкнути або вимкнути підвищений контраст"
          onClick={toggleHighContrast}
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
            prefs.highContrast
              ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600"
          }`}
        >
          {prefs.highContrast ? "Увімк." : "Вимк."}
        </button>
      </div>

      {/* Reduced motion toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
            <span className="truncate">Без анімацій</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
            Спокійний режим без руху й ефектів
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.reduceMotion}
          aria-label="Вимкнути анімації та візуальні ефекти"
          title="Вимкнути анімації, переходи та фонові ефекти"
          onClick={toggleReduceMotion}
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
            prefs.reduceMotion
              ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600"
          }`}
        >
          {prefs.reduceMotion ? "Увімк." : "Вимк."}
        </button>
      </div>
    </div>
  );
}
