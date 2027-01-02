export type StandardPackageType = "2 страви" | "Slim" | "Balance" | "Active" | "Sport" | "Sushka" | "Sushka XS" | "Sushka S" | "Sushka M" | "Indiv" | "Template";

export type PackageType = StandardPackageType | (string & {});

export type CustomTariffDiscountFlags = {
  allowMultiDayDiscount: boolean;
  allowTrialDiscount: boolean;
};

export type CustomTariffLimitConfig = {
  menuMode: "fixed" | "selectable" | "custom_selectable";
  dishesLimit: number;
  fixedDishes?: readonly unknown[];
  selectionStyle?: "standard" | "free";
};

export type TariffPricingInput = {
  name: string;
  basePrice: number;
  customConfig?: (CustomTariffDiscountFlags & Partial<CustomTariffLimitConfig>) | null;
};

/** Package cards that a customer can actually buy. `Sushka` is only a UI
 * grouping and `Template` is a menu source; neither may become a zero-price
 * checkout payload. */
export const ORDERABLE_PACKAGE_TYPES = [
  "2 страви",
  "Slim",
  "Balance",
  "Active",
  "Sport",
  "Sushka XS",
  "Sushka S",
  "Sushka M",
  "Indiv",
] as const;

export type OrderablePackageType = (typeof ORDERABLE_PACKAGE_TYPES)[number];

export function isOrderablePackageType(value: string): value is OrderablePackageType {
  return (ORDERABLE_PACKAGE_TYPES as readonly string[]).includes(value);
}

/** Базова ціна одного дня (грн) для розрахунку замовлення (для Indiv — розраховується індивідуально менеджером). */
export const PACKAGE_PRICES: Record<string, number> = {
  "2 страви": 440,
  Slim: 610,
  Balance: 670,
  Active: 750,
  Sport: 850,
  Sushka: 0,
  "Sushka XS": 710,
  "Sushka S": 770,
  "Sushka M": 850,
  Indiv: 0,
  Template: 0,
};

export function isTwoDishesPackage(packageType: string): boolean {
  const lower = packageType.trim().toLowerCase();
  return lower.includes("2 страви") || lower === "2";
}

/**
 * Пробна знижка на перші 2 дні для нових клієнтів:
 * - Сушка (XS / S / M): 10%
 * - Решта стандартних тарифів (2 страви, Slim, Balance, Active, Sport): 15%
 */
export function getTrialDiscountRate(packageType: string): number {
  const lower = packageType.trim().toLowerCase();
  if (!lower || lower === "indiv" || lower.includes("індив") || lower === "template" || lower === "sushka") {
    return 0;
  }
  if (lower.includes("sushka") || lower.includes("сушка")) {
    return 0.10;
  }
  return 0.15;
}

export type OrderDiscountOptions = {
  isNewClientTrial?: boolean;
  customConfig?: CustomTariffDiscountFlags | null;
};

/**
 * Знижка за кількість обраних днів:
 * - Для нових клієнтів на 2 дні (`isNewClientTrial: true`): 15% (10% на Сушку).
 * - Для «2 страви»: тиждень (7-13 дн.) = 5%, 2 тижні (14-29 дн.) = 7%, місяць (30+ дн.) = 10% (без 5-6 дн. та 15%).
 * - Для Сушки: 5-6 дн. = 3%, 7-13 дн. = 5%, 14+ дн. = 10%.
 * - Для решти тарифів: 5-6 дн. = 3%, 7-13 дн. = 5%, 14-29 дн. = 10%, 30+ дн. = 15%.
 * - Для кастомних (тимчасових) тарифів керується прапорцями `allowTrialDiscount` та `allowMultiDayDiscount`.
 */
