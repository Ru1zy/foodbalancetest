export type MonthlySheetOrderPaymentInput = {
  balanceDaysUsed: number;
  price: number | null;
  isPaid: boolean;
  paymentMethod: string;
  packageType: string;
};

export type MonthlyPaymentOutcome = "pending" | "paid" | "failed";

/**
 * Price cell (column K):
 *   - "Абонемент"     when the order drew from a subscription balance
 *   - "Індивідуально" when the package / day is a custom (individual) selection
 *   - otherwise the actual numeric total price
 */
export function formatMonthlyPriceCell(
  order: Pick<MonthlySheetOrderPaymentInput, "balanceDaysUsed" | "price" | "packageType">,
  isCustom: boolean,
  isIndivPackageFn: (packageType: string) => boolean,
): string {
  if (order.price != null && order.price > 0) return String(order.price);
  if (order.balanceDaysUsed > 0) return "Абонемент";
  if (isCustom || isIndivPackageFn(order.packageType)) return "Індивідуально";
  return order.price != null ? String(order.price) : "";
}

function formatPaymentMethodLabel(paymentMethod: string): string {
  const normalized = (paymentMethod || "").trim().toLowerCase();
  if (normalized === "plata" || normalized === "monobank") return "💳 Моно";
  if (normalized === "cash") return "💵 Готівка";
  if (normalized === "bank_transfer") return "🏦 IBAN";
  return paymentMethod.trim();
}

/**
 * Payment method & status cell (column M):
 * Avoids repeating "Абонемент" when column K already indicates a subscription.
 */
export function formatMonthlyPaymentCell(
  order: Pick<MonthlySheetOrderPaymentInput, "balanceDaysUsed" | "price" | "isPaid" | "paymentMethod">,
  outcome?: MonthlyPaymentOutcome,
): string {
  const fiatAmount = order.price ?? 0;
  const method = (order.paymentMethod || "").trim().toLowerCase();

  // Pure subscription orders already display "Абонемент" in column K.
  if (method === "balance" || (order.balanceDaysUsed > 0 && fiatAmount <= 0)) {
    return "✅ Оплачено";
  }

  if (fiatAmount <= 0 && order.isPaid) {
    return "✅ Оплачено";
  }

  const resolvedOutcome: MonthlyPaymentOutcome = order.isPaid
    ? "paid"
    : outcome === "failed"
      ? "failed"
      : "pending";

  const statusText =
    resolvedOutcome === "paid"
      ? "✅ Оплачено"
      : resolvedOutcome === "failed"
        ? "❌ Не оплачено"
        : "⏳ Очікує";

  const methodLabel = formatPaymentMethodLabel(order.paymentMethod);
  return methodLabel ? `${methodLabel} — ${statusText}` : statusText;
}

export type DishSummaryRow = {
  dish: string;
  count: number;
};

/**
 * Format repeated dish names without spaces around "+" and without "(xN)" suffixes:
 * e.g. [("тортик", 1), ("суп", 2), ("кіш", 1)] -> "тортик+суп+суп+кіш".
 */
export function joinDishesCompact(
  items: Array<{ name: string; quantity?: number }>,
): string {
  const expanded: string[] = [];
  for (const item of items) {
    const cleanName = String(item.name || "").replace(/\s+/g, " ").trim();
    if (!cleanName) continue;
    const count = Math.max(1, Math.floor(Number(item.quantity) || 1));
    for (let i = 0; i < count; i++) {
      expanded.push(cleanName);
    }
  }
  return expanded.join("+");
}

/**
 * Parse a dishes cell (both compact "тортик+суп+суп+кіш" and legacy "млинці (x2) + суп (x1)")
 * and accumulate counts into `totals`.
 */
