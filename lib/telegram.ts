import prisma from "@/lib/prisma";
import type { Menu } from "@prisma/client";
import { sendEmail } from "./email";
import { 
  generateOrderReceiptHtml, 
  generateSubscriptionReceiptHtml, 
  generateSubscriptionApprovedHtml, 
  generateSubscriptionRejectedHtml 
} from "./email-templates";
import { mealSuffix, PackageType } from "@/lib/order-logic";
import {
  isIndivPackage,
  parseIndivDishId,
  type IndivDishQuantity,
} from "@/lib/order-selection";
import {
  dateFromIsoYmd,
  getYmdFromCustomDayId,
  parseCustomSelectableDateDayId,
} from "@/lib/custom-tariffs";
import {
  formatCancelledDatesLabel,
  formatRefundedDaysNotice,
} from "./cancellation-alert-format";
import { isLegacyBotOrder } from "./legacy-bot-bridge";
import { extractOrderCityId } from "./cities";
import { getWeeklyOrderDayStats } from "./order-day-counts";
import {
  extractOrderDaysCountFromItems,
  formatOrderPackageWithDays,
} from "./order-day-counts-format";
import {
  formatAdminClientHtml,
  stripTelegramUserLinks,
} from "./telegram-client-label";
import {
  sendTelegramJsonWithTracker,
  telegramApiFetch,
  type TelegramDeliveryTracker,
} from "./telegram-fetch";
import {
  extractTelegramMessageId,
  logOutgoingTelegramMessage,
} from "./telegram-history-server";

export type TelegramOrder = {
  id: string;
  userId?: string | null;
  cutlery: number;
  deliveryAddress: string | null;
  items: unknown;
  notes: string | null;
  packageType: string;
  price?: number | null;
  balanceDaysUsed?: number | null;
  paymentMethod?: string | null;
  receiptUrl?: string | null;
  sendEmailReceipt?: boolean;
  receiptEmail?: string | null;
  deliveryDate?: Date | string | null;
};

export type TelegramUser = {
  id?: string | null;
  address: string | null;
  chatId?: string | null;
  name: string;
  notes: string | null;
  phone: string;
};

export type TelegramSubscriptionPurchase = {
  id?: string;
  paymentMethod?: string;
  status?: string;
  packageId: string;
  days: number;
  finalPrice?: number;
  receiptUrl?: string | null;
  sendEmailReceipt?: boolean;
  receiptEmail?: string | null;
};

export type TelegramSubscriptionUser = {
  name?: string;
  phone?: string;
  chatId?: string | null;
  email?: string | null;
};

type CartDay = {
  dayId: string;
  items?: IndivDishQuantity[];
  selectedCount: number;
  selections?: Record<string, number>;
};

type DishOption = {
  full: string;
  short: string;
};

type Dishes = {
  breakfast: DishOption[];
  dinner: DishOption[];
  extra?: DishOption[];
  lunch: DishOption[];
  snack?: DishOption[];
  dish?: DishOption[];
};

type MenuRecord = {
  dayOfWeek: number;
  dishes: Dishes;
  id: string;
  packageType: string;
};

const DAY_NAMES: Record<number, string> = {
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П’ятниця",
  6: "Субота",
  7: "Неділя",
};

const CATEGORY_LABELS: Record<string, string> = {
  breakfast: "Сніданок",
  dinner: "Вечеря",
  extra: "Додаткова страва",
  lunch: "Обід",
  snack: "Перекус",
  dish: "Страва",
};

const CATEGORY_ORDER = ["breakfast", "lunch", "dinner", "snack", "extra", "dish"];

function escapeHtml(value: string | number) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDishWord(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return "страва";
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return "страви";
  }

  return "страв";
}

function normalizeDish(dish: DishOption, suffix = "") {
  if (!suffix) return { full: dish.full, short: dish.short };
  const appendSuffix = (value: string) =>
    /\(\s*1[.,]5\s*\)$/i.test(value.trim()) ? value : `${value}${suffix}`;
  return {
    full: appendSuffix(dish.full),
    short: appendSuffix(dish.short),
  };
}

function normalizeDishes(rawDishes: unknown): Dishes {
  if (!rawDishes || typeof rawDishes !== "object") {
    return { breakfast: [], lunch: [], dinner: [], snack: [] };
  }

  const source = rawDishes as Partial<Dishes>;

  return {
    breakfast: Array.isArray(source.breakfast) ? source.breakfast : [],
    lunch: Array.isArray(source.lunch) ? source.lunch : [],
    dinner: Array.isArray(source.dinner) ? source.dinner : [],
    snack: Array.isArray(source.snack) ? source.snack : [],
    extra: Array.isArray(source.extra) ? source.extra : undefined,
    dish: Array.isArray(source.dish) ? source.dish : undefined,
  };
}

function transformMenuForPackage(item: MenuRecord, packageType: PackageType): MenuRecord {
  if (packageType === "Sushka" || (item.packageType !== "Template" && item.packageType !== "Sushka")) {
    return item;
  }

  const breakfast = item.dishes.breakfast.map((dish) => normalizeDish(dish));
  const lunch = item.dishes.lunch.map((dish) => normalizeDish(dish, mealSuffix(packageType, "lunch")));
  const dinner = item.dishes.dinner.map((dish) => normalizeDish(dish, mealSuffix(packageType, "dinner")));
  const snack = item.dishes.snack?.map((dish) => normalizeDish(dish)) || [];
  const extra = packageType === "Sport" ? [...breakfast, ...lunch, ...dinner, ...snack] : undefined;

  return {
    ...item,
    dishes: {
      breakfast,
      lunch,
      dinner,
      snack,
      extra,
    },
  };
}

