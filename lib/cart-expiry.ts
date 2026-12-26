import {
  formatOpenOrderingMode,
  getDeliveryYmdForDayOfWeek,
  getOrderTotalUah,
  isYmdBeforeOrderDeadline,
  parseOpenWeekMonday,
  type PackageType,
  type TariffPricingInput,
} from "./order-logic.ts";
import { getYmdFromCustomDayId, isIsoYmd } from "./custom-tariffs.ts";
import { kyivCalendarDateKey } from "./checkout.ts";

export type ExpirableCartDay = {
  dayId: string;
  selectedCount: number;
  items?: Array<{ dishId: string; quantity: number }>;
  selections?: Record<string, number>;
  isCustomMode?: boolean;
};

export type ExpirableCartItem = {
  id: string;
  packageType: PackageType;
  packageLabel: string;
  cartData: {
    days: ExpirableCartDay[];
    totalDays: number;
    packageLimit: number;
    packageType: PackageType;
    extraKcal?: number;
  };
  deliveryDate: string;
  unitPrice: number;
  dayCount: number;
  dayLabels: string[];
  quantity: number;
  extraKcal?: number;
  weekMondayYmd?: string;
  dayDatesById?: Record<string, string>;
};

export type ExpirableOrderState<T extends ExpirableCartItem = ExpirableCartItem> = {
  selectedPackage: string | null;
  selectedDates: string[];
  selections: Record<string, Record<string, number>>;
  customModeDays: Record<string, boolean>;
  draftWeekMondayYmd: string | null;
  draftDayDates: Record<string, string>;
  cartItems: T[];
  draftExtraKcal: number;
  draftQuantity: number;
  step: number;
  showSushkaOptions: boolean;
};

export type PruneOrderOptions = {
  now?: Date;
  activeWeekMondayYmd?: string | null;
  tariffs?: TariffPricingInput[];
  closedDates?: readonly string[];
};

export type PruneOrderResult<T extends ExpirableCartItem = ExpirableCartItem> = {
  changed: boolean;
  removedCount: number;
  nextState: ExpirableOrderState<T>;
};