export function accumulateDishesFromCell(
  cellValue: string | null | undefined,
  totals: Map<string, number>,
): void {
  if (!cellValue) return;
  const tokens = String(cellValue).split("+");
  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) continue;
    const legacyMatch = token.match(/^(.*?)\s*\([xх](\d+)\)\s*$/i);
    if (legacyMatch) {
      const name = legacyMatch[1].trim();
      const qty = Math.max(1, parseInt(legacyMatch[2], 10) || 1);
      if (name) {
        totals.set(name, (totals.get(name) ?? 0) + qty);
      }
    } else {
      totals.set(token, (totals.get(token) ?? 0) + 1);
    }
  }
}

export function sortDishSummaryRows(totals: Map<string, number>): DishSummaryRow[] {
  return Array.from(totals.entries())
    .map(([dish, count]) => ({ dish, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.dish.localeCompare(b.dish, "uk");
    });
}

/**
 * Unpaid online Monobank ("plata" / "monobank") orders with positive price
 * stay hidden from kitchen/delivery Google Sheets until Monobank webhook or admin
 * confirms payment. Cash, IBAN, and zero-price balance orders enter sheets immediately.
 */
export function isUnpaidPlataOrder(order: {
  paymentMethod?: string | null;
  isPaid?: boolean;
  price?: number | null;
}): boolean {
  const normalized = (order.paymentMethod || "").trim().toLowerCase();
  if (normalized !== "plata" && normalized !== "monobank") {
    return false;
  }
  return !order.isPaid && (order.price ?? 0) > 0;
}

export type MenuDishRaw =
  | string
  | { short?: string; full?: string; name?: string }
  | null
  | undefined;

export type MonthlyOrderDayDishesInput = {
  items?: Array<{ dishId?: string; quantity?: number }>;
  selections?: Record<string, number | undefined>;
};

const TEMPLATE_MEAL_CATEGORIES = ["breakfast", "lunch", "dinner", "snack"] as const;
const COMPACT_CATEGORY_ORDER = ["breakfast", "lunch", "dinner", "snack", "extra", "dish"] as const;

/**
 * Packages with 1.5x increased portions on lunch and dinner ("Active", "Sport", and "Sushka M").
 */
export function isExtendedPortionPlan(packageType?: string | null): boolean {
  const normalized = (packageType || "").trim().toLowerCase();
  return (
    normalized.includes("active") ||
    normalized.includes("sport") ||
    normalized.includes("sushka m") ||
    normalized.includes("сушка m")
  );
}

function parseDishJson(rawMenuDishes: unknown): Record<string, MenuDishRaw[]> | null {
  if (!rawMenuDishes) return null;
  if (typeof rawMenuDishes === "string") {
    try {
      const parsed = JSON.parse(rawMenuDishes);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, MenuDishRaw[]>)
        : null;
    } catch {
      return null;
    }
  }
  return typeof rawMenuDishes === "object"
    ? (rawMenuDishes as Record<string, MenuDishRaw[]>)
    : null;
}

function pickDishLabel(dish: MenuDishRaw, preferFull = false): string {
  if (dish == null) return "";
  if (typeof dish === "string") return dish.replace(/\s+/g, " ").trim();
  const raw = preferFull
    ? dish.full || dish.short || dish.name || ""
    : dish.short || dish.full || dish.name || "";
  return String(raw).replace(/\s+/g, " ").trim();
}

function applyHalfPortionSuffix(cleanName: string, isExtendedLunchOrDinner: boolean): string {
  if (!cleanName || !isExtendedLunchOrDinner) return cleanName;
  // Normalize any existing "(1,5)" or "(1.5)" suffix so we never double-tag.
  const normalized = cleanName.replace(/\s*\(\s*1[.,]5\s*\)$/i, "(1.5)");
  return normalized.endsWith("(1.5)") ? normalized : `${cleanName}(1.5)`;
}

/**
 * Resolve a picked dish and append "(1.5)" when the package has 1.5x lunch/dinner
 * portions (including Sport's 5th "extra" category built from Template meals).
 */