function extractCartDays(items: unknown): CartDay[] {
  if (!items || typeof items !== "object" || !("days" in items)) {
    return [];
  }

  const rawDays = (items as { days?: unknown }).days;

  if (!Array.isArray(rawDays)) {
    return [];
  }

  return rawDays
    .filter((day): day is CartDay => {
      if (!day || typeof day !== "object") {
        return false;
      }

      const candidate = day as {
        dayId?: unknown;
        items?: unknown;
        selectedCount?: unknown;
        selections?: unknown;
      };
      const hasSelections =
        !!candidate.selections &&
        typeof candidate.selections === "object" &&
        !Array.isArray(candidate.selections);
      const hasItems = Array.isArray(candidate.items);

      return (
        typeof candidate.dayId === "string" &&
        (candidate.dayId || "").trim().length > 0 &&
        typeof candidate.selectedCount === "number" &&
        Number.isFinite(candidate.selectedCount) &&
        (hasSelections || hasItems)
      );
    })
    .map((day) => ({
      dayId: day.dayId,
      items: Array.isArray(day.items) ? day.items : undefined,
      selectedCount: day.selectedCount,
      selections: day.selections,
    }));
}

function formatDayDateKyiv(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date).split("-");
  return `${parts[2]}.${parts[1]}`;
}

async function formatDays(
  items: unknown,
  packageType: PackageType,
  orderId?: string,
  deliveryDate?: Date | string | null,
) {
  const cartDays = extractCartDays(items);

  if (cartDays.length === 0) {
    return "• Немає даних про дні";
  }

  const menuLookupIds = [
    ...new Set(
      cartDays.flatMap((day) => {
        const parsedSel = parseCustomSelectableDateDayId(day.dayId);
        return parsedSel ? [day.dayId, parsedSel.templateMenuId] : [day.dayId];
      }),
    ),
  ];

  const [menuItems, orderDays] = await Promise.all([
    prisma.menu.findMany({
      where: {
        id: {
          in: menuLookupIds,
        },
      },
      select: {
        dayOfWeek: true,
        dishes: true,
        id: true,
        packageType: true,
      },
    }),
    orderId
      ? prisma.orderDay.findMany({
          where: { orderId },
          select: { menuId: true, deliveryDate: true, weekday: true, menuSnapshot: true },
        })
      : Promise.resolve([]),
  ]);

  const rawMenuById = new Map(
    menuItems.map((item: Pick<Menu, "id" | "dayOfWeek" | "dishes" | "packageType">) => [
      item.id,
      transformMenuForPackage(
        {
          dayOfWeek: item.dayOfWeek,
          dishes: normalizeDishes(item.dishes),
          id: item.id,
          packageType: item.packageType,
        },
        packageType,
      ),
    ]),
  );

  const menuById = new Map<string, MenuRecord>(rawMenuById);
  for (const day of cartDays) {
    if (menuById.has(day.dayId)) continue;
    const parsedSel = parseCustomSelectableDateDayId(day.dayId);
    if (parsedSel && rawMenuById.has(parsedSel.templateMenuId)) {
      const tpl = rawMenuById.get(parsedSel.templateMenuId)!;
      menuById.set(day.dayId, { ...tpl, id: day.dayId, dayOfWeek: parsedSel.dayOfWeek });
      continue;
    }
    const matchedOd = orderDays.find((od) => od.menuId === day.dayId);
    if (matchedOd?.menuSnapshot) {
      menuById.set(day.dayId, {
        id: day.dayId,
        dayOfWeek: matchedOd.weekday,
        packageType,
        dishes: normalizeDishes(matchedOd.menuSnapshot),
      });
    }
  }

  const baseDate = deliveryDate ? new Date(deliveryDate) : null;
  const selectedWeekdays = cartDays
    .map((day) => menuById.get(day.dayId)?.dayOfWeek)
    .filter((dow): dow is number => typeof dow === "number");
  const minWeekday = selectedWeekdays.length > 0 ? Math.min(...selectedWeekdays) : null;

  const cartDaysWithDates = cartDays.map((day) => {
    const menu = menuById.get(day.dayId);
    let dayDate: Date | null = null;

    if (orderDays.length > 0) {
      const matched =
        orderDays.find((od) => od.menuId === day.dayId) ||
        orderDays.find((od) => od.weekday === menu?.dayOfWeek);
      if (matched) dayDate = new Date(matched.deliveryDate);
    }

    if (!dayDate) {
      const customYmd = getYmdFromCustomDayId(day.dayId);
      if (customYmd) {
        dayDate = dateFromIsoYmd(customYmd);
      }
    }

    if (!dayDate && baseDate && menu && minWeekday !== null) {
      const offset = menu.dayOfWeek - minWeekday;
      const dt = new Date(baseDate);
      dt.setDate(dt.getDate() + offset);
      dayDate = dt;
    }

    return {
      day,
      menu,
      dayDate,
    };
  });

  return cartDaysWithDates
    .sort((left, right) => {
      const leftTime = left.dayDate ? left.dayDate.getTime() : 0;
      const rightTime = right.dayDate ? right.dayDate.getTime() : 0;
      if (leftTime && rightTime && leftTime !== rightTime) {
        return leftTime - rightTime;
      }
      const leftDay = left.menu?.dayOfWeek ?? 99;
      const rightDay = right.menu?.dayOfWeek ?? 99;
      return leftDay - rightDay;
    })
    .map(({ day, menu, dayDate }, index) => {
      const dayName = DAY_NAMES[menu?.dayOfWeek ?? 0] || `День ${index + 1}`;
      const dateLabel = dayDate ? ` (${formatDayDateKyiv(dayDate)})` : "";
      
      const isCustomOrIndiv = isIndivPackage(packageType) || (day.items && day.items.length > 0);

      const dishes = isCustomOrIndiv
        ? [...(day.items ?? [])]
            .sort((a, b) => {
              const pa = parseIndivDishId(a.dishId || "");
              const pb = parseIndivDishId(b.dishId || "");
              const oa = pa ? CATEGORY_ORDER.indexOf(pa.category) : -1;
              const ob = pb ? CATEGORY_ORDER.indexOf(pb.category) : -1;
              const orderA = oa >= 0 ? oa : 99;
              const orderB = ob >= 0 ? ob : 99;
              if (orderA !== orderB) return orderA - orderB;
              return (pa?.index ?? 99) - (pb?.index ?? 99);
            })
            .flatMap((item) => {
              const dishId = item.dishId || "";
              const quantity = typeof item.quantity === "number" ? item.quantity : 1;
              const repeatCount = Math.max(1, Math.min(20, Math.floor(quantity)));
              const parsed = parseIndivDishId(dishId);

              let dishName = dishId;
              let categoryLabel = "";

              if (parsed) {
                const { category: cat, index: idx } = parsed;
                categoryLabel =
                  cat === "dish" ? `Страва ${idx + 1}` : CATEGORY_LABELS[cat] || cat;

                const selectedDish = menu?.dishes[cat as keyof Dishes]?.[idx];
                if (selectedDish) {
                  dishName = selectedDish.full;
                } else {
                  dishName = `${categoryLabel} №${idx + 1}`;
                }
              }

              const line = `&nbsp;&nbsp;• ${categoryLabel ? `<b>${escapeHtml(categoryLabel)}:</b> ` : ""}${escapeHtml(dishName)}`;
              return Array.from({ length: repeatCount }, () => line);
            })
        : CATEGORY_ORDER.flatMap((category) => {
            const selectedIndex = day.selections?.[category];

            if (selectedIndex === undefined) {
              return [];
            }

            const selectedDish = menu?.dishes[category as keyof Dishes]?.[selectedIndex];
            const label = CATEGORY_LABELS[category] || category;

            if (!selectedDish) {
              return [`&nbsp;&nbsp;• <b>${escapeHtml(label)}:</b> Невідомий вибір (#${selectedIndex + 1})`];
            }

            return [`&nbsp;&nbsp;• <b>${escapeHtml(label)}:</b> ${escapeHtml(selectedDish.full)}`];
          });

      return [
        `• <b>${escapeHtml(dayName)}${dateLabel}</b> — ${day.selectedCount} ${formatDishWord(day.selectedCount)}`,
        ...dishes,
      ].join("\n");
    })
    .join("\n");
}

