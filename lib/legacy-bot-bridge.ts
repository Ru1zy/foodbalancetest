import type { Dishes, DishOption, MenuItem } from "./menu-types.ts";
import { hasAnyDishesInMenu } from "./closed-days.ts";

export const LEGACY_BOT_ORDER_TAG = "[Старий бот]";
export const LEGACY_DAY_ID_PREFIX = "legacy:";
export const LEGACY_RECIPIENT_PREFIX = "legacy:";
export const LEGACY_PHOTO_CACHE_SETTING_KEY = "legacy_bot_photo_file_ids";
export const LEGACY_WEEK_STATUS_RANGE = "Menu!N1:N2";

export type BroadcastBotChannel = "smart" | "new_only" | "legacy_only" | "both";

export function encodeLegacyRecipientChatId(chatId: string): string {
  const clean = chatId.trim();
  if (!clean) return "";
  return clean.startsWith(LEGACY_RECIPIENT_PREFIX)
    ? clean
    : `${LEGACY_RECIPIENT_PREFIX}${clean}`;
}

export function parseBroadcastRecipientTarget(storedChatId: string): {
  bot: "legacy" | "new";
  chatId: string;
} {
  const trimmed = (storedChatId || "").trim();
  if (trimmed.startsWith(LEGACY_RECIPIENT_PREFIX)) {
    return {
      bot: "legacy",
      chatId: trimmed.slice(LEGACY_RECIPIENT_PREFIX.length).trim(),
    };
  }
  return { bot: "new", chatId: trimmed };
}

/**
 * Formats FoodBalance's `orderingMode` into a compact value written to `Menu!N2`
 * in the legacy GAS spreadsheet so opening/closing a week in the admin panel
 * immediately controls the legacy Telegram bot as well.
 */
export function formatLegacyWeekStateCell(
  orderingMode: string | null | undefined,
  fallbackMondayYmd?: string,
): string {
  const mode = (orderingMode || "").trim();
  if (mode === "FORCE_CLOSED") return "CLOSED";
  if (/^OPEN:\d{4}-\d{2}-\d{2}$/.test(mode)) return mode;
  if (mode === "FORCE_OPEN" && fallbackMondayYmd && /^\d{4}-\d{2}-\d{2}$/.test(fallbackMondayYmd)) {
    return `OPEN:${fallbackMondayYmd}`;
  }
  return "AUTO";
}

export const LEGACY_DAY_NAMES: Record<number, string> = {
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П'ятниця",
  6: "Субота",
  7: "Неділя",
};

export type LegacyOrderDayDishInput = {
  category: string;
  dish: string;
  count?: number;
};

export type LegacyOrderDayInput = {
  date: string; // YYYY-MM-DD
  dishes: LegacyOrderDayDishInput[];
};

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLegacyBotOrder(
  notes?: string | null,
  items?: unknown,
): boolean {
  if (typeof notes === "string" && notes.includes(LEGACY_BOT_ORDER_TAG)) {
    return true;
  }
  if (items && typeof items === "object" && "source" in items) {
    return (items as { source?: unknown }).source === "legacy_bot";
  }
  return false;
}

export function buildLegacyDayId(ymd: string): string {
  return `${LEGACY_DAY_ID_PREFIX}${ymd.trim()}`;
}

export function parseLegacyDayId(dayId: string | null | undefined): string | null {
  if (!dayId || !dayId.startsWith(LEGACY_DAY_ID_PREFIX)) return null;
  const candidate = dayId.slice(LEGACY_DAY_ID_PREFIX.length).trim();
  return YMD_RE.test(candidate) ? candidate : null;
}

/**
 * Formats a dish into the legacy Google Apps Script `Menu` sheet cell format:
 * `Повна назва || коротка`. When full and short match (or short is empty), emits `Повна назва`.
 */