export function getOrderDiscount(
  packageType: string,
  totalDays: number,
  options?: OrderDiscountOptions,
): number {
  if (options?.customConfig) {
    if (options.isNewClientTrial && totalDays === 2) {
      return options.customConfig.allowTrialDiscount ? 0.15 : 0;
    }
    if (!options.customConfig.allowMultiDayDiscount || totalDays < 5) {
      return 0;
    }
    if (totalDays >= 30) return 0.15;
    if (totalDays >= 14) return 0.10;
    if (totalDays >= 7) return 0.05;
    return 0.03;
  }

  if (options?.isNewClientTrial && totalDays === 2) {
    return getTrialDiscountRate(packageType);
  }

  if (isTwoDishesPackage(packageType)) {
    if (totalDays >= 30) return 0.10;
    if (totalDays >= 14) return 0.07;
    if (totalDays >= 7) return 0.05;
    return 0;
  }

  if (totalDays < 5) return 0;
  const lower = packageType.toLowerCase();
  const isSushka = lower.includes("sushka") || lower.includes("сушка");

  if (isSushka) {
    if (totalDays >= 14) return 0.10;
    if (totalDays >= 7) return 0.05;
    if (totalDays >= 5) return 0.03;
    return 0;
  } else {
    if (totalDays >= 30) return 0.15;
    if (totalDays >= 14) return 0.10;
    if (totalDays >= 7) return 0.05;
    if (totalDays >= 5) return 0.03;
    return 0;
  }
}

export const SPORT_BASE_KCAL = 2400;
export const SPORT_EXTRA_PRICE_PER_100_KCAL = 35;
export const SPORT_MAX_EXTRA_CLICKS = 10;
export const SPORT_MAX_KCAL = SPORT_BASE_KCAL + SPORT_MAX_EXTRA_CLICKS * 100; // 3400

export function getSportExtraDailyPrice(extraKcal?: number): number {
  if (!extraKcal || extraKcal <= 0) return 0;
  const clamped = Math.min(Math.max(0, extraKcal), SPORT_MAX_EXTRA_CLICKS * 100);
  return Math.round((clamped / 100) * SPORT_EXTRA_PRICE_PER_100_KCAL);
}

export function getOrderTotalUah(
  packageType: PackageType,
  totalDays: number,
  tariffs?: TariffPricingInput[],
  totalDishesCount?: number,
  extraKcal?: number,
  options?: OrderDiscountOptions,
): number {
  if (packageType === "Indiv") {
    // Вартість індивідуального раціону узгоджується з менеджером за калоражем
    return 0;
  }

  let unit = PACKAGE_PRICES[packageType] ?? 0;
  let matchedCustomConfig: CustomTariffDiscountFlags | null | undefined = options?.customConfig;
  
  if (tariffs && tariffs.length > 0) {
    const tariff = tariffs.find(t => t.name === packageType);
    if (tariff) {
      unit = tariff.basePrice;
      if (tariff.customConfig && !matchedCustomConfig) {
        matchedCustomConfig = tariff.customConfig;
      }
    }
  }

  if (packageType === "Sport" && extraKcal && extraKcal > 0) {
    unit += getSportExtraDailyPrice(extraKcal);
  }
  
  if (totalDays < 1) {
    return 0;
  }
  
  const original = totalDays * unit;
  const discountRate = getOrderDiscount(packageType, totalDays, {
    ...options,
    customConfig: matchedCustomConfig,
  });
  return Math.round(original * (1 - discountRate));
}