export function resolveMenuDishEntry(
  rawMenuDishes: unknown,
  packageType: string | null | undefined,
  category: string,
  index: number,
  options?: { preferFull?: boolean },
): { name: string; sourceCategory: string } | null {
  const dishesJson = parseDishJson(rawMenuDishes);
  if (!dishesJson || !Number.isInteger(index) || index < 0) return null;

  const preferFull = Boolean(options?.preferFull);
  let dish: MenuDishRaw = undefined;
  let sourceCategory = category;

  if (category === "extra") {
    if (Array.isArray(dishesJson.extra) && dishesJson.extra.length > 0) {
      dish = dishesJson.extra[index];
    } else {
      const extraEntries = TEMPLATE_MEAL_CATEGORIES.flatMap((cat) =>
        (Array.isArray(dishesJson[cat]) ? dishesJson[cat] : []).map((d) => ({
          dish: d,
          sourceCategory: cat,
        })),
      );
      const matched = extraEntries[index];
      if (matched) {
        dish = matched.dish;
        sourceCategory = matched.sourceCategory;
      }
    }
  } else {
    const catDishes = dishesJson[category];
    dish = Array.isArray(catDishes) ? catDishes[index] : undefined;
  }

  const baseName = pickDishLabel(dish, preferFull);
  if (!baseName) return null;

  const isHalfPortion =
    isExtendedPortionPlan(packageType) &&
    (sourceCategory === "lunch" || sourceCategory === "dinner");
  return {
    name: applyHalfPortionSuffix(baseName, isHalfPortion),
    sourceCategory,
  };
}

function parseDishKey(dishId: string): { category: string; index: number } | null {
  const separatorIndex = dishId.lastIndexOf(":");
  if (separatorIndex <= 0 || separatorIndex === dishId.length - 1) return null;
  const category = dishId.slice(0, separatorIndex);
  const index = Number(dishId.slice(separatorIndex + 1));
  if (!Number.isInteger(index) || index < 0) return null;
  return { category, index };
}

export type ResolvedMonthlyOrderDish = {
  name: string;
  category: string;
  sourceCategory: string;
  quantity: number;
};

/**
 * Resolve one order day's picked dishes with optional preference for full
 * customer-facing names (defaulting to short kitchen names for Google Sheets).
 */
export function resolveMonthlyOrderDayDishes(
  day: MonthlyOrderDayDishesInput,
  rawMenuDishes: unknown,
  packageType?: string | null,
  options?: { preferFull?: boolean },
): ResolvedMonthlyOrderDish[] {
  const picked: ResolvedMonthlyOrderDish[] = [];

  if (Array.isArray(day.items) && day.items.length > 0) {
    for (const item of day.items) {
      const parsed = parseDishKey(item.dishId || "");
      if (!parsed) continue;
      const resolved = resolveMenuDishEntry(
        rawMenuDishes,
        packageType,
        parsed.category,
        parsed.index,
        options,
      );
      if (resolved) {
        picked.push({
          name: resolved.name,
          category: parsed.category,
          sourceCategory: resolved.sourceCategory,
          quantity: item.quantity ?? 1,
        });
      }
    }
    return picked;
  }

  if (day.selections) {
    const isSlim = (packageType || "").trim().toLowerCase() === "slim";
    for (const category of COMPACT_CATEGORY_ORDER) {
      if (isSlim && category === "snack") continue;
      const index = day.selections[category];
      if (typeof index !== "number") continue;
      const resolved = resolveMenuDishEntry(
        rawMenuDishes,
        packageType,
        category,
        index,
        options,
      );
      if (resolved) {
        picked.push({
          name: resolved.name,
          category,
          sourceCategory: resolved.sourceCategory,
          quantity: 1,
        });
      }
    }
  }

  return picked;
}

/**
 * Format one order day's dishes for Google Sheets column H, e.g.
 * "омлет+суп(1.5)+паста(1.5)+салат+суп(1.5)" for Sport.
 */
export function formatMonthlyOrderDayDishes(
  day: MonthlyOrderDayDishesInput,
  rawMenuDishes: unknown,
  packageType?: string | null,
): string {
  const picked = resolveMonthlyOrderDayDishes(day, rawMenuDishes, packageType);
  return joinDishesCompact(picked);
}
