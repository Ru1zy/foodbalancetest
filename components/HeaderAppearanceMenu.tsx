"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { SEASONAL_THEME_PRESETS } from "@/lib/seasonal-theme";
import { useSeasonalTheme } from "@/components/seasonal/SeasonalThemeContext";
import { useAccessibility } from "@/components/AccessibilityContext";
import AccessibilityControls from "@/components/AccessibilityControls";
import { clampPopoverCoords } from "@/lib/popover-position";

const emptySubscribe = () => () => {};

/**
 * Compact header dropdown combining the light/dark theme switch and the
 * seasonal effects toggle (snowflakes/petals/leaves + garland) in one control.
 */
export default function HeaderAppearanceMenu() {
  const { resolvedTheme, setTheme } = useTheme();
  const { config, effectsEnabled, toggleEffects } = useSeasonalTheme();
  const { prefs, isDefault: isA11yDefault } = useAccessibility();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const isDark = isClient && resolvedTheme === "dark";
  const hasSeasonalEffects =
    config.theme !== "default" && (config.particlesEnabled || config.garlandEnabled);
  const preset = SEASONAL_THEME_PRESETS[config.theme];

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !(menuRef.current && menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen || !isClient) return;

    const updatePosition = () => {
      const anchor = buttonRef.current;
      const menu = menuRef.current;
      if (!anchor || !menu) return;

      const anchorRect = anchor.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const coords = clampPopoverCoords({
        anchorRect,
        menuWidth: menuRect.width || 288,
        menuHeight: menuRect.height || 320,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        placement: "down",
        align: "right",
        margin: 12,
        gap: 8,
      });

      menu.style.top = `${coords.top}px`;
      menu.style.left = `${coords.left}px`;
      menu.style.maxHeight = `${coords.maxHeight}px`;
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && menuRef.current) {
      observer = new ResizeObserver(updatePosition);
      observer.observe(menuRef.current);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      observer?.disconnect();
    };
  }, [isOpen, isClient, prefs.fontScale, prefs.highContrast, hasSeasonalEffects]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Вигляд сайту: тема, шрифт та доступність"
        title="Вигляд сайту (тема, розмір шрифту, контраст та ефекти)"
        className="relative inline-flex h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 items-center justify-center sm:gap-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/85 dark:bg-slate-800/85 text-slate-700 dark:text-slate-200 hover:border-emerald-400 dark:hover:border-emerald-600 transition shadow-2xs cursor-pointer"
      >
        {isDark ? (
          <Moon className="h-4 w-4 text-sky-300 shrink-0" aria-hidden="true" />
        ) : (
          <Sun className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
        )}
        {!isA11yDefault && (
          <span
            aria-hidden="true"
            className="absolute -left-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
          />
        )}
        {hasSeasonalEffects && (
          <>
            <span
              className={`hidden sm:inline text-sm leading-none ${effectsEnabled ? "" : "grayscale opacity-50"}`}
              aria-hidden="true"
            >
              {preset.icon}
            </span>
            <span
              aria-hidden="true"
              className={`sm:hidden absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                effectsEnabled ? "bg-sky-400" : "bg-slate-400"
              }`}
            />
          </>
        )}
        <ChevronDown
          className={`hidden sm:block h-3.5 w-3.5 text-slate-400 transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && isClient && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={{ position: "fixed", top: 0, left: 0, maxWidth: "calc(100vw - 24px)" }}
          className="w-72 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-xl z-[70] space-y-3"
        >
          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Тема інтерфейсу
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                  !isDark
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Sun className="h-3.5 w-3.5 text-amber-500" />
                <span>Світла</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                  isDark
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <Moon className="h-3.5 w-3.5 text-sky-400" />
                <span>Темна</span>
              </button>
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800">
            <AccessibilityControls />
          </div>

          {hasSeasonalEffects && (
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span>{preset.icon}</span>
                  <span className="truncate">{preset.label}</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                  {preset.particleLabel}, гірлянда, фонові ефекти
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={effectsEnabled}
                onClick={toggleEffects}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  effectsEnabled
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600"
                }`}
              >
                {effectsEnabled ? "Увімк." : "Вимк."}
              </button>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