export function getOrderPriceBreakdown(
  packageType: PackageType,
  totalDays: number,
  tariffs?: TariffPricingInput[],
  extraKcal?: number,
  options?: OrderDiscountOptions,
): {
  unitPrice: number;
  baseUnitPrice: number;
  extraKcalPricePerDay: number;
  originalTotal: number;
  discountPercent: number;
  discountAmount: number;
  finalTotal: number;
} {
  if (packageType === "Indiv") {
    return {
      unitPrice: 0,
      baseUnitPrice: 0,
      extraKcalPricePerDay: 0,
      originalTotal: 0,
      discountPercent: 0,
      discountAmount: 0,
      finalTotal: 0,
    };
  }

  let baseUnit = PACKAGE_PRICES[packageType] ?? 0;
  let matchedCustomConfig: CustomTariffDiscountFlags | null | undefined = options?.customConfig;
  if (tariffs && tariffs.length > 0) {
    const tariff = tariffs.find(t => t.name === packageType);
    if (tariff) {
      baseUnit = tariff.basePrice;
      if (tariff.customConfig && !matchedCustomConfig) {
        matchedCustomConfig = tariff.customConfig;
      }
    }
  }

  const extraKcalPricePerDay =
    packageType === "Sport" && extraKcal && extraKcal > 0
      ? getSportExtraDailyPrice(extraKcal)
      : 0;

  const unit = baseUnit + extraKcalPricePerDay;

  if (totalDays < 1) {
    return {
      unitPrice: unit,
      baseUnitPrice: baseUnit,
      extraKcalPricePerDay,
      originalTotal: 0,
      discountPercent: 0,
      discountAmount: 0,
      finalTotal: 0,
    };
  }

  const originalTotal = totalDays * unit;
  const discountRate = getOrderDiscount(packageType, totalDays, {
    ...options,
    customConfig: matchedCustomConfig,
  });
  const finalTotal = Math.round(originalTotal * (1 - discountRate));
  const discountPercent = Math.round(discountRate * 100);
  const discountAmount = originalTotal - finalTotal;

  return {
    unitPrice: unit,
    baseUnitPrice: baseUnit,
    extraKcalPricePerDay,
    originalTotal,
    discountPercent,
    discountAmount,
    finalTotal,
  };
}

export type PackageLimitInfo = {
  limit: number;
  exact: boolean;
};

export function getPackageLimit(
  packageName?: string,
  customConfig?: CustomTariffLimitConfig | null,
): PackageLimitInfo {
  if (customConfig) {
    if (customConfig.menuMode === "fixed") {
      const count = Array.isArray(customConfig.fixedDishes)
        ? customConfig.fixedDishes.length
        : customConfig.dishesLimit;
      return { limit: Math.max(1, count || 1), exact: true };
    }
    return {
      limit: Math.min(10, Math.max(1, Math.round(customConfig.dishesLimit || 4))),
      exact: true,
    };
  }
  if (!packageName) return { limit: 4, exact: true };
  const p = String(packageName).trim().toLowerCase();
  if (p.includes("2 страви") || p === "2") return { limit: 2, exact: true };
  if (p.includes("слім") || p.includes("slim") || p.includes("слим")) return { limit: 3, exact: true };
  if (p.includes("sport")) return { limit: 5, exact: true };
  if (p.includes("інд") || p.includes("ind")) return { limit: 10, exact: false };
  if (p.includes("sushka xs")) return { limit: 3, exact: true };
  if (p.includes("sushka s") || p.includes("sushka m")) return { limit: 4, exact: true };
  return { limit: 4, exact: true };
}

export function mealSuffix(packageName?: string, mealType?: string): string {
  if (!packageName || !mealType) return "";
  const p = String(packageName).trim().toLowerCase();
  const isExtended =
    p.includes("active") ||
    p.includes("sport") ||
    p.includes("sushka m") ||
    p.includes("сушка m");

  if (isExtended && (mealType === "lunch" || mealType === "dinner")) {
    return " (1,5)";
  }
  return "";
}

const KYIV_TIMEZONE = "Europe/Kyiv";

function getKyivParts(d: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: KYIV_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "long",
    hour12: false,
  }).formatToParts(d);

  const result: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      result[part.type] = part.value;
    }
  }

  const weekdayMap: Record<string, number> = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
  };

  return {
    year: Number(result.year),
    month: Number(result.month),
    day: Number(result.day),
    hour: Number(result.hour),
    minute: Number(result.minute),
    second: Number(result.second),
    weekday: weekdayMap[result.weekday],
  };
}

function constructUTCFromKyiv(parts: { year: number; month: number; day: number; hour?: number; minute?: number; second?: number; }) {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour ?? 0, parts.minute ?? 0, parts.second ?? 0, 0));
}

/**
 * Real UTC offset (in minutes) of Europe/Kyiv at the given instant, DST-aware.
 * Positive = Kyiv is ahead of UTC (e.g. +120 in winter, +180 in summer).
 */
