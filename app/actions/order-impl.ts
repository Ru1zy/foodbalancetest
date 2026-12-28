"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { checkoutLimiter, trialCheckLimiter, paymentRetryLimiter } from "@/lib/rate-limit";
import type { Order, Prisma, User } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  dateForMenuDayOfWeek,
  getOrderPriceBreakdown,
  getOrderTotalUah,
  getPackageLimit,
  getSportExtraDailyPrice,
  isDaySelectable,
  isOrderablePackageType,
  PackageType,
} from "@/lib/order-logic";
import {
  getClosedDeliveryDates,
  resolveEffectiveOrderingMode,
} from "@/app/actions/settings";
import { hasAnyDishesInMenu } from "@/lib/closed-days";
import { kyivCalendarDateKey } from "@/lib/checkout";
import { verifyAuthToken } from "@/lib/auth-token";
import { isAlwaysCustomPackage, isIndivPackage, type IndivDishQuantity } from "@/lib/order-selection";
import { sendOrderNotification } from "@/lib/telegram";
import { checkoutSchema, createCheckoutSchema } from "@/lib/validations";
import { getActiveCityContext } from "@/lib/city-server";
import { DEFAULT_CITY_ID, prependCityOrderTag, type CityId } from "@/lib/cities";
import { isGooglePlaceholderPhone } from "@/lib/google-auth";
import { isValidUkrainianPhone, normalizePhone } from "@/lib/phone-utils";
import { enqueueOutboxJob, processAllOutboxJobs } from "@/lib/outbox";
import { createMonobankInvoice, calculateAmountWithFee } from "@/lib/monobank";
import { findRememberedDeliveryTimeForUser } from "@/lib/delivery-orders";
import { isUnpaidPlataOrder, resolveMenuDishEntry } from "@/lib/monthly-sheets-format";
import { mergeCheckoutAddressIntoSaved } from "@/lib/address-utils";
import { isValidIdempotencyKey } from "@/lib/security-utils";
import { getClientIpFromHeaders, isTrustedReceiptUrl } from "@/lib/server-security";
import { isCustomerEligibleForTrial, recordUsedTrialPhones } from "@/lib/trial-eligibility";
import { getCachedCustomTariffs, getCachedHiddenTariffNames } from "@/lib/cache";
import { isTariffHidden } from "@/lib/tariff-visibility";
import {
  buildFixedMenuPayload,
  dateFromIsoYmd,
  findCustomTariffByName,
  getAvailableDatesForCustomTariff,
  getFixedDishesForDay,
  isFixedMenuCustomTariff,
  isOwnSelectableCustomTariff,
  parseCustomFixedDayId,
  parseCustomOwnSelectableDayId,
  parseCustomSelectableDateDayId,
  toTariffWithConfig,
  usesConcreteDates,
  type CustomTariff,
  type TariffWithConfig,
} from "@/lib/custom-tariffs";
import { validatePromoInDb } from "@/lib/promo-server";
import type { PromoCalcItemInput } from "@/lib/promo-logic";

export type StandardSelections = Record<string, number>;

export type OrderCartDay = {
  dayId: string;
  items?: IndivDishQuantity[];
  selectedCount: number;
  selections?: StandardSelections;
  isCustomMode?: boolean;
};

export type OrderCartData = {
  days: OrderCartDay[];
  packageLimit: number;
  packageType: PackageType;
  totalDays: number;
  extraKcal?: number;
  city?: CityId;
};

export type SubmitOrderResult =
  | {
      ok: true;
      orderId: string;
      userId: string;
    }
  | {
      message: string;
      ok: false;
      status: number;
    };

/** One assembled package coming from the multi-order cart. */
export type CartOrderInput = {
  cartData: OrderCartData;
  deliveryDate: Date | string;
  unitPrice: number;
  /** How many identical copies of this package to create. */
  quantity: number;
};

export type SubmitOrdersResult =
  | {
      ok: true;
      orderIds: string[];
      orderCount: number;
      userId: string;
      pageUrl?: string;
    }
  | {
      message: string;
      ok: false;
      status: number;
      code?: string;
      /**
       * Orders persisted before the failure. The batch is fully transactional,
       * so this is always 0 — either every order commits or none do.
       */
      createdCount: number;
    };

/** Hard ceiling on copies of a single package (mirrors orderStore) and total batch size. */
const MAX_CART_ITEM_QUANTITY = 50;
const MAX_CART_ITEMS = 15;
const MAX_TOTAL_BATCH_ORDERS = 50;

/** The validated checkout payload (output of the zod schema). */
type CheckoutData = ReturnType<typeof checkoutSchema.parse>;

/**
 * A fully validated, DB-ready order. Everything in here has already passed
 * validation and the (read-only) delivery-date / menu checks, so persisting it
 * only requires the write queries inside the transaction.
 */
type PreparedOrder = {
  validatedData: CheckoutData;
  sanitizedCartData: OrderCartData;
  resolvedDeliveryDate: Date;
  deliveryDays: PreparedOrderDay[];
  paymentMethod: CheckoutData["paymentMethod"];
  totalPrice: number;
  undiscountedPrice: number;
  expectedFiatDays: number;
  expectedFiatPrice: number;
  expectedUndiscountedFiatPrice: number;
  usedTrialDiscount: boolean;
  isCustomTariff?: boolean;
  allowPromoCode?: boolean;
  promoCode?: string | null;
  promoDiscount?: number;
  cityId: CityId;
};

type DbClient = Prisma.TransactionClient | typeof prisma;

/**
 * Checks whether a customer (by session and/or guest phone) qualifies for the
 * one-time new-client 2-day trial discount without exposing any customer PII.
 */
export async function checkPhoneTrialEligibilityAction(
  rawPhone: string,
): Promise<{ eligible: boolean }> {
  const headersList = await headers();
  const ip = getClientIpFromHeaders(headersList);
  if (!trialCheckLimiter.check(`trial:${ip}`)) {
    return { eligible: false };
  }

  const normalized = normalizePhone((rawPhone || "").trim());
  if (!isValidUkrainianPhone(normalized)) {
    return { eligible: false };
  }

  const userId = await resolveAuthenticatedUserId();
  const eligible = await isCustomerEligibleForTrial(prisma, userId, normalized);
  return { eligible };
}

type PreparedOrderDay = {
  deliveryDate: Date;
  weekday: number;
  menuId: string;
  items: OrderCartDay;
  menuSnapshot: Prisma.JsonValue;
};

