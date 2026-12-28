import type { Dishes, DishOption, MenuItem } from "./menu-types.ts";
import {
  formatOpenOrderingMode,
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMondayYmd,
  getSelectableMenuDayNumbers,
  isYmdBeforeOrderDeadline,
  ORDERABLE_PACKAGE_TYPES,
  parseOpenWeekMonday,
} from "./order-logic.ts";

export const CUSTOM_TARIFFS_SETTING_KEY = "custom_tariffs_config";
export const CUSTOM_TARIFF_ID_PREFIX = "custom_";
export const CUSTOM_FIXED_DAY_PREFIX = "cfix:";
export const CUSTOM_OWN_SELECTABLE_DAY_PREFIX = "cosel:";
export const CUSTOM_SELECTABLE_DATE_PREFIX = "csel:";

export type CustomTariffAvailabilityMode =
  | "week_days"
  | "specific_dates"
  | "date_range";

export type CustomTariffMenuMode = "fixed" | "selectable" | "custom_selectable";

export type CustomTariffSelectionStyle = "standard" | "free";

export type CustomTariffDishListStyle = "categories" | "numbered";

export type CustomTariffDishCategory =
  | "breakfast"
  | "lunch"
  | "dinner"
  | "snack"
  | "extra";

export const CUSTOM_DISH_CATEGORIES: readonly CustomTariffDishCategory[] = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "extra",
] as const;

export type CustomTariffFixedDish = {
  category: CustomTariffDishCategory;
  full: string;
  short: string;
};

export type CustomTariff = {
  id: string;
  name: string;
  title: string;
  badge: string;
  subtitle: string;
  kcal: string;
  price: string;
  basePrice: number;
  previewImageUrl: string | null;
  imageUrl: string | null;

  isActive: boolean;
  placement: "top" | "bottom";
  sortOrder: number;

  /** Optional folder/group metadata so related tariffs (e.g. Box S & Box M) collapse into one card like Sushka. */
  groupTitle?: string | null;
  groupSubtitle?: string | null;
  groupBadge?: string | null;
  groupImageUrl?: string | null;

  availabilityMode: CustomTariffAvailabilityMode;
  allowedWeekdays: number[];
  specificDates: string[];
  dateFrom: string | null;
  dateTo: string | null;

  menuMode: CustomTariffMenuMode;
  fixedDishes: CustomTariffFixedDish[];
  fixedDishesByDay?: Record<string, CustomTariffFixedDish[]>;
  /** Optional per-day/per-date menu photo URLs keyed by "1".."7" or "YYYY-MM-DD". */
  dayPhotoUrls?: Record<string, string>;
  dishesLimit: number;
  selectionStyle: CustomTariffSelectionStyle;
  dishListStyle?: CustomTariffDishListStyle;

  allowMultiDayDiscount: boolean;
  allowTrialDiscount: boolean;
  allowPromoCode: boolean;

  createdAt: string;
  updatedAt: string;
};

export type TariffWithConfig = {
  id: string;
  name: string;
  title: string;
  kcal: string;
  price: string;
  basePrice: number;
  previewImageUrl: string | null;
  imageUrl: string | null;
  customConfig?: CustomTariff | null;
};

export type CustomTariffAvailableDate = {
  /** Key stored in orderStore.selectedDates: "1".."7" for week_days, "YYYY-MM-DD" for concrete dates. */
  key: string;
  /** Weekday 1 (Mon) .. 7 (Sun). */
  dayOfWeek: number;
  /** Concrete Kyiv calendar date YYYY-MM-DD. */
  ymd: string;
};

const RESERVED_PACKAGE_NAMES = new Set(
  [...ORDERABLE_PACKAGE_TYPES, "Sushka", "Template"].map((n) =>
    n.trim().toLowerCase(),
  ),
);

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_DATE_RANGE_DAYS = 62;

export function isIsoYmd(value: string | null | undefined): value is string {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!YMD_RE.test(trimmed)) return false;
  return parseOpenWeekMonday(formatOpenOrderingMode(trimmed)) !== null;
}