function kyivUtcOffsetMinutes(at: Date): number {
  // Kyiv wall-clock for `at`, reinterpreted as if it were UTC, minus the real
  // instant = the offset. Intl exposes seconds but not milliseconds, so carry
  // the original millisecond component across; otherwise each refinement of
  // a 23:59:59.999 boundary loses a millisecond.
  const wallClockAsUtc = constructUTCFromKyiv(getKyivParts(at));
  wallClockAsUtc.setUTCMilliseconds(at.getUTCMilliseconds());
  return (wallClockAsUtc.getTime() - at.getTime()) / 60000;
}

/**
 * Convert a Europe/Kyiv wall-clock date/time into the real UTC instant it maps
 * to, DST-aware. Never hardcode a `+03:00`/`+02:00` offset — Ukraine switches
 * between them, so a literal offset is wrong for half the year.
 */
export function kyivWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): Date {
  // First guess: treat the wall clock as UTC, then correct by the offset at
  // that guessed instant. A single refinement handles the DST-transition edge
  // where the offset at the guess differs from the offset at the result.
  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const guess = new Date(guessUtcMs);
  const offset1 = kyivUtcOffsetMinutes(guess);
  const candidate = new Date(guessUtcMs - offset1 * 60000);
  const offset2 = kyivUtcOffsetMinutes(candidate);
  return offset2 === offset1 ? candidate : new Date(guessUtcMs - offset2 * 60000);
}

/**
 * The [start, end] real-UTC instants that bound a single Europe/Kyiv calendar
 * day (Y-M-D). Use these for `deliveryDate` range queries so that day windows
 * are correct on any server timezone (e.g. Vercel's UTC) and across DST.
 */
export function kyivDayRangeUtc(year: number, month: number, day: number): { start: Date; end: Date } {
  return {
    start: kyivWallClockToUtc(year, month, day, 0, 0, 0, 0),
    end: kyivWallClockToUtc(year, month, day, 23, 59, 59, 999),
  };
}

/** Current Europe/Kyiv calendar date (year/month/day), DST-aware. */
export function kyivTodayParts(reference: Date = new Date()): { year: number; month: number; day: number } {
  const parts = getKyivParts(reference);
  return { year: parts.year, month: parts.month, day: parts.day };
}

/**
 * Checks whether a delivery day can still be cancelled.
 * Rule: strictly up to 23:59:59.999 of the day BEFORE delivery in Europe/Kyiv time.
 * Once the clock strikes 00:00:00 on the delivery day (Kyiv time), cancellation is forbidden.
 */
export function isDeliveryDayCancellable(deliveryDate: Date, now = new Date()): boolean {
  const parts = getKyivParts(deliveryDate);
  const cutoffUtc = kyivWallClockToUtc(parts.year, parts.month, parts.day, 0, 0, 0, 0);
  return now.getTime() < cutoffUtc.getTime();
}

/**
 * Determines if cancelling this day qualifies for restoring 1 balance day.
 * Returns true only if the total cancelled count does not exceed balanceDaysUsed.
 */
export function shouldRefundBalanceDay(cancelledCount: number, balanceDaysUsed: number): boolean {
  if (balanceDaysUsed <= 0) return false;
  return cancelledCount <= balanceDaysUsed;
}

/**
 * Calculates updated usedDays after restoring 1 day to the user balance.
 */
export function calculateNewUsedDays(currentUsedDays: number): number {
  return Math.max(0, currentUsedDays - 1);
}

export type OrderingMode = "AUTO" | "FORCE_OPEN" | "FORCE_CLOSED" | `OPEN:${string}`;

export const ORDER_DEADLINE_HOUR = 20;

const OPEN_MODE_RE = /^OPEN:(\d{4})-(\d{2})-(\d{2})$/;

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function getCurrentWeekMonday(nowKyivParts: ReturnType<typeof getKyivParts>): Date {
  const currentDayOffset = nowKyivParts.weekday === 0 ? -6 : 1 - nowKyivParts.weekday;
  return new Date(getKyivMidnight(nowKyivParts).getTime() + currentDayOffset * 24 * 60 * 60 * 1000);
}

/**
 * Returns the ISO week Monday (`YYYY-MM-DD`, Europe/Kyiv) that the admin
 * should open next:
 * - Mon, Tue, Wed, or Thu before 20:00 Kyiv -> current week's Monday.
 * - Thu >= 20:00, Fri, Sat, Sun -> next week's Monday.
 */
