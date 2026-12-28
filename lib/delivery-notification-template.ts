/**
 * Helpers for formatting and rendering the admin-editable Telegram delivery
 * time notification message.
 */

import {
  resolveMonthlyOrderDayDishes,
  type MonthlyOrderDayDishesInput,
} from "./monthly-sheets-format.ts";

const MEAL_CATEGORY_LABELS: Record<string, string> = {
  breakfast: "Сніданок",
  lunch: "Обід",
  dinner: "Вечеря",
  snack: "Перекус",
  extra: "Додатково",
  dish: "Страва",
};

const MEAL_CATEGORY_ORDER: Record<string, number> = {
  breakfast: 0,
  lunch: 1,
  dinner: 2,
  snack: 3,
  extra: 4,
  dish: 5,
};

export const DELIVERY_TEMPLATE_SETTING_KEY = "deliveryMessageTemplate";

export const DEFAULT_DELIVERY_MESSAGE_TEMPLATE =
  "🚚 <b>Доставка FoodBalance</b>\nКлієнт: <b>{name}</b>\nЧас доставки: <b>{time}</b> ⏰";

export const DELIVERY_TEMPLATE_VARIABLES = [
  { token: "{name}", label: "Ім'я клієнта" },
  { token: "{time}", label: "Час доставки" },
  { token: "{date}", label: "Дата (ДД.ММ)" },
  { token: "{note}", label: "Нотатка адміна (авто в кінці)" },
  { token: "{orders}", label: "Список раціонів (якщо 2+)" },
] as const;

export function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function normalizeDeliveryMessageTemplate(raw?: string | null): string {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : DEFAULT_DELIVERY_MESSAGE_TEMPLATE;
}

export interface RenderDeliveryMessageParams {
  template?: string | null;
  clientName: string;
  deliveryTime?: string | null;
  deliveryNote?: string | null;
  deliveryDateLabel?: string | null;
  ordersSummary?: string | null;
}

export interface DeliveryOrderNotificationItem {
  packageLabel: string;
  dishesSummary?: string | null;
  deliveryTime?: string | null;
  deliveryNote?: string | null;
  recipientName?: string | null;
}

export interface RenderGroupedDeliveryMessageParams {
  template?: string | null;
  clientName: string;
  deliveryDateLabel?: string | null;
  globalNote?: string | null;
  orders: DeliveryOrderNotificationItem[];
}

/**
 * Combines an optional day-wide global admin note and a per-client personal note.
 * Deduplicates when identical (case-insensitive) and joins with a newline when both differ.
 */
export function combineDeliveryNotes(
  globalNote?: string | null,
  personalNote?: string | null,
): string | null {
  const g = (globalNote || "").trim();
  const p = (personalNote || "").trim();
  if (g && p) {
    return g.toLowerCase() === p.toLowerCase() ? g : `${g}\n${p}`;
  }
  return g || p || null;
}

/**
 * Renders the Telegram delivery notification HTML from a saved template.
 * Supports `{name}`, `{time}`, `{date}`, `{note}`, `{orders}` placeholders
 * while safely escaping dynamic customer inputs for Telegram HTML `parse_mode`.
 */
export function renderDeliveryNotificationMessage(
  params: RenderDeliveryMessageParams,
): string {
  const rawTemplate = normalizeDeliveryMessageTemplate(params.template);
  const safeName = escapeTelegramHtml((params.clientName || "").trim());
  const trimmedTime = (params.deliveryTime || "").trim();
  const safeTime = trimmedTime ? escapeTelegramHtml(trimmedTime) : "";
  const trimmedNote = (params.deliveryNote || "").trim();
  const safeNote = trimmedNote ? escapeTelegramHtml(trimmedNote) : "";
  const trimmedDate = (params.deliveryDateLabel || "").trim();
  const safeDate = trimmedDate ? escapeTelegramHtml(trimmedDate) : "";
  const trimmedOrders = (params.ordersSummary || "").trim();

  const templateUsesNote = rawTemplate.includes("{note}");
  const templateUsesOrders = rawTemplate.includes("{orders}");

  const processedLines: string[] = [];
  for (const line of rawTemplate.split(/\r?\n/)) {
    if (!safeTime && line.includes("{time}")) {
      continue;
    }
    if (!safeNote && line.includes("{note}")) {
      continue;
    }
    if (!safeDate && line.includes("{date}")) {
      continue;
    }
    if (!trimmedOrders && line.includes("{orders}")) {
      continue;
    }

    const renderedLine = line
      .replaceAll("{name}", safeName)
      .replaceAll("{time}", safeTime)
      .replaceAll("{note}", safeNote)
      .replaceAll("{date}", safeDate)
      .replaceAll("{orders}", trimmedOrders);

    processedLines.push(renderedLine);
  }

  let message = processedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

  if (trimmedOrders && !templateUsesOrders) {
    message = message ? `${message}\n\n${trimmedOrders}` : trimmedOrders;
  }

  if (safeNote && !templateUsesNote) {
    const noteSection = `💬 <b>Нотатка від адміністратора:</b>\n${safeNote}`;
    message = message ? `${message}\n\n${noteSection}` : noteSection;
  }

  return message;
}

