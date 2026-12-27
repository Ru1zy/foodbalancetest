"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { MenuItem } from "@/lib/menu-types";
import { getMenuRowIdsForPackageDay } from "@/lib/menu-for-package";
import {
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMonday,
  getMenuWeekMondayYmd,
  getSelectableMenuDayNumbers,
  getSportExtraDailyPrice,
  isNextWeekOpen,
  isTwoDishesPackage,
  SPORT_BASE_KCAL,
  type OrderingMode,
} from "@/lib/order-logic";
import { hasAnyDishesInMenu } from "@/lib/closed-days";
import { parsePackageType } from "@/lib/package-coerce";
import { useOrderStore } from "@/lib/orderStore";
import {
  buildCustomFixedDayId,
  buildCustomOwnSelectableDayId,
  buildCustomSelectableDateDayId,
  dateFromIsoYmd,
  formatYmdShortUa,
  getAvailableDatesForCustomTariff,
  getFixedDishesForDay,
  isFixedMenuCustomTariff,
  isOwnSelectableCustomTariff,
  usesConcreteDates,
  usesOwnCustomMenu,
  type CustomTariffAvailableDate,
  type TariffWithConfig,
} from "@/lib/custom-tariffs";

const dayNames: Record<number, string> = {
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П’ятниця",
  6: "Субота",
  7: "Неділя",
};

const RATION_DEFAULT_FLYERS: Record<string, string> = {
  Slim: "/images/rations/slim-prices.jpg",
  Balance: "/images/rations/balance-prices.jpg",
  Active: "/images/rations/active-prices.jpg",
  Sport: "/images/rations/sport-prices.jpg",
  "Sushka XS": "/images/sushka/prices-xs.jpg",
  "Sushka S": "/images/sushka/prices-s.jpg",
  "Sushka M": "/images/sushka/prices-s.jpg",
  Indiv: "/images/rations/programs-overview.jpg",
};

type Tariff = TariffWithConfig;

type Props = {
  menuItems: MenuItem[];
  orderingMode?: OrderingMode;
  closedDeliveryDates?: string[];
  tariffs?: Tariff[];
};

