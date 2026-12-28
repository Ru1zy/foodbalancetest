import {
  CUSTOM_DISH_CATEGORIES,
  formatYmdShortUa,
  getIsoWeekdayFromYmd,
  isIsoYmd,
  type CustomTariff,
  type CustomTariffAvailabilityMode,
  type CustomTariffDishCategory,
  type CustomTariffDishListStyle,
  type CustomTariffFixedDish,
  type CustomTariffMenuMode,
  type CustomTariffSelectionStyle,
} from "./custom-tariffs.ts";

export type CustomTariffPreviewDraft = {
  editingId: string | null;
  title: string;
  name: string;
  badge: string;
  subtitle: string;
  kcal: string;
  basePrice: number;
  priceText: string;
  previewImageUrl: string | null;
  imageUrl: string | null;
  isActive: boolean;
  placement: "top" | "bottom";
  sortOrder: number;
  useFolderGroup: boolean;
  groupTitle: string;
  groupBadge: string;
  groupSubtitle: string;
  groupImageUrl: string | null;
  availabilityMode: CustomTariffAvailabilityMode;
  allowedWeekdays: number[];
  specificDates: string[];
  dateFrom: string;
  dateTo: string;
  menuMode: CustomTariffMenuMode;
  fixedDishes: CustomTariffFixedDish[];
  fixedDishesByDay: Record<string, CustomTariffFixedDish[]>;
  dayPhotoUrls: Record<string, string>;
  dishesLimit: number;
  selectionStyle: CustomTariffSelectionStyle;
  dishListStyle: CustomTariffDishListStyle;
  allowMultiDayDiscount: boolean;
  allowTrialDiscount: boolean;
  allowPromoCode: boolean;
};

export type PreviewDaySlot = {
  key: string;
  label: string;
  shortLabel: string;
  hasCustomDishes: boolean;
  hasCustomPhoto: boolean;
};

export type PreviewDishGroup = {
  category: CustomTariffDishCategory;
  dishes: CustomTariffFixedDish[];
};

export type PreviewScheduleSummary = {
  scheduleSummary: string;
  priceUnitLabel: "/ набір" | "/ день";
  totalDatesCount: number;
};

export type PreviewFolderSummary = {
  title: string;
  badge: string;
  subtitle: string;
  imageUrl: string | null;
  variantTitles: string[];
  variantCount: number;
  priceLabel: string;
};

const WEEKDAY_FULL_UA: Record<number, string> = {
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П’ятниця",
  6: "Субота",
  7: "Неділя",
};

const WEEKDAY_SHORT_UA: Record<number, string> = {
  1: "Пн",
  2: "Вт",
  3: "Ср",
  4: "Чт",
  5: "Пт",
  6: "Сб",
  7: "Нд",
};

const MAX_RANGE_PREVIEW_SLOTS = 14;

