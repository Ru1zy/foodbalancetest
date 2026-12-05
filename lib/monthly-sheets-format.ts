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
  if (order.balanceDaysUsed > 0) return "Абонемент";
  if (order.price != null && order.price > 0) return String(order.price);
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