export default function DateSelector({
  menuItems,
  orderingMode = "AUTO",
  closedDeliveryDates = [],
  tariffs,
}: Props) {
  const selectedPackage = useOrderStore((s) => s.selectedPackage);
  const selectedDates = useOrderStore((s) => s.selectedDates);
  const setStep = useOrderStore((s) => s.setStep);
  const setSelectedDates = useOrderStore((s) => s.setSelectedDates);
  const clearDaySelections = useOrderStore((s) => s.clearDaySelections);
  const draftExtraKcal = useOrderStore((s) => s.draftExtraKcal);
  const setDraftExtraKcal = useOrderStore((s) => s.setDraftExtraKcal);

  const [showFlyerModal, setShowFlyerModal] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);

  const isNextOpen = isNextWeekOpen(orderingMode);

  const currentTariff = useMemo(() => {
    if (!selectedPackage || !tariffs) return null;
    return (
      tariffs.find(
        (t) =>
          t.name.toLowerCase() === selectedPackage.toLowerCase() ||
          t.title.toLowerCase() === selectedPackage.toLowerCase(),
      ) || null
    );
  }, [selectedPackage, tariffs]);

  const flyerUrl = useMemo(() => {
    if (currentTariff?.imageUrl) return currentTariff.imageUrl;
    if (selectedPackage && RATION_DEFAULT_FLYERS[selectedPackage]) {
      return RATION_DEFAULT_FLYERS[selectedPackage];
    }
    return null;
  }, [currentTariff, selectedPackage]);

  /** Same menu-week anchor as `isDaySelectable` / deadlines: `getTargetMonday` + `orderingMode`. */
  const menuWeekMondayLabel = useMemo(() => {
    const monday = getMenuWeekMonday(new Date(), orderingMode);
    return new Intl.DateTimeFormat("uk-UA", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "Europe/Kyiv",
    }).format(monday);
  }, [orderingMode]);

  const rawSelectableDays = getSelectableMenuDayNumbers(orderingMode);
  const selectableDays = getSelectableMenuDayNumbers(orderingMode, undefined, closedDeliveryDates);
  const pkg = parsePackageType(selectedPackage, tariffs);
  const customConfig = currentTariff?.customConfig ?? null;
  const customConcreteDates = usesConcreteDates(customConfig);

  const nonEmptyMenuWeekdays = useMemo(() => {
    if (!pkg || (customConfig && usesOwnCustomMenu(customConfig))) {
      return null;
    }
    const expectedType = !customConfig && pkg.includes("Sushka") ? "Sushka" : "Template";
    const rows = menuItems.filter((m) => m.packageType === expectedType);
    if (rows.length === 0) return null;
    return new Set(
      rows.filter((m) => hasAnyDishesInMenu(m.dishes)).map((m) => m.dayOfWeek),
    );
  }, [customConfig, menuItems, pkg]);

  const customAvailableDates = useMemo<CustomTariffAvailableDate[]>(() => {
    if (!customConfig) return [];
    const base = getAvailableDatesForCustomTariff(
      customConfig,
      orderingMode,
      undefined,
      closedDeliveryDates,
    );
    if (usesOwnCustomMenu(customConfig)) {
      return base.filter(
        (slot) =>
          getFixedDishesForDay(customConfig, {
            ymd: slot.ymd,
            dayOfWeek: slot.dayOfWeek,
          }).length > 0,
      );
    }
    if (nonEmptyMenuWeekdays) {
      return base.filter((slot) => nonEmptyMenuWeekdays.has(slot.dayOfWeek));
    }
    return base;
  }, [closedDeliveryDates, customConfig, nonEmptyMenuWeekdays, orderingMode]);

  const effectiveWeekDays = useMemo(() => {
    const base =
      customConfig && !customConcreteDates
        ? customAvailableDates.map((d) => d.dayOfWeek)
        : selectableDays;
    if (nonEmptyMenuWeekdays) {
      return base.filter((dow) => nonEmptyMenuWeekdays.has(dow));
    }
    return base;
  }, [customConfig, customConcreteDates, customAvailableDates, nonEmptyMenuWeekdays, selectableDays]);

  const excludedHolidayDayLabels = useMemo(() => {
    if (customConcreteDates) return [];
    const weekMondayYmd = getMenuWeekMondayYmd(new Date(), orderingMode);
    const effectiveSet = new Set(effectiveWeekDays);
    return rawSelectableDays
      .filter((dow) => !effectiveSet.has(dow))
      .filter((dow) => {
        // Don't label days intentionally outside a custom tariff's weekday schedule as holidays
        if (customConfig && !customConfig.allowedWeekdays.includes(dow)) return false;
        return true;
      })
      .map((dow) => {
        const ymd = getDeliveryYmdForDayOfWeek(dow, weekMondayYmd);
        const dateSuffix = ymd ? ` (${formatYmdShortUa(ymd)})` : "";
        return `${dayNames[dow] ?? `День ${dow}`}${dateSuffix}`;
      });
  }, [customConcreteDates, customConfig, effectiveWeekDays, orderingMode, rawSelectableDays]);

  const toggleDay = useCallback(
    (dow: number) => {
      const key = String(dow);
      const isOn = selectedDates.includes(key);
      if (!pkg) {
        return;
      }
      const weekMondayYmd = getMenuWeekMondayYmd(new Date(), orderingMode);
      if (isOn) {
        if (customConfig && isFixedMenuCustomTariff(customConfig)) {
          clearDaySelections(buildCustomFixedDayId(customConfig.id, dow));
        } else if (customConfig && isOwnSelectableCustomTariff(customConfig)) {
          clearDaySelections(buildCustomOwnSelectableDayId(customConfig.id, dow));
        } else {
          const ids = getMenuRowIdsForPackageDay(menuItems, pkg, dow);
          ids.forEach((id) => clearDaySelections(id));
        }
        setSelectedDates(
          selectedDates.filter((d) => d !== key),
          weekMondayYmd,
        );
      } else {
        setSelectedDates([...selectedDates, key], weekMondayYmd);
      }
    },
    [clearDaySelections, customConfig, menuItems, orderingMode, pkg, selectedDates, setSelectedDates],
  );

  const toggleConcreteDate = useCallback(
    (slot: CustomTariffAvailableDate) => {
      const isOn = selectedDates.includes(slot.key);
      if (!pkg || !customConfig) return;
      if (isOn) {
        if (isFixedMenuCustomTariff(customConfig)) {
          clearDaySelections(buildCustomFixedDayId(customConfig.id, slot.ymd));
        } else if (isOwnSelectableCustomTariff(customConfig)) {
          clearDaySelections(buildCustomOwnSelectableDayId(customConfig.id, slot.ymd));
        } else {
          const tplIds = menuItems
            .filter((m) => m.packageType === "Template" && m.dayOfWeek === slot.dayOfWeek)
            .map((m) => buildCustomSelectableDateDayId(slot.ymd, m.id));
          tplIds.forEach((id) => clearDaySelections(id));
        }
        setSelectedDates(selectedDates.filter((d) => d !== slot.key));
      } else {
        setSelectedDates([...selectedDates, slot.key]);
      }
    },
    [clearDaySelections, customConfig, menuItems, pkg, selectedDates, setSelectedDates],
  );

  const shell = (title: string, children: ReactNode) => (
    <div className="w-full max-w-4xl mx-auto transition-opacity duration-300 ease-out motion-reduce:transition-none">
      <h2 className="mb-4 text-3xl font-black text-gray-900 dark:text-slate-100 text-center">{title}</h2>
      {children}
    </div>
  );

  if (!pkg) {
    return shell(
      "Оберіть дні доставки",
      <p className="text-center text-gray-500 dark:text-slate-400">Спочатку оберіть тариф (крок 1).</p>,
    );
  }

  return shell(
    "Оберіть дні доставки",
    <>
      {/* Selected package pill & flyer zoom button */}
      <div className="mb-6 flex flex-wrap items-center justify-center gap-2.5">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/40 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-300 shadow-sm backdrop-blur-sm">
          <span>🥗</span>
          <span>Раціон: <strong>{currentTariff?.title || selectedPackage}</strong></span>
          {currentTariff?.kcal && (
            <span className="opacity-80 font-medium hidden sm:inline">• {currentTariff.kcal}</span>
          )}
        </div>

        {flyerUrl && (
          <button
            type="button"
            onClick={() => {
              setZoomScale(1);
              setShowFlyerModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm px-4 py-2 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-300 shadow-sm hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition active:scale-95"
          >
            <span>🔍</span>
            <span>Таблиця цін та знижок</span>
          </button>
        )}

        {pkg === "Sport" && draftExtraKcal > 0 && (
          <div
            data-testid="step2-extra-kcal-badge"
            className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/50 px-3.5 py-2 text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200 shadow-sm"
          >
            <span>
              🔥 Доп. калораж: +{draftExtraKcal} ккал/день (+{getSportExtraDailyPrice(draftExtraKcal)} ₴/день • разом {SPORT_BASE_KCAL + draftExtraKcal} ккал)
            </span>
            <button
              type="button"
              onClick={() => setDraftExtraKcal(0)}
              aria-label="Скинути додатковий калораж"
              title="Скинути до базових 2400 ккал"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-200/80 dark:bg-amber-800/70 text-amber-900 dark:text-amber-100 hover:bg-amber-300 dark:hover:bg-amber-700 text-xs font-black transition cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* Discount threshold callout */}
      <div className="mb-6 max-w-xl mx-auto text-center px-2">
        {customConfig && !customConfig.allowMultiDayDiscount && !customConfig.allowTrialDiscount ? (
          <div className="inline-flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3.5 py-1.5 rounded-full font-bold text-center">
            <span>{customConfig.badge || "✨"}</span>
            <span>
              {isFixedMenuCustomTariff(customConfig)
                ? "Спеціальний раціон із фіксованим складом від шефа"
                : `Спеціальний раціон (${customConfig.dishesLimit} страв на вибір)`}
            </span>
          </div>
        ) : isTwoDishesPackage(pkg) ? (
          selectedDates.length >= 14 ? (
            <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-black shadow-xs animate-in fade-in duration-200 text-center">
              <span>🎉</span>
              <span>Застосовано знижку 7% (від 14 днів)</span>
            </div>
          ) : selectedDates.length >= 7 ? (
            <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-black shadow-xs animate-in fade-in duration-200 text-center">
              <span>🎉</span>
              <span className="sm:hidden">Знижка 5%! Ще {14 - selectedDates.length} дн. до 7%</span>
              <span className="hidden sm:inline">Застосовано знижку 5%! Ще {14 - selectedDates.length} дн. до знижки 7%</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium text-center">
              <span>💡</span>
              <span>Для тарифу «2 страви»: -15% на 2 пробні дні (нове замовлення), 5% (тиждень), 7% (2 тижні), 10% (місяць)</span>
            </div>
          )
        ) : selectedDates.length >= 14 ? (
          <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-black shadow-xs animate-in fade-in duration-200 text-center">
            <span>🎉</span>
            <span>Застосовано знижку 10% (від 14 днів)</span>
          </div>
        ) : selectedDates.length >= 7 ? (
          <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-black shadow-xs animate-in fade-in duration-200 text-center">
            <span>🎉</span>
            <span className="sm:hidden">Знижка 5%! Ще {14 - selectedDates.length} дн. до 10%</span>
            <span className="hidden sm:inline">Застосовано знижку 5%! Ще {14 - selectedDates.length} дн. до знижки 10%</span>
          </div>
        ) : selectedDates.length >= 5 ? (
          <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-black shadow-xs animate-in fade-in duration-200 text-center">
            <span>🎉</span>
            <span className="sm:hidden">Знижка 3%! Ще {7 - selectedDates.length} дн. до 5%</span>
            <span className="hidden sm:inline">Застосовано знижку 3%! Ще {7 - selectedDates.length} дн. до знижки 5%</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium text-center">
            <span>💡</span>
            <span>
              {pkg.toLowerCase().includes("sushka")
                ? "Новим клієнтам -10% на 2 пробні дні, або оберіть від 5 днів для знижки 3–10%"
                : "Новим клієнтам -15% на 2 пробні дні, або оберіть від 5 днів для знижки 3–15%"}
            </span>
          </div>
        )}
      </div>

      {customConcreteDates ? (
        <>
          <p className="mb-8 text-center text-sm sm:text-base text-gray-600 dark:text-slate-400 max-w-2xl mx-auto">
            Оберіть доступні дати доставки для спеціальної пропозиції{" "}
            <span className="font-bold text-gray-900 dark:text-slate-100">
              «{currentTariff?.title || selectedPackage}»
            </span>
            :
          </p>

          {customAvailableDates.length === 0 ? (
            <div className="max-w-lg mx-auto rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-6 text-center text-sm font-semibold text-amber-900 dark:text-amber-200">
              Наразі всі доступні дати для цього набору вже закриті за дедлайном. Оберіть інший тариф.
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-3 sm:gap-4 max-w-4xl mx-auto w-full">
              {customAvailableDates.map((slot) => {
                const on = selectedDates.includes(slot.key);
                const parsedDate = dateFromIsoYmd(slot.ymd);
                const prettyDate = parsedDate
                  ? new Intl.DateTimeFormat("uk-UA", {
                      day: "numeric",
                      month: "long",
                      timeZone: "Europe/Kyiv",
                    }).format(parsedDate)
                  : formatYmdShortUa(slot.ymd);
                return (
                  <button
                    key={slot.key}
                    type="button"
                    onClick={() => toggleConcreteDate(slot)}
                    className={`w-full sm:w-[calc(50%-0.5rem)] md:w-[calc(33.333%-0.75rem)] group relative rounded-2xl border-2 p-5 text-left transition-all duration-300 ease-out hover:-translate-y-1 active:scale-[0.98] cursor-pointer ${
                      on
                        ? "border-emerald-500 dark:border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/50 shadow-md shadow-emerald-600/10"
                        : "border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 hover:border-emerald-400/50 dark:hover:border-emerald-500/40 shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                          {dayNames[slot.dayOfWeek] ?? `День ${slot.dayOfWeek}`}
                        </div>
                        <div
                          className={`text-lg font-black mt-0.5 ${
                            on
                              ? "text-emerald-950 dark:text-emerald-200"
                              : "text-slate-800 dark:text-slate-200"
                          }`}
                        >
                          {prettyDate}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 mt-0.5">
                          {formatYmdShortUa(slot.ymd)}
                        </div>
                      </div>
                      <div
                        className={`h-8 w-8 rounded-full flex items-center justify-center transition-all duration-200 ${
                          on
                            ? "bg-emerald-500 text-white shadow-sm scale-105"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-400 group-hover:text-emerald-500"
                        }`}
                      >
                        {on ? "✓" : "+"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          <p className="mb-4 text-center text-sm sm:text-base text-gray-600 dark:text-slate-400 max-w-2xl mx-auto">
            Оберіть зручні дні доставки (меню на тиждень:{" "}
            <span className="font-bold text-gray-900 dark:text-slate-100">{menuWeekMondayLabel}</span>
            {isNextOpen ? ", доступне попереднє замовлення на наступний тиждень" : ""}):
          </p>

          {excludedHolidayDayLabels.length > 0 && (
            <div className="mb-6 max-w-xl mx-auto flex justify-center px-2">
              <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 text-center">
                <span>📅</span>
                <span>
                  Вихідний (доставка не здійснюється): {excludedHolidayDayLabels.join(", ")}
                </span>
              </div>
            </div>
          )}

          {effectiveWeekDays.length === 0 ? (
            <div className="max-w-lg mx-auto rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-6 text-center text-sm font-semibold text-amber-900 dark:text-amber-200">
              Наразі для цього тарифу немає відкритих днів тижня. Оберіть інший тариф.
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-3 sm:gap-4 max-w-4xl mx-auto w-full">
              {effectiveWeekDays.map((dow) => {
                const key = String(dow);
                const on = selectedDates.includes(key);
                return (
                  <button
                    key={dow}
                    type="button"
                    onClick={() => toggleDay(dow)}
                    className={`w-full sm:w-[calc(50%-0.5rem)] md:w-[calc(33.333%-0.75rem)] group relative rounded-2xl border-2 p-5 text-left transition-all duration-300 ease-out hover:-translate-y-1 active:scale-[0.98] ${
                      on
                        ? "border-emerald-500 dark:border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/50 shadow-md shadow-emerald-600/10"
                        : "border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 hover:border-emerald-400/50 dark:hover:border-emerald-500/40 shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                          День {dow}
                        </div>
                        <div className={`text-lg font-black mt-0.5 ${on ? "text-emerald-950 dark:text-emerald-200" : "text-slate-800 dark:text-slate-200"}`}>
                          {dayNames[dow] ?? `День ${dow}`}
                        </div>
                      </div>
                      <div
                        className={`h-8 w-8 rounded-full flex items-center justify-center transition-all duration-200 ${
                          on
                            ? "bg-emerald-500 text-white shadow-sm scale-105"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-400 group-hover:text-emerald-500"
                        }`}
                      >
                        {on ? "✓" : "+"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      <div className="mt-8 sm:mt-12 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 w-full px-2">
        <button
          type="button"
          onClick={() => setStep(1)}
          className="w-full sm:w-auto min-w-[140px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-3 sm:px-8 sm:py-3.5 text-sm sm:text-base font-bold text-slate-700 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 shadow-sm text-center"
        >
          ← Змінити тариф
        </button>
        <button
          type="button"
          disabled={selectedDates.length === 0}
          onClick={() => setStep(3)}
          className={`w-full sm:w-auto min-w-[200px] rounded-2xl px-5 py-3 sm:px-8 sm:py-3.5 text-sm sm:text-base font-black transition-all duration-200 ease-out active:scale-95 flex items-center justify-center gap-2 shadow-md ${
            selectedDates.length > 0
              ? "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white shadow-emerald-600/20 hover:shadow-emerald-600/40"
              : "cursor-not-allowed bg-slate-200 dark:bg-slate-800 text-slate-400"
          }`}
        >
          <span>Далі до меню</span>
          {selectedDates.length > 0 && (
            <span className="text-xs font-extrabold bg-white/20 px-2 py-0.5 rounded-full">
              {selectedDates.length} {selectedDates.length === 1 ? "день" : selectedDates.length >= 5 ? "днів" : "дні"}
            </span>
          )}
          <span>→</span>
        </button>
      </div>

      {/* Lightbox Modal for Flyer in Step 2 */}
      {showFlyerModal && flyerUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-md p-3 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowFlyerModal(false)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[90dvh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative overflow-hidden rounded-2xl max-h-[78dvh] flex items-center justify-center">
              <img
                src={flyerUrl}
                alt="Таблиця цін та знижок"
                style={{ transform: `scale(${zoomScale})` }}
                className="max-h-[78dvh] w-auto max-w-full object-contain rounded-xl shadow-2xl transition-transform duration-200 cursor-zoom-in"
                onClick={() => setZoomScale((s) => (s >= 2 ? 1 : +(s + 0.5).toFixed(1)))}
              />
            </div>

            {/* Zoom Controls */}
            <div className="mt-4 flex items-center gap-2 bg-slate-900/90 border border-white/20 rounded-full px-4 py-1.5 backdrop-blur-md shadow-lg">
              <button
                type="button"
                onClick={() => setZoomScale((s) => Math.max(1, +(s - 0.5).toFixed(1)))}
                disabled={zoomScale <= 1}
                className="text-white hover:text-emerald-400 p-1 transition-colors disabled:opacity-30"
                title="Віддалити"
              >
                ➖
              </button>
              <span className="text-xs font-bold text-white px-2">
                {Math.round(zoomScale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoomScale((s) => Math.min(3, +(s + 0.5).toFixed(1)))}
                disabled={zoomScale >= 3}
                className="text-white hover:text-emerald-400 p-1 transition-colors disabled:opacity-30"
                title="Наблизити"
              >
                ➕
              </button>
              {zoomScale > 1 && (
                <button
                  type="button"
                  onClick={() => setZoomScale(1)}
                  className="ml-2 text-xs font-bold text-emerald-400 hover:text-emerald-300 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/50"
                >
                  Скинути
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowFlyerModal(false)}
              className="fixed top-3 right-3 sm:top-5 sm:right-5 h-10 w-10 flex items-center justify-center rounded-full bg-white/20 text-white text-2xl hover:bg-white/40 transition-colors z-[110] backdrop-blur-md border border-white/30 cursor-pointer"
              title="Закрити"
              aria-label="Закрити"
            >
              &times;
            </button>
          </div>
        </div>
      )}
    </>,
  );
}