export function getIsoWeekdayFromYmd(ymd: string): number | null {
  const match = ymd.trim().match(YMD_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  const jsDay = dt.getUTCDay(); // 0 = Sun .. 6 = Sat
  return jsDay === 0 ? 7 : jsDay;
}

export function dateFromIsoYmd(ymd: string): Date | null {
  return parseOpenWeekMonday(formatOpenOrderingMode(ymd));
}

export function formatYmdShortUa(ymd: string): string {
  const match = ymd.trim().match(YMD_RE);
  if (!match) return ymd;
  return `${match[3]}.${match[2]}`;
}

export function isReservedStandardTariffName(name: string): boolean {
  return RESERVED_PACKAGE_NAMES.has(name.trim().toLowerCase());
}

export function isCustomTariff(
  tariff: Pick<TariffWithConfig, "customConfig"> | null | undefined,
): tariff is TariffWithConfig & { customConfig: CustomTariff } {
  return Boolean(tariff?.customConfig);
}

export function findCustomTariffByName(
  tariffs: readonly TariffWithConfig[] | readonly CustomTariff[] | null | undefined,
  packageName: string | null | undefined,
): CustomTariff | null {
  if (!tariffs || !packageName) return null;
  const target = packageName.trim().toLowerCase();
  if (!target) return null;
  for (const entry of tariffs) {
    if ("menuMode" in entry) {
      if (entry.name.trim().toLowerCase() === target) {
        return entry;
      }
    } else if (
      entry.customConfig &&
      entry.name.trim().toLowerCase() === target
    ) {
      return entry.customConfig;
    }
  }
  return null;
}

export function findCustomTariffById(
  customTariffs: readonly CustomTariff[] | null | undefined,
  tariffId: string | null | undefined,
): CustomTariff | null {
  if (!customTariffs || !tariffId) return null;
  return customTariffs.find((t) => t.id === tariffId) ?? null;
}

export function isFixedMenuCustomTariff(
  config: CustomTariff | null | undefined,
): boolean {
  return config?.menuMode === "fixed";
}

export function isOwnSelectableCustomTariff(
  config: CustomTariff | null | undefined,
): boolean {
  return config?.menuMode === "custom_selectable";
}

export function usesOwnCustomMenu(
  config: CustomTariff | null | undefined,
): boolean {
  return config?.menuMode === "fixed" || config?.menuMode === "custom_selectable";
}

export function usesConcreteDates(
  config: CustomTariff | null | undefined,
): boolean {
  return (
    config?.availabilityMode === "specific_dates" ||
    config?.availabilityMode === "date_range"
  );
}

export function buildCustomFixedDayId(
  tariffId: string,
  dateOrDow: string | number,
): string {
  if (typeof dateOrDow === "number") {
    return `${CUSTOM_FIXED_DAY_PREFIX}${tariffId}:dow-${dateOrDow}`;
  }
  const trimmed = dateOrDow.trim();
  if (/^[1-7]$/.test(trimmed)) {
    return `${CUSTOM_FIXED_DAY_PREFIX}${tariffId}:dow-${trimmed}`;
  }
  return `${CUSTOM_FIXED_DAY_PREFIX}${tariffId}:${trimmed}`;
}

export function parseCustomFixedDayId(
  dayId: string | null | undefined,
): { tariffId: string; ymd?: string; dayOfWeek?: number } | null {
  if (!dayId || !dayId.startsWith(CUSTOM_FIXED_DAY_PREFIX)) return null;
  const rest = dayId.slice(CUSTOM_FIXED_DAY_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0 || sep === rest.length - 1) return null;
  const tariffId = rest.slice(0, sep);
  const token = rest.slice(sep + 1);
  if (token.startsWith("dow-")) {
    const dow = Number(token.slice(4));
    if (Number.isInteger(dow) && dow >= 1 && dow <= 7) {
      return { tariffId, dayOfWeek: dow };
    }
    return null;
  }
  if (isIsoYmd(token)) {
    return {
      tariffId,
      ymd: token,
      dayOfWeek: getIsoWeekdayFromYmd(token) ?? undefined,
    };
  }
  return null;
}

export function buildCustomOwnSelectableDayId(
  tariffId: string,
  dateOrDow: string | number,
): string {
  if (typeof dateOrDow === "number") {
    return `${CUSTOM_OWN_SELECTABLE_DAY_PREFIX}${tariffId}:dow-${dateOrDow}`;
  }
  const trimmed = dateOrDow.trim();
  if (/^[1-7]$/.test(trimmed)) {
    return `${CUSTOM_OWN_SELECTABLE_DAY_PREFIX}${tariffId}:dow-${trimmed}`;
  }
  return `${CUSTOM_OWN_SELECTABLE_DAY_PREFIX}${tariffId}:${trimmed}`;
}

export function parseCustomOwnSelectableDayId(
  dayId: string | null | undefined,
): { tariffId: string; ymd?: string; dayOfWeek?: number } | null {
  if (!dayId || !dayId.startsWith(CUSTOM_OWN_SELECTABLE_DAY_PREFIX)) return null;
  const rest = dayId.slice(CUSTOM_OWN_SELECTABLE_DAY_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0 || sep === rest.length - 1) return null;
  const tariffId = rest.slice(0, sep);
  const token = rest.slice(sep + 1);
  if (token.startsWith("dow-")) {
    const dow = Number(token.slice(4));
    if (Number.isInteger(dow) && dow >= 1 && dow <= 7) {
      return { tariffId, dayOfWeek: dow };
    }
    return null;
  }
  if (isIsoYmd(token)) {
    return {
      tariffId,
      ymd: token,
      dayOfWeek: getIsoWeekdayFromYmd(token) ?? undefined,
    };
  }
  return null;
}

export function buildCustomSelectableDateDayId(
  ymd: string,
  templateMenuId: string,
): string {
  return `${CUSTOM_SELECTABLE_DATE_PREFIX}${ymd}:${templateMenuId}`;
}

export function parseCustomSelectableDateDayId(
  dayId: string | null | undefined,
): { ymd: string; templateMenuId: string; dayOfWeek: number } | null {
  if (!dayId || !dayId.startsWith(CUSTOM_SELECTABLE_DATE_PREFIX)) return null;
  const rest = dayId.slice(CUSTOM_SELECTABLE_DATE_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0 || sep === rest.length - 1) return null;
  const ymd = rest.slice(0, sep);
  const templateMenuId = rest.slice(sep + 1);
  if (!isIsoYmd(ymd) || !templateMenuId) return null;
  const dayOfWeek = getIsoWeekdayFromYmd(ymd);
  if (!dayOfWeek) return null;
  return { ymd, templateMenuId, dayOfWeek };
}

export function getYmdFromCustomDayId(
  dayId: string | null | undefined,
): string | null {
  const fixed = parseCustomFixedDayId(dayId);
  if (fixed?.ymd) return fixed.ymd;
  const ownSel = parseCustomOwnSelectableDayId(dayId);
  if (ownSel?.ymd) return ownSel.ymd;
  const sel = parseCustomSelectableDateDayId(dayId);
  if (sel?.ymd) return sel.ymd;
  if (dayId && dayId.startsWith("legacy:")) {
    const candidate = dayId.slice(7).trim();
    if (isIsoYmd(candidate)) return candidate;
  }
  return null;
}

export function getDayOfWeekFromCustomDayId(
  dayId: string | null | undefined,
): number | null {
  const fixed = parseCustomFixedDayId(dayId);
  if (fixed?.dayOfWeek) return fixed.dayOfWeek;
  const ownSel = parseCustomOwnSelectableDayId(dayId);
  if (ownSel?.dayOfWeek) return ownSel.dayOfWeek;
  const sel = parseCustomSelectableDateDayId(dayId);
  if (sel?.dayOfWeek) return sel.dayOfWeek;
  return null;
}

function sanitizeFixedDishList(raw: unknown): CustomTariffFixedDish[] {
  if (!Array.isArray(raw)) return [];
  const result: CustomTariffFixedDish[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const full = typeof rec.full === "string" ? rec.full.trim() : "";
    const shortRaw = typeof rec.short === "string" ? rec.short.trim() : "";
    if (!full && !shortRaw) continue;
    const categoryRaw = typeof rec.category === "string" ? rec.category.trim() : "lunch";
    const category: CustomTariffDishCategory = (
      CUSTOM_DISH_CATEGORIES as readonly string[]
    ).includes(categoryRaw)
      ? (categoryRaw as CustomTariffDishCategory)
      : "lunch";
    result.push({
      category,
      full: full || shortRaw,
      short: shortRaw || full,
    });
  }
  return result;
}

function sanitizeWeekdays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [1, 2, 3, 4, 5, 6, 7];
  const set = new Set<number>();
  for (const v of raw) {
    const num = Number(v);
    if (Number.isInteger(num) && num >= 1 && num <= 7) {
      set.add(num);
    }
  }
  const sorted = [...set].sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : [1, 2, 3, 4, 5, 6, 7];
}