function sanitizeCartData(
  cartData: OrderCartData,
  customConfig: CustomTariff | null = null,
): OrderCartData {
  if (!isOrderablePackageType(cartData.packageType) && !customConfig) {
    throw new Error(`Unsupported package type: ${cartData.packageType}`);
  }

  // CRITICAL: Calculate server-side package limit - NEVER trust client's packageLimit
  const { limit: serverPackageLimit, exact } = getPackageLimit(
    cartData.packageType,
    customConfig,
  );

  // For custom fixed tariffs, derive exact fixed items server-side (never trust client items)
  if (customConfig && isFixedMenuCustomTariff(customConfig)) {
    const days = (Array.isArray(cartData.days) ? cartData.days : [])
      .filter((day) => day && typeof day.dayId === "string" && (day.dayId || "").trim().length > 0)
      .map((day) => {
        const cleanId = day.dayId.trim();
        const parsed = parseCustomFixedDayId(cleanId);
        if (!parsed || parsed.tariffId !== customConfig.id) {
          return null;
        }
        const dishesList = getFixedDishesForDay(customConfig, {
          ymd: parsed.ymd,
          dayOfWeek: parsed.dayOfWeek,
        });
        if (dishesList.length === 0) return null;
        const payload = buildFixedMenuPayload(dishesList, customConfig.dishListStyle);
        return {
          dayId: cleanId,
          isCustomMode: true,
          items: payload.items,
          selectedCount: payload.selectedCount,
        };
      })
      .filter((day): day is NonNullable<typeof day> => day !== null);

    return {
      days,
      packageLimit: serverPackageLimit,
      packageType: customConfig.name,
      totalDays: days.length,
    };
  }

  // Validate that client-provided limit matches server calculation
  if (cartData.packageLimit !== serverPackageLimit) {
    throw new Error(
      `Package limit mismatch: client sent ${cartData.packageLimit}, server expects ${serverPackageLimit} for ${cartData.packageType}`
    );
  }

  // For Sushka packages (XS and S), bypass strict dish selection validation
  if (!customConfig && cartData.packageType.includes("Sushka")) {
    const isSushkaXS = cartData.packageType === "Sushka XS";
    const limit = isSushkaXS ? 3 : 4;

    const days = (Array.isArray(cartData.days) ? cartData.days : [])
      .filter((day) => day && typeof day.dayId === "string" && (day.dayId || '').trim().length > 0)
      .map((day) => {
        const selections: StandardSelections = {
          breakfast: 0,
          lunch: 0,
          dinner: 0,
        };
        if (!isSushkaXS) {
          selections.snack = 0;
        }

        return {
          dayId: (day.dayId || '').trim(),
          selectedCount: limit,
          selections,
        };
      });

    return {
      days,
      packageLimit: serverPackageLimit,
      packageType: cartData.packageType,
      totalDays: days.length,
    };
  }

  const indivPackage = isIndivPackage(cartData.packageType);
  const days = Array.isArray(cartData.days)
    ? cartData.days.filter((day) => {
        if (!day || typeof day.dayId !== "string" || !(day.dayId || '').trim()) {
          return false;
        }

        const isCustom = isAlwaysCustomPackage(cartData.packageType, customConfig) || day.isCustomMode;

        if (isCustom) {
          if (!Array.isArray(day.items)) {
            return false;
          }

          const normalizedItems = day.items.filter(
            (item) =>
              !!item &&
              typeof item.dishId === "string" &&
              (item.dishId || '').trim().length > 0 &&
              Number.isInteger(item.quantity) &&
              item.quantity > 0,
          );

          const totalQuantity = normalizedItems.reduce((sum, item) => sum + item.quantity, 0);

          // Validation logic based on 'exact' flag
          if (exact) {
            if (totalQuantity !== serverPackageLimit) return false;
          } else {
            // Non-exact (Indiv): min 1, max serverPackageLimit
            if (totalQuantity < 1 || totalQuantity > serverPackageLimit) return false;
          }

          // Max 3 of same dish only for Indiv package
          if (indivPackage && normalizedItems.some(item => item.quantity > 3)) {
             return false;
          }

          return day.selectedCount === totalQuantity;
        }

        if (!day.selections || typeof day.selections !== "object" || Array.isArray(day.selections)) {
          return false;
        }

        const normalizedSelections = Object.entries(day.selections).filter(
          ([category, index]) => (category || '').trim().length > 0 && Number.isInteger(index) && index >= 0,
        );

        // For non-Indiv packages: must match exact server-calculated package limit
        return normalizedSelections.length === serverPackageLimit && day.selectedCount === serverPackageLimit;
      })
    : [];

  return {
    days: days.map((day) => {
      const isCustom = isAlwaysCustomPackage(cartData.packageType, customConfig) || day.isCustomMode;
      if (isCustom) {
        return {
          dayId: day.dayId,
          isCustomMode: day.isCustomMode,
          items: (day.items ?? [])
            .filter(
              (item) =>
                typeof item.dishId === "string" &&
                (item.dishId || '').trim().length > 0 &&
                Number.isInteger(item.quantity) &&
                item.quantity > 0,
            )
            .map((item) => ({
              dishId: item.dishId,
              quantity: item.quantity,
            })),
          selectedCount: day.selectedCount,
        };
      }

      return {
        dayId: day.dayId,
        selectedCount: day.selectedCount,
        selections: day.selections ?? {},
      };
    }),
    packageLimit: serverPackageLimit, // Use server-calculated limit, not client's
    packageType: cartData.packageType,
    totalDays: days.length,
    extraKcal:
      cartData.packageType === "Sport" &&
      typeof cartData.extraKcal === "number" &&
      cartData.extraKcal > 0
        ? Math.min(Math.max(0, Math.floor(Math.round(cartData.extraKcal) / 100) * 100), 1000)
        : undefined,
  };
}

const MONOBANK_URL_CACHE_TTL_MS = 15 * 60 * 1000;
const monobankInvoiceUrlCache = new Map<string, { pageUrl: string; expiresAt: number }>();

function cacheMonobankUrl(key: string, pageUrl: string) {
  const now = Date.now();
  for (const [k, v] of monobankInvoiceUrlCache.entries()) {
    if (v.expiresAt <= now) monobankInvoiceUrlCache.delete(k);
  }
  monobankInvoiceUrlCache.set(key, { pageUrl, expiresAt: now + MONOBANK_URL_CACHE_TTL_MS });
}

function resolveSubmittedPaymentFields(params: {
  packageType: string;
  requestedMethod: string;
  fiatPrice: number;
  balanceDaysToUse: number;
  promoDiscount?: number;
}): { isPaid: boolean; paymentMethod: string } {
  if (isIndivPackage(params.packageType)) {
    return {
      isPaid: false,
      paymentMethod: params.requestedMethod === "balance" ? "cash" : (params.requestedMethod || "cash"),
    };
  }
  if (params.fiatPrice === 0 && (params.promoDiscount ?? 0) > 0 && params.balanceDaysToUse === 0) {
    return { isPaid: true, paymentMethod: "promo" };
  }
  if (params.balanceDaysToUse > 0 && params.fiatPrice === 0) {
    return { isPaid: true, paymentMethod: "balance" };
  }
  return {
    isPaid: false,
    paymentMethod: params.requestedMethod || "cash",
  };
}

function validateDayDishesAgainstMenu(
  day: OrderCartDay,
  menuDishes: unknown,
  packageType: string,
): boolean {
  if (Array.isArray(day.items) && day.items.length > 0) {
    return day.items.every((item) => {
      const sep = (item.dishId || "").lastIndexOf(":");
      if (sep <= 0 || sep === item.dishId.length - 1) return false;
      const cat = item.dishId.slice(0, sep);
      const idx = Number(item.dishId.slice(sep + 1));
      return resolveMenuDishEntry(menuDishes, packageType, cat, idx) !== null;
    });
  }
  if (day.selections) {
    return Object.entries(day.selections).every(
      ([cat, idx]) => resolveMenuDishEntry(menuDishes, packageType, cat, idx) !== null,
    );
  }
  return false;
}

type ServerDeliveryDaysResult =
  | { ok: true; days: PreparedOrderDay[] }
  | { ok: false; message: string };