export function getOrderableWeekMondayYmd(reference: Date = new Date()): string {
  const nowKyiv = getKyivParts(reference);
  const baseMonday = getCurrentWeekMonday(nowKyiv);
  const currentWeekFinished =
    nowKyiv.weekday === 5 ||
    nowKyiv.weekday === 6 ||
    nowKyiv.weekday === 0 ||
    (nowKyiv.weekday === 4 && nowKyiv.hour >= ORDER_DEADLINE_HOUR);
  const targetMonday = currentWeekFinished
    ? new Date(baseMonday.getTime() + 7 * 24 * 60 * 60 * 1000)
    : baseMonday;
  return `${targetMonday.getUTCFullYear()}-${padTwo(targetMonday.getUTCMonth() + 1)}-${padTwo(targetMonday.getUTCDate())}`;
}

export function formatOpenOrderingMode(mondayYmd: string): `OPEN:${string}` {
  return `OPEN:${mondayYmd}`;
}

export function parseOpenWeekMonday(orderingMode?: string): Date | null {
  if (!orderingMode) return null;
  const match = orderingMode.trim().match(OPEN_MODE_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = constructUTCFromKyiv({ year, month, day, hour: 0, minute: 0, second: 0 });
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function formatWeekRangeLabel(mondayYmd: string): string {
  const monday = parseOpenWeekMonday(formatOpenOrderingMode(mondayYmd));
  if (!monday) return mondayYmd;
  const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000);
  const fmt = (d: Date) => `${padTwo(d.getUTCDate())}.${padTwo(d.getUTCMonth() + 1)}`;
  return `${fmt(monday)} – ${fmt(sunday)}`;
}

/**
 * Dynamic check whether next week's menu is open.
 * Automatic Saturday 12:00 opening is disabled by business request — ordering
 * now opens only when the admin explicitly clicks "ВІДКРИТИ замовлення".
 */
export function isNextWeekOpen(orderingMode?: string, reference: Date = new Date()): boolean {
  if (orderingMode === "FORCE_CLOSED") return false;
  if (orderingMode === "FORCE_OPEN") return true;

  const openMonday = parseOpenWeekMonday(orderingMode);
  if (openMonday) {
    const currentMonday = getCurrentWeekMonday(getKyivParts(reference));
    return openMonday.getTime() > currentMonday.getTime();
  }

  // [Disabled] Previous automatic Saturday 12:00 / Sunday opening:
  // const nowKyiv = getKyivParts(reference);
  // const isSaturdayAfterNoon = nowKyiv.weekday === 6 && nowKyiv.hour >= 12;
  // const isSunday = nowKyiv.weekday === 0;
  // return isSaturdayAfterNoon || isSunday;
  return false;
}

// Backward-compatible export for static references
export const NEXT_WEEK_OPEN = isNextWeekOpen();

function getKyivMidnight(parts: { year: number; month: number; day: number; }) {
  return constructUTCFromKyiv({ year: parts.year, month: parts.month, day: parts.day, hour: 0, minute: 0, second: 0 });
}

function getTargetMonday(
  nowKyivParts: ReturnType<typeof getKyivParts>,
  orderingMode?: string,
  reference: Date = new Date(),
) {
  const openMonday = parseOpenWeekMonday(orderingMode);
  if (openMonday) {
    return openMonday;
  }
  if (orderingMode === "FORCE_OPEN") {
    const ymd = getOrderableWeekMondayYmd(reference);
    const parsed = parseOpenWeekMonday(formatOpenOrderingMode(ymd));
    if (parsed) return parsed;
  }
  return getCurrentWeekMonday(nowKyivParts);
}

function getTargetDate(dayOfWeek: number, targetMonday: Date) {
  if (dayOfWeek < 1 || dayOfWeek > 7) throw new Error("dayOfWeek must be 1..7");
  return new Date(targetMonday.getTime() + (dayOfWeek - 1) * 24 * 60 * 60 * 1000);
}

/** Monday that starts the menu week (same rule as day selectability). */
export function getMenuWeekMonday(reference: Date = new Date(), orderingMode?: string): Date {
  return getTargetMonday(getKyivParts(reference), orderingMode, reference);
}

/** ISO `YYYY-MM-DD` (Europe/Kyiv) of the Monday that starts the active menu week. */
export function getMenuWeekMondayYmd(reference: Date = new Date(), orderingMode?: string): string {
  const monday = getMenuWeekMonday(reference, orderingMode);
  return `${monday.getUTCFullYear()}-${padTwo(monday.getUTCMonth() + 1)}-${padTwo(monday.getUTCDate())}`;
}

/** ISO `YYYY-MM-DD` for weekday index 1–7 within the given `YYYY-MM-DD` week Monday. */
export function getDeliveryYmdForDayOfWeek(dayOfWeek: number, weekMondayYmd: string): string | null {
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
    return null;
  }
  const monday = parseOpenWeekMonday(formatOpenOrderingMode(weekMondayYmd));
  if (!monday) {
    return null;
  }
  const target = getTargetDate(dayOfWeek, monday);
  return `${target.getUTCFullYear()}-${padTwo(target.getUTCMonth() + 1)}-${padTwo(target.getUTCDate())}`;
}