function sanitizeSpecificDates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>();
  for (const v of raw) {
    if (typeof v === "string" && isIsoYmd(v)) {
      set.add(v.trim());
    }
  }
  return [...set].sort();
}

export function sanitizeCustomTariff(raw: unknown): CustomTariff | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;

  const id = typeof rec.id === "string" ? rec.id.trim() : "";
  const title = typeof rec.title === "string" ? rec.title.trim() : "";
  const name = typeof rec.name === "string" && rec.name.trim() ? rec.name.trim() : title;
  if (!id || !name || !title) return null;
  if (isReservedStandardTariffName(name)) return null;

  const basePrice = Math.round(Number(rec.basePrice));
  if (!Number.isFinite(basePrice) || basePrice < 1 || basePrice > 200000) {
    return null;
  }

  const price =
    typeof rec.price === "string" && rec.price.trim()
      ? rec.price.trim()
      : `${basePrice} ₴`;

  const availabilityMode: CustomTariffAvailabilityMode =
    rec.availabilityMode === "specific_dates" ||
    rec.availabilityMode === "date_range" ||
    rec.availabilityMode === "week_days"
      ? rec.availabilityMode
      : "week_days";

  const menuMode: CustomTariffMenuMode =
    rec.menuMode === "selectable"
      ? "selectable"
      : rec.menuMode === "custom_selectable"
        ? "custom_selectable"
        : "fixed";

  const dishListStyle: CustomTariffDishListStyle =
    rec.dishListStyle === "numbered" ? "numbered" : "categories";

  const selectionStyle: CustomTariffSelectionStyle =
    menuMode === "custom_selectable" && dishListStyle === "numbered"
      ? "free"
      : rec.selectionStyle === "free"
        ? "free"
        : "standard";

  const rawLimit = Math.round(Number(rec.dishesLimit));
  const dishesLimit =
    Number.isFinite(rawLimit) && rawLimit >= 1 && rawLimit <= 10 ? rawLimit : 4;

  const dateFrom = typeof rec.dateFrom === "string" && isIsoYmd(rec.dateFrom) ? rec.dateFrom.trim() : null;
  const dateTo = typeof rec.dateTo === "string" && isIsoYmd(rec.dateTo) ? rec.dateTo.trim() : null;

  const fixedDishes = sanitizeFixedDishList(rec.fixedDishes);
  let fixedDishesByDay: Record<string, CustomTariffFixedDish[]> | undefined;
  if (rec.fixedDishesByDay && typeof rec.fixedDishesByDay === "object" && !Array.isArray(rec.fixedDishesByDay)) {
    const cleaned: Record<string, CustomTariffFixedDish[]> = {};
    for (const [k, v] of Object.entries(rec.fixedDishesByDay as Record<string, unknown>)) {
      const key = k.trim();
      if (!/^[1-7]$/.test(key) && !isIsoYmd(key)) continue;
      const list = sanitizeFixedDishList(v);
      if (list.length > 0) {
        cleaned[key] = list;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      fixedDishesByDay = cleaned;
    }
  }

  let dayPhotoUrls: Record<string, string> | undefined;
  if (rec.dayPhotoUrls && typeof rec.dayPhotoUrls === "object" && !Array.isArray(rec.dayPhotoUrls)) {
    const cleanedPhotos: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec.dayPhotoUrls as Record<string, unknown>)) {
      const key = k.trim();
      if (!/^[1-7]$/.test(key) && !isIsoYmd(key)) continue;
      if (typeof v === "string" && v.trim()) {
        cleanedPhotos[key] = v.trim();
      }
    }
    if (Object.keys(cleanedPhotos).length > 0) {
      dayPhotoUrls = cleanedPhotos;
    }
  }

  const groupTitle =
    typeof rec.groupTitle === "string" && rec.groupTitle.trim()
      ? rec.groupTitle.trim().slice(0, 80)
      : null;
  const groupSubtitle =
    typeof rec.groupSubtitle === "string" && rec.groupSubtitle.trim()
      ? rec.groupSubtitle.trim().slice(0, 220)
      : null;
  const groupBadge =
    typeof rec.groupBadge === "string" && rec.groupBadge.trim()
      ? rec.groupBadge.trim().slice(0, 50)
      : null;
  const groupImageUrl =
    typeof rec.groupImageUrl === "string" && rec.groupImageUrl.trim()
      ? rec.groupImageUrl.trim()
      : null;

  const nowIso = new Date().toISOString();

  return {
    id,
    name,
    title,
    badge: typeof rec.badge === "string" ? rec.badge.trim() : "",
    subtitle: typeof rec.subtitle === "string" ? rec.subtitle.trim() : "",
    kcal: typeof rec.kcal === "string" ? rec.kcal.trim() : "",
    price,
    basePrice,
    previewImageUrl:
      typeof rec.previewImageUrl === "string" && rec.previewImageUrl.trim()
        ? rec.previewImageUrl.trim()
        : null,
    imageUrl:
      typeof rec.imageUrl === "string" && rec.imageUrl.trim()
        ? rec.imageUrl.trim()
        : null,

    isActive: rec.isActive !== false,
    placement: rec.placement === "bottom" ? "bottom" : "top",
    sortOrder: Number.isFinite(Number(rec.sortOrder)) ? Number(rec.sortOrder) : 0,

    ...(groupTitle ? { groupTitle } : {}),
    ...(groupSubtitle ? { groupSubtitle } : {}),
    ...(groupBadge ? { groupBadge } : {}),
    ...(groupImageUrl ? { groupImageUrl } : {}),

    availabilityMode,
    allowedWeekdays: sanitizeWeekdays(rec.allowedWeekdays),
    specificDates: sanitizeSpecificDates(rec.specificDates),
    dateFrom,
    dateTo,

    menuMode,
    fixedDishes,
    fixedDishesByDay,
    ...(dayPhotoUrls ? { dayPhotoUrls } : {}),
    dishesLimit,
    selectionStyle,
    ...(dishListStyle === "numbered" ? { dishListStyle } : {}),

    allowMultiDayDiscount: Boolean(rec.allowMultiDayDiscount),
    allowTrialDiscount: Boolean(rec.allowTrialDiscount),
    allowPromoCode: rec.allowPromoCode !== false,

    createdAt: typeof rec.createdAt === "string" && rec.createdAt ? rec.createdAt : nowIso,
    updatedAt: typeof rec.updatedAt === "string" && rec.updatedAt ? rec.updatedAt : nowIso,
  };
}