async function resolveServerDeliveryDays(
  sanitizedCartData: OrderCartData,
  orderingMode?: string,
  customConfig: CustomTariff | null = null,
): Promise<ServerDeliveryDaysResult> {
  const uniqueIds = [...new Set(sanitizedCartData.days.map((d) => d.dayId))];
  if (uniqueIds.length === 0 || uniqueIds.length !== sanitizedCartData.days.length) {
    return { ok: false, message: "Не вдалося визначити дні доставки." };
  }

  const reference = new Date();
  const closedDeliveryDates = await getClosedDeliveryDates();

  if (customConfig) {
    const availableSlots = getAvailableDatesForCustomTariff(
      customConfig,
      orderingMode,
      reference,
      closedDeliveryDates,
    );
    const concrete = usesConcreteDates(customConfig);

    if (isFixedMenuCustomTariff(customConfig)) {
      const resolved: PreparedOrderDay[] = [];
      const seenDates = new Set<string>();

      for (const day of sanitizedCartData.days) {
        const parsed = parseCustomFixedDayId(day.dayId);
        if (!parsed || parsed.tariffId !== customConfig.id) {
          return { ok: false, message: "Некоректний набір меню для обраного тарифу." };
        }
        const matchedSlot = concrete
          ? availableSlots.find((s) => s.ymd === parsed.ymd)
          : availableSlots.find((s) => s.dayOfWeek === parsed.dayOfWeek);

        if (!matchedSlot) {
          return {
            ok: false,
            message:
              "Один із обраних днів доставки вже закритий (дедлайн минув) або недоступний для цього тарифу.",
          };
        }

        if (seenDates.has(matchedSlot.ymd)) {
          return { ok: false, message: "Обрано дублюючі дати доставки." };
        }
        seenDates.add(matchedSlot.ymd);

        const dishesList = getFixedDishesForDay(customConfig, {
          ymd: matchedSlot.ymd,
          dayOfWeek: matchedSlot.dayOfWeek,
        });
        if (dishesList.length === 0) {
          return { ok: false, message: "Для обраного дня не налаштовано склад страв." };
        }
        const payload = buildFixedMenuPayload(dishesList, customConfig.dishListStyle);
        const deliveryDate = concrete
          ? dateFromIsoYmd(matchedSlot.ymd)
          : dateForMenuDayOfWeek(matchedSlot.dayOfWeek, reference, orderingMode);
        if (!deliveryDate) {
          return { ok: false, message: "Не вдалося визначити дату доставки." };
        }

        resolved.push({
          deliveryDate,
          weekday: matchedSlot.dayOfWeek,
          menuId: day.dayId,
          items: {
            ...day,
            items: payload.items,
            selectedCount: payload.selectedCount,
            isCustomMode: true,
          },
          menuSnapshot: payload.dishes as unknown as Prisma.JsonValue,
        });
      }

      resolved.sort((left, right) => left.deliveryDate.getTime() - right.deliveryDate.getTime());
      return { ok: true, days: resolved };
    }

    // Custom tariff with its OWN selectable menu (not bound to Template)
    if (isOwnSelectableCustomTariff(customConfig)) {
      const resolved: PreparedOrderDay[] = [];
      const seenDates = new Set<string>();

      for (const day of sanitizedCartData.days) {
        const parsed = parseCustomOwnSelectableDayId(day.dayId);
        if (!parsed || parsed.tariffId !== customConfig.id) {
          return { ok: false, message: "Некоректний набір меню для обраного тарифу." };
        }
        const matchedSlot = concrete
          ? availableSlots.find((s) => s.ymd === parsed.ymd)
          : availableSlots.find((s) => s.dayOfWeek === parsed.dayOfWeek);

        if (!matchedSlot) {
          return {
            ok: false,
            message:
              "Один із обраних днів доставки вже закритий (дедлайн минув) або недоступний для цього тарифу.",
          };
        }

        if (seenDates.has(matchedSlot.ymd)) {
          return { ok: false, message: "Обрано дублюючі дати доставки." };
        }
        seenDates.add(matchedSlot.ymd);

        const dishesList = getFixedDishesForDay(customConfig, {
          ymd: matchedSlot.ymd,
          dayOfWeek: matchedSlot.dayOfWeek,
        });
        if (dishesList.length === 0) {
          return { ok: false, message: "Для обраного дня не налаштовано склад страв." };
        }
        const payload = buildFixedMenuPayload(dishesList, customConfig.dishListStyle);
        if (!validateDayDishesAgainstMenu(day, payload.dishes, sanitizedCartData.packageType)) {
          return {
            ok: false,
            message: "Одна з обраних страв більше недоступна в меню. Оновіть вибір на головній сторінці.",
          };
        }

        const deliveryDate = concrete
          ? dateFromIsoYmd(matchedSlot.ymd)
          : dateForMenuDayOfWeek(matchedSlot.dayOfWeek, reference, orderingMode);
        if (!deliveryDate) {
          return { ok: false, message: "Не вдалося визначити дату доставки." };
        }

        resolved.push({
          deliveryDate,
          weekday: matchedSlot.dayOfWeek,
          menuId: day.dayId,
          items: day,
          menuSnapshot: payload.dishes as unknown as Prisma.JsonValue,
        });
      }

      resolved.sort((left, right) => left.deliveryDate.getTime() - right.deliveryDate.getTime());
      return { ok: true, days: resolved };
    }

    // Custom selectable tariff (uses Template menus)
    if (concrete) {
      const parsedDays = sanitizedCartData.days.map((day) => ({
        day,
        parsed: parseCustomSelectableDateDayId(day.dayId),
      }));
      if (parsedDays.some((entry) => !entry.parsed)) {
        return { ok: false, message: "Некоректний набір меню для обраного тарифу." };
      }
      const templateIds = [
        ...new Set(parsedDays.map((entry) => entry.parsed!.templateMenuId)),
      ];
      const rows = await prisma.menu.findMany({
        where: { id: { in: templateIds } },
        select: { id: true, dayOfWeek: true, dishes: true, packageType: true },
      });
      const menuById = new Map(rows.map((row) => [row.id, row]));
      const resolved: PreparedOrderDay[] = [];
      const seenDates = new Set<string>();

      for (const { day, parsed } of parsedDays) {
        const info = parsed!;
        const menu = menuById.get(info.templateMenuId);
        if (
          !menu ||
          menu.packageType !== "Template" ||
          menu.dayOfWeek !== info.dayOfWeek
        ) {
          return { ok: false, message: "Некоректний набір меню для обраного тарифу." };
        }
        const matchedSlot = availableSlots.find((s) => s.ymd === info.ymd);
        if (!matchedSlot) {
          return {
            ok: false,
            message:
              "Один із обраних днів доставки вже закритий (дедлайн минув) або недоступний для цього тарифу.",
          };
        }
        if (seenDates.has(info.ymd)) {
          return { ok: false, message: "Обрано дублюючі дати доставки." };
        }
        seenDates.add(info.ymd);

        if (!validateDayDishesAgainstMenu(day, menu.dishes, sanitizedCartData.packageType)) {
          return {
            ok: false,
            message: "Одна з обраних страв більше недоступна в меню. Оновіть вибір на головній сторінці.",
          };
        }

        const deliveryDate = dateFromIsoYmd(info.ymd);
        if (!deliveryDate) {
          return { ok: false, message: "Не вдалося визначити дату доставки." };
        }

        resolved.push({
          deliveryDate,
          weekday: info.dayOfWeek,
          menuId: day.dayId,
          items: day,
          menuSnapshot: menu.dishes,
        });
      }

      resolved.sort((left, right) => left.deliveryDate.getTime() - right.deliveryDate.getTime());
      return { ok: true, days: resolved };
    }

    // Custom selectable tariff on week_days: validate against Template + allowedWeekdays
    const rows = await prisma.menu.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, dayOfWeek: true, dishes: true, packageType: true },
    });
    if (rows.length !== uniqueIds.length) {
      return { ok: false, message: "Один із вибраних днів меню більше недоступний. Оновіть сторінку." };
    }
    const menuById = new Map(rows.map((row) => [row.id, row]));
    const resolved: PreparedOrderDay[] = [];
    for (const day of sanitizedCartData.days) {
      const menu = menuById.get(day.dayId);
      if (
        !menu ||
        menu.packageType !== "Template" ||
        !availableSlots.some((s) => s.dayOfWeek === menu.dayOfWeek)
      ) {
        return {
          ok: false,
          message:
            "Один із обраних днів доставки вже закритий (дедлайн минув) або недоступний для цього тарифу.",
        };
      }
      if (!validateDayDishesAgainstMenu(day, menu.dishes, sanitizedCartData.packageType)) {
        return {
          ok: false,
          message: "Одна з обраних страв більше недоступна в меню. Оновіть вибір на головній сторінці.",
        };
      }
      resolved.push({
        deliveryDate: dateForMenuDayOfWeek(menu.dayOfWeek, reference, orderingMode),
        weekday: menu.dayOfWeek,
        menuId: menu.id,
        items: day,
        menuSnapshot: menu.dishes,
      });
    }
    if (new Set(resolved.map((day) => day.weekday)).size !== resolved.length) {
      return { ok: false, message: "Обрано дублюючі дні тижня." };
    }
    resolved.sort((left, right) => left.deliveryDate.getTime() - right.deliveryDate.getTime());
    return { ok: true, days: resolved };
  }

  const rows = await prisma.menu.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, dayOfWeek: true, dishes: true, packageType: true },
  });

  if (rows.length !== uniqueIds.length) {
    return { ok: false, message: "Один із вибраних днів меню більше недоступний. Оновіть сторінку." };
  }

  const menuById = new Map(rows.map((row) => [row.id, row]));
  const expectedMenuType = sanitizedCartData.packageType.includes("Sushka")
    ? "Sushka"
    : "Template";
  const resolved: PreparedOrderDay[] = [];

  for (const day of sanitizedCartData.days) {
    const menu = menuById.get(day.dayId);
    if (
      !menu ||
      menu.packageType !== expectedMenuType ||
      !Number.isInteger(menu.dayOfWeek) ||
      menu.dayOfWeek < 1 ||
      menu.dayOfWeek > 7
    ) {
      return { ok: false, message: "Некоректний набір меню для обраного тарифу." };
    }

    if (!isDaySelectable(menu.dayOfWeek, orderingMode, reference, closedDeliveryDates)) {
      return {
        ok: false,
        message: "Один із обраних днів доставки вже закритий (вихідний або минув дедлайн). Оберіть відкриті дні на головній сторінці.",
      };
    }

    if (!hasAnyDishesInMenu(menu.dishes)) {
      return {
        ok: false,
        message: "На один із обраних днів меню відсутнє (вихідний день). Приберіть цей день із замовлення.",
      };
    }

    if (!validateDayDishesAgainstMenu(day, menu.dishes, sanitizedCartData.packageType)) {
      return {
        ok: false,
        message: "Одна з обраних страв більше недоступна в меню. Оновіть вибір на головній сторінці.",
      };
    }

    resolved.push({
      deliveryDate: dateForMenuDayOfWeek(menu.dayOfWeek, reference, orderingMode),
      weekday: menu.dayOfWeek,
      menuId: menu.id,
      items: day,
      menuSnapshot: menu.dishes,
    });
  }

  if (new Set(resolved.map((day) => day.weekday)).size !== resolved.length) {
    return { ok: false, message: "Обрано дублюючі дні тижня." };
  }

  resolved.sort((left, right) => left.deliveryDate.getTime() - right.deliveryDate.getTime());
  return { ok: true, days: resolved };
}