function hasFilledDishes(list?: CustomTariffFixedDish[] | null): boolean {
  return Boolean(list && list.some((d) => d.full.trim().length > 0));
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function formatPreviewPriceText(draft: Pick<CustomTariffPreviewDraft, "priceText" | "basePrice">): string {
  const trimmed = draft.priceText.trim();
  if (trimmed) return trimmed;
  if (Number.isFinite(draft.basePrice) && draft.basePrice > 0) {
    return `${draft.basePrice.toLocaleString("uk-UA").replace(/[,.\u00A0\u202F]/g, " ")} ₴`;
  }
  return "0 ₴";
}

export function buildPreviewDaySlots(draft: CustomTariffPreviewDraft): PreviewDaySlot[] {
  if (draft.availabilityMode === "specific_dates") {
    const valid = [...new Set(draft.specificDates.filter((d) => isIsoYmd(d)))].sort();
    return valid.map((ymd) => {
      const dow = getIsoWeekdayFromYmd(ymd);
      const short = formatYmdShortUa(ymd);
      return {
        key: ymd,
        label: dow ? `${WEEKDAY_FULL_UA[dow]} (${short})` : short,
        shortLabel: short,
        hasCustomDishes: hasFilledDishes(draft.fixedDishesByDay[ymd]),
        hasCustomPhoto: Boolean(draft.dayPhotoUrls[ymd]?.trim()),
      };
    });
  }

  if (draft.availabilityMode === "date_range") {
    if (!isIsoYmd(draft.dateFrom) || !isIsoYmd(draft.dateTo) || draft.dateFrom > draft.dateTo) {
      return [];
    }
    const slots: PreviewDaySlot[] = [];
    let current = draft.dateFrom;
    while (current <= draft.dateTo && slots.length < MAX_RANGE_PREVIEW_SLOTS) {
      const dow = getIsoWeekdayFromYmd(current);
      const short = formatYmdShortUa(current);
      slots.push({
        key: current,
        label: dow ? `${WEEKDAY_FULL_UA[dow]} (${short})` : short,
        shortLabel: short,
        hasCustomDishes: hasFilledDishes(draft.fixedDishesByDay[current]),
        hasCustomPhoto: Boolean(draft.dayPhotoUrls[current]?.trim()),
      });
      current = addDaysYmd(current, 1);
    }
    return slots;
  }

  const validDays = [...new Set(draft.allowedWeekdays.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort(
    (a, b) => a - b,
  );
  return validDays.map((dow) => {
    const key = String(dow);
    return {
      key,
      label: WEEKDAY_FULL_UA[dow],
      shortLabel: WEEKDAY_SHORT_UA[dow],
      hasCustomDishes: hasFilledDishes(draft.fixedDishesByDay[key]),
      hasCustomPhoto: Boolean(draft.dayPhotoUrls[key]?.trim()),
    };
  });
}

export function resolvePreviewDishesForDay(
  draft: Pick<CustomTariffPreviewDraft, "fixedDishes" | "fixedDishesByDay">,
  dayKey: string | null,
): {
  dishes: CustomTariffFixedDish[];
  grouped: PreviewDishGroup[];
  isOverride: boolean;
} {
  const overrideList =
    dayKey && Array.isArray(draft.fixedDishesByDay[dayKey])
      ? draft.fixedDishesByDay[dayKey].filter((d) => d.full.trim().length > 0)
      : [];
  const isOverride = overrideList.length > 0;
  const dishes = isOverride
    ? overrideList
    : draft.fixedDishes.filter((d) => d.full.trim().length > 0);

  const grouped: PreviewDishGroup[] = CUSTOM_DISH_CATEGORIES.map((category) => ({
    category,
    dishes: dishes.filter((d) => d.category === category),
  })).filter((g) => g.dishes.length > 0);

  return { dishes, grouped, isOverride };
}

export function buildPreviewScheduleSummary(draft: CustomTariffPreviewDraft): PreviewScheduleSummary {
  if (draft.availabilityMode === "specific_dates") {
    const valid = [...new Set(draft.specificDates.filter((d) => isIsoYmd(d)))].sort();
    if (valid.length === 0) {
      return {
        scheduleSummary: "Дати доставки ще не вказані",
        priceUnitLabel: "/ день",
        totalDatesCount: 0,
      };
    }
    const labels = valid.slice(0, 3).map(formatYmdShortUa);
    const tail = valid.length > 3 ? ` +${valid.length - 3}` : "";
    return {
      scheduleSummary: `Доставка: ${labels.join(", ")}${tail}`,
      priceUnitLabel: valid.length === 1 ? "/ набір" : "/ день",
      totalDatesCount: valid.length,
    };
  }

  if (draft.availabilityMode === "date_range") {
    if (isIsoYmd(draft.dateFrom) && isIsoYmd(draft.dateTo) && draft.dateFrom <= draft.dateTo) {
      let count = 0;
      let cur = draft.dateFrom;
      while (cur <= draft.dateTo && count < 400) {
        count += 1;
        cur = addDaysYmd(cur, 1);
      }
      return {
        scheduleSummary: `Доступно: ${formatYmdShortUa(draft.dateFrom)} – ${formatYmdShortUa(draft.dateTo)}`,
        priceUnitLabel: "/ день",
        totalDatesCount: count,
      };
    }
    return {
      scheduleSummary: "Вкажіть коректний період дат",
      priceUnitLabel: "/ день",
      totalDatesCount: 0,
    };
  }

  const validDays = [...new Set(draft.allowedWeekdays.filter((d) => d >= 1 && d <= 7))];
  return {
    scheduleSummary:
      validDays.length === 0
        ? "Не обрано жодного дня тижня"
        : validDays.length === 1
          ? "Доступно 1 день на тижні"
          : `Доступно ${validDays.length} дн. на тижні`,
    priceUnitLabel: "/ день",
    totalDatesCount: validDays.length,
  };
}

export function buildPreviewFolderSummary(
  draft: CustomTariffPreviewDraft,
  existingTariffs: readonly CustomTariff[],
): PreviewFolderSummary | null {
  const groupTitle = draft.groupTitle.trim();
  if (!draft.useFolderGroup || !groupTitle) {
    return null;
  }

  const normGroup = groupTitle.toLowerCase();
  const siblings = existingTariffs.filter(
    (t) =>
      t.id !== draft.editingId &&
      t.isActive &&
      (t.groupTitle || "").trim().toLowerCase() === normGroup,
  );

  const currentTitle = draft.title.trim() || "Новий варіант";
  const allTitles = [...siblings.map((s) => s.title), currentTitle];
  const allPrices = [...siblings.map((s) => s.basePrice), draft.basePrice].filter(
    (p) => Number.isFinite(p) && p > 0,
  );
  const minPrice = allPrices.length > 0 ? Math.min(...allPrices) : 0;
  const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) : 0;
  const formattedMin = minPrice.toLocaleString("uk-UA").replace(/[,.\u00A0\u202F]/g, " ");
  const priceLabel =
    minPrice === 0
      ? "0 ₴"
      : minPrice === maxPrice
        ? `${formattedMin} ₴`
        : `від ${formattedMin} ₴`;

  const imageUrl =
    draft.groupImageUrl ||
    draft.previewImageUrl ||
    draft.imageUrl ||
    siblings.find((s) => s.groupImageUrl)?.groupImageUrl ||
    siblings.find((s) => s.previewImageUrl)?.previewImageUrl ||
    siblings.find((s) => s.imageUrl)?.imageUrl ||
    null;

  return {
    title: groupTitle,
    badge: draft.groupBadge.trim() || "🎁 Спецлінійка",
    subtitle:
      draft.groupSubtitle.trim() ||
      siblings.find((s) => s.groupSubtitle)?.groupSubtitle ||
      "",
    imageUrl,
    variantTitles: allTitles,
    variantCount: allTitles.length,
    priceLabel,
  };
}

export function collectPreviewWarnings(draft: CustomTariffPreviewDraft): string[] {
  const warnings: string[] = [];

  if (!draft.title.trim()) {
    warnings.push("Не вказано назву картки.");
  }
  if (!Number.isFinite(draft.basePrice) || draft.basePrice <= 0) {
    warnings.push("Базова ціна має бути більшою за 0 ₴.");
  }
  if (draft.useFolderGroup && !draft.groupTitle.trim()) {
    warnings.push("Увімкнено папку (як Сушка), але не вказано назву папки.");
  }

  if (draft.availabilityMode === "specific_dates") {
    if (draft.specificDates.filter((d) => isIsoYmd(d)).length === 0) {
      warnings.push("Не додано жодної конкретної дати доставки.");
    }
  } else if (draft.availabilityMode === "date_range") {
    if (!isIsoYmd(draft.dateFrom) || !isIsoYmd(draft.dateTo)) {
      warnings.push("Вкажіть обидві дати діапазону («З» і «По»).");
    } else if (draft.dateFrom > draft.dateTo) {
      warnings.push("Дата початку пізніша за дату завершення.");
    }
  } else if (draft.allowedWeekdays.filter((d) => d >= 1 && d <= 7).length === 0) {
    warnings.push("Не обрано жодного дня тижня.");
  }

  const filledBaseDishes = draft.fixedDishes.filter((d) => d.full.trim().length > 0);
  const hasAnyOverrideDishes = Object.values(draft.fixedDishesByDay).some((list) =>
    hasFilledDishes(list),
  );

  if (draft.menuMode === "fixed" && filledBaseDishes.length === 0 && !hasAnyOverrideDishes) {
    warnings.push("Для фікс-меню не заповнено жодної страви.");
  }
  if (draft.menuMode === "custom_selectable") {
    if (filledBaseDishes.length === 0 && !hasAnyOverrideDishes) {
      warnings.push("Для власного меню з вибором не заповнено жодної страви.");
    } else if (
      draft.selectionStyle === "standard" &&
      filledBaseDishes.length > 0 &&
      filledBaseDishes.length < draft.dishesLimit
    ) {
      warnings.push(
        `Заповнено ${filledBaseDishes.length} страв — менше за ліміт вибору (${draft.dishesLimit}).`,
      );
    }
  }

  if (!draft.previewImageUrl && !draft.imageUrl) {
    warnings.push("Фото не завантажено — на картці покажеться стандартна заглушка 🎁.");
  }

  return warnings;
}