/**
 * Checks whether a concrete delivery date (`YYYY-MM-DD`, Europe/Kyiv) is still
 * strictly before its ordering deadline (same rule as `isDaySelectable`, DST-safe):
 * - Mon: Saturday 23:00 Kyiv
 * - Tue–Sat: 2 days prior at 20:00 Kyiv
 * - Sun: Thursday 20:00 Kyiv
 */
export function isYmdBeforeOrderDeadline(ymd: string, reference: Date = new Date()): boolean {
  const targetDate = parseOpenWeekMonday(formatOpenOrderingMode(ymd));
  if (!targetDate) {
    return false;
  }
  const nowKyiv = constructUTCFromKyiv(getKyivParts(reference));
  const deadline = getDeadlineForDay(targetDate);
  return nowKyiv.getTime() < deadline.getTime();
}

/** Calendar date for a menu day index 1–7 within the current menu week. */
export function dateForMenuDayOfWeek(
  dayOfWeek: number,
  reference: Date = new Date(),
  orderingMode?: string,
): Date {
  return getTargetDate(dayOfWeek, getMenuWeekMonday(reference, orderingMode));
}

/** Earliest delivery day among the given weekday indices. */
export function earliestDeliveryDateFromDayOfWeeks(
  dayOfWeeks: number[],
  reference: Date = new Date(),
  orderingMode?: string,
): Date | null {
  const valid = dayOfWeeks.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  if (valid.length === 0) {
    return null;
  }
  const minDay = Math.min(...valid);
  return dateForMenuDayOfWeek(minDay, reference, orderingMode);
}

/**
 * Earliest menu delivery date for cart days keyed by Menu.id, using a map from menu row id → dayOfWeek (1–7).
 */
export function earliestMenuDeliveryDateFromCartDays(
  days: Array<{ dayId: string }>,
  menuDayByItemId: Record<string, number>,
  reference: Date = new Date(),
  orderingMode?: string,
): Date | null {
  const weeks = days.map((d) => menuDayByItemId[d.dayId]);
  if (weeks.length === 0 || weeks.some((n) => !Number.isInteger(n) || n < 1 || n > 7)) {
    return null;
  }
  return earliestDeliveryDateFromDayOfWeeks(weeks, reference, orderingMode);
}

export function getDeadlineForDay(target: Date): Date {
  const targetKyiv = getKyivParts(target);
  let deadlineDay = targetKyiv.day;
  let deadlineHour = ORDER_DEADLINE_HOUR;

  if (targetKyiv.weekday === 1) {
    deadlineDay = targetKyiv.day - 2;
    deadlineHour = 23;
  } else if (targetKyiv.weekday === 6) {
    deadlineDay = targetKyiv.day - 2;
    deadlineHour = ORDER_DEADLINE_HOUR;
  } else if (targetKyiv.weekday === 0) {
    deadlineDay = targetKyiv.day - 3;
    deadlineHour = ORDER_DEADLINE_HOUR;
  } else {
    deadlineDay = targetKyiv.day - 2;
    deadlineHour = ORDER_DEADLINE_HOUR;
  }

  const deadlineKyiv = constructUTCFromKyiv({
    year: targetKyiv.year,
    month: targetKyiv.month,
    day: deadlineDay,
    hour: deadlineHour,
    minute: 0,
    second: 0,
  });

  return deadlineKyiv;
}