function normalizeDeliveryDateInput(value: Date | string): Date | null {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Resolve the authenticated user once from the auth cookie (read-only). */
async function resolveAuthenticatedUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const authToken = cookieStore.get("auth_token")?.value;
  if (!authToken) {
    return null;
  }

  try {
    return await verifyAuthToken(authToken);
  } catch (authError) {
    console.error("auth token verification failed", authError);
    return null;
  }
}

/** An incomplete Google account must finish onboarding before checkout. */
async function assertCheckoutRegistrationComplete(
  userId: string | null,
): Promise<{ ok: true } | { ok: false; message: string; status: number }> {
  if (!userId) {
    return { ok: true };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { phone: true },
  });

  if (!user) {
    return {
      ok: false,
      message: "Сесію користувача не знайдено. Увійдіть ще раз.",
      status: 401,
    };
  }

  if (isGooglePlaceholderPhone(user.phone)) {
    return {
      ok: false,
      message: "Завершіть реєстрацію перед оформленням замовлення.",
      status: 403,
    };
  }

  return { ok: true };
}

/**
 * Validate a single checkout payload and resolve everything that requires only
 * read access (zod validation, cart sanitisation, price check, delivery-date
 * resolution). No writes happen here, so a failure leaves the DB untouched —
 * which is what lets the batch be all-or-nothing.
 */
async function prepareOrderForSubmission(
  formData: FormData,
  cartData: OrderCartData,
  deliveryDate: Date | string,
  totalPrice: number,
  allowTrialDiscount: boolean = false,
  preAllocatedBalanceDays: number = 0,
): Promise<
  | { ok: true; prepared: PreparedOrder }
  | { ok: false; message: string; status: number }
> {
  // --- Server-side validation using Zod ---
  const rawData = {
    name: formData.get("name"),
    phone: normalizePhone((formData.get("phone") as string) || ""),
    address: formData.get("address"),
    comment: formData.get("comment"),
    cutlery: Number(formData.get("cutlery") ?? 0),
    paymentMethod: formData.get("paymentMethod"),
    receiptUrl: formData.get("receiptUrl") || undefined,
    sendEmailReceipt: formData.get("sendEmailReceipt") === "true",
    receiptEmail: formData.get("receiptEmail") || "",
  };

  const { cityId } = await getActiveCityContext();
  const validation = createCheckoutSchema(cityId).safeParse(rawData);

  if (!validation.success) {
    const errorMsg = validation.error.issues[0]?.message || "Помилка валідації даних";
    return { ok: false, message: errorMsg, status: 400 };
  }

  const validatedData = validation.data;
  if (!isTrustedReceiptUrl(validatedData.receiptUrl)) {
    return { ok: false, message: "Некоректне посилання на квитанцію.", status: 400 };
  }
  const paymentMethod = validatedData.paymentMethod;

  const customTariffs = await getCachedCustomTariffs();
  const customConfig = findCustomTariffByName(customTariffs, cartData.packageType);

  if (customConfig && !customConfig.isActive) {
    return {
      ok: false,
      message: `Раціон «${customConfig.title}» тимчасово недоступний для замовлення.`,
      status: 400,
    };
  }

  if (customConfig && paymentMethod === "balance") {
    return {
      ok: false,
      message: `Оплата з абонемента недоступна для тимчасового тарифу «${customConfig.title}».`,
      status: 400,
    };
  }

  let sanitizedCartData: OrderCartData;
  try {
    const baseSanitized = sanitizeCartData(cartData, customConfig);
    sanitizedCartData =
      cityId !== DEFAULT_CITY_ID ? { ...baseSanitized, city: cityId } : baseSanitized;
  } catch (error) {
    console.error("sanitizeCartData failed", error);
    return {
      ok: false,
      message: "Дані кошика некоректні. Оновіть сторінку та спробуйте ще раз.",
      status: 400,
    };
  }

  if (sanitizedCartData.totalDays < 1) {
    return {
      ok: false,
      message: "У кошику немає жодного повністю зібраного дня.",
      status: 400,
    };
  }

  const hiddenTariffs = await getCachedHiddenTariffNames();
  if (isTariffHidden(sanitizedCartData.packageType, hiddenTariffs)) {
    return {
      ok: false,
      message: `Раціон «${sanitizedCartData.packageType}» тимчасово недоступний для замовлення.`,
      status: 400,
    };
  }

  const standardTariffs = await prisma.tariff.findMany();
  const tariffs: TariffWithConfig[] = [
    ...standardTariffs.map((t) => ({ ...t, customConfig: null })),
    ...(customConfig ? [toTariffWithConfig(customConfig)] : []),
  ];
  
  // The browser may display a price, but it is not a trusted calculation
  // boundary. Always derive the full package total on the server. For a pure
  // balance order we do not need the client number for charging, but storing
  // the server value keeps all future payment paths consistent.
  const totalDishesCount = sanitizedCartData.days.reduce(
    (sum, day) =>
      sum +
      (day.items && day.items.length > 0
        ? day.items.reduce((s, it) => s + it.quantity, 0)
        : day.selectedCount),
    0,
  );

  const useTrialDiscount =
    allowTrialDiscount &&
    sanitizedCartData.totalDays === 2 &&
    !isIndivPackage(sanitizedCartData.packageType) &&
    paymentMethod !== "balance" &&
    (!customConfig || customConfig.allowTrialDiscount);

  const discountOpts = {
    isNewClientTrial: useTrialDiscount,
    customConfig,
  };

  const expectedTotalPrice = getOrderTotalUah(
    sanitizedCartData.packageType,
    sanitizedCartData.totalDays,
    tariffs,
    totalDishesCount,
    sanitizedCartData.extraKcal,
    discountOpts,
  );
  const fullBreakdown = getOrderPriceBreakdown(
    sanitizedCartData.packageType,
    sanitizedCartData.totalDays,
    tariffs,
    sanitizedCartData.extraKcal,
    discountOpts,
  );
  const effectivePreAllocatedBalance = customConfig ? 0 : Math.max(0, preAllocatedBalanceDays);
  const expectedFiatDays = Math.max(
    0,
    sanitizedCartData.totalDays - effectivePreAllocatedBalance,
  );
  let expectedFiatPrice = expectedTotalPrice;
  let expectedUndiscountedFiatPrice = fullBreakdown.originalTotal;
  if (effectivePreAllocatedBalance > 0 && !isIndivPackage(sanitizedCartData.packageType)) {
    const extraKcalPerDay =
      sanitizedCartData.packageType === "Sport" &&
      sanitizedCartData.extraKcal &&
      sanitizedCartData.extraKcal > 0
        ? getSportExtraDailyPrice(sanitizedCartData.extraKcal)
        : 0;
    const balExtra =
      extraKcalPerDay * Math.min(effectivePreAllocatedBalance, sanitizedCartData.totalDays);
    if (expectedFiatDays === 0) {
      expectedFiatPrice = balExtra;
      expectedUndiscountedFiatPrice = balExtra;
    } else {
      const fiatBreakdown = getOrderPriceBreakdown(
        sanitizedCartData.packageType,
        expectedFiatDays,
        tariffs,
        sanitizedCartData.extraKcal,
      );
      expectedFiatPrice = fiatBreakdown.finalTotal + balExtra;
      expectedUndiscountedFiatPrice = fiatBreakdown.originalTotal + balExtra;
    }
  }

  if (paymentMethod !== "balance") {
    if (
      typeof totalPrice !== "number" ||
      !Number.isInteger(totalPrice) ||
      totalPrice !== expectedTotalPrice
    ) {
      console.error("[PRICE MISMATCH DEBUG]", {
        packageType: sanitizedCartData.packageType,
        totalDays: sanitizedCartData.totalDays,
        clientTotalPrice: totalPrice,
        expectedTotalPrice,
        useTrialDiscount,
        tariffs: tariffs.map(t => ({ name: t.name, basePrice: t.basePrice })),
      });
      return {
        ok: false,
        message: "Сума замовлення не збігається з кошиком. Оновіть сторінку та спробуйте ще раз.",
        status: 400,
      };
    }
  }

  const orderingMode = await resolveEffectiveOrderingMode();
  if (orderingMode === "FORCE_CLOSED") {
    return {
      ok: false,
      message: "Наразі прийом замовлень тимчасово призупинено адміністратором.",
      status: 400,
    };
  }

  const submittedDeliveryDate = normalizeDeliveryDateInput(deliveryDate);
  const deliveryResolution = await resolveServerDeliveryDays(
    sanitizedCartData,
    orderingMode,
    customConfig,
  );
  if (!deliveryResolution.ok) {
    return {
      ok: false,
      message: deliveryResolution.message,
      status: 400,
    };
  }
  const deliveryDays = deliveryResolution.days;
  const serverDeliveryDate = deliveryDays[0]?.deliveryDate ?? null;

  if (!submittedDeliveryDate || !serverDeliveryDate) {
    return {
      ok: false,
      message: "Не вдалося визначити дату доставки.",
      status: 400,
    };
  }

  if (kyivCalendarDateKey(submittedDeliveryDate) !== kyivCalendarDateKey(serverDeliveryDate)) {
    return {
      ok: false,
      message: "Дата доставки не збігається з вибраними днями. Оновіть сторінку та спробуйте ще раз.",
      status: 400,
    };
  }

  return {
    ok: true,
    prepared: {
      validatedData,
      sanitizedCartData,
      resolvedDeliveryDate: serverDeliveryDate,
      deliveryDays,
      paymentMethod,
      totalPrice: expectedTotalPrice,
      undiscountedPrice: fullBreakdown.originalTotal,
      expectedFiatDays,
      expectedFiatPrice,
      expectedUndiscountedFiatPrice,
      usedTrialDiscount: useTrialDiscount,
      isCustomTariff: Boolean(customConfig),
      allowPromoCode: customConfig ? customConfig.allowPromoCode : true,
      cityId,
    },
  };
}