export type OrderNotificationOptions = {
  /**
   * When set, this banner is prepended to the notification (and a copy is sent
   * as a separate high-visibility first line). Used by the Sheets-export
   * fallback to flag "[🔴 ТАБЛИЦА НЕ НАЙДЕНА - ВНЕСТИ ВРУЧНУЮ]" when the target
   * month's spreadsheet is not configured, so the order is entered manually.
   */
  warningPrefix?: string;
  tracker?: TelegramDeliveryTracker;
  keyPrefix?: string;
};

function sanitizeTelegramHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

/**
 * Splits long Telegram HTML alerts on newline boundaries (max 4096 Telegram API limit).
 */
export function splitTelegramMessageChunks(text: string, maxLen = 3900): string[] {
  if (text.length <= maxLen) return [text];
  const lines = text.split("\n");
  const chunks: string[] = [];
  let current = "";

  for (const line of lines) {
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length <= maxLen) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      if (line.length <= maxLen) {
        current = line;
      } else {
        for (let i = 0; i < line.length; i += maxLen) {
          chunks.push(line.slice(i, i + maxLen));
        }
        current = "";
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export async function sendOrderNotification(
  order: TelegramOrder,
  user: TelegramUser,
  options: OrderNotificationOptions = {},
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;

  const adminIds = (adminChatId || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const resolvedUserId = order.userId || user.id || "";
  const referenceDeliveryDate = order.deliveryDate
    ? new Date(order.deliveryDate)
    : new Date();
  const [daysText, dayStats] = await Promise.all([
    formatDays(
      order.items,
      order.packageType as PackageType,
      order.id,
      order.deliveryDate,
    ),
    getWeeklyOrderDayStats({
      userId: resolvedUserId,
      orderId: order.id,
      referenceDate: referenceDeliveryDate,
      items: order.items,
      fallbackOrderDaysCount: extractOrderDaysCountFromItems(order.items),
    }),
  ]);
  const safeReceiptHref = order.receiptUrl ? sanitizeTelegramHref(order.receiptUrl) : null;
  const warningBanner = options.warningPrefix
    ? `<b>${escapeHtml(options.warningPrefix)}</b>\n\n`
    : "";
  const effectiveAddress = order.deliveryAddress || user.address || "Не вказано";
  const fromLegacyBot = isLegacyBotOrder(order.notes, order.items);
  const orderCity = extractOrderCityId(order.notes, order.items);
  const headerLine = fromLegacyBot
    ? "🤖🚨 <b>УВАГА! НОВЕ ЗАМОВЛЕННЯ ЗІ СТАРОГО БОТА!</b>"
    : "🚨 <b>Нове замовлення!</b>";
  const extraKcal = (order.items as { extraKcal?: number } | null)?.extraKcal;
  const packageDisplay = formatOrderPackageWithDays({
    packageType: order.packageType,
    extraKcal,
    orderDays: dayStats.orderDays,
    weekTotalDays: dayStats.weekTotalDays,
    style: "telegram",
  });
  const daysHeaderLabel =
    dayStats.orderDays > 0 ? `📅 <b>Дні (${dayStats.orderDays}):</b>` : `📅 <b>Дні:</b>`;
  const message = warningBanner + [
    headerLine,
    orderCity === "dnipro" ? "🏙 <b>Місто:</b> Дніпро" : null,
    `👤 <b>Клієнт:</b> ${formatAdminClientHtml({ name: user.name, phone: user.phone, chatId: user.chatId })}`,
    `📦 <b>Пакет:</b> ${escapeHtml(packageDisplay)}`,
    `💵 <b>Сума:</b> ${
      isIndivPackage(order.packageType)
        ? "Індивідуальний розрахунок (уточнюється менеджером за калоражем)"
        : order.balanceDaysUsed && order.balanceDaysUsed > 0 && order.price != null && order.price > 0
          ? `${order.price} ₴ (з абонементу: -${order.balanceDaysUsed} дн. + доплата: ${order.price} ₴)`
          : order.price != null && order.price > 0
            ? `${order.price} ₴`
            : order.balanceDaysUsed && order.balanceDaysUsed > 0
              ? `0 ₴ (-${order.balanceDaysUsed} дн. з абонементу)`
              : "0 ₴"
    }`,
    `💰 <b>Спосіб оплати:</b> ${
      isIndivPackage(order.packageType)
        ? "Після зв'язку з менеджером"
        : (order.price == null || order.price === 0) && order.balanceDaysUsed && order.balanceDaysUsed > 0
          ? "З абонементу"
          : order.balanceDaysUsed && order.balanceDaysUsed > 0
            ? `Абонемент + ${order.paymentMethod === 'bank_transfer' ? 'Переказ (IBAN)' : (order.paymentMethod === 'plata' ? 'Plata' : (order.paymentMethod === 'cash' ? 'Готівкою' : order.paymentMethod))}`
            : order.paymentMethod === 'bank_transfer'
              ? 'Переказ (IBAN)'
              : order.paymentMethod === 'plata'
                ? 'Plata'
                : order.paymentMethod === 'cash'
                  ? 'Готівкою'
                  : order.paymentMethod === 'promo'
                    ? 'Покрито промокодом'
                    : order.paymentMethod
    }`,
    safeReceiptHref ? `🧾 <b>Квитанція:</b> <a href="${escapeHtml(safeReceiptHref)}">Переглянути</a>` : null,
    `📍 <b>Адреса:</b> ${escapeHtml(effectiveAddress)}`,
    `🍴 <b>Прибори:</b> ${escapeHtml(order.cutlery?.toString() || "Не вказано")}`,
    `💬 <b>Коментар:</b> ${escapeHtml(order.notes || user.notes || "Без коментаря")}`,
    `${daysHeaderLabel}\n${daysText}`,
  ].filter(Boolean).join("\n").replace(/&nbsp;/g, ' ');

  const keyPrefix = options.keyPrefix || "";
  let telegramError: Error | null = null;
  if (!token || adminIds.length === 0) {
    telegramError = new Error("Telegram environment variables are not configured.");
  } else {
    const chunks = splitTelegramMessageChunks(message);
    const results = await Promise.all(
      adminIds.map(async (chatId) => {
        for (let idx = 0; idx < chunks.length; idx++) {
          const trackerKey = `${keyPrefix}admin:${chatId}${chunks.length > 1 ? `:c${idx}` : ""}`;
          const res = await sendTelegramJsonWithTracker(
            `https://api.telegram.org/bot${token}/sendMessage`,
            {
              chat_id: chatId,
              parse_mode: "HTML",
              text: chunks[idx],
            },
            trackerKey,
            options.tracker,
          );
          if (!res.ok) {
            return false;
          }
        }
        return true;
      }),
    );

    if (!options.tracker && results.every((ok) => !ok)) {
      telegramError = new Error("All Telegram admin delivery attempts failed.");
    }
  }

  const emailKey = `${keyPrefix}email`;
  if (order.sendEmailReceipt && order.receiptEmail && !options.tracker?.deliveredKeys.has(emailKey)) {
    try {
      const html = generateOrderReceiptHtml({
        orderId: order.id,
        name: user.name || "Клієнт",
        phone: user.phone,
        packageType: order.packageType,
        price: order.price,
        daysText: daysText,
        address: effectiveAddress,
        cutlery: order.cutlery,
        notes: order.notes || user.notes,
      });
      await sendEmail(order.receiptEmail, "Ваше замовлення прийнято! | Food Balance", html);
      options.tracker?.deliveredKeys.add(emailKey);
    } catch (emailError) {
      console.error("Failed to send HTML email receipt:", emailError);
    }
  }

  if (telegramError) {
    throw telegramError;
  }
}

/**
 * Send a plain HTML alert to every configured admin chat. Used by the proactive
 * cron failsafe to warn that an upcoming month's spreadsheet is not configured.
 * Returns the number of chats successfully notified.
 */
export async function sendAdminAlert(
  text: string,
  options?: { tracker?: TelegramDeliveryTracker; keyPrefix?: string },
): Promise<number> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;

  if (!token || !adminChatId) {
    console.error("sendAdminAlert: Telegram environment variables are not configured.");
    return 0;
  }

  const adminIds = adminChatId.split(",").map((id) => id.trim()).filter(Boolean);
  const keyPrefix = options?.keyPrefix || "";
  let delivered = 0;

  await Promise.all(
    adminIds.map(async (chatId) => {
      const res = await sendTelegramJsonWithTracker(
        `https://api.telegram.org/bot${token}/sendMessage`,
        { chat_id: chatId, parse_mode: "HTML", text },
        `${keyPrefix}admin:${chatId}`,
        options?.tracker,
      );
      if (res.ok) {
        delivered += 1;
      }
    }),
  );

  return delivered;
}

type OrderDetails = {
  date: Date;
  pkg: string;
};

function formatDeliveryDate(date: Date): string {
  return new Intl.DateTimeFormat("uk-UA", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Europe/Kyiv",
  }).format(date);
}

export async function sendPaymentConfirmation(user: { chatId: string | null; email: string | null; name?: string }, orderDetails: OrderDetails & { sendEmailReceipt?: boolean; receiptEmail?: string | null }): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const formattedDate = formatDeliveryDate(orderDetails.date);
  const text = `✅ <b>Оплату отримано. Замовлення підтверджено!</b>

📅 На дату: ${formattedDate}
Тариф: ${escapeHtml(orderDetails.pkg)}`;

  if (user.chatId) {
    if (!token) {
      console.error("TELEGRAM_BOT_TOKEN is not set");
      return;
    }
    try {
      const response = await telegramApiFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: user.chatId, text, parse_mode: "HTML" }),
      });
      if (!response.ok) {
        console.error("Telegram API error:", await response.json().catch(() => response.status));
      } else {
        const msgId = await extractTelegramMessageId(response);
        if (msgId !== null) {
          await logOutgoingTelegramMessage({
            mode: "payment",
            content: text,
            targetName: `${user.name || "Клієнт"} (Оплата ${orderDetails.pkg})`,
            recipients: [{ chatId: user.chatId, userName: user.name || null, telegramMessageId: msgId }],
          });
        }
      }
    } catch (error) {
      console.error("Failed to send Telegram notification:", error);
    }
  } 
  // Email receipts are now sent immediately upon order creation in sendOrderNotification,
  // so we no longer send emails here during payment confirmation.
}