function formatOrdersBlockHtml(
  orders: DeliveryOrderNotificationItem[],
  mainClientName: string,
  deliveryDateLabel?: string | null,
  options?: { includePerOrderTime?: boolean; includePerOrderNote?: boolean },
): string {
  const normalizedMain = mainClientName.trim().toLowerCase();
  const lines = orders.map((order, index) => {
    const label = escapeTelegramHtml((order.packageLabel || "Раціон").trim());
    const prefix = orders.length > 1 ? `${index + 1}. ` : "";
    const parts = [`${prefix}<b>${label}</b>`];

    const recipient = (order.recipientName || "").trim();
    if (recipient && recipient.toLowerCase() !== normalizedMain) {
      parts.push(`(${escapeTelegramHtml(recipient)})`);
    }

    if (options?.includePerOrderTime) {
      const t = (order.deliveryTime || "").trim();
      if (t) {
        parts.push(`• ⏰ <b>${escapeTelegramHtml(t)}</b>`);
      }
    }

    let line = parts.join(" ");
    const dishes = (order.dishesSummary || "").trim();
    if (dishes) {
      const dishLines = dishes
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (dishLines.length > 1) {
        line += `\n${dishLines.map((d) => `   • ${escapeTelegramHtml(d)}`).join("\n")}`;
      } else if (dishLines.length === 1) {
        line += ` — ${escapeTelegramHtml(dishLines[0])}`;
      }
    }

    if (options?.includePerOrderNote) {
      const note = (order.deliveryNote || "").trim();
      if (note) {
        line += `\n   💬 <i>${escapeTelegramHtml(note)}</i>`;
      }
    }

    return line;
  });

  const dateHint = (deliveryDateLabel || "").trim()
    ? ` (${escapeTelegramHtml(deliveryDateLabel!.trim())})`
    : "";
  const heading =
    orders.length > 1
      ? `📦 <b>Ваші раціони на доставку${dateHint} — ${orders.length} шт.:</b>`
      : `📦 <b>Раціон на доставку${dateHint}:</b>`;

  return `${heading}\n${lines.join("\n")}`;
}

/**
 * Renders one unified Telegram delivery notification for all orders belonging to
 * a single chatId on the same delivery date.
 * - For 1 order without `{orders}` in template, preserves exact single-order output.
 * - For 2+ orders, lists each ration and its dishes cleanly and avoids duplicating
 *   shared delivery times or shared notes.
 */