/**
 * Persist ONE prepared order using the supplied transaction client. This must
 * only ever run inside a `prisma.$transaction` callback — it performs all the
 * writes (balance deduction, user upsert, order create) but no external I/O.
 *
 * Balance is read and deducted inside the transaction so that, when several
 * orders for the same package are created in a single batch, each order sees
 * the days already consumed by the previous ones.
 */
async function persistOrderInTransaction(
  tx: Prisma.TransactionClient,
  prepared: PreparedOrder,
  userId: string | null,
): Promise<{ order: Order; user: User }> {
  const {
    validatedData,
    sanitizedCartData,
    resolvedDeliveryDate,
    deliveryDays,
    paymentMethod,
    totalPrice,
  } = prepared;
  // --- Start: Split Payment Calculation (inside the transaction) ---
  let balanceDaysToUse = 0;
  let balanceTotalDays = 0;
  let fiatPrice = totalPrice;

  if (userId && !isIndivPackage(sanitizedCartData.packageType) && !prepared.isCustomTariff) {
    const userBalance = await tx.userBalance.findUnique({
      where: {
        userId_packageId: {
          userId,
          packageId: sanitizedCartData.packageType,
        },
      },
    });

    if (userBalance) {
      balanceTotalDays = userBalance.totalDays;
      const availableDays = Math.max(0, userBalance.totalDays - userBalance.usedDays);
      balanceDaysToUse = Math.min(availableDays, sanitizedCartData.totalDays);
      const fiatDays = sanitizedCartData.totalDays - balanceDaysToUse;

      const balanceExtraKcalSurcharge =
        sanitizedCartData.packageType === "Sport" &&
        sanitizedCartData.extraKcal &&
        sanitizedCartData.extraKcal > 0
          ? getSportExtraDailyPrice(sanitizedCartData.extraKcal) * balanceDaysToUse
          : 0;

      if (fiatDays <= 0) {
        fiatPrice = balanceExtraKcalSurcharge;
      } else {
        const tariffs = await prisma.tariff.findMany();
        const totalDishesCount = sanitizedCartData.days.reduce(
          (sum, day) =>
            sum +
            (day.items && day.items.length > 0
              ? day.items.reduce((s, it) => s + it.quantity, 0)
              : day.selectedCount),
          0,
        );
        fiatPrice =
          getOrderTotalUah(
            sanitizedCartData.packageType,
            fiatDays,
            tariffs,
            totalDishesCount,
            sanitizedCartData.extraKcal,
          ) + balanceExtraKcalSurcharge;
      }
    }

    // When the customer explicitly pays from their subscription balance, it
    // MUST cover the whole order (no remaining fiat surcharge). Do NOT silently fall
    // back to a partly-unpaid fiat order — abort the transaction so nothing is created.
    if (paymentMethod === "balance" && (balanceDaysToUse < sanitizedCartData.totalDays || fiatPrice > 0)) {
      throw new Error("INSUFFICIENT_BALANCE");
    }
  }
  // --- End: Split Payment Calculation ---

  const appliedPromoDiscount =
    prepared.promoDiscount && prepared.promoDiscount > 0
      ? Math.min(prepared.promoDiscount, Math.max(0, fiatPrice))
      : 0;
  if (appliedPromoDiscount > 0) {
    fiatPrice = Math.max(0, fiatPrice - appliedPromoDiscount);
  }
  const promoNoteTag =
    appliedPromoDiscount > 0 && prepared.promoCode
      ? `[Промокод: ${prepared.promoCode} (-${appliedPromoDiscount} ₴)]`
      : "";

  // 1. Deduct balance if used — atomic and race-safe.
  if (balanceDaysToUse > 0 && userId) {
    // Conditional update: succeeds only while there are still enough unused days
    // at the moment of the write (usedDays + balanceDaysToUse <= totalDays). The
    // row-level lock serialises concurrent submits, so two tabs / a double click
    // / a webhook replay can never push usedDays past totalDays or drive the
    // balance negative. count !== 1 ⇒ the days were consumed concurrently ⇒
    // abort the whole transaction (INSUFFICIENT_BALANCE) rather than over-deduct
    // or silently create a fiat order.
    const deduction = await tx.userBalance.updateMany({
      where: {
        userId,
        packageId: sanitizedCartData.packageType,
        usedDays: { lte: balanceTotalDays - balanceDaysToUse },
      },
      data: {
        usedDays: {
          increment: balanceDaysToUse,
        },
      },
    });

    if (deduction.count !== 1) {
      throw new Error("INSUFFICIENT_BALANCE");
    }
  }

  if (userId) {
    const currentUser = await tx.user.findUnique({
      where: {
        id: userId,
      },
    });

    if (currentUser) {
      const existingUser = await tx.user.findUnique({
        where: {
          phone: validatedData.phone,
        },
      });

      if (existingUser && existingUser.id !== userId) {
        if (
          !existingUser.chatId &&
          !existingUser.googleId &&
          !existingUser.email &&
          currentUser.chatId
        ) {
          throw new Error("PHONE_IN_USE_BY_GUEST_PROFILE");
        }
        throw new Error("PHONE_IN_USE_BY_ANOTHER_ACCOUNT");
      }

      // Trial eligibility guard inside transaction if this order applied the 2-day discount
      if (prepared.usedTrialDiscount && balanceDaysToUse > 0) {
        // Subscription balance takes precedence over fiat trial discount
        throw new Error("TRIAL_NOT_ELIGIBLE");
      }

      // If an already-used/ordered account switches phone on checkout, lock the old phone too
      if (currentUser.phone !== validatedData.phone) {
        const wasEligibleBefore = await isCustomerEligibleForTrial(tx, userId, currentUser.phone);
        if (!wasEligibleBefore) {
          await recordUsedTrialPhones(tx, [currentUser.phone], "phone_change");
        }
      }

      const user = await tx.user.update({
        where: {
          id: userId,
        },
        data: {
          address: mergeCheckoutAddressIntoSaved(currentUser.address, validatedData.address),
          defaultCutlery: String(validatedData.cutlery),
          ...(prepared.isCustomTariff ? {} : { defaultPackage: sanitizedCartData.packageType }),
          name: validatedData.name,
          notes: validatedData.comment || null,
          phone: validatedData.phone,
        },
      });

      const extraKcalNote =
        sanitizedCartData.extraKcal && sanitizedCartData.extraKcal > 0
          ? `[Калораж: ${2400 + sanitizedCartData.extraKcal} ккал (+${sanitizedCartData.extraKcal} ккал/день)]`
          : "";
      const finalNotes = prependCityOrderTag(
        [validatedData.comment, extraKcalNote, promoNoteTag].filter(Boolean).join(" ").trim() || null,
        prepared.cityId,
      );
      const rememberedDeliveryTime = await findRememberedDeliveryTimeForUser(userId, tx);

      const resolvedPayment = resolveSubmittedPaymentFields({
        packageType: sanitizedCartData.packageType,
        requestedMethod: paymentMethod,
        fiatPrice,
        balanceDaysToUse,
        promoDiscount: appliedPromoDiscount,
      });

      const order = await tx.order.create({
        data: {
          deliveryAddress: validatedData.address || null,
          deliveryDate: resolvedDeliveryDate,
          deliveryTime: rememberedDeliveryTime,
          cutlery: validatedData.cutlery,
          sendEmailReceipt: validatedData.sendEmailReceipt ?? false,
          receiptEmail: validatedData.receiptEmail || null,
          receiptUrl: validatedData.receiptUrl || null,
          items: sanitizedCartData,
          notes: finalNotes,
          packageType: sanitizedCartData.packageType,
          price: fiatPrice,
          promoCode: appliedPromoDiscount > 0 && prepared.promoCode ? prepared.promoCode : null,
          promoDiscount: appliedPromoDiscount,
          balanceDaysUsed: balanceDaysToUse,
          isPaid: resolvedPayment.isPaid,
          paymentMethod: resolvedPayment.paymentMethod,
          status: "new",
          userId,
          days: {
            create: deliveryDays.map((day) => ({
              deliveryDate: day.deliveryDate,
              deliveryTime: rememberedDeliveryTime,
              weekday: day.weekday,
              menuId: day.menuId,
              items: day.items as unknown as Prisma.InputJsonValue,
              menuSnapshot: day.menuSnapshot as Prisma.InputJsonValue,
            })),
          },
        },
      });

      if (!isUnpaidPlataOrder(order)) {
        await enqueueOutboxJob(tx, "SYNC_CRM_ORDER", { orderId: order.id });
      }

      return { order, user };
    }
  }

  const existingUser = await tx.user.findUnique({
    where: {
      phone: validatedData.phone,
    },
  });

  // A guest checkout (userId === null) must NOT be able to take over a phone
  // that already belongs to a registered Telegram or Google account. Without this guard a
  // guest could overwrite a real client's profile (name, address, …) and attach
  // their order to that account simply by entering the client's phone number.
  // Mirrors the same protection in the authenticated branch above.
  if (existingUser && (existingUser.chatId || existingUser.googleId || existingUser.email)) {
    throw new Error("PHONE_IN_USE_BY_TELEGRAM_USER");
  }

  const user = existingUser
    ? await tx.user.update({
        where: {
          id: existingUser.id,
        },
        data: {
          address: mergeCheckoutAddressIntoSaved(existingUser.address, validatedData.address),
          defaultCutlery: String(validatedData.cutlery),
          ...(prepared.isCustomTariff ? {} : { defaultPackage: sanitizedCartData.packageType }),
          name: validatedData.name,
          notes: validatedData.comment || null,
        },
      })
    : await tx.user.create({
        data: {
          address: validatedData.address || null,
          defaultCutlery: String(validatedData.cutlery),
          defaultPackage: prepared.isCustomTariff ? null : sanitizedCartData.packageType,
          name: validatedData.name,
          notes: validatedData.comment || null,
          phone: validatedData.phone,
        },
      });

  const guestExtraKcalNote =
    sanitizedCartData.extraKcal && sanitizedCartData.extraKcal > 0
      ? `[Калораж: ${2400 + sanitizedCartData.extraKcal} ккал (+${sanitizedCartData.extraKcal} ккал/день)]`
      : "";
  const guestFinalNotes = prependCityOrderTag(
    [validatedData.comment, guestExtraKcalNote, promoNoteTag].filter(Boolean).join(" ").trim() || null,
    prepared.cityId,
  );
  const rememberedDeliveryTime = existingUser
    ? await findRememberedDeliveryTimeForUser(user.id, tx)
    : null;

  const guestPayment = resolveSubmittedPaymentFields({
    packageType: sanitizedCartData.packageType,
    requestedMethod: paymentMethod,
    fiatPrice,
    balanceDaysToUse,
    promoDiscount: appliedPromoDiscount,
  });

  const order = await tx.order.create({
    data: {
      deliveryAddress: validatedData.address || null,
      deliveryDate: resolvedDeliveryDate,
      deliveryTime: rememberedDeliveryTime,
      cutlery: validatedData.cutlery,
      sendEmailReceipt: validatedData.sendEmailReceipt ?? false,
      receiptEmail: validatedData.receiptEmail || null,
      receiptUrl: validatedData.receiptUrl || null,
      items: sanitizedCartData,
      notes: guestFinalNotes,
      packageType: sanitizedCartData.packageType,
      price: fiatPrice,
      promoCode: appliedPromoDiscount > 0 && prepared.promoCode ? prepared.promoCode : null,
      promoDiscount: appliedPromoDiscount,
      balanceDaysUsed: balanceDaysToUse,
      isPaid: guestPayment.isPaid,
      paymentMethod: guestPayment.paymentMethod,
      status: "new",
      userId: user.id,
      days: {
        create: deliveryDays.map((day) => ({
          deliveryDate: day.deliveryDate,
          deliveryTime: rememberedDeliveryTime,
          weekday: day.weekday,
          menuId: day.menuId,
          items: day.items as unknown as Prisma.InputJsonValue,
          menuSnapshot: day.menuSnapshot as Prisma.InputJsonValue,
        })),
      },
    },
  });

  if (!isUnpaidPlataOrder(order)) {
    await enqueueOutboxJob(tx, "SYNC_CRM_ORDER", { orderId: order.id });
  }

  return { order, user };
}