export async function sendSubscriptionPendingAlert(
  purchase: TelegramSubscriptionPurchase,
  user: TelegramSubscriptionUser,
  options?: { tracker?: TelegramDeliveryTracker },
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;

  if (!token || !adminChatId) {
    console.error("TELEGRAM_BOT_TOKEN or admin id is not set");
    return;
  }

  const adminIds = adminChatId
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const method =
    purchase.paymentMethod === "plata" || purchase.paymentMethod === "monobank"
      ? "💳 Monobank Plata"
      : purchase.paymentMethod === "bank_transfer"
        ? "💳 Переказ на рахунок (IBAN)"
        : "💵 Готівка";
  const isAutoApproved = purchase.status === "PAID";

  const clientLabelHtml = formatAdminClientHtml({
    name: user.name,
    phone: user.phone,
    chatId: user.chatId,
  });
  const text = isAutoApproved
    ? `💰 <b>Оформлено абонемент (${escapeHtml(method)})</b>\n<i>Автоматично схвалено, дні зараховано.</i>\n\n👤 <b>Клієнт:</b> ${clientLabelHtml}\n📦 <b>Пакет:</b> ${escapeHtml(purchase.packageId)} на ${purchase.days} днів\n💳 <b>Сума:</b> ${purchase.finalPrice || 0} ₴\nСпосіб: ${method}`
    : `💰 <b>Нова заявка на оплату абонемента!</b>\n\n👤 <b>Клієнт:</b> ${clientLabelHtml}\n📦 <b>Пакет:</b> ${escapeHtml(purchase.packageId)} на ${purchase.days} днів\n💳 <b>Сума:</b> ${purchase.finalPrice || 0} ₴\nСпосіб: ${method}`;

  const safeSubReceipt = purchase.receiptUrl ? sanitizeTelegramHref(purchase.receiptUrl) : null;
  const tracker = options?.tracker;

  const sendPromises = adminIds.map(async (chatId) => {
    const trackerKey = `admin:${chatId}`;
    if (tracker?.deliveredKeys.has(trackerKey)) {
      return;
    }

    if (safeSubReceipt && text.length <= 1024) {
      const lower = safeSubReceipt.toLowerCase();
      const isPdf = lower.includes(".pdf");
      const isWebp = lower.includes(".webp");
      const endpoint = isPdf ? "sendDocument" : isWebp ? "sendDocument" : "sendPhoto";
      const mediaBody =
        endpoint === "sendDocument"
          ? { chat_id: chatId, document: safeSubReceipt, caption: text, parse_mode: "HTML" }
          : { chat_id: chatId, photo: safeSubReceipt, caption: text, parse_mode: "HTML" };

      try {
        const mediaResp = await telegramApiFetch(`https://api.telegram.org/bot${token}/${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mediaBody),
        });
        if (mediaResp.ok) {
          tracker?.deliveredKeys.add(trackerKey);
          return;
        }
        if (mediaResp.status === 400 && text.includes("tg://user?id=")) {
          const strippedCaption = stripTelegramUserLinks(text);
          if (strippedCaption !== text) {
            const strippedMediaBody =
              endpoint === "sendDocument"
                ? { chat_id: chatId, document: safeSubReceipt, caption: strippedCaption, parse_mode: "HTML" }
                : { chat_id: chatId, photo: safeSubReceipt, caption: strippedCaption, parse_mode: "HTML" };
            const retryResp = await telegramApiFetch(`https://api.telegram.org/bot${token}/${endpoint}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(strippedMediaBody),
            });
            if (retryResp.ok) {
              tracker?.deliveredKeys.add(trackerKey);
              return;
            }
          }
        }
        console.warn(`sendSubscriptionPendingAlert ${endpoint} failed for ${chatId}, falling back to sendMessage`);
      } catch (err) {
        console.warn(`sendSubscriptionPendingAlert ${endpoint} error for ${chatId}, falling back to sendMessage:`, err);
      }
    }

    const fallbackText = safeSubReceipt
      ? `${text}\n\n🧾 <b>Квитанція:</b> <a href="${escapeHtml(safeSubReceipt)}">Переглянути</a>`
      : text;
    await sendTelegramJsonWithTracker(
      `https://api.telegram.org/bot${token}/sendMessage`,
      { chat_id: chatId, text: fallbackText, parse_mode: "HTML" },
      trackerKey,
      tracker,
    );
  });

  await Promise.all(sendPromises);

  if (purchase.sendEmailReceipt && purchase.receiptEmail && !tracker?.deliveredKeys.has("email")) {
    try {
      const html = generateSubscriptionReceiptHtml({
        purchaseId: purchase.id || "",
        name: user.name || "Клієнт",
        phone: user.phone || "",
        packageId: purchase.packageId,
        days: purchase.days,
        finalPrice: purchase.finalPrice || 0,
        method: method,
        status: purchase.status || "PENDING",
      });
      await sendEmail(purchase.receiptEmail, "Заявка на абонемент | Food Balance", html);
      tracker?.deliveredKeys.add("email");
    } catch (error) {
      console.error("Failed to send HTML subscription receipt:", error);
    }
  }
}