export function renderGroupedDeliveryNotificationMessage(
  params: RenderGroupedDeliveryMessageParams,
): string {
  const orders = params.orders;
  if (orders.length === 0) {
    return renderDeliveryNotificationMessage({
      template: params.template,
      clientName: params.clientName,
      deliveryDateLabel: params.deliveryDateLabel,
    });
  }

  const rawTemplate = normalizeDeliveryMessageTemplate(params.template);

  if (orders.length === 1) {
    const single = orders[0];
    const ordersSummary = rawTemplate.includes("{orders}")
      ? formatOrdersBlockHtml(orders, params.clientName, params.deliveryDateLabel)
      : null;

    return renderDeliveryNotificationMessage({
      template: rawTemplate,
      clientName: params.clientName,
      deliveryTime: single.deliveryTime,
      deliveryNote: combineDeliveryNotes(params.globalNote, single.deliveryNote),
      deliveryDateLabel: params.deliveryDateLabel,
      ordersSummary,
    });
  }

  const distinctTimes = Array.from(
    new Set(orders.map((o) => (o.deliveryTime || "").trim()).filter(Boolean)),
  );
  const sharedTime = distinctTimes.length === 1 ? distinctTimes[0] : null;
  const hasMixedTimes = distinctTimes.length > 1;

  const distinctNotes = Array.from(
    new Set(orders.map((o) => (o.deliveryNote || "").trim()).filter(Boolean)),
  );
  const sharedNote = distinctNotes.length === 1 ? distinctNotes[0] : null;
  const hasMixedNotes = distinctNotes.length > 1;

  const ordersSummary = formatOrdersBlockHtml(
    orders,
    params.clientName,
    params.deliveryDateLabel,
    {
      includePerOrderTime: hasMixedTimes,
      includePerOrderNote: hasMixedNotes,
    },
  );

  const combinedBottomNote = hasMixedNotes
    ? (params.globalNote || "").trim() || null
    : combineDeliveryNotes(params.globalNote, sharedNote);

  return renderDeliveryNotificationMessage({
    template: rawTemplate,
    clientName: params.clientName,
    deliveryTime: sharedTime,
    deliveryNote: combinedBottomNote,
    deliveryDateLabel: params.deliveryDateLabel,
    ordersSummary,
  });
}

type OrderCartDayJson = MonthlyOrderDayDishesInput & { dayId?: string };

function resolveOrderDayPayload(
  orderDayItems: unknown,
  orderItems: unknown,
): { dayObj: OrderCartDayJson | null; extraKcal: number } {
  const itemsObj =
    orderItems && typeof orderItems === "object"
      ? (orderItems as { extraKcal?: unknown; days?: OrderCartDayJson[] })
      : null;
  const extraKcal = Number(itemsObj?.extraKcal ?? 0);

  if (orderDayItems && typeof orderDayItems === "object") {
    return { dayObj: orderDayItems as OrderCartDayJson, extraKcal };
  }

  if (Array.isArray(itemsObj?.days) && itemsObj.days.length > 0) {
    return { dayObj: itemsObj.days[0], extraKcal };
  }

  return { dayObj: null, extraKcal };
}

/**
 * Collects referenced `Menu.id` values from a list of daily delivery orders so
 * callers can fetch all day menus in a single query.
 */
export function collectDeliveryNotificationMenuDayIds(
  orders: Array<{ orderDayItems: unknown; items: unknown }>,
): string[] {
  const ids = new Set<string>();
  for (const order of orders) {
    const { dayObj } = resolveOrderDayPayload(order.orderDayItems, order.items);
    if (dayObj && typeof dayObj.dayId === "string" && dayObj.dayId.trim()) {
      ids.add(dayObj.dayId.trim());
    }
  }
  return Array.from(ids);
}

/**
 * Formats an order's package label (including extra kcal when present) and
 * newline-separated full daily dish names with meal category labels for
 * Telegram notifications (matching `/profile`).
 */
export function extractOrderNotificationDetails(params: {
  packageType: string;
  orderItems: unknown;
  orderDayItems: unknown;
  menuSnapshot: unknown;
  menuDishesByDayId: Map<string, unknown>;
}): { packageLabel: string; dishesSummary: string } {
  const { dayObj, extraKcal } = resolveOrderDayPayload(
    params.orderDayItems,
    params.orderItems,
  );

  const packageLabel =
    Number.isFinite(extraKcal) && extraKcal > 0
      ? `${params.packageType} (${2400 + extraKcal} ккал)`
      : params.packageType;

  if (!dayObj) {
    return { packageLabel, dishesSummary: "" };
  }

  const dayId = typeof dayObj.dayId === "string" ? dayObj.dayId.trim() : "";
  const rawDishes =
    (dayId ? params.menuDishesByDayId.get(dayId) : undefined) ?? params.menuSnapshot;
  if (!rawDishes) {
    return { packageLabel, dishesSummary: "" };
  }

  const resolvedDishes = resolveMonthlyOrderDayDishes(
    dayObj,
    rawDishes,
    params.packageType,
    { preferFull: true },
  );
  resolvedDishes.sort(
    (a, b) => (MEAL_CATEGORY_ORDER[a.category] ?? 99) - (MEAL_CATEGORY_ORDER[b.category] ?? 99),
  );

  const lines: string[] = [];
  let numberedDishCounter = 0;
  for (const entry of resolvedDishes) {
    const categoryLabel =
      entry.category === "dish"
        ? `Страва ${numberedDishCounter + 1}`
        : MEAL_CATEGORY_LABELS[entry.category];
    if (entry.category === "dish") {
      numberedDishCounter += 1;
    }
    const formatted = categoryLabel ? `${categoryLabel}: ${entry.name}` : entry.name;
    const repeatCount = Math.max(1, Math.min(20, Math.floor(entry.quantity || 1)));
    for (let i = 0; i < repeatCount; i++) {
      lines.push(formatted);
    }
  }

  return { packageLabel, dishesSummary: lines.join("\n") };
}