export function formatLegacyDishCell(dish?: DishOption | null): string {
  if (!dish) return "";
  const full = (dish.full || "").replace(/\s+/g, " ").trim();
  const short = (dish.short || "").replace(/\s+/g, " ").trim();
  if (!full && !short) return "";
  if (!full) return short;
  if (!short || short === full) {
    return full;
  }
  return `${full} || ${short}`;
}

export type BuildLegacyMenuRowsOptions = {
  photoFileIdByUrl?: Record<string, string>;
  existingTemplatePhotoIds?: Record<number, string>;
  existingSushkaPhotoIds?: Record<number, string>;
  closedWeekdays?: ReadonlySet<number>;
};

export type LegacyMenuSheetRows = {
  /** 7 rows for Menu!A2:J8 (Mon..Sun, 10 columns) */
  templateRows: string[][];
  /** 7 rows for Menu!A13:F19 (Mon..Sun Sushka, 6 columns) */
  sushkaRows: string[][];
};

/**
 * Converts FoodBalance Postgres `Menu` rows into the exact 2D matrices expected
 * by the legacy Google Apps Script bot (`Menu!A2:J8` for Template and `Menu!A13:F19` for Sushka).
 */
export function buildLegacyMenuSheetRows(
  menuItems: readonly MenuItem[],
  options: BuildLegacyMenuRowsOptions = {},
): LegacyMenuSheetRows {
  const {
    photoFileIdByUrl = {},
    existingTemplatePhotoIds = {},
    existingSushkaPhotoIds = {},
    closedWeekdays,
  } = options;

  const templateByDow = new Map<number, MenuItem>();
  const sushkaByDow = new Map<number, MenuItem>();

  for (const item of menuItems) {
    const dow = item.dayOfWeek === 0 ? 7 : item.dayOfWeek;
    if (dow < 1 || dow > 7) continue;
    if (item.packageType === "Template" && !templateByDow.has(dow)) {
      templateByDow.set(dow, item);
    } else if (item.packageType === "Sushka" && !sushkaByDow.has(dow)) {
      sushkaByDow.set(dow, item);
    }
  }

  const templateRows: string[][] = [];
  const sushkaRows: string[][] = [];

  for (let dow = 1; dow <= 7; dow++) {
    const dayName = LEGACY_DAY_NAMES[dow];
    const isClosed = closedWeekdays?.has(dow) ?? false;

    // Template row: [Day, PhotoId, B1, B2, L1, L2, D1, D2, S1, S2]
    const tpl = templateByDow.get(dow);
    if (isClosed || !tpl || !hasAnyDishesInMenu(tpl.dishes)) {
      templateRows.push([dayName, "", "", "", "", "", "", "", "", ""]);
    } else {
      const photoId =
        (tpl.photoUrl ? photoFileIdByUrl[tpl.photoUrl] : "") ||
        existingTemplatePhotoIds[dow] ||
        "";
      const d = tpl.dishes;
      templateRows.push([
        dayName,
        photoId,
        formatLegacyDishCell(d.breakfast?.[0]),
        formatLegacyDishCell(d.breakfast?.[1]),
        formatLegacyDishCell(d.lunch?.[0]),
        formatLegacyDishCell(d.lunch?.[1]),
        formatLegacyDishCell(d.dinner?.[0]),
        formatLegacyDishCell(d.dinner?.[1]),
        formatLegacyDishCell(d.snack?.[0]),
        formatLegacyDishCell(d.snack?.[1]),
      ]);
    }

    // Sushka row: [`${Day} Сушка`, PhotoId, Breakfast, Lunch, Dinner, Snack]
    const sushka = sushkaByDow.get(dow);
    const sushkaLabel = `${dayName} Сушка`;
    if (isClosed || !sushka || !hasAnyDishesInMenu(sushka.dishes)) {
      sushkaRows.push([sushkaLabel, "", "", "", "", ""]);
    } else {
      const photoId =
        (sushka.photoUrl ? photoFileIdByUrl[sushka.photoUrl] : "") ||
        existingSushkaPhotoIds[dow] ||
        "";
      const d = sushka.dishes;
      sushkaRows.push([
        sushkaLabel,
        photoId,
        formatLegacyDishCell(d.breakfast?.[0]),
        formatLegacyDishCell(d.lunch?.[0]),
        formatLegacyDishCell(d.dinner?.[0]),
        formatLegacyDishCell(d.snack?.[0]),
      ]);
    }
  }

  return { templateRows, sushkaRows };
}