export async function sendSubscriptionApprovedAlert(
  purchase: TelegramSubscriptionPurchase,
  user: TelegramSubscriptionUser,
  options?: { tracker?: TelegramDeliveryTracker },
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const text = `✅ <b>Оплату абонемента підтверджено!</b>\n\n📅 <b>Тариф:</b> ${escapeHtml(purchase.packageId)} на ${purchase.days} днів\n💰 <b>Сума:</b> ${purchase.finalPrice || 0} ₴\n\nБаланс поповнено. Ви можете використовувати ці дні для замовлення їжі!`;
  const tracker = options?.tracker;

  if (token && user.chatId) {
    const res = await sendTelegramJsonWithTracker(
      `https://api.telegram.org/bot${token}/sendMessage`,
      { chat_id: user.chatId, text, parse_mode: "HTML" },
      `client:${user.chatId}`,
      tracker,
    );
    if (res.ok && res.messageId !== undefined) {
      await logOutgoingTelegramMessage({
        mode: "payment",
        content: text,
        targetName: `${user.name || "Клієнт"} (Абонемент ${purchase.packageId})`,
        recipients: [{ chatId: user.chatId, userName: user.name || null, telegramMessageId: res.messageId }],
      });
    }
  }
  
  if (purchase.sendEmailReceipt && purchase.receiptEmail && !tracker?.deliveredKeys.has("email")) {
    const html = generateSubscriptionApprovedHtml({ packageId: purchase.packageId, days: purchase.days });
    await sendEmail(purchase.receiptEmail, "Оплату абонемента підтверджено | Food Balance", html);
    tracker?.deliveredKeys.add("email");
  } else if (!user.chatId && user.email && !tracker?.deliveredKeys.has("email")) {
    const html = generateSubscriptionApprovedHtml({ packageId: purchase.packageId, days: purchase.days });
    await sendEmail(user.email, "Оплату абонемента підтверджено | Food Balance", html);
    tracker?.deliveredKeys.add("email");
  }
}