export function parseCustomTariffs(raw?: string | null): CustomTariff[] {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const result: CustomTariff[] = [];
    for (const item of parsed) {
      const clean = sanitizeCustomTariff(item);
      if (!clean) continue;
      const nameKey = clean.name.toLowerCase();
      if (seenIds.has(clean.id) || seenNames.has(nameKey)) continue;
      seenIds.add(clean.id);
      seenNames.add(nameKey);
      result.push(clean);
    }
    return result.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export function serializeCustomTariffs(tariffs: readonly CustomTariff[]): string {
  return JSON.stringify(tariffs);
}

export function toTariffWithConfig(ct: CustomTariff): TariffWithConfig {
  return {
    id: ct.id,
    name: ct.name,
    title: ct.title,
    kcal: ct.kcal,
    price: ct.price,
    basePrice: ct.basePrice,
    previewImageUrl: ct.previewImageUrl,
    imageUrl: ct.imageUrl,
    customConfig: ct,
  };
}

/**
 * Returns the fixed dishes configured for a specific day/date of a custom tariff.
 * Priority: exact date override (`YYYY-MM-DD`) → weekday override (`"1"`..`"7"`) → default `fixedDishes`.
 */
export function getFixedDishesForDay(
  tariff: CustomTariff,
  options?: { ymd?: string; dayOfWeek?: number },
): CustomTariffFixedDish[] {
  const byDay = tariff.fixedDishesByDay;
  if (byDay) {
    if (options?.ymd && byDay[options.ymd]?.length) {
      return byDay[options.ymd];
    }
    if (options?.dayOfWeek && byDay[String(options.dayOfWeek)]?.length) {
      return byDay[String(options.dayOfWeek)];
    }
  }
  return tariff.fixedDishes;
}

/**
 * Resolves the photo URL to display for a specific day/date of a custom tariff.
 * Priority: exact date photo (`YYYY-MM-DD`) -> weekday photo (`"1"`..`"7"`) -> previewImageUrl -> imageUrl -> null.
 */
export function getPhotoForCustomTariffDay(
  tariff: CustomTariff,
  options?: { ymd?: string; dayOfWeek?: number },
): string | null {
  const byDay = tariff.dayPhotoUrls;
  if (byDay) {
    if (options?.ymd && byDay[options.ymd]?.trim()) {
      return byDay[options.ymd].trim();
    }
    if (options?.dayOfWeek && byDay[String(options.dayOfWeek)]?.trim()) {
      return byDay[String(options.dayOfWeek)].trim();
    }
  }
  return tariff.previewImageUrl || tariff.imageUrl || null;
}

export type CustomTariffFolderItem = {
  type: "custom-folder";
  groupKey: string;
  title: string;
  badge: string;
  subtitle: string;
  imageUrl: string | null;
  minPrice: number;
  maxPrice: number;
  children: TariffWithConfig[];
};

/**
 * Groups custom tariffs that share a non-empty `groupTitle` into a single folder
 * card (just like Sushka -> XS / S / M), while keeping standalone tariffs as-is.
 */
export function groupCustomTariffsForDisplay(
  customTariffs: readonly TariffWithConfig[],
): Array<TariffWithConfig | CustomTariffFolderItem> {
  const result: Array<TariffWithConfig | CustomTariffFolderItem> = [];
  const folderByKey = new Map<string, CustomTariffFolderItem>();

  for (const tariff of customTariffs) {
    const rawGroup = tariff.customConfig?.groupTitle?.trim() || "";
    if (!rawGroup) {
      result.push(tariff);
      continue;
    }

    const key = rawGroup.toLowerCase();
    const existing = folderByKey.get(key);
    if (existing) {
      existing.children.push(tariff);
      existing.minPrice = Math.min(existing.minPrice, tariff.basePrice);
      existing.maxPrice = Math.max(existing.maxPrice, tariff.basePrice);
      if (!existing.subtitle && tariff.customConfig?.groupSubtitle) {
        existing.subtitle = tariff.customConfig.groupSubtitle;
      }
      if (!existing.imageUrl) {
        existing.imageUrl =
          tariff.customConfig?.groupImageUrl ||
          tariff.previewImageUrl ||
          tariff.imageUrl ||
          null;
      }
    } else {
      const folder: CustomTariffFolderItem = {
        type: "custom-folder",
        groupKey: key,
        title: rawGroup,
        badge:
          tariff.customConfig?.groupBadge?.trim() ||
          tariff.customConfig?.badge?.trim() ||
          "🎁 Спецлінійка",
        subtitle:
          tariff.customConfig?.groupSubtitle?.trim() ||
          tariff.customConfig?.subtitle?.trim() ||
          "",
        imageUrl:
          tariff.customConfig?.groupImageUrl ||
          tariff.previewImageUrl ||
          tariff.imageUrl ||
          null,
        minPrice: tariff.basePrice,
        maxPrice: tariff.basePrice,
        children: [tariff],
      };
      folderByKey.set(key, folder);
      result.push(folder);
    }
  }

  for (const folder of folderByKey.values()) {
    folder.children.sort(
      (a, b) =>
        (a.customConfig?.sortOrder ?? 0) - (b.customConfig?.sortOrder ?? 0) ||
        a.basePrice - b.basePrice,
    );
  }

  return result;
}

/**
 * Converts a flat list of fixed dishes into the standard `Dishes` object and a
 * matching `items` list (`category:index`) compatible with `resolveMenuDishEntry`,
 * `formatMonthlyOrderDayDishes`, Telegram, admin orders, and Google Sheets.
 */
export function buildFixedMenuPayload(
  dishesList: readonly CustomTariffFixedDish[],
  dishListStyle: CustomTariffDishListStyle = "categories",
): {
  dishes: Dishes;
  items: Array<{ dishId: string; quantity: number }>;
  selectedCount: number;
} {
  if (dishListStyle === "numbered") {
    const numberedDishes: DishOption[] = dishesList.map((dish) => ({
      full: dish.full,
      short: dish.short,
    }));
    const items = numberedDishes.map((_, idx) => ({
      dishId: `dish:${idx}`,
      quantity: 1,
    }));
    return {
      dishes: {
        breakfast: [],
        lunch: [],
        dinner: [],
        snack: [],
        dish: numberedDishes,
      },
      items,
      selectedCount: items.length,
    };
  }

  const grouped: Record<CustomTariffDishCategory, DishOption[]> = {
    breakfast: [],
    lunch: [],
    dinner: [],
    snack: [],
    extra: [],
  };
  const items: Array<{ dishId: string; quantity: number }> = [];

  for (const dish of dishesList) {
    const cat = dish.category;
    const idx = grouped[cat].length;
    grouped[cat].push({ full: dish.full, short: dish.short });
    items.push({ dishId: `${cat}:${idx}`, quantity: 1 });
  }

  const dishes: Dishes = {
    breakfast: grouped.breakfast,
    lunch: grouped.lunch,
    dinner: grouped.dinner,
    snack: grouped.snack,
    ...(grouped.extra.length > 0 ? { extra: grouped.extra } : {}),
  };

  return {
    dishes,
    items,
    selectedCount: items.length,
  };
}

function addUtcDaysToYmd(ymd: string, offset: number): string {
  const match = ymd.match(YMD_RE);
  if (!match) return ymd;
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + offset, 12, 0, 0),
  );
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Computes all currently orderable dates for a custom tariff, respecting its
 * availability schedule AND the standard Kyiv ordering deadline.
 */