/**
 * Fire the external side-effects for a committed order. MUST run AFTER the
 * Prisma transaction has committed — these calls (Telegram, Google Sheets) are
 * not part of the DB transaction and their failures never roll back an order.
 */
async function dispatchOrderSideEffects(
  order: Order,
  user: User,
  _validatedData: CheckoutData,
  _sanitizedCartData: OrderCartData,
): Promise<void> {
  // REACTIVE FAILSAFE: detect up-front whether the target month's spreadsheet
  // is configured. If it is missing the order has ALREADY been persisted in
  // Prisma (this runs post-commit), so we must NOT fail anything — we instead
  // flag the Telegram notification so the admin enters it manually.
  let sheetMissing = false;
  try {
    const { orderHasMissingSheetConfig } = await import("@/lib/monthlySheets");
    sheetMissing = await orderHasMissingSheetConfig(order);
  } catch (configError) {
    console.error("orderHasMissingSheetConfig failed", configError);
  }

  try {
    await sendOrderNotification(
      order,
      user,
      sheetMissing
        ? { warningPrefix: "[🔴 ТАБЛИЦА НЕ НАЙДЕНА - ВНЕСТИ ВРУЧНУЮ]" }
        : {},
    );
  } catch (telegramError) {
    console.error("sendOrderNotification failed", telegramError);
  }
}

/** Map a thrown order error to a user-facing message + HTTP status. */
function mapOrderError(error: unknown): { message: string; status: number; code?: string } {
  if (error instanceof Error) {
    if (error.message === "PHONE_IN_USE_BY_TELEGRAM_USER") {
      return {
        message:
          "Цей номер вже зареєстрований у системі (зокрема у нашому Telegram-боті). Будь ласка, увійдіть у свій акаунт — ваш кошик збережеться!",
        status: 409,
        code: "LOGIN_REQUIRED_FOR_PHONE",
      };
    }
    if (error.message === "PHONE_IN_USE_BY_GUEST_PROFILE") {
      return {
        message:
          "Цей номер уже є в базі від ваших попередніх замовлень без авторизації. Відкрийте наш Telegram-бот і натисніть «📱 Поділитися номером телефону» (команда /phone), щоб автоматично об'єднати профілі в 1 клік, і повторіть спробу.",
        status: 409,
      };
    }
    if (error.message === "PHONE_IN_USE_BY_ANOTHER_ACCOUNT") {
      return {
        message:
          "Цей номер уже належить іншому обліковому запису. Увійдіть у нього або використайте інший номер.",
        status: 409,
      };
    }
    if (error.message === "INSUFFICIENT_BALANCE") {
      return {
        message: "Недостатньо днів на балансі. Будь ласка, поповніть абонемент.",
        status: 400,
      };
    }
    if (error.message === "AUTH_REQUIRED_FOR_BALANCE") {
      return {
        message: "Для оплати з балансу необхідно авторизуватися.",
        status: 401,
      };
    }
    if (error.message === "TRIAL_NOT_ELIGIBLE") {
      return {
        message: "Знижка -15% (-10% на Сушку) на 2 пробні дні діє лише для першого замовлення. Оновіть сторінку та спробуйте ще раз.",
        status: 409,
      };
    }
    if (error.message.startsWith("PROMO_INVALID:")) {
      return {
        message: error.message.slice("PROMO_INVALID:".length).trim() || "Промокод більше недоступний.",
        status: 400,
      };
    }
  }

  console.error("submit order failed", error);

  return {
    message: "Не вдалося оформити замовлення. Спробуйте ще раз.",
    status: 500,
  };
}

async function assertTelegramIfRequired(
  userId: string | null,
  paymentMethod: string,
): Promise<{ ok: true } | { ok: false; message: string; status: number }> {
  const needsTelegram = paymentMethod === "balance";
  if (!needsTelegram) return { ok: true };
  if (!userId) return { ok: false, message: "Для цієї опції необхідно авторизуватися через Telegram.", status: 401 };
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { chatId: true } });
  if (!user?.chatId) {
    return {
      ok: false,
      message: "Для оплати з балансу необхідно прив'язати Telegram-акаунт.",
      status: 403,
    };
  }
  return { ok: true };
}