export function isDaySelectable(
  dayOfWeek: number,
  orderingMode?: string,
  reference: Date = new Date(),
  closedDates?: readonly string[] | null,
): boolean {
  if (!dayOfWeek || dayOfWeek < 1 || dayOfWeek > 7) return false;
  if (orderingMode === "FORCE_CLOSED") return false;

  // Automatic Saturday 12:00 opening is disabled: only explicit manual open modes unlock ordering.
  if (orderingMode !== "FORCE_OPEN" && !parseOpenWeekMonday(orderingMode)) {
    return false;
  }

  const nowKyivParts = getKyivParts(reference);
  const nowKyiv = constructUTCFromKyiv(nowKyivParts);

  const targetMonday = getTargetMonday(nowKyivParts, orderingMode, reference);
  const targetDate = getTargetDate(dayOfWeek, targetMonday);

  if (closedDates && closedDates.length > 0) {
    const targetYmd = `${targetDate.getUTCFullYear()}-${padTwo(targetDate.getUTCMonth() + 1)}-${padTwo(targetDate.getUTCDate())}`;
    if (closedDates.includes(targetYmd)) {
      return false;
    }
  }

  const deadline = getDeadlineForDay(targetDate);
  return nowKyiv.getTime() < deadline.getTime();
}

/** Weekday indices 1–7 still open for the current menu week (same rules as `isDaySelectable`). */
export function getSelectableMenuDayNumbers(
  orderingMode?: string,
  reference: Date = new Date(),
  closedDates?: readonly string[] | null,
): number[] {
  return [1, 2, 3, 4, 5, 6, 7].filter((d) => isDaySelectable(d, orderingMode, reference, closedDates));
}

/**
 * Returns the ISO week Monday (`YYYY-MM-DD`, Europe/Kyiv) that admin controls
 * (closed days bar, broadcast week label, legacy closed-day mapping) should
 * display by default:
 * - If `orderingMode` is an explicit `OPEN:YYYY-MM-DD` whose week still has at
 *   least one selectable day ahead, stick to that active open week.
 * - Otherwise (expired previous week like `OPEN:2026-12-28` on Saturday
 *   `2027-01-02`, or `AUTO`/`FORCE_CLOSED`/`FORCE_OPEN`), roll forward to
 *   `getOrderableWeekMondayYmd(reference)` (next week after Thu 20:00 Kyiv).
 */
export function getAdminTargetWeekMondayYmd(
  orderingMode?: string,
  reference: Date = new Date(),
): string {
  if (
    parseOpenWeekMonday(orderingMode) &&
    getSelectableMenuDayNumbers(orderingMode, reference).length > 0
  ) {
    return getMenuWeekMondayYmd(reference, orderingMode);
  }
  return getOrderableWeekMondayYmd(reference);
}

/** Shifts an ISO `YYYY-MM-DD` Monday date by whole weeks. */
export function shiftWeekMondayYmd(mondayYmd: string, deltaWeeks: number): string {
  const base = parseOpenWeekMonday(formatOpenOrderingMode(mondayYmd));
  if (!base) return mondayYmd;
  const shifted = new Date(base.getTime() + deltaWeeks * 7 * 24 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${padTwo(shifted.getUTCMonth() + 1)}-${padTwo(shifted.getUTCDate())}`;
}

/**
 * Resolves the year for an admin `DD.MM` input across the Dec -> Jan year boundary
 * (e.g. querying `02.01` in late December resolves to `year + 1`).
 */
export function resolveNearestYearForDayMonth(
  day: number,
  month: number,
  reference: Date = new Date(),
): number {
  const current = getKyivParts(reference);
  void day;
  if (current.month >= 11 && month <= 2) {
    return current.year + 1;
  }
  if (current.month <= 2 && month >= 11) {
    return current.year - 1;
  }
  return current.year;
}