export function getAvailableDatesForCustomTariff(
  tariff: CustomTariff,
  orderingMode?: string,
  reference: Date = new Date(),
  closedDates?: readonly string[] | null,
): CustomTariffAvailableDate[] {
  if (!tariff.isActive || orderingMode === "FORCE_CLOSED") {
    return [];
  }

  const closedSet = closedDates && closedDates.length > 0 ? new Set(closedDates) : null;

  if (tariff.availabilityMode === "week_days") {
    const openDays = getSelectableMenuDayNumbers(orderingMode, reference, closedDates);
    const allowedSet = new Set(tariff.allowedWeekdays);
    const weekMondayYmd = getMenuWeekMondayYmd(reference, orderingMode);
    const result: CustomTariffAvailableDate[] = [];
    for (const dow of openDays) {
      if (!allowedSet.has(dow)) continue;
      const ymd = getDeliveryYmdForDayOfWeek(dow, weekMondayYmd);
      if (!ymd || closedSet?.has(ymd)) continue;
      result.push({ key: String(dow), dayOfWeek: dow, ymd });
    }
    return result;
  }

  if (tariff.availabilityMode === "specific_dates") {
    const result: CustomTariffAvailableDate[] = [];
    for (const ymd of tariff.specificDates) {
      if (!isIsoYmd(ymd) || closedSet?.has(ymd)) continue;
      if (!isYmdBeforeOrderDeadline(ymd, reference)) continue;
      const dow = getIsoWeekdayFromYmd(ymd);
      if (!dow) continue;
      result.push({ key: ymd, dayOfWeek: dow, ymd });
    }
    return result;
  }

  // date_range
  if (!tariff.dateFrom || !tariff.dateTo) return [];
  if (!isIsoYmd(tariff.dateFrom) || !isIsoYmd(tariff.dateTo)) return [];
  if (tariff.dateFrom > tariff.dateTo) return [];

  const allowedSet = new Set(tariff.allowedWeekdays);
  const result: CustomTariffAvailableDate[] = [];
  for (let offset = 0; offset < MAX_DATE_RANGE_DAYS; offset++) {
    const ymd = addUtcDaysToYmd(tariff.dateFrom, offset);
    if (ymd > tariff.dateTo) break;
    if (closedSet?.has(ymd)) continue;
    const dow = getIsoWeekdayFromYmd(ymd);
    if (!dow || !allowedSet.has(dow)) continue;
    if (!isYmdBeforeOrderDeadline(ymd, reference)) continue;
    result.push({ key: ymd, dayOfWeek: dow, ymd });
  }
  return result;
}