export async function sendSubscriptionRejectedAlert(
  purchase: TelegramSubscriptionPurchase,
  user: TelegramSubscriptionUser,
  options?: { tracker?: TelegramDeliveryTracker },
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const text = `❌ <b>Оплату абонемента скасовано</b>\n\n📅 <b>Тариф:</b> ${escapeHtml(purchase.packageId)} на ${purchase.days} днів\nНа жаль, адміністратор відхилив вашу оплату. Якщо це помилка, будь ласка, зверніться до підтримки.`;
  const tracker = options?.tracker;

  if (token && user.chatId) {
    const res = await sendTelegramJsonWithTracker(
      `https://api.telegram.org/bot${token}/sendMessage`,
      { chat_id: user.chatId, text, parse_mode: "HTML" },
      `client:${user.chatId}`,
      tracker,
    );
    if (res.ok && res.messageId !== undefined) {
      await logOutgoingTelegramMessage({
        mode: "payment",
        content: text,
        targetName: `${user.name || "Клієнт"} (Відхилення абон.)`,
        recipients: [{ chatId: user.chatId, userName: user.name || null, telegramMessageId: res.messageId }],
      });
    }
  }

  if (purchase.sendEmailReceipt && purchase.receiptEmail && !tracker?.deliveredKeys.has("email")) {
    const html = generateSubscriptionRejectedHtml({ packageId: purchase.packageId, days: purchase.days });
    await sendEmail(purchase.receiptEmail, "Оплату абонемента скасовано | Food Balance", html);
    tracker?.deliveredKeys.add("email");
  } else if (!user.chatId && user.email && !tracker?.deliveredKeys.has("email")) {
    const html = generateSubscriptionRejectedHtml({ packageId: purchase.packageId, days: purchase.days });
    await sendEmail(user.email, "Оплату абонемента скасовано | Food Balance", html);
    tracker?.deliveredKeys.add("email");
  }
}