export async function submitOrders(
  formData: FormData,
  items: CartOrderInput[],
  idempotencyKey?: string,
): Promise<SubmitOrdersResult> {
  // Rate limiting to prevent spam
  const headersList = await headers();
  const ip = getClientIpFromHeaders(headersList);
  const userId = await resolveAuthenticatedUserId();
  const rateLimitId = userId || ip;

  if (!checkoutLimiter.check(rateLimitId)) {
    return {
      ok: false,
      message: "Забагато спроб оформлення замовлення. Будь ласка, зачекайте кілька хвилин перед наступною спробою.",
      status: 429,
      createdCount: 0,
    };
  }

  if (idempotencyKey !== undefined && !isValidIdempotencyKey(idempotencyKey)) {
    return {
      ok: false,
      message: "Некоректний ключ ідемпотентності.",
      status: 400,
      createdCount: 0,
    };
  }

  if (!Array.isArray(items) || items.length === 0) {
    return {
      ok: false,
      message: "Кошик порожній. Додайте хоча б один раціон.",
      status: 400,
      createdCount: 0,
    };
  }

  if (items.length > MAX_CART_ITEMS) {
    return {
      ok: false,
      message: `Максимум ${MAX_CART_ITEMS} позицій у кошику за одне замовлення.`,
      status: 400,
      createdCount: 0,
    };
  }

  // Unroll quantity: a cart item with quantity 2 becomes two identical orders.
  const unrolled: Array<{ cartData: OrderCartData; deliveryDate: Date | string; unitPrice: number }> = [];
  for (const item of items) {
    if (!item || typeof item !== "object" || !item.cartData) {
      return {
        ok: false,
        message: "Некоректні дані кошика. Оновіть сторінку та спробуйте ще раз.",
        status: 400,
        createdCount: 0,
      };
    }

    const rawQuantity = Number(item.quantity);
    const quantity =
      Number.isInteger(rawQuantity) && rawQuantity > 0
        ? Math.min(rawQuantity, MAX_CART_ITEM_QUANTITY)
        : 1;

    for (let copy = 0; copy < quantity; copy += 1) {
      unrolled.push({
        cartData: item.cartData,
        deliveryDate: item.deliveryDate,
        unitPrice: item.unitPrice,
      });
    }
  }

  if (unrolled.length > MAX_TOTAL_BATCH_ORDERS) {
    return {
      ok: false,
      message: `Максимум ${MAX_TOTAL_BATCH_ORDERS} замовлень за одне оформлення.`,
      status: 400,
      createdCount: 0,
    };
  }

  try {
    // Resolve auth once for the whole batch (same customer for every order).
    const userId = await resolveAuthenticatedUserId();

    const registrationCheck = await assertCheckoutRegistrationComplete(userId);
    if (!registrationCheck.ok) {
      return {
        ok: false,
        message: registrationCheck.message,
        status: registrationCheck.status,
        createdCount: 0,
      };
    }

    const rawPhoneForTrial = normalizePhone((formData.get("phone") as string) || "");
    const hasAnyTwoDayOrder = unrolled.some((u) => u.cartData.totalDays === 2);
    let trialRemaining = hasAnyTwoDayOrder
      ? await isCustomerEligibleForTrial(prisma, userId, rawPhoneForTrial)
      : false;

    // Also inspect user balances upfront so we only offer fiat trial discount
    // on copies that won't be partially/fully paid from a subscription balance.
    const preloadedBalances = userId
      ? await prisma.userBalance.findMany({
          where: { userId },
          select: { packageId: true, totalDays: true, usedDays: true },
        })
      : [];
    const remainingBalanceMap: Record<string, number> = {};
    for (const b of preloadedBalances) {
      remainingBalanceMap[b.packageId] = Math.max(0, b.totalDays - b.usedDays);
    }

    const batchCustomTariffs = await getCachedCustomTariffs();

    // 1) Validate & prepare EVERY order before any write. A single invalid
    //    order aborts the whole batch with nothing persisted.
    const prepared: PreparedOrder[] = [];
    for (const order of unrolled) {
      const orderCustomConfig = findCustomTariffByName(
        batchCustomTariffs,
        order.cartData.packageType,
      );
      const availBal = orderCustomConfig
        ? 0
        : (remainingBalanceMap[order.cartData.packageType] ?? 0);
      const usedBal =
        isIndivPackage(order.cartData.packageType) || orderCustomConfig
          ? 0
          : Math.min(availBal, order.cartData.totalDays);
      if (!orderCustomConfig) {
        remainingBalanceMap[order.cartData.packageType] = Math.max(0, availBal - usedBal);
      }

      const canUseTrialForCopy =
        trialRemaining &&
        usedBal === 0 &&
        order.cartData.totalDays === 2 &&
        !isIndivPackage(order.cartData.packageType) &&
        (!orderCustomConfig || orderCustomConfig.allowTrialDiscount);

      const preparation = await prepareOrderForSubmission(
        formData,
        order.cartData,
        order.deliveryDate,
        order.unitPrice,
        canUseTrialForCopy,
        usedBal,
      );

      if (!preparation.ok) {
        return {
          ok: false,
          message: preparation.message,
          status: preparation.status,
          createdCount: 0,
        };
      }

      if (preparation.prepared.usedTrialDiscount) {
        trialRemaining = false;
      }

      prepared.push(preparation.prepared);
    }

    // Optional promo code validation (server-authoritative — never trusts client discount)
    const rawPromoCode = ((formData.get("promoCode") as string | null) || "").trim();
    const promoCalcItems: PromoCalcItemInput[] = prepared.map((p) => ({
      packageType: p.sanitizedCartData.packageType,
      totalDays: p.expectedFiatDays,
      undiscountedPrice: p.expectedUndiscountedFiatPrice,
      currentFiatPrice: p.expectedFiatPrice,
      isTrialApplied: p.usedTrialDiscount,
      isIndiv: isIndivPackage(p.sanitizedCartData.packageType),
      allowPromoCode: p.allowPromoCode ?? true,
    }));

    let preValidatedPromoId: string | null = null;
    if (rawPromoCode) {
      const promoCheck = await validatePromoInDb(prisma, {
        code: rawPromoCode,
        userId,
        phone: prepared[0]?.validatedData.phone ?? rawPhoneForTrial,
        items: promoCalcItems,
      });
      if (!promoCheck.ok) {
        return {
          ok: false,
          message: promoCheck.error,
          status: 400,
          createdCount: 0,
        };
      }
      preValidatedPromoId = promoCheck.promo.id;
    }

    // Telegram gate — check if ANY order in the batch requests balance payment
    if (prepared.some((p) => p.paymentMethod === "balance" && !isIndivPackage(p.sanitizedCartData.packageType))) {
      const tg = await assertTelegramIfRequired(userId, "balance");
      if (!tg.ok) return { ok: false, message: tg.message, status: tg.status, createdCount: 0 };
    }

    // 2) Persist ALL orders atomically. If any insert throws, Prisma rolls the
    //    entire batch back → zero orders created.
    const results = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        // Idempotency guard: claim the key first. A duplicate submit (network
        // retry, double click, function replay) hits the unique constraint and
        // is rejected before any order is created or balance is touched.
        if (idempotencyKey) {
          try {
            await tx.checkoutIdempotency.create({
              data: { key: idempotencyKey, userId },
            });
          } catch (err) {
            if ((err as { code?: string } | null)?.code === "P2002") {
              throw new Error("DUPLICATE_SUBMISSION");
            }
            throw err;
          }
        }

        if (prepared.some((p) => p.usedTrialDiscount)) {
          const lockPhone = prepared[0]?.validatedData.phone ?? rawPhoneForTrial;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('trial:' || ${userId || lockPhone}))`;
          const stillEligible = await isCustomerEligibleForTrial(tx, userId, lockPhone);
          if (!stillEligible) {
            throw new Error("TRIAL_NOT_ELIGIBLE");
          }
        }

        let validatedPromoInsideTx: {
          promoId: string;
          code: string;
          discountAmount: number;
          perItemDiscounts: number[];
        } | null = null;
        if (rawPromoCode && preValidatedPromoId) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('promo:' || ${preValidatedPromoId}))`;
          const promoCheckTx = await validatePromoInDb(tx, {
            code: rawPromoCode,
            userId,
            phone: prepared[0]?.validatedData.phone ?? rawPhoneForTrial,
            items: promoCalcItems,
          });
          if (!promoCheckTx.ok) {
            throw new Error(`PROMO_INVALID:${promoCheckTx.error}`);
          }
          validatedPromoInsideTx = {
            promoId: promoCheckTx.promo.id,
            code: promoCheckTx.code,
            discountAmount: promoCheckTx.discountAmount,
            perItemDiscounts: promoCheckTx.perItemDiscounts,
          };
        }

        const created: Array<{ order: Order; user: User; prepared: PreparedOrder }> = [];
        for (let i = 0; i < prepared.length; i++) {
          const p = validatedPromoInsideTx
            ? {
                ...prepared[i],
                promoCode:
                  validatedPromoInsideTx.perItemDiscounts[i] > 0
                    ? validatedPromoInsideTx.code
                    : null,
                promoDiscount: validatedPromoInsideTx.perItemDiscounts[i] ?? 0,
              }
            : prepared[i];
          const { order, user } = await persistOrderInTransaction(tx, p, userId);
          created.push({ order, user, prepared: p });
        }

        if (validatedPromoInsideTx && validatedPromoInsideTx.discountAmount > 0) {
          const firstDiscountedIdx = validatedPromoInsideTx.perItemDiscounts.findIndex(
            (d) => d > 0,
          );
          const targetOrder = created[firstDiscountedIdx >= 0 ? firstDiscountedIdx : 0];
          await tx.promoRedemption.create({
            data: {
              promoCodeId: validatedPromoInsideTx.promoId,
              orderId: targetOrder.order.id,
              userId: targetOrder.user.id,
              phone: targetOrder.prepared.validatedData.phone,
              discountAmount: validatedPromoInsideTx.discountAmount,
            },
          });
          await tx.promoCode.update({
            where: { id: validatedPromoInsideTx.promoId },
            data: { usedCount: { increment: 1 } },
          });
        }

        // Record the resulting order ids so a later retry of the SAME key can be
        // answered with the original result instead of creating duplicates.
        if (idempotencyKey) {
          await tx.checkoutIdempotency.update({
            where: { key: idempotencyKey },
            data: { orderIds: created.map((c) => c.order.id) },
          });
        }

        return created;
      },
      { maxWait: 10000, timeout: 30000 },
    );

    // 3) Transaction committed — now fire external side-effects OUTSIDE the
    //    transaction, in parallel. Failures here never undo a persisted order.
    revalidatePath("/");
    revalidatePath("/admin/orders");

    const totalAmount = results.reduce((sum: number, r: { order: Order }) => sum + (r.order.price ?? 0), 0);
    const hasPlata = results.some((r: { order: Order }) => r.order.paymentMethod === "plata" && (r.order.price ?? 0) > 0);

    // Any order that is already paid (price === 0 or isPaid: true) or non-plata (cash/bank_transfer)
    // should immediately dispatch its side effects (Telegram admin alert, email receipt).
    // Plata orders with price > 0 will have their notifications dispatched upon Monobank webhook callback.
    const ordersToDispatchNow = results.filter(
      (r: { order: Order }) => !hasPlata || r.order.paymentMethod !== "plata" || (r.order.price ?? 0) === 0 || r.order.isPaid
    );

    if (ordersToDispatchNow.length > 0) {
      await Promise.allSettled(
        ordersToDispatchNow.map((r: { order: Order; user: User; prepared: PreparedOrder }) =>
          dispatchOrderSideEffects(r.order, r.user, r.prepared.validatedData, r.prepared.sanitizedCartData),
        ),
      );
    }

    // Fire processing of queued outbox jobs asynchronously
    processAllOutboxJobs().catch((err) => {
      console.error("processAllOutboxJobs error:", err);
    });

    let pageUrl: string | undefined;

    if (hasPlata && idempotencyKey && totalAmount > 0) {
      const grossAmount = calculateAmountWithFee(totalAmount);
      const isTestMode = process.env.MONOBANK_TEST_MODE === "true";
      const invoiceAmount = isTestMode ? 100 : Math.round(grossAmount * 100);
      const destination = isTestMode
        ? `Оплата замовлень (${results.length} шт.) [TEST]`
        : `Оплата замовлень (${results.length} шт.)`;

      try {
        const invoice = await createMonobankInvoice({
          amount: invoiceAmount,
          reference: idempotencyKey, // Using the checkout key to identify the batch
          destination,
          redirectPath: "/profile",
        });
        pageUrl = invoice.pageUrl;
        cacheMonobankUrl(idempotencyKey, pageUrl);
      } catch (invoiceErr) {
        console.error("Monobank invoice creation failed after orders persisted:", invoiceErr);
        // Orders are committed. Redirect user to profile where orders are visible.
        pageUrl = "/profile?payment_retry=true";
      }
    }

    return {
      ok: true,
      orderIds: results.map((r: { order: Order; user: User; prepared: PreparedOrder }) => r.order.id),
      orderCount: results.length,
      userId: results[results.length - 1]?.user.id ?? "",
      pageUrl,
    };
  } catch (error) {
    // Duplicate submission for an already-used idempotency key. The original
    // request already created (or is creating) the orders — never duplicate.
    if (error instanceof Error && error.message === "DUPLICATE_SUBMISSION" && idempotencyKey) {
      const existing = await prisma.checkoutIdempotency.findUnique({
        where: { key: idempotencyKey },
      });

      // First request already committed → replay its result as success if user matches.
      if (existing && existing.orderIds.length > 0) {
        if ((existing.userId ?? null) !== (userId ?? null)) {
          return {
            ok: false,
            message: "Недійсний ключ ідемпотентності.",
            status: 403,
            createdCount: 0,
          };
        }

        const cached = monobankInvoiceUrlCache.get(idempotencyKey);
        let replayPageUrl = cached && cached.expiresAt > Date.now() ? cached.pageUrl : undefined;
        if (!replayPageUrl) {
          const existingOrders = await prisma.order.findMany({
            where: { id: { in: existing.orderIds } },
            select: { paymentMethod: true, isPaid: true, price: true },
          });
          if (existingOrders.some((o) => isUnpaidPlataOrder(o))) {
            replayPageUrl = "/profile?payment_retry=true";
          }
        }

        return {
          ok: true,
          orderIds: existing.orderIds,
          orderCount: existing.orderIds.length,
          userId: existing.userId ?? "",
          pageUrl: replayPageUrl,
        };
      }

      // First request is still in flight (key claimed, orders not committed yet).
      return {
        ok: false,
        message: "Замовлення вже обробляється. Зачекайте кілька секунд і не надсилайте його повторно.",
        status: 409,
        createdCount: 0,
      };
    }

    // Any other failure inside the transaction rolls everything back → 0 created.
    const mapped = mapOrderError(error);
    return {
      ok: false,
      message: mapped.message,
      status: mapped.status,
      code: mapped.code,
      createdCount: 0,
    };
  }
}

