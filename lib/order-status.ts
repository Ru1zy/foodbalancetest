export const ORDER_STATUS_OPTIONS = [
  { label: "Нове", value: "new" },
  { label: "📊 В обліку", value: "Передано в учёт" },
  { label: "Оплачено", value: "paid" },
  { label: "Готується", value: "cooking" },
  { label: "Доставлено", value: "delivered" },
  { label: "Архів", value: "archived" },
  { label: "Скасовано", value: "cancelled" },
] as const;

export type OrderStatus = (typeof ORDER_STATUS_OPTIONS)[number]["value"];

export function isOrderStatus(status: string): status is OrderStatus {
  return ORDER_STATUS_OPTIONS.some((option) => option.value === status);
}

export function getOrderStatusLabel(status: string) {
  if (status === "archived") return "📦 Архів";
  if (status === "cancelled" || status === "Скасовано") return "❌ Скасовано";
  if (status === "Передано в учёт") return "📊 В обліку";
  if (status === "Оплачено") return "✓ Оплачено";
  if (status === "Доставлено") return "✓ Доставлено";
  return ORDER_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}

export function getOrderStatusClasses(status: string) {
  switch (status) {
    case "paid":
    case "Оплачено":
      return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300";
    case "cooking":
      return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
    case "delivered":
    case "Доставлено":
      return "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300";
    case "archived":
      return "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400";
    case "cancelled":
    case "Скасовано":
      return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300";
    case "new":
    default:
      return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";
  }
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "💵 Готівка",
  bank_transfer: "🏦 Переказ (IBAN)",
  plata: "💳 Plata Mono",
  monobank: "💳 Plata Mono",
  balance: "🎫 Абонемент",
  promo: "🎁 Промокод",
  card: "💳 Картка",
  fiat: "💳 Оплата онлайн",
};

/**
 * Formats the payment-method badge shown on admin order cards and rows.
 */
export function getOrderPaymentBadgeLabel(order: {
  paymentMethod: string;
  balanceDaysUsed?: number | null;
  price?: number | null;
}): string {
  const method = (order.paymentMethod || "").trim().toLowerCase();
  const baseLabel = PAYMENT_METHOD_LABELS[method] || order.paymentMethod?.trim() || "—";
  const usedBalance = (order.balanceDaysUsed ?? 0) > 0;
  const fiatAmount = order.price ?? 0;

  if (usedBalance && (method === "balance" || fiatAmount <= 0)) {
    return "🎫 Абонемент";
  }

  if (usedBalance && fiatAmount > 0 && baseLabel !== "🎫 Абонемент") {
    return `🎫 Абонемент + ${baseLabel}`;
  }

  return baseLabel;
}

export type OrderCancellationActor = "client" | "admin" | "admin_silent" | "unknown";

export type OrderCancellationSummary = {
  isCancelled: boolean;
  isPartial: boolean;
  actor: OrderCancellationActor;
  label: string;
};

/**
 * Resolves whether an order (or part of its delivery days) was cancelled and by whom,
 * so the /admin/orders «Всі замовлення» tab shows a clear badge right next to the package.
 */
export function getOrderCancellationSummary(order: {
  status: string;
  days?: Array<{ status: string; cancelReason?: string | null }>;
}): OrderCancellationSummary | null {
  const days = order.days ?? [];
  const cancelledDays = days.filter((d) => d.status === "cancelled");
  const totalDays = days.length;
  const cancelledCount = cancelledDays.length;

  const isOrderCancelled =
    order.status === "cancelled" ||
    order.status === "Скасовано" ||
    (totalDays > 0 && cancelledCount === totalDays);
  const isPartial = !isOrderCancelled && cancelledCount > 0;

  if (!isOrderCancelled && !isPartial) {
    return null;
  }

  const reasons = cancelledDays
    .map((d) => (d.cancelReason || "").trim())
    .filter(Boolean);

  let actor: OrderCancellationActor = "unknown";
  if (reasons.some((r) => /(?:user|клієнт)/i.test(r) && !/admin|адмін/i.test(r))) {
    actor = "client";
  } else if (reasons.some((r) => /silent/i.test(r))) {
    actor = "admin_silent";
  } else if (reasons.some((r) => /(?:admin|адмін|rejected|відхил)/i.test(r))) {
    actor = "admin";
  }

  let label: string;
  if (isPartial) {
    switch (actor) {
      case "client":
        label = `⚠️ Скасовано ${cancelledCount}/${totalDays} дн. (клієнтом)`;
        break;
      case "admin_silent":
        label = `⚠️ Скасовано ${cancelledCount}/${totalDays} дн. (адміном тихо)`;
        break;
      case "admin":
        label = `⚠️ Скасовано ${cancelledCount}/${totalDays} дн. (адміном)`;
        break;
      default:
        label = `⚠️ Скасовано ${cancelledCount}/${totalDays} дн.`;
        break;
    }
  } else {
    switch (actor) {
      case "client":
        label = "👤 Скасовано клієнтом";
        break;
      case "admin_silent":
        label = "🔕 Скасовано адміном (тихо)";
        break;
      case "admin":
        label = "🛡️ Скасовано адміном";
        break;
      default:
        label = "🛑 Скасовано";
        break;
    }
  }

  return {
    isCancelled: isOrderCancelled,
    isPartial,
    actor,
    label,
  };
}