/**
 * Generates MenuItem rows for a custom tariff so MenuGridClient & Checkout can
 * render it with the exact same UI pipeline as standard tariffs.
 */
export function buildMenuItemsForCustomTariff(
  tariff: CustomTariff,
  templateMenuItems: readonly MenuItem[],
  orderingMode?: string,
  reference: Date = new Date(),
  closedDates?: readonly string[] | null,
): Array<MenuItem & { deliveryYmd?: string }> {
  const availableDates = getAvailableDatesForCustomTariff(
    tariff,
    orderingMode,
    reference,
    closedDates,
  );

  if (tariff.menuMode === "fixed" || tariff.menuMode === "custom_selectable") {
    return availableDates
      .map((slot) => {
        const list = getFixedDishesForDay(tariff, {
          ymd: slot.ymd,
          dayOfWeek: slot.dayOfWeek,
        });
        if (list.length === 0) return null;
        const { dishes } = buildFixedMenuPayload(list, tariff.dishListStyle);
        const dayId =
          tariff.menuMode === "fixed"
            ? usesConcreteDates(tariff)
              ? buildCustomFixedDayId(tariff.id, slot.ymd)
              : buildCustomFixedDayId(tariff.id, slot.dayOfWeek)
            : usesConcreteDates(tariff)
              ? buildCustomOwnSelectableDayId(tariff.id, slot.ymd)
              : buildCustomOwnSelectableDayId(tariff.id, slot.dayOfWeek);

        return {
          id: dayId,
          dayOfWeek: slot.dayOfWeek,
          packageType: tariff.name,
          photoUrl: getPhotoForCustomTariffDay(tariff, {
            ymd: slot.ymd,
            dayOfWeek: slot.dayOfWeek,
          }),
          dishes,
          deliveryYmd: slot.ymd,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }

  // selectable mode uses Template menu rows
  const templates = templateMenuItems.filter((m) => m.packageType === "Template");
  const templateByDow = new Map<number, MenuItem>();
  for (const m of templates) {
    if (!templateByDow.has(m.dayOfWeek)) {
      templateByDow.set(m.dayOfWeek, m);
    }
  }

  if (usesConcreteDates(tariff)) {
    return availableDates
      .map((slot) => {
        const tpl = templateByDow.get(slot.dayOfWeek);
        if (!tpl) return null;
        const extra =
          tariff.dishesLimit >= 5
            ? [
                ...(tpl.dishes.breakfast || []),
                ...(tpl.dishes.lunch || []),
                ...(tpl.dishes.dinner || []),
                ...(tpl.dishes.snack || []),
              ]
            : undefined;
        return {
          ...tpl,
          id: buildCustomSelectableDateDayId(slot.ymd, tpl.id),
          dishes: extra ? { ...tpl.dishes, extra } : tpl.dishes,
          deliveryYmd: slot.ymd,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }

  // selectable + week_days: use actual Template menu row ids
  return availableDates
    .map((slot) => {
      const tpl = templateByDow.get(slot.dayOfWeek);
      if (!tpl) return null;
      const extra =
        tariff.dishesLimit >= 5
          ? [
              ...(tpl.dishes.breakfast || []),
              ...(tpl.dishes.lunch || []),
              ...(tpl.dishes.dinner || []),
              ...(tpl.dishes.snack || []),
            ]
          : undefined;
      return {
        ...tpl,
        dishes: extra ? { ...tpl.dishes, extra } : tpl.dishes,
        deliveryYmd: slot.ymd,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
}

/**
 * Checks whether a custom tariff has at least one currently orderable date
 * (and non-empty fixed dishes when menuMode === "fixed").
 */
export function isCustomTariffOrderableNow(
  tariff: CustomTariff,
  orderingMode?: string,
  reference: Date = new Date(),
  closedDates?: readonly string[] | null,
): boolean {
  const dates = getAvailableDatesForCustomTariff(tariff, orderingMode, reference, closedDates);
  if (dates.length === 0) return false;
  if (tariff.menuMode === "fixed" || tariff.menuMode === "custom_selectable") {
    return dates.some(
      (d) =>
        getFixedDishesForDay(tariff, { ymd: d.ymd, dayOfWeek: d.dayOfWeek })
          .length > 0,
    );
  }
  return true;
}

export function validateCustomTariffDraft(
  draft: Partial<CustomTariff>,
  existingTariffs: readonly CustomTariff[],
): { ok: true } | { ok: false; error: string } {
  const title = (draft.title ?? "").trim();
  const name = (draft.name ?? title).trim();

  if (!title || title.length < 2) {
    return { ok: false, error: "Вкажіть назву картки (мін. 2 символи)." };
  }
  if (!name || name.length < 2) {
    return { ok: false, error: "Вкажіть системне ім'я тарифу." };
  }
  if (isReservedStandardTariffName(name)) {
    return {
      ok: false,
      error: `Назва «${name}» зарезервована для стандартного тарифу. Оберіть іншу.`,
    };
  }

  const duplicate = existingTariffs.find(
    (t) =>
      t.id !== draft.id && t.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    return {
      ok: false,
      error: `Тимчасовий тариф із назвою «${name}» вже існує.`,
    };
  }

  const price = Math.round(Number(draft.basePrice));
  if (!Number.isFinite(price) || price < 1 || price > 200000) {
    return { ok: false, error: "Базова ціна має бути від 1 до 200 000 ₴." };
  }

  const mode = draft.availabilityMode ?? "week_days";
  if (mode === "week_days") {
    const days = Array.isArray(draft.allowedWeekdays) ? draft.allowedWeekdays : [];
    if (days.length === 0) {
      return { ok: false, error: "Оберіть хоча б один день тижня." };
    }
  } else if (mode === "specific_dates") {
    const dates = sanitizeSpecificDates(draft.specificDates);
    if (dates.length === 0) {
      return { ok: false, error: "Додайте хоча б одну конкретну дату доставки." };
    }
  } else if (mode === "date_range") {
    if (!isIsoYmd(draft.dateFrom) || !isIsoYmd(draft.dateTo)) {
      return { ok: false, error: "Вкажіть коректний діапазон дат (з — по)." };
    }
    if (draft.dateFrom > draft.dateTo) {
      return { ok: false, error: "Дата початку не може бути пізніше дати завершення." };
    }
  }

  const menuMode = draft.menuMode ?? "fixed";
  if (menuMode === "fixed" || menuMode === "custom_selectable") {
    const baseDishes = sanitizeFixedDishList(draft.fixedDishes);
    const hasPerDayDishes =
      draft.fixedDishesByDay &&
      Object.values(draft.fixedDishesByDay).some(
        (list) => sanitizeFixedDishList(list).length > 0,
      );
    if (baseDishes.length === 0 && !hasPerDayDishes) {
      return {
        ok: false,
        error:
          menuMode === "fixed"
            ? "Для фіксованого раціону додайте хоча б одну страву."
            : "Для власного меню з вибором додайте хоча б одну страву.",
      };
    }
  }
  if (menuMode === "selectable" || menuMode === "custom_selectable") {
    const limit = Math.round(Number(draft.dishesLimit));
    if (!Number.isFinite(limit) || limit < 1 || limit > 10) {
      return { ok: false, error: "Кількість страв на вибір має бути від 1 до 10." };
    }
  }

  return { ok: true };
}