export async function sendOrderCancellationAlert(data: {
  orderId: string;
  clientChatId?: string | null;
  clientName: string;
  clientPhone: string;
  packageType: string;
  deliveryDate: Date;
  deliveryDates?: Date[];
  price: number | null;
  paymentMethod: string;
  isPaid: boolean;
  cancelledBy: string;
  isRefundNeeded: boolean;
  balanceDaysRefunded: boolean;
  balanceDaysRefundedCount?: number;
  skipClientNotification?: boolean;
  tracker?: TelegramDeliveryTracker;
}) {
  const dates = data.deliveryDates?.length ? data.deliveryDates : [data.deliveryDate];
  const { label: dateFormatted, isMultiple, count } = formatCancelledDatesLabel(dates);
  const refundedCount = data.balanceDaysRefundedCount ?? (data.balanceDaysRefunded ? 1 : 0);
  const cancelledByAdmin = data.cancelledBy.includes("Адміністратор");

  const heading = data.isRefundNeeded
    ? (data.isPaid
        ? isMultiple
          ? `🚨 <b>СКАСУВАННЯ ОПЛАЧЕНОГО ЗАМОВЛЕННЯ (${count} дн.)!</b>`
          : "🚨 <b>СКАСУВАННЯ ОПЛАЧЕНОГО ЗАМОВЛЕННЯ!</b>"
        : isMultiple
          ? `🚨 <b>СКАСУВАННЯ ЗАМОВЛЕННЯ З ЧЕКОМ / IBAN (${count} дн.)!</b>`
          : "🚨 <b>СКАСУВАННЯ ЗАМОВЛЕННЯ З ЧЕКОМ / IBAN!</b>")
    : isMultiple
      ? `ℹ️ <b>Скасування замовлення (${count} дн.)</b>`
      : "ℹ️ <b>Скасування доставки</b>";

  const statusLines: string[] = [];
  if (refundedCount > 0) {
    statusLines.push(formatRefundedDaysNotice(refundedCount, "admin", cancelledByAdmin));
  }
  if (data.isRefundNeeded) {
    statusLines.push(
      data.isPaid
        ? "⚠️ <b>ПОТРІБНА ДІЯ АДМІНА:</b> Клієнт оплатив цей раціон коштами! Перейдіть в адмін-панель: <b>Оплати → До повернення</b>, щоб нарахувати дні на баланс або повернути кошти."
        : "⚠️ <b>ПОТРІБНА ДІЯ АДМІНА:</b> Клієнт обрав IBAN або надав квитанцію про оплату! Перевірте виписку банку та перейдіть в адмін-панель: <b>Оплати → До повернення</b>.",
    );
  }
  if (statusLines.length === 0) {
    statusLines.push("ℹ️ Замовлення скасовано.");
  }

  const lines = [
    heading,
    `👤 <b>Клієнт:</b> ${formatAdminClientHtml({ name: data.clientName, phone: data.clientPhone, chatId: data.clientChatId })}`,
    `📦 <b>Пакет:</b> ${escapeHtml(data.packageType)}`,
    isMultiple
      ? `📅 <b>Дати доставки:</b> ${dateFormatted}`
      : `📅 <b>Дата доставки:</b> ${dateFormatted}`,
    data.price != null && data.price > 0
      ? `💵 <b>Сума замовлення:</b> ${data.price} ₴ (Метод: ${escapeHtml(data.paymentMethod)})`
      : "",
    `🛑 <b>Скасовано:</b> ${escapeHtml(data.cancelledBy)}`,
    data.skipClientNotification ? "🔕 <i>Тихе скасування (клієнту в Telegram нічого не надіслано)</i>" : "",
    "",
    ...statusLines,
  ].filter(Boolean);

  const adminDelivered = await sendAdminAlert(lines.join("\n"), { tracker: data.tracker });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (token && data.clientChatId && !data.skipClientNotification) {
    const clientStatusLines: string[] = [];
    if (refundedCount > 0) {
      clientStatusLines.push(formatRefundedDaysNotice(refundedCount, "client", cancelledByAdmin));
    }
    if (data.isRefundNeeded) {
      clientStatusLines.push(
        cancelledByAdmin
          ? "Кошти буде компенсовано на баланс або повернено за вашими реквізитами. Наш менеджер незабаром зв'яжеться з вами."
          : "Запит на повернення коштів або перенесення замовлення передано адміністратору.",
      );
    }

    const clientTitle = cancelledByAdmin
      ? isMultiple
        ? `⚠️ <b>Замовлення (${count} дн.) скасовано адміністратором</b>`
        : "⚠️ <b>Доставку скасовано адміністратором</b>"
      : isMultiple
        ? `ℹ️ <b>Ви скасували замовлення (${count} дн.)</b>`
        : "ℹ️ <b>Ви скасували доставку</b>";

    const clientText = [
      clientTitle,
      "",
      `${isMultiple ? "📅 <b>Дати:</b>" : "📅 <b>Дата:</b>"} ${dateFormatted}`,
      `📦 <b>Тариф:</b> ${escapeHtml(data.packageType)}`,
      ...(clientStatusLines.length > 0 ? ["", ...clientStatusLines] : []),
    ].join("\n");

    const res = await sendTelegramJsonWithTracker(
      `https://api.telegram.org/bot${token}/sendMessage`,
      { chat_id: data.clientChatId, text: clientText.trim(), parse_mode: "HTML" },
      `client:${data.clientChatId}`,
      data.tracker,
    );
    if (res.ok && res.messageId !== undefined) {
      await logOutgoingTelegramMessage({
        mode: "order",
        content: clientText.trim(),
        targetName: `${data.clientName} (Скасування ${dateFormatted})`,
        recipients: [{ chatId: data.clientChatId, userName: data.clientName, telegramMessageId: res.messageId }],
      });
    }
  }

  return adminDelivered;
}