/**
 * Maps legacy GAS bot package labels to canonical FoodBalance site package names.
 */
export function normalizeLegacyPackageType(rawPkg: string): string {
  const trimmed = (rawPkg || "").trim();
  const lower = trimmed.toLowerCase();

  if (!trimmed) return "Balance";
  if (lower === "sport active+" || lower.startsWith("sport")) return "Sport";
  if (lower.includes("індив") || lower.includes("индив") || lower === "indiv") {
    return "Indiv";
  }
  if (lower.includes("сушка") || lower.includes("sushka")) {
    if (lower.includes("xs")) return "Sushka XS";
    if (lower.endsWith(" m") || lower.includes("сушка m") || lower.includes("sushka m")) {
      return "Sushka M";
    }
    return "Sushka S";
  }
  if (lower.includes("slim") || lower.includes("слім") || lower.includes("слим")) {
    return "Slim";
  }
  if (lower.includes("balance") || lower.includes("баланс")) return "Balance";
  if (lower.includes("active") || lower.includes("актив")) return "Active";
  if (lower.includes("2 страви") || lower === "2") return "2 страви";

  return trimmed;
}

export function parseLegacyCutlery(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, Math.min(20, Math.floor(raw)));
  }
  const str = String(raw ?? "").trim().toLowerCase();
  if (!str || str === "—" || str === "-" || str.includes("без")) {
    return 0;
  }
  const match = str.match(/\d+/);
  if (!match) return 0;
  return Math.max(0, Math.min(20, parseInt(match[0], 10) || 0));
}

export function buildLegacyOrderNotes(rawNotes?: string | null): string {
  const clean = (rawNotes ?? "").trim();
  const normalized = !clean || clean === "—" || clean === "-" ? "" : clean;
  if (normalized.includes(LEGACY_BOT_ORDER_TAG)) {
    return normalized;
  }
  return normalized
    ? `${LEGACY_BOT_ORDER_TAG} ${normalized}`
    : LEGACY_BOT_ORDER_TAG;
}

type CanonicalDishCategory = "breakfast" | "lunch" | "dinner" | "snack" | "extra";
const STANDARD_DISH_CATEGORIES = ["breakfast", "lunch", "dinner", "snack"] as const;
type StandardDishCategory = (typeof STANDARD_DISH_CATEGORIES)[number];

function normalizeLegacyCategory(rawCat: string): CanonicalDishCategory {
  const lower = (rawCat || "").trim().toLowerCase();
  if (lower === "breakfast" || lower.includes("снідан")) return "breakfast";
  if (lower === "lunch" || lower.includes("обід")) return "lunch";
  if (lower === "dinner" || lower.includes("вечер")) return "dinner";
  if (lower.startsWith("snack") || lower.includes("перекус")) return "snack";
  return "extra";
}

function stripPortionSuffix(dishName: string): string {
  return dishName.replace(/\s*\(\s*1[.,]5\s*\)\s*$/i, "").trim();
}

