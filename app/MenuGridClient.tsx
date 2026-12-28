"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useRef } from "react";
import { createPortal } from "react-dom";
import {
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMondayYmd,
  getPackageLimit,
  getSportExtraDailyPrice,
  isDaySelectable,
  isYmdBeforeOrderDeadline,
  SPORT_BASE_KCAL,
  type PackageType,
  type PackageLimitInfo,
  type OrderingMode,
} from "../lib/order-logic";
import { getMenuRowsForPackage } from "@/lib/menu-for-package";
import type { Dishes, DishOption, MenuItem } from "@/lib/menu-types";
import { parsePackageType } from "@/lib/package-coerce";
import {
  buildIndivDishId,
  getDaySelectedCount,
  isAlwaysCustomPackage,
  isDaySelectionComplete,
  isIndivPackage,
} from "@/lib/order-selection";
import {
  buildMenuItemsForCustomTariff,
  findCustomTariffByName,
  formatYmdShortUa,
  isFixedMenuCustomTariff,
  usesConcreteDates,
  type TariffWithConfig,
} from "@/lib/custom-tariffs";
import { hasAnyDishesInMenu, isDateClosed } from "@/lib/closed-days";
import { useOrderStore } from "@/lib/orderStore";
import DishCard from "@/components/DishCard";

export type { DishOption, Dishes, MenuItem } from "@/lib/menu-types";

const dayNames: Record<number, string> = {
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П’ятниця",
  6: "Субота",
  7: "Неділя",
};

type Props = {
  menuItems: MenuItem[];
  orderingMode?: OrderingMode;
  closedDeliveryDates?: string[];
  tariffs?: TariffWithConfig[];
};

type MenuItemWithYmd = MenuItem & { deliveryYmd?: string };

const PACKAGES: PackageType[] = ["2 страви", "Slim", "Balance", "Active", "Sport", "Sushka XS", "Sushka S", "Sushka M", "Indiv"];

function buildDishOptionKey(itemId: string, category: keyof Dishes, option: DishOption, index: number) {
  return [itemId, category, option.short || option.full, option.full, index].join("::");
}

type MealSectionProps = {
  itemId: string;
  category: keyof Dishes;
  title: string;
  options?: DishOption[];
  disabled: boolean;
  pkg: PackageType | null;
  isSushka: boolean;
  isCustomFixed?: boolean;
  indivSelected: boolean;
  packageLimit: PackageLimitInfo;
  selections: Record<string, Record<string, number>>;
  progressByDay: Record<string, { selectedCount: number; isComplete: boolean }>;
  dayDateYmd?: string;
  weekMondayYmd?: string;
  incrementDish: (
    dayId: string,
    dishId: string,
    dayDateYmd?: string,
    weekMondayYmd?: string,
    customLimit?: number,
  ) => void;
  decrementDish: (dayId: string, dishId: string) => void;
  setSelection: (dayId: string, category: string, dishIndex: number, dayDateYmd?: string, weekMondayYmd?: string) => void;
};