export interface GroupableDeliveryOrder {
  clientName: string;
  chatId?: string | null;
  email?: string | null;
  deliveryTime?: string | null;
  deliveryNote?: string | null;
  packageLabel: string;
  dishesSummary?: string | null;
}

export interface ChatDeliveryNotificationGroup {
  chatId: string;
  clientName: string;
  items: DeliveryOrderNotificationItem[];
}

export interface EmailDeliveryNotificationGroup {
  email: string;
  clientName: string;
  items: DeliveryOrderNotificationItem[];
}

export interface GroupedDeliveryPlan {
  groups: ChatDeliveryNotificationGroup[];
  emailGroups: EmailDeliveryNotificationGroup[];
  skipped: Array<{ clientName: string; reason: string }>;
}

/**
 * Groups same-day orders by normalized Telegram `chatId`, falling back to
 * `email` ONLY when `chatId` is absent (Telegram-linked Google accounts never
 * receive duplicate email alerts).
 */
export function groupDeliveryOrdersForNotification(
  orders: GroupableDeliveryOrder[],
  globalNote?: string | null,
): GroupedDeliveryPlan {
  const skipped: Array<{ clientName: string; reason: string }> = [];
  const byChatId = new Map<string, GroupableDeliveryOrder[]>();
  const byEmail = new Map<string, GroupableDeliveryOrder[]>();
  const hasGlobalNote = Boolean((globalNote || "").trim());

  for (const order of orders) {
    const chatId = (order.chatId || "").trim();
    const email = (order.email || "").trim().toLowerCase();
    if (chatId) {
      const list = byChatId.get(chatId) || [];
      list.push(order);
      byChatId.set(chatId, list);
      continue;
    }
    if (email) {
      const list = byEmail.get(email) || [];
      list.push(order);
      byEmail.set(email, list);
      continue;
    }
    skipped.push({ clientName: order.clientName, reason: "немає Telegram або Email" });
  }

  const buildItems = (bucketOrders: GroupableDeliveryOrder[]) => {
    const distinctTimes = Array.from(
      new Set(bucketOrders.map((o) => (o.deliveryTime || "").trim()).filter(Boolean)),
    );
    const sharedFallbackTime = distinctTimes.length === 1 ? distinctTimes[0] : "";

    const items: DeliveryOrderNotificationItem[] = [];
    for (const order of bucketOrders) {
      const effectiveTime = (order.deliveryTime || "").trim() || sharedFallbackTime;
      const effectiveNote = (order.deliveryNote || "").trim();
      if (!effectiveTime && !effectiveNote && !hasGlobalNote) {
        skipped.push({
          clientName: order.clientName,
          reason: "немає часу доставки або нотатки",
        });
        continue;
      }

      items.push({
        packageLabel: order.packageLabel,
        dishesSummary: order.dishesSummary ?? null,
        deliveryTime: effectiveTime || null,
        deliveryNote: effectiveNote || null,
        recipientName: order.clientName,
      });
    }
    return items;
  };

  const groups: ChatDeliveryNotificationGroup[] = [];
  for (const [chatId, chatOrders] of byChatId) {
    const items = buildItems(chatOrders);
    if (items.length > 0) {
      const primaryName =
        (items[0].recipientName || "").trim() || chatOrders[0].clientName || "Клієнт";
      groups.push({ chatId, clientName: primaryName, items });
    }
  }

  const emailGroups: EmailDeliveryNotificationGroup[] = [];
  for (const [email, emailOrders] of byEmail) {
    const items = buildItems(emailOrders);
    if (items.length > 0) {
      const primaryName =
        (items[0].recipientName || "").trim() || emailOrders[0].clientName || "Клієнт";
      emailGroups.push({ email, clientName: primaryName, items });
    }
  }

  return { groups, emailGroups, skipped };
}