/**
 * Generates a fresh Monobank Plata payment URL for a customer's existing unpaid Plata order
 * from `/profile` (e.g. after `/profile?payment_retry=true` fallback).
 */
export async function retryOrderMonobankPayment(
  orderId: string,
): Promise<{ ok: true; pageUrl: string } | { ok: false; message: string }> {
  const userId = await resolveAuthenticatedUserId();
  if (!userId) {
    return { ok: false, message: "Будь ласка, увійдіть в акаунт." };
  }

  if (!paymentRetryLimiter.check(`pay-retry:${userId}`)) {
    return { ok: false, message: "Забагато запитів на оплату. Зачекайте кілька хвилин." };
  }

  const cleanId = (orderId || "").trim();
  if (!cleanId) {
    return { ok: false, message: "Не визначено замовлення." };
  }

  const order = await prisma.order.findUnique({
    where: { id: cleanId },
    select: {
      id: true,
      userId: true,
      isPaid: true,
      status: true,
      price: true,
      paymentMethod: true,
      packageType: true,
    },
  });

  if (!order || order.userId !== userId) {
    return { ok: false, message: "Замовлення не знайдено." };
  }

  if (order.status === "cancelled" || order.status === "Скасовано") {
    return { ok: false, message: "Це замовлення вже скасовано." };
  }

  if (order.isPaid) {
    return { ok: false, message: "Це замовлення вже оплачено." };
  }

  if (!order.price || order.price <= 0) {
    return { ok: false, message: "Сума до сплати ще не визначена." };
  }

  try {
    const grossAmount = calculateAmountWithFee(order.price);
    const isTestMode = process.env.MONOBANK_TEST_MODE === "true";
    const invoiceAmount = isTestMode ? 100 : Math.round(grossAmount * 100);
    const invoice = await createMonobankInvoice({
      amount: invoiceAmount,
      reference: order.id,
      destination: isTestMode
        ? `Оплата замовлення ${order.packageType} [TEST]`
        : `Оплата замовлення ${order.packageType}`,
      redirectPath: "/profile",
    });
    return { ok: true, pageUrl: invoice.pageUrl };
  } catch (error) {
    console.error("retryOrderMonobankPayment failed:", error);
    return { ok: false, message: "Не вдалося створити посилання на оплату. Спробуйте пізніше." };
  }
}