function MealSection({
  itemId,
  category,
  title,
  options,
  disabled,
  pkg,
  isSushka,
  isCustomFixed = false,
  indivSelected,
  packageLimit,
  selections,
  progressByDay,
  dayDateYmd,
  weekMondayYmd,
  incrementDish,
  decrementDish,
  setSelection,
}: MealSectionProps) {
  if (!options || options.length === 0) return null;
  if (!pkg) return null;

  const getCategoryIcon = (cat: string) => {
    switch (cat) {
      case "breakfast": return "🌅";
      case "lunch": return "🍲";
      case "dinner": return "🌙";
      case "snack": return "🥪";
      case "extra": return "⚡";
      case "dish": return isCustomFixed ? "🎁" : "🍽️";
      default: return "🍽️";
    }
  };

  const visibleOptions = isSushka ? options.slice(0, 1) : options;

  if (isSushka || isCustomFixed) {
    return (
      <div className="mb-5 last:mb-0">
        <div className="mt-5 mb-3 flex items-center gap-2 text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
          <span>{getCategoryIcon(category)}</span>
          <span>{title}</span>
        </div>
        <ul className="space-y-1.5">
          {visibleOptions.map((opt, idx) => (
            <li
              key={buildDishOptionKey(itemId, category, opt, idx)}
              className="break-words text-sm text-slate-700 dark:text-slate-300 font-medium pl-2 border-l-2 border-emerald-500/40"
            >
              {category === "dish" && (
                <span className="mr-2 inline-flex items-center rounded-md bg-emerald-100/80 dark:bg-emerald-950/70 px-1.5 py-0.5 text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                  Страва {idx + 1}
                </span>
              )}
              {opt.full}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const selectedIndex = selections[itemId]?.[category];
  const daySelectedCount = progressByDay[itemId]?.selectedCount ?? 0;

  return (
    <div className="mb-6 last:mb-0">
      <div className="mt-6 mb-3 flex items-center gap-2 text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
        <span>{getCategoryIcon(category)}</span>
        <span>{title}</span>
      </div>
      <div className="space-y-2.5">
        {visibleOptions.map((opt, idx) => {
          if (indivSelected) {
            const dishId = buildIndivDishId(category, idx);
            const quantity = selections[itemId]?.[dishId] ?? 0;
            const isAtLimit = daySelectedCount >= packageLimit.limit;

            return (
              <div
                key={dishId}
                className={`rounded-2xl border p-4 text-left text-sm transition-all duration-200 ${
                  quantity > 0
                    ? "border-emerald-500/80 dark:border-emerald-400/80 bg-emerald-50/70 dark:bg-emerald-950/40 shadow-xs"
                    : "border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs"
                } ${disabled ? "opacity-50" : ""}`}
              >
                <div className="break-words font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {opt.full}
                </div>
                {(category === "dish" || options.length > 1) && (
                  <div className="mt-1.5 inline-block text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 bg-emerald-100/60 dark:bg-emerald-950/60 px-2 py-0.5 rounded">
                    {category === "dish" ? `Страва ${idx + 1}` : `Варіант ${idx + 1}`}
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    Обрано: <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">{quantity}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={disabled || quantity === 0}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (disabled || quantity === 0) return;
                        decrementDish(itemId, dishId);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base font-bold text-slate-700 dark:text-slate-200 transition hover:border-emerald-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 shadow-xs"
                    >
                      -
                    </button>
                    <div className="min-w-6 text-center text-sm font-black text-slate-900 dark:text-slate-100">
                      {quantity}
                    </div>
                    <button
                      type="button"
                      disabled={disabled || isAtLimit}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (disabled || isAtLimit) return;
                        incrementDish(itemId, dishId, dayDateYmd, weekMondayYmd, packageLimit.limit);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-500 text-base font-bold text-white transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 shadow-xs"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          const isSelected = selectedIndex === idx;
          return (
            <DishCard
              key={buildDishOptionKey(itemId, category, opt, idx)}
              dishName={opt.full}
              variantNumber={options.length > 1 ? idx + 1 : undefined}
              isSelected={isSelected}
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                setSelection(itemId, category as string, idx, dayDateYmd, weekMondayYmd);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export default function MenuGridClient({
  menuItems,
  orderingMode = "AUTO",
  closedDeliveryDates = [],
  tariffs,
}: Props) {
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const lastTouchTimeRef = useRef(0);

  const resetZoom = () => {
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
  };

  useEffect(() => {
    if (!zoomedImage) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setZoomedImage(null);
        setZoomScale(1);
        setPan({ x: 0, y: 0 });
        setIsDragging(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [zoomedImage]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoomScale <= 1) return;
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || zoomScale <= 1) return;
    setPan({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoomScale <= 1 || e.touches.length !== 1) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.touches[0].clientX - pan.x, y: e.touches[0].clientY - pan.y };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || zoomScale <= 1) return;
    setPan({
      x: e.touches[0].clientX - dragStartRef.current.x,
      y: e.touches[0].clientY - dragStartRef.current.y,
    });
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    const now = Date.now();
    if (now - lastTouchTimeRef.current < 300) {
      if (zoomScale > 1) {
        resetZoom();
      } else {
        setZoomScale(2);
      }
    }
    lastTouchTimeRef.current = now;
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (zoomScale <= 1) return;
    e.preventDefault();
    setPan((prev) => ({
      x: e.shiftKey ? prev.x - e.deltaY : prev.x,
      y: prev.y - e.deltaY,
    }));
  };

  const step = useOrderStore((state) => state.step);
  const selectedPackageRaw = useOrderStore((state) => state.selectedPackage);
  const selectedDatesFromStore = useOrderStore((state) => state.selectedDates);
  const setStep = useOrderStore((state) => state.setStep);
  const setSelectedDates = useOrderStore((state) => state.setSelectedDates);
  const clearDaySelections = useOrderStore((state) => state.clearDaySelections);
  const selections = useOrderStore((state) => state.selections);
  const incrementDish = useOrderStore((state) => state.incrementDish);
  const decrementDish = useOrderStore((state) => state.decrementDish);
  const setPackage = useOrderStore((state) => state.setPackage);
  const setSelection = useOrderStore((state) => state.setSelection);
  const customModeDays = useOrderStore((state) => state.customModeDays);
  const toggleCustomMode = useOrderStore((state) => state.toggleCustomMode);
  const draftExtraKcal = useOrderStore((state) => state.draftExtraKcal);

  const [activeDayIndex, setActiveDayIndex] = useState(0);

  const customConfig = useMemo(
    () => findCustomTariffByName(tariffs, selectedPackageRaw),
    [tariffs, selectedPackageRaw],
  );
  const pkg = parsePackageType(selectedPackageRaw, tariffs);
  const isIndiv = isIndivPackage(selectedPackageRaw ?? undefined);
  const isAlwaysCustom = isAlwaysCustomPackage(selectedPackageRaw ?? undefined, customConfig);
  const isSushka = !customConfig && (pkg?.includes("Sushka") ?? false);
  const isCustomFixed = isFixedMenuCustomTariff(customConfig);
  const isFixedMenu = isSushka || isCustomFixed;

  const filtered = useMemo<MenuItemWithYmd[]>(() => {
    if (!pkg) {
      return [];
    }
    if (customConfig) {
      let rows = buildMenuItemsForCustomTariff(
        customConfig,
        menuItems,
        orderingMode,
        undefined,
        closedDeliveryDates,
      );
      const wizardFilterActive = step === 3 && selectedDatesFromStore.length > 0;
      if (wizardFilterActive) {
        const allow = new Set(selectedDatesFromStore);
        rows = usesConcreteDates(customConfig)
          ? rows.filter((item) => Boolean(item.deliveryYmd && allow.has(item.deliveryYmd)))
          : rows.filter((item) => allow.has(String(item.dayOfWeek)));
      }
      return rows;
    }

    let rows: MenuItemWithYmd[] = getMenuRowsForPackage(menuItems, pkg);
    const wizardFilterActive = step === 3 && selectedDatesFromStore.length > 0;
    if (wizardFilterActive) {
      const allow = new Set(selectedDatesFromStore.map((s) => Number(s)));
      rows = rows.filter((item) => allow.has(item.dayOfWeek));
    }
    return rows;
  }, [closedDeliveryDates, customConfig, menuItems, orderingMode, pkg, selectedDatesFromStore, step]);

  const packageLimit = getPackageLimit(pkg ?? undefined, customConfig);
  const sorted = filtered;

  const { progressByDay, completedDaysCount, allWizardDaysComplete } = useMemo(() => {
    const progress: Record<string, { selectedCount: number; isComplete: boolean }> = {};
    let completed = 0;

    if (!pkg) {
      return { progressByDay: progress, completedDaysCount: 0, allWizardDaysComplete: false };
    }

    // For Sushka and fixed custom packages, the menu is fixed - auto-complete all days
    if (isFixedMenu) {
      for (const item of sorted) {
        const dayDishCount = isCustomFixed
          ? (item.dishes.breakfast?.length ?? 0) +
            (item.dishes.lunch?.length ?? 0) +
            (item.dishes.dinner?.length ?? 0) +
            (item.dishes.snack?.length ?? 0) +
            (item.dishes.extra?.length ?? 0) +
            (item.dishes.dish?.length ?? 0)
          : packageLimit.limit;
        progress[item.id] = { selectedCount: Math.max(1, dayDishCount), isComplete: true };
        completed += 1;
      }
      return {
        progressByDay: progress,
        completedDaysCount: sorted.length,
        allWizardDaysComplete: sorted.length > 0,
      };
    }

    for (const item of sorted) {
      const daySelections = selections[item.id] ?? {};
      const selectedCount = getDaySelectedCount(daySelections, pkg, customConfig);

      // For Indiv package, any selection >= 1 is complete
      // For other packages, must match the exact limit
      const isComplete = isDaySelectionComplete(selectedCount, pkg, customConfig);

      progress[item.id] = { selectedCount, isComplete };

      if (isComplete) {
        completed += 1;
      }
    }

    const wizardFilterActive = step === 3 && selectedDatesFromStore.length > 0;
    const allComplete =
      wizardFilterActive && sorted.length > 0 && completed === sorted.length;

    return {
      progressByDay: progress,
      completedDaysCount: completed,
      allWizardDaysComplete: allComplete,
    };
  }, [customConfig, isCustomFixed, isFixedMenu, packageLimit, pkg, selections, selectedDatesFromStore.length, sorted, step]);

  const allClosed =
    !usesConcreteDates(customConfig) &&
    [1, 2, 3, 4, 5, 6, 7].every(
      (day) => !isDaySelectable(day, orderingMode, undefined, closedDeliveryDates),
    );

  const hidePackageSwitcher = step === 3;
  const wizardFilterActive = step === 3 && selectedDatesFromStore.length > 0;

  if (!menuItems || menuItems.length === 0) {
    return (
      <div className="flex min-h-[200px] items-center justify-center rounded-xl border-2 border-solid border-gray-200 dark:border-slate-700">
        <p className="text-gray-500 dark:text-slate-400">Меню завантажується або порожнє...</p>
      </div>
    );
  }

  if (allClosed) {
    return (
      <div className="mx-auto max-w-7xl p-4 sm:p-6">
        <div className="rounded-xl border border-yellow-300 dark:border-yellow-700/60 bg-yellow-50 dark:bg-yellow-950/40 p-4 text-sm font-semibold text-yellow-800 dark:text-yellow-200">
          <div className="flex items-start gap-2.5">
            <span className="text-base select-none">⚠️</span>
            <div className="space-y-1">
              <p className="font-bold text-yellow-900 dark:text-yellow-100">Наразі замовлення закриті.</p>
              <p>Меню на наступний тиждень публікується по суботах одразу після оновлення.</p>
              <p>У п&apos;ятницю замовлення не приймаються.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (step === 3 && !pkg) {
    return (
      <div className="rounded-2xl border border-amber-200 dark:border-amber-800 dark:border-amber-800 bg-amber-50 p-8 text-center text-sm text-amber-900">
        Тариф не обрано. Поверніться на перший крок майстра замовлення.
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setStep(1)}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            До вибору тарифу
          </button>
        </div>
      </div>
    );
  }

  const safeActiveDayIndex = Math.min(activeDayIndex, Math.max(0, sorted.length - 1));
  const currentDayItem = sorted[safeActiveDayIndex];
  const isLastDay = safeActiveDayIndex === sorted.length - 1;
  const canProceedToCheckout = wizardFilterActive ? allWizardDaysComplete : completedDaysCount > 0;
  const currentDayHasDishes = currentDayItem ? hasAnyDishesInMenu(currentDayItem.dishes) : false;
  const currentDayIsClosedByAdmin = currentDayItem
    ? currentDayItem.deliveryYmd && usesConcreteDates(customConfig)
      ? isDateClosed(currentDayItem.deliveryYmd, closedDeliveryDates)
      : !isDaySelectable(currentDayItem.dayOfWeek, orderingMode, undefined, closedDeliveryDates)
    : false;
  const currentDayUnavailable = !currentDayHasDishes || currentDayIsClosedByAdmin;

  const handleRemoveUnavailableCurrentDay = () => {
    if (!currentDayItem) return;
    const keyToRemove =
      currentDayItem.deliveryYmd && usesConcreteDates(customConfig)
        ? currentDayItem.deliveryYmd
        : String(currentDayItem.dayOfWeek);
    clearDaySelections(currentDayItem.id);
    const nextDates = selectedDatesFromStore.filter((d) => d !== keyToRemove);
    const weekMondayYmd = usesConcreteDates(customConfig)
      ? undefined
      : getMenuWeekMondayYmd(new Date(), orderingMode);
    setSelectedDates(nextDates, weekMondayYmd);
    if (nextDates.length === 0) {
      setStep(2);
    } else if (safeActiveDayIndex >= nextDates.length) {
      setActiveDayIndex(Math.max(0, nextDates.length - 1));
    }
  };

  // Individual Selection is decided PER DAY: always-custom tariffs ("2 страви"
  // / "Indiv") force it for every day, otherwise it follows this day's toggle.
  const currentDayCustom = currentDayItem ? !!customModeDays[currentDayItem.id] : false;
  const indivSelected = isAlwaysCustom || currentDayCustom;
  const currentDaySelectedCount = currentDayItem
    ? (progressByDay[currentDayItem.id]?.selectedCount ?? 0)
    : 0;
  const currentDayComplete = currentDayItem
    ? (progressByDay[currentDayItem.id]?.isComplete ?? false)
    : false;

  return (
    <>
      <div className="w-full max-w-5xl mx-auto flex flex-col gap-6 pb-32 md:pb-40">
        {step === 3 && (
          <div className="mb-2 flex flex-col items-center gap-3.5 w-full max-w-2xl mx-auto">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 transition"
            >
              ← Повернутися до вибору днів
            </button>

            {pkg === "Sport" && draftExtraKcal > 0 && (
              <div
                data-testid="step3-extra-kcal-badge"
                className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/50 px-3.5 py-2 text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200 shadow-xs text-center"
              >
                <span>
                  🔥 Sport Active+ ({SPORT_BASE_KCAL + draftExtraKcal} ккал): враховано +{draftExtraKcal} ккал/день (+{getSportExtraDailyPrice(draftExtraKcal)} ₴/день) - можна змінити у кошику
                </span>
              </div>
            )}

            {sorted.length > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-2xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-xs backdrop-blur-md">
                {sorted.map((item, idx) => {
                  const isDayDone = progressByDay[item.id]?.isComplete;
                  const isCur = idx === safeActiveDayIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveDayIndex(idx);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-200 ${
                        isCur
                          ? "bg-gradient-to-r from-emerald-600 to-emerald-500 text-white shadow-sm shadow-emerald-600/20"
                          : isDayDone
                          ? "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100"
                          : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span>
                        {dayNames[item.dayOfWeek] || `День ${item.dayOfWeek}`}
                        {item.deliveryYmd && usesConcreteDates(customConfig)
                          ? ` ${formatYmdShortUa(item.deliveryYmd)}`
                          : ""}
                      </span>
                      {isDayDone && (
                        <span className={`text-[10px] font-black ${isCur ? "text-white" : "text-emerald-600"}`}>
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {!hidePackageSwitcher && (
          <div className="mb-4 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <div className="flex flex-wrap justify-center gap-1 rounded-xl bg-gray-100 dark:bg-slate-800 p-1 shadow-inner">
              {PACKAGES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setPackage(type)}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-all duration-200 ${
                    selectedPackageRaw === type
                      ? "bg-white dark:bg-slate-900 text-emerald-600 shadow-sm"
                      : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:text-slate-300"
                  }`}
                >
                  {type === "Indiv" ? "INDIV" : type}
                </button>
              ))}
            </div>
          </div>
        )}

        {sorted.length === 0 && wizardFilterActive ? (
          <div className="rounded-2xl border border-solid border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-950 p-8 text-center text-sm text-gray-600 dark:text-slate-400">
            Для обраного тарифу немає карток меню на вибрані дні. Поверніться назад і змініть набір днів або тариф.
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 w-full max-w-6xl mx-auto">
            {currentDayItem?.photoUrl && (
              <div
                onClick={() => {
                  setZoomedImage(currentDayItem.photoUrl || null);
                  resetZoom();
                }}
                className="w-full max-w-2xl flex items-center justify-between gap-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-3.5 sm:px-5 sm:py-3 cursor-pointer text-amber-900 dark:text-amber-200 transition hover:bg-amber-100/80 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-200/80 dark:bg-amber-800/60 text-base">
                    💡
                  </span>
                  <div className="text-xs sm:text-sm font-medium">
                    <span className="font-bold">Хочете роздивитися меню детальніше?</span> Натисніть на фотографію нижче — вона відкриється на весь екран з можливістю наближення!
                  </div>
                </div>
                <span className="hidden sm:inline-flex shrink-0 rounded-lg bg-amber-600 dark:bg-amber-500 text-white px-2.5 py-1 text-xs font-bold shadow-sm whitespace-nowrap">
                  🔍 Відкрити
                </span>
              </div>
            )}
            {currentDayItem && (
              <div
                key={currentDayItem.id}
                className={`w-full max-w-2xl group flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-gray-100 dark:border-slate-800 overflow-hidden transition-all duration-200 ease-out ${
                  isDaySelectable(currentDayItem.dayOfWeek, orderingMode) ? "hover:shadow-md" : "opacity-50"
                }`}
              >
                {currentDayItem.photoUrl && (
                  <div className="w-full overflow-hidden bg-gray-50 dark:bg-slate-950 border-b border-gray-100 dark:border-slate-800">
                    <div
                      className="group/img relative h-64 sm:h-72 w-full cursor-pointer overflow-hidden bg-slate-900/5 dark:bg-slate-950 flex items-center justify-center"
                      onClick={() => {
                        setZoomedImage(currentDayItem.photoUrl || null);
                        resetZoom();
                      }}
                      title="Натисніть, щоб розгорнути меню на весь екран"
                    >
                      <img
                        src={currentDayItem.photoUrl}
                        alt={`${dayNames[currentDayItem.dayOfWeek]} menu`}
                        className="h-full w-full object-contain transition-transform duration-300 group-hover/img:scale-[1.03]"
                      />

                      {/* Top-right expand icon */}
                      <div className="absolute top-3 right-3 z-10 pointer-events-none">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-white shadow-lg backdrop-blur-md">
                          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                        </span>
                      </div>

                      {/* Bottom floating badge on the image */}
                      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none w-[92%] sm:w-auto text-center">
                        <span className="inline-flex items-center justify-center gap-2 rounded-full bg-slate-900/85 px-4 py-2 text-xs font-bold text-white shadow-xl backdrop-blur-md border border-white/20 transition-transform group-hover/img:scale-105">
                          <span>🔍</span>
                          <span>Натисніть на фото, щоб відкрити на весь екран</span>
                        </span>
                      </div>
                    </div>
                  </div>
                )}
                <div className="p-6 sm:p-8">
                  <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <div>
                      <h3 className="break-words text-2xl font-black text-slate-900 dark:text-slate-100 sm:text-3xl">
                        {dayNames[currentDayItem.dayOfWeek] || `День ${currentDayItem.dayOfWeek}`}
                        {currentDayItem.deliveryYmd && usesConcreteDates(customConfig)
                          ? ` (${formatYmdShortUa(currentDayItem.deliveryYmd)})`
                          : ""}
                      </h3>
                      <div className="text-xs text-slate-400 dark:text-slate-500 font-semibold mt-0.5">
                        День {safeActiveDayIndex + 1} з {sorted.length} обраних
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-emerald-100/80 dark:bg-emerald-950/80 px-3.5 py-1 text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        {selectedPackageRaw ?? "—"}
                      </span>
                      {currentDayComplete && (
                        <span className="rounded-full bg-emerald-500 text-white px-2.5 py-1 text-xs font-bold shadow-xs">
                          ✓ Зібрано
                        </span>
                      )}
                    </div>
                  </div>

                  {isCustomFixed && (
                    <div className="mb-5 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200 text-left">
                      🔒 Склад цього раціону фіксований — усі страви нижче вже входять до набору. Можете одразу переходити до оформлення!
                    </div>
                  )}

                  {currentDayUnavailable ? (
                    <div className="mb-5 rounded-2xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/80 dark:bg-rose-950/40 p-5 text-center space-y-3">
                      <div className="text-sm sm:text-base font-black text-rose-900 dark:text-rose-200">
                        🚫 {!currentDayHasDishes
                          ? "На цей день меню відсутнє (вихідний день кухні)"
                          : "Цей день закритий для замовлень (вихідний або минув дедлайн)"}
                      </div>
                      <p className="text-xs sm:text-sm text-rose-700 dark:text-rose-300">
                        Приберіть цей день із замовлення, щоб продовжити оформлення решти днів.
                      </p>
                      <button
                        type="button"
                        onClick={handleRemoveUnavailableCurrentDay}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 px-5 py-2.5 text-xs sm:text-sm font-black text-white shadow-sm transition active:scale-95 cursor-pointer"
                      >
                        <span>Прибрати цей день і продовжити</span>
                        <span>→</span>
                      </button>
                    </div>
                  ) : null}

                  {!currentDayUnavailable && !isAlwaysCustom && !isFixedMenu && (
                    <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/90 p-1.5 shadow-xs">
                      <button
                        type="button"
                        onClick={() => {
                          if (currentDayCustom) toggleCustomMode(currentDayItem.id, false);
                        }}
                        className={`rounded-xl py-2.5 px-2.5 sm:px-4 text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 ${
                          !currentDayCustom
                            ? "bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-sm border border-emerald-200/70 dark:border-emerald-700/60"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                      >
                        <span>📋 Стандартний раціон</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentDayCustom) toggleCustomMode(currentDayItem.id, true);
                        }}
                        className={`rounded-xl py-2.5 px-2.5 sm:px-4 text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 ${
                          currentDayCustom
                            ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20"
                            : "text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300"
                        }`}
                      >
                        <span>✨ Свій вибір (Можна повтори!)</span>
                      </button>
                    </div>
                  )}

                  {!(currentDayItem.deliveryYmd && usesConcreteDates(customConfig)
                    ? isYmdBeforeOrderDeadline(currentDayItem.deliveryYmd)
                    : isDaySelectable(currentDayItem.dayOfWeek, orderingMode)) && (
                    <div className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
                      Вибір цього дня закритий за дедлайном
                    </div>
                  )}
                  {indivSelected && (
                    <div className="mb-5 rounded-2xl border border-indigo-200 dark:border-indigo-800/70 bg-gradient-to-br from-indigo-50/90 to-emerald-50/60 dark:from-indigo-950/40 dark:to-emerald-950/30 p-4 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-sm font-black text-indigo-900 dark:text-indigo-200">
                          {isAlwaysCustom && !isIndiv
                            ? `✌️ Вільний вибір ${packageLimit.limit} страв`
                            : "✨ Індивідуальна збірка меню"}
                        </span>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-black ${
                            currentDayComplete
                              ? "bg-emerald-600 text-white"
                              : "bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700"
                          }`}
                        >
                          {packageLimit.exact
                            ? `Обрано ${currentDaySelectedCount} з ${packageLimit.limit}`
                            : `Обрано ${currentDaySelectedCount} (до ${packageLimit.limit})`}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 leading-relaxed">
                        {packageLimit.exact ? (
                          <>
                            Натискайте{" "}
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-600 text-white font-black text-[11px]">
                              +
                            </span>{" "}
                            біля будь-яких страв з усього меню (рівно{" "}
                            <strong>{packageLimit.limit}</strong>{" "}
                            {packageLimit.limit === 2 ? "страви" : "порцій"} на день).{" "}
                            <span className="text-indigo-700 dark:text-indigo-300 font-bold">
                              Можна брати однакові страви кілька разів!
                            </span>{" "}
                            {pkg === "2 страви"
                              ? "Наприклад: 2 сніданки або обід + вечеря."
                              : pkg === "Slim"
                                ? "Можна обирати й перекуси! Наприклад: 3 перекуси, або 2 обіди + перекус."
                                : "Наприклад: 2 однакові обіди + 2 вечері, або будь-яка комбінація з перекусами."}
                          </>
                        ) : (
                          <>
                            Оберіть від 1 до {packageLimit.limit} будь-яких страв (макс. 3 однакові страви на день).
                          </>
                        )}
                      </p>
                    </div>
                  )}

                  <div className="flex-grow">
                    {(() => {
                      const weekMondayYmd = usesConcreteDates(customConfig)
                        ? undefined
                        : getMenuWeekMondayYmd(new Date(), orderingMode);
                      const dayDateYmd =
                        currentDayItem.deliveryYmd ??
                        (weekMondayYmd
                          ? getDeliveryYmdForDayOfWeek(currentDayItem.dayOfWeek, weekMondayYmd) ??
                            undefined
                          : undefined);
                      const dayDisabled =
                        currentDayUnavailable ||
                        (currentDayItem.deliveryYmd && usesConcreteDates(customConfig)
                          ? !isYmdBeforeOrderDeadline(currentDayItem.deliveryYmd)
                          : !isDaySelectable(
                              currentDayItem.dayOfWeek,
                              orderingMode,
                              undefined,
                              closedDeliveryDates,
                            ));
                      const hideSnackForStandard =
                        (isSushka && pkg === "Sushka XS") ||
                        (pkg === "Slim" && !indivSelected) ||
                        (Boolean(customConfig) &&
                          !isCustomFixed &&
                          !indivSelected &&
                          packageLimit.limit <= 3);
                      const showExtraCategory =
                        (pkg === "Sport" && !indivSelected) ||
                        (Boolean(customConfig) && (currentDayItem.dishes.extra?.length ?? 0) > 0);
                      const showNumberedDishes =
                        (currentDayItem.dishes.dish?.length ?? 0) > 0;
                      return (
                        <>
                          {showNumberedDishes && (
                            <MealSection
                              itemId={currentDayItem.id}
                              category="dish"
                              title={isCustomFixed ? "Склад набору" : "Страви на вибір"}
                              options={currentDayItem.dishes.dish}
                              disabled={dayDisabled}
                              pkg={pkg}
                              isSushka={isSushka}
                              isCustomFixed={isCustomFixed}
                              indivSelected={indivSelected}
                              packageLimit={packageLimit}
                              selections={selections}
                              progressByDay={progressByDay}
                              dayDateYmd={dayDateYmd}
                              weekMondayYmd={weekMondayYmd}
                              incrementDish={incrementDish}
                              decrementDish={decrementDish}
                              setSelection={setSelection}
                            />
                          )}
                          <MealSection
                            itemId={currentDayItem.id}
                            category="breakfast"
                            title="Сніданок"
                            options={currentDayItem.dishes.breakfast}
                            disabled={dayDisabled}
                            pkg={pkg}
                            isSushka={isSushka}
                            isCustomFixed={isCustomFixed}
                            indivSelected={indivSelected}
                            packageLimit={packageLimit}
                            selections={selections}
                            progressByDay={progressByDay}
                            dayDateYmd={dayDateYmd}
                            weekMondayYmd={weekMondayYmd}
                            incrementDish={incrementDish}
                            decrementDish={decrementDish}
                            setSelection={setSelection}
                          />
                          <MealSection
                            itemId={currentDayItem.id}
                            category="lunch"
                            title="Обід"
                            options={currentDayItem.dishes.lunch}
                            disabled={dayDisabled}
                            pkg={pkg}
                            isSushka={isSushka}
                            isCustomFixed={isCustomFixed}
                            indivSelected={indivSelected}
                            packageLimit={packageLimit}
                            selections={selections}
                            progressByDay={progressByDay}
                            dayDateYmd={dayDateYmd}
                            weekMondayYmd={weekMondayYmd}
                            incrementDish={incrementDish}
                            decrementDish={decrementDish}
                            setSelection={setSelection}
                          />
                          <MealSection
                            itemId={currentDayItem.id}
                            category="dinner"
                            title="Вечеря"
                            options={currentDayItem.dishes.dinner}
                            disabled={dayDisabled}
                            pkg={pkg}
                            isSushka={isSushka}
                            isCustomFixed={isCustomFixed}
                            indivSelected={indivSelected}
                            packageLimit={packageLimit}
                            selections={selections}
                            progressByDay={progressByDay}
                            dayDateYmd={dayDateYmd}
                            weekMondayYmd={weekMondayYmd}
                            incrementDish={incrementDish}
                            decrementDish={decrementDish}
                            setSelection={setSelection}
                          />
                          {!hideSnackForStandard && (
                            <MealSection
                              itemId={currentDayItem.id}
                              category="snack"
                              title="Перекус"
                              options={currentDayItem.dishes.snack}
                              disabled={dayDisabled}
                              pkg={pkg}
                              isSushka={isSushka}
                              isCustomFixed={isCustomFixed}
                              indivSelected={indivSelected}
                              packageLimit={packageLimit}
                              selections={selections}
                              progressByDay={progressByDay}
                              dayDateYmd={dayDateYmd}
                              weekMondayYmd={weekMondayYmd}
                              incrementDish={incrementDish}
                              decrementDish={decrementDish}
                              setSelection={setSelection}
                            />
                          )}
                          {showExtraCategory && (
                            <MealSection
                              itemId={currentDayItem.id}
                              category="extra"
                              title={
                                isCustomFixed
                                  ? "Додатково у наборі"
                                  : pkg === "Sport"
                                    ? "5-та страва на вибір (Sport)"
                                    : "Додаткова страва на вибір"
                              }
                              options={currentDayItem.dishes.extra}
                              disabled={dayDisabled}
                              pkg={pkg}
                              isSushka={isSushka}
                              isCustomFixed={isCustomFixed}
                              indivSelected={indivSelected}
                              packageLimit={packageLimit}
                              selections={selections}
                              progressByDay={progressByDay}
                              dayDateYmd={dayDateYmd}
                              weekMondayYmd={weekMondayYmd}
                              incrementDish={incrementDish}
                              decrementDish={decrementDish}
                              setSelection={setSelection}
                            />
                          )}
                        </>
                      );
                    })()}
                  </div>

                  <div className="mt-6 flex flex-col gap-4 border-t border-gray-100 dark:border-slate-800 pt-6">
                    <div className="flex items-center justify-between">
                      {progressByDay[currentDayItem.id]?.isComplete ? (
                        <p className="text-base font-bold text-emerald-600">День зібрано ✓</p>
                      ) : (
                        <p className="text-base font-bold text-gray-600 dark:text-slate-400">
                          Обрано {progressByDay[currentDayItem.id]?.selectedCount || 0} з {packageLimit.limit}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
                      <button
                        type="button"
                        disabled={safeActiveDayIndex === 0}
                        onClick={() => {
                          setActiveDayIndex(Math.max(0, safeActiveDayIndex - 1));
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-3.5 px-2.5 sm:px-4 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 active:scale-95 shadow-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <span className="text-sm leading-none shrink-0">←</span>
                        <span className="sm:hidden truncate">Попередній</span>
                        <span className="hidden sm:inline truncate">Попередній день</span>
                      </button>
                      {!isLastDay ? (
                        <button
                          type="button"
                          disabled={!currentDayComplete}
                          onClick={() => {
                            if (!currentDayComplete) return;
                            setActiveDayIndex(Math.min(sorted.length - 1, safeActiveDayIndex + 1));
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className={`min-w-0 rounded-2xl py-3.5 px-2.5 sm:px-4 text-xs sm:text-sm font-black text-white transition active:scale-95 shadow-md flex items-center justify-center gap-1.5 whitespace-nowrap ${
                            currentDayComplete
                              ? "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 shadow-emerald-600/20"
                              : "cursor-not-allowed bg-slate-300 dark:bg-slate-800 text-slate-500"
                          }`}
                        >
                          <span className="sm:hidden truncate">Наступний</span>
                          <span className="hidden sm:inline truncate">Наступний день</span>
                          <span className="text-sm leading-none shrink-0">→</span>
                        </button>
                      ) : (
                        <Link
                          href="/checkout"
                          className={`min-w-0 rounded-2xl py-3.5 px-2.5 sm:px-4 text-xs sm:text-sm font-black text-white transition active:scale-95 shadow-md flex items-center justify-center gap-1.5 whitespace-nowrap ${
                            canProceedToCheckout
                              ? "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 shadow-emerald-600/20"
                              : "cursor-not-allowed bg-slate-300 dark:bg-slate-800 text-slate-500 pointer-events-none"
                          }`}
                        >
                          <span className="sm:hidden truncate">Оформити</span>
                          <span className="hidden sm:inline truncate">До оформлення</span>
                          <span className="text-sm leading-none shrink-0">→</span>
                        </Link>
                      )}
                    </div>
                    {isLastDay && canProceedToCheckout && (
                      <p className="text-center text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        👥 Замовляєте на двох (собі + партнеру)? Натисніть «До оформлення» - у кошику можна додати ще один раціон і оплатити все одним чеком.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {zoomedImage && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[1000000] flex items-center justify-center bg-black/90 p-4 select-none"
          onClick={() => {
            setZoomedImage(null);
            resetZoom();
          }}
        >
          {/* Top Title/Hint */}
          <div
            title={currentDayItem ? `Меню ${dayNames[currentDayItem.dayOfWeek] || `День ${currentDayItem.dayOfWeek}`}` : "Меню"}
            className="absolute top-4 left-4 sm:top-6 sm:left-6 z-20 text-white font-bold text-xs sm:text-sm md:text-base bg-black/75 backdrop-blur-md px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-2xl border border-white/15 max-w-[calc(100%-5rem)] sm:max-w-[calc(100%-6.5rem)] shadow-xl leading-snug break-words"
          >
            Меню {currentDayItem ? (dayNames[currentDayItem.dayOfWeek] || `День ${currentDayItem.dayOfWeek}`) : ""}
          </div>

          {/* Hint when zoomed */}
          {zoomScale > 1 && (
            <div className="absolute top-6 right-24 z-10 hidden sm:flex items-center gap-1.5 text-xs text-white/80 bg-black/50 backdrop-blur-md px-3.5 py-2 rounded-full border border-white/10">
              <span>🖐️</span> Перетягуйте мишкою або скрольте колесиком
            </div>
          )}

          <div
            className="relative w-full h-full flex items-center justify-center overflow-hidden touch-none"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onWheel={handleWheel}
          >
            <img
              src={zoomedImage}
              alt="Day menu details"
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomScale})`,
                transformOrigin: "center center",
                cursor: zoomScale > 1 ? (isDragging ? "grabbing" : "grab") : "zoom-in",
                transition: isDragging ? "none" : "transform 0.15s ease-out",
                maxHeight: "82vh",
                maxWidth: "92vw",
              }}
              draggable={false}
              className="object-contain select-none shadow-2xl"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={() => {
                if (zoomScale > 1) {
                  resetZoom();
                } else {
                  setZoomScale(2);
                }
              }}
            />
          </div>

          {/* Zoom Controls */}
          <div
            className="absolute bottom-5 sm:bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-1.5 sm:gap-3 bg-black/75 backdrop-blur-md rounded-full px-3.5 py-1.5 sm:px-6 sm:py-2.5 border border-white/20 shadow-2xl z-30 max-w-[95vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setZoomScale((prev) => {
                  const next = Math.max(1, +(prev - 0.5).toFixed(1));
                  if (next === 1) setPan({ x: 0, y: 0 });
                  return next;
                });
              }}
              disabled={zoomScale <= 1}
              className="text-white hover:text-emerald-400 p-1.5 transition-colors disabled:opacity-30 disabled:hover:text-white"
              title="Віддалити"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
            </button>

            <button
              type="button"
              onClick={resetZoom}
              className="text-white hover:text-emerald-400 font-mono text-xs sm:text-sm px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 transition-all text-center min-w-[54px]"
              title="Натисніть для скидання до 100%"
            >
              {Math.round(zoomScale * 100)}%
            </button>

            <button
              type="button"
              onClick={() => {
                setZoomScale((prev) => Math.min(3, +(prev + 0.5).toFixed(1)));
              }}
              disabled={zoomScale >= 3}
              className="text-white hover:text-emerald-400 p-1.5 transition-colors disabled:opacity-30 disabled:hover:text-white"
              title="Наблизити"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
            </button>

            {zoomScale > 1 && (
              <button
                type="button"
                onClick={resetZoom}
                className="ml-1 text-xs font-bold text-emerald-400 hover:text-emerald-300 transition-colors px-2 py-1 rounded bg-emerald-950/60 border border-emerald-700/50"
                title="Скинути зум і позицію"
              >
                Скинути
              </button>
            )}
          </div>

          {/* Close Button */}
          <button
            type="button"
            aria-label="Закрити"
            className="absolute top-4 right-4 sm:top-6 sm:right-6 h-11 w-11 sm:h-12 sm:w-12 flex items-center justify-center rounded-full bg-white text-slate-900 hover:bg-slate-200 active:scale-95 transition-all z-40 border border-slate-200 shadow-2xl cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              setZoomedImage(null);
              resetZoom();
            }}
            title="Закрити (Esc)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>,
        document.body
      )}
    </>
  );
}