function isLegacyDeliveryDateValid(deliveryDate: string, now: Date): boolean {
  if (!deliveryDate || typeof deliveryDate !== "string") return false;
  const parsed = new Date(deliveryDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const ymd = kyivCalendarDateKey(parsed);
  return isYmdBeforeOrderDeadline(ymd, now);
}

function countDishesInDay(day: ExpirableCartDay): number {
  return day.items && day.items.length > 0
    ? day.items.reduce((sum, item) => sum + item.quantity, 0)
    : day.selectedCount;
}

/**
 * Removes expired wizard draft days and cart items whose ordering deadline
 * (2 days before 20:00 Kyiv; Sat 23:00 for Mon; Thu 20:00 for Sun) has passed,
 * or that belong to a previous menu week.
 */
export function pruneExpiredOrderData<T extends ExpirableCartItem>(
  state: ExpirableOrderState<T>,
  options: PruneOrderOptions = {},
): PruneOrderResult<T> {
  const now = options.now ?? new Date();
  const activeWeekMondayYmd = options.activeWeekMondayYmd ?? null;
  const tariffs = options.tariffs;
  const closedSet =
    options.closedDates && options.closedDates.length > 0
      ? new Set(options.closedDates)
      : null;
  const isYmdOpen = (ymd: string | null | undefined): boolean =>
    Boolean(ymd) &&
    !closedSet?.has(ymd!) &&
    isYmdBeforeOrderDeadline(ymd!, now);

  let changed = false;
  let removedCount = 0;

  let nextSelectedPackage = state.selectedPackage;
  let nextSelectedDates = state.selectedDates;
  let nextSelections = state.selections;
  let nextCustomModeDays = state.customModeDays;
  let nextDraftWeekMondayYmd = state.draftWeekMondayYmd;
  let nextDraftDayDates = state.draftDayDates;
  let nextDraftExtraKcal = state.draftExtraKcal;
  let nextDraftQuantity = state.draftQuantity;
  let nextStep = state.step;
  let nextShowSushkaOptions = state.showSushkaOptions;

  const hadDraftDates = state.selectedDates.length > 0;
  const selectionKeys = Object.keys(state.selections);
  const hadDraftSelections = selectionKeys.length > 0;
  const draftUsesConcreteDates = state.selectedDates.some((d) => isIsoYmd(d));
  const draftFromOldWeek = Boolean(
    !draftUsesConcreteDates &&
      state.draftWeekMondayYmd &&
      activeWeekMondayYmd &&
      state.draftWeekMondayYmd < activeWeekMondayYmd,
  );

  if (draftFromOldWeek) {
    removedCount += Math.max(state.selectedDates.length, selectionKeys.length);
    nextSelectedPackage = null;
    nextSelectedDates = [];
    nextSelections = {};
    nextCustomModeDays = {};
    nextDraftWeekMondayYmd = null;
    nextDraftDayDates = {};
    nextDraftExtraKcal = 0;
    nextDraftQuantity = 1;
    nextStep = 1;
    nextShowSushkaOptions = false;
    changed = true;
  } else if (hadDraftDates || hadDraftSelections) {
    const filteredDates = state.selectedDates.filter((entry) => {
      const ymd = isIsoYmd(entry)
        ? entry
        : state.draftDayDates[entry] ??
          (state.draftWeekMondayYmd
            ? getDeliveryYmdForDayOfWeek(Number(entry), state.draftWeekMondayYmd)
            : null);
      return isYmdOpen(ymd);
    });

    const filteredSelections: Record<string, Record<string, number>> = {};
    for (const dayId of selectionKeys) {
      const ymd = state.draftDayDates[dayId] ?? getYmdFromCustomDayId(dayId);
      if (isYmdOpen(ymd)) {
        filteredSelections[dayId] = state.selections[dayId];
      }
    }

    const removedDatesCount = state.selectedDates.length - filteredDates.length;
    const removedSelectionsCount =
      selectionKeys.length - Object.keys(filteredSelections).length;

    if (removedDatesCount > 0 || removedSelectionsCount > 0) {
      changed = true;
      removedCount += Math.max(removedDatesCount, removedSelectionsCount);
    }

    const allDatesExpired = hadDraftDates && filteredDates.length === 0;
    const noDatesAndNoSelections =
      filteredDates.length === 0 && Object.keys(filteredSelections).length === 0;

    if (allDatesExpired || noDatesAndNoSelections) {
      nextSelectedPackage = null;
      nextSelectedDates = [];
      nextSelections = {};
      nextCustomModeDays = {};
      nextDraftWeekMondayYmd = null;
      nextDraftDayDates = {};
      nextDraftExtraKcal = 0;
      nextDraftQuantity = 1;
      nextStep = 1;
      nextShowSushkaOptions = false;
      changed = true;
    } else if (removedDatesCount > 0 || removedSelectionsCount > 0) {
      nextSelectedDates = filteredDates;
      nextSelections = filteredSelections;

      const filteredCustomMode: Record<string, boolean> = {};
      for (const [dayId, flag] of Object.entries(state.customModeDays)) {
        if (filteredSelections[dayId] !== undefined) {
          filteredCustomMode[dayId] = flag;
        }
      }
      nextCustomModeDays = filteredCustomMode;

      const trimmedDayDates: Record<string, string> = {};
      for (const entry of filteredDates) {
        const ymd = isIsoYmd(entry)
          ? entry
          : state.draftDayDates[entry] ??
            (state.draftWeekMondayYmd
              ? getDeliveryYmdForDayOfWeek(Number(entry), state.draftWeekMondayYmd)
              : null);
        if (ymd) trimmedDayDates[entry] = ymd;
      }
      for (const dayId of Object.keys(filteredSelections)) {
        if (state.draftDayDates[dayId]) {
          trimmedDayDates[dayId] = state.draftDayDates[dayId];
        }
      }
      nextDraftDayDates = trimmedDayDates;
    }
  }

  const nextCartItems: T[] = [];
  for (const item of state.cartItems) {
    const itemFromOldWeek = Boolean(
      item.weekMondayYmd &&
        activeWeekMondayYmd &&
        item.weekMondayYmd < activeWeekMondayYmd,
    );

    if (itemFromOldWeek) {
      changed = true;
      removedCount += item.cartData.days.length || item.dayCount || 1;
      continue;
    }

    if (item.dayDatesById && Object.keys(item.dayDatesById).length > 0) {
      const keptDays: ExpirableCartDay[] = [];
      const keptLabels: string[] = [];
      const keptDatesById: Record<string, string> = {};

      for (let i = 0; i < item.cartData.days.length; i++) {
        const day = item.cartData.days[i];
        const ymd = item.dayDatesById[day.dayId];
        if (isYmdOpen(ymd)) {
          keptDays.push(day);
          if (i < item.dayLabels.length) {
            keptLabels.push(item.dayLabels[i]);
          }
          keptDatesById[day.dayId] = ymd;
        }
      }

      if (keptDays.length === 0) {
        changed = true;
        removedCount += item.cartData.days.length || item.dayCount || 1;
        continue;
      }

      if (keptDays.length < item.cartData.days.length) {
        changed = true;
        removedCount += item.cartData.days.length - keptDays.length;

        const minYmd = Object.values(keptDatesById).sort()[0];
        const minDate = parseOpenWeekMonday(formatOpenOrderingMode(minYmd));
        const remainingDishesCount = keptDays.reduce(
          (sum, day) => sum + countDishesInDay(day),
          0,
        );
        const recalculatedUnitPrice = getOrderTotalUah(
          item.packageType,
          keptDays.length,
          tariffs,
          remainingDishesCount,
          item.extraKcal,
        );

        nextCartItems.push({
          ...item,
          cartData: {
            ...item.cartData,
            days: keptDays,
            totalDays: keptDays.length,
          },
          dayCount: keptDays.length,
          dayLabels: keptLabels,
          dayDatesById: keptDatesById,
          deliveryDate: minDate ? minDate.toISOString() : item.deliveryDate,
          unitPrice: recalculatedUnitPrice,
        });
        continue;
      }

      nextCartItems.push(item);
      continue;
    }

    // Legacy CartItem without dayDatesById — fall back to deliveryDate
    if (!isLegacyDeliveryDateValid(item.deliveryDate, now)) {
      changed = true;
      removedCount += item.cartData.days.length || item.dayCount || 1;
      continue;
    }

    nextCartItems.push(item);
  }

  return {
    changed,
    removedCount,
    nextState: {
      selectedPackage: nextSelectedPackage,
      selectedDates: nextSelectedDates,
      selections: nextSelections,
      customModeDays: nextCustomModeDays,
      draftWeekMondayYmd: nextDraftWeekMondayYmd,
      draftDayDates: nextDraftDayDates,
      cartItems: changed ? nextCartItems : state.cartItems,
      draftExtraKcal: nextDraftExtraKcal,
      draftQuantity: nextDraftQuantity,
      step: nextStep,
      showSushkaOptions: nextShowSushkaOptions,
    },
  };
}

/**
 * Migrates persisted `food-balance-storage` state from v0/v1 to v2.
 * Preserves `customerProfile` untouched, clears unstamped legacy wizard drafts,
 * and drops legacy `cartItems` whose `deliveryDate` has already passed its deadline.
 */
export function migrateLegacyOrderPersistedState(
  persistedState: unknown,
  fromVersion: number,
  now: Date = new Date(),
): Record<string, unknown> {
  if (!persistedState || typeof persistedState !== "object") {
    return {};
  }

  const record = persistedState as Record<string, unknown>;
  if (fromVersion >= 2) {
    return record;
  }

  const rawCartItems = Array.isArray(record.cartItems)
    ? (record.cartItems as ExpirableCartItem[])
    : [];

  const validCartItems = rawCartItems.filter((item) =>
    item && typeof item === "object"
      ? isLegacyDeliveryDateValid(item.deliveryDate, now)
      : false,
  );

  return {
    ...record,
    selectedPackage: null,
    selectedDates: [],
    selections: {},
    customModeDays: {},
    draftExtraKcal: 0,
    draftQuantity: 1,
    showSushkaOptions: false,
    draftWeekMondayYmd: null,
    draftDayDates: {},
    cartItems: validCartItems,
  };
}