function normalizeDishLookupKey(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function resolveDishFromDayMenu(
  dishName: string,
  preferredCategory: CanonicalDishCategory,
  menuDishes?: Dishes | null,
): { option: DishOption; category: StandardDishCategory } | null {
  if (!menuDishes) return null;
  const target = normalizeDishLookupKey(dishName);
  if (!target) return null;

  const categoriesToCheck: StandardDishCategory[] =
    preferredCategory !== "extra"
      ? [
          preferredCategory,
          ...STANDARD_DISH_CATEGORIES.filter((c) => c !== preferredCategory),
        ]
      : [...STANDARD_DISH_CATEGORIES];

  for (const cat of categoriesToCheck) {
    const list = Array.isArray(menuDishes[cat]) ? menuDishes[cat] : [];
    for (const opt of list) {
      if (!opt) continue;
      const shortKey = normalizeDishLookupKey(opt.short || "");
      const fullKey = normalizeDishLookupKey(opt.full || "");
      if ((shortKey && shortKey === target) || (fullKey && fullKey === target)) {
        const full = (opt.full || opt.short || dishName).trim();
        const short = (opt.short || opt.full || dishName).trim();
        return { option: { full, short }, category: cat };
      }
    }
  }

  return null;
}

/**
 * Converts dishes from a legacy bot order day into a standard `Dishes` snapshot
 * + `items` array (`category:index`) compatible with `OrderDay.menuSnapshot`,
 * Google Sheets monthly export, Telegram notifications, Admin Orders, and Profile.
 *
 * When `menuDishes` (from Postgres `Menu` for that weekday) is supplied, short
 * kitchen names sent by the legacy bot are enriched with their full customer-facing
 * names (`{ full, short }`) so `/admin/orders` and profile show full names while
 * Google Sheets / kitchen exports keep compact short names.
 */
export function buildLegacyOrderDaySnapshot(
  rawDishes: readonly LegacyOrderDayDishInput[],
  menuDishes?: Dishes | null,
): {
  dishes: Dishes;
  items: Array<{ dishId: string; quantity: number }>;
  selectedCount: number;
} {
  const grouped: Record<CanonicalDishCategory, DishOption[]> = {
    breakfast: [],
    lunch: [],
    dinner: [],
    snack: [],
    extra: [],
  };
  const items: Array<{ dishId: string; quantity: number }> = [];
  let selectedCount = 0;

  for (const entry of rawDishes) {
    const rawName = String(entry.dish || "").trim();
    if (!rawName) continue;
    const qty = Math.max(1, Math.min(10, Math.floor(Number(entry.count) || 1)));
    const rawCat = (entry.category || "").trim();

    // Legacy Sushka stores all day dishes concatenated as "Каша+Суп+Салат" in one item
    if (rawCat.toLowerCase() === "сушка" && rawName.includes("+")) {
      const parts = rawName
        .split("+")
        .map((p) => stripPortionSuffix(p))
        .filter(Boolean);
      const sushkaCats: CanonicalDishCategory[] = ["breakfast", "lunch", "dinner", "snack"];
      parts.forEach((part, idx) => {
        const cat = sushkaCats[idx] ?? "extra";
        const matched = resolveDishFromDayMenu(part, cat, menuDishes);
        const option: DishOption = matched
          ? matched.option
          : { full: part, short: part };
        const slotIndex = grouped[cat].length;
        grouped[cat].push(option);
        items.push({ dishId: `${cat}:${slotIndex}`, quantity: 1 });
        selectedCount += 1;
      });
      continue;
    }

    const cat = normalizeLegacyCategory(rawCat);
    const cleanName = stripPortionSuffix(rawName);
    if (!cleanName) continue;
    const matched = resolveDishFromDayMenu(cleanName, cat, menuDishes);
    // For legacy `extra` (e.g. Sport 5th dish), placing a matched dish into its real
    // source category also preserves automatic 1.5x portion rules for lunch/dinner.
    const targetCat: CanonicalDishCategory =
      cat === "extra" && matched ? matched.category : cat;
    const option: DishOption = matched
      ? matched.option
      : { full: cleanName, short: cleanName };
    const slotIndex = grouped[targetCat].length;
    grouped[targetCat].push(option);
    items.push({ dishId: `${targetCat}:${slotIndex}`, quantity: qty });
    selectedCount += qty;
  }

  const dishes: Dishes = {
    breakfast: grouped.breakfast,
    lunch: grouped.lunch,
    dinner: grouped.dinner,
    snack: grouped.snack,
    ...(grouped.extra.length > 0 ? { extra: grouped.extra } : {}),
  };

  return { dishes, items, selectedCount };
}