export async function sendSubscriptionCancellationAlert(data: {
  purchaseId: string;
  clientChatId?: string | null;
  clientName: string;
  clientPhone: string;
  packageId: string;
  days: number;
  price: number;
  paymentMethod: string;
  hasReceipt: boolean;
  cancelledBy: string;
  skipClientNotification?: boolean;
  tracker?: TelegramDeliveryTracker;
}) {
  const lines = [
    data.hasReceipt || data.paymentMethod === "bank_transfer"
      ? "🚨 <b>СКАСУВАННЯ АБОНЕМЕНТА З ЧЕКОМ / IBAN!</b>"
      : "ℹ️ <b>Скасування заявки на абонемент</b>",
    `👤 <b>Клієнт:</b> ${formatAdminClientHtml({ name: data.clientName, phone: data.clientPhone, chatId: data.clientChatId })}`,
    `📦 <b>Абонемент:</b> ${escapeHtml(data.packageId)} (${data.days} дн.)`,
    `💵 <b>Сума:</b> ${data.price} ₴ (Метод: ${escapeHtml(data.paymentMethod)})`,
    `🛑 <b>Скасовано:</b> ${escapeHtml(data.cancelledBy)}`,
    data.hasReceipt ? "📎 <b>Клієнт надав квитанцію про оплату!</b>" : "",
    data.skipClientNotification ? "🔕 <i>Тихе скасування (клієнту в Telegram нічого не надіслано)</i>" : "",
    "",
    "⚠️ <b>ПОТРІБНА ДІЯ АДМІНА:</b> Перевірте виписку розрахункового рахунку банку! Заявку додано для врегулювання в адмін-панель: <b>Оплати → До повернення</b>.",
  ].filter(Boolean);

  const adminDelivered = await sendAdminAlert(lines.join("\n"), { tracker: data.tracker });

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (token && data.clientChatId && !data.skipClientNotification) {
    const clientText = `ℹ️ <b>Скасування заявки на абонемент</b>\n\n📦 <b>Тариф:</b> ${escapeHtml(
      data.packageId
    )} (${data.days} дн.)\n💵 <b>Сума:</b> ${data.price} ₴\n\n${
      data.hasReceipt || data.paymentMethod === "bank_transfer"
        ? "Якщо ви вже здійснили переказ коштів, адміністратор перевірить виписку та поверне кошти або зв'яжеться з вами."
        : "Заявку на абонемент скасовано."
    }`;

    const res = await sendTelegramJsonWithTracker(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        chat_id: data.clientChatId,
        text: clientText.trim(),
        parse_mode: "HTML",
      },
      `client:${data.clientChatId}`,
      data.tracker,
    );
    if (res.ok && res.messageId !== undefined) {
      await logOutgoingTelegramMessage({
        mode: "payment",
        content: clientText.trim(),
        targetName: `${data.clientName} (Скасування абон.)`,
        recipients: [{ chatId: data.clientChatId, userName: data.clientName, telegramMessageId: res.messageId }],
      });
    }
  }

  return adminDelivered;
}

