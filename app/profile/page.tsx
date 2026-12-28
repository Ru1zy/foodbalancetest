import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyAuthToken } from "@/lib/auth-token";
import prisma from "@/lib/prisma";
import type { Order, Prisma, UserBalance } from "@prisma/client";
import ProfilePageClient, { type OrderWithResolvedDishes, type ResolvedDay, type UnifiedAction } from "./ProfilePageClient";
import { parseCutleryCount, kyivCalendarDateKey } from "@/lib/checkout";
import { sanitizeTelegramPhone } from "@/lib/telegram-phone";
import { parseIndivDishId } from "@/lib/order-selection";
import { resolveMenuDishEntry } from "@/lib/monthly-sheets-format";
import {
  dateFromIsoYmd,
  getYmdFromCustomDayId,
  parseCustomSelectableDateDayId,
} from "@/lib/custom-tariffs";
import { isCustomerEligibleForTrial } from "@/lib/trial-eligibility";
import { findActivePersonalPromoCodesForUser } from "@/lib/promo-server";
import { getTariffs } from "@/app/actions/menu-impl";
import { getCachedMenus } from "@/lib/cache";
import { getPublicSettings } from "@/app/actions/settings";

const CATEGORY_LABELS: Record<string, string> = {
  breakfast: "Сніданок",
  lunch: "Обід",
  dinner: "Вечеря",
  snack: "Перекус",
  extra: "Додаткова страва",
  dish: "Страва",
};

type OrderDayItemPayload = {
  dishId?: string;
  quantity?: number;
};

type OrderDayPayload = {
  dayId?: string;
  items?: OrderDayItemPayload[];
  selections?: Record<string, unknown>;
};

type OrderItemsPayload = {
  days?: OrderDayPayload[];
};

async function resolveOrderDishes(order: {
  id: string;
  packageType: string;
  deliveryDate: Date;
  items: unknown;
  days?: { id: string; deliveryDate: Date; status: string }[];
}): Promise<ResolvedDay[]> {
  if (!order.items || typeof order.items !== "object") {
    return [];
  }

  const { days } = order.items as OrderItemsPayload;
  if (!Array.isArray(days) || days.length === 0) {
    return [];
  }

  // Collect all unique dayIds
  const dayIds = days
    .map((day) => day?.dayId)
    .filter((id): id is string => Boolean(id));

  if (dayIds.length === 0) {
    return [];
  }

  // Fetch all Menu records using cache to avoid N+1 queries
  const allMenus = await getCachedMenus();
  const expandedDayIds = new Set(
    dayIds.flatMap((id) => {
      const parsedSel = parseCustomSelectableDateDayId(id);
      return parsedSel ? [id, parsedSel.templateMenuId] : [id];
    }),
  );
  const menus = allMenus.filter((menu) => expandedDayIds.has(menu.id));

  const menuById = new Map(
    menus.map((menu: { id: string; dishes: Prisma.JsonValue; dayOfWeek: number }) => [menu.id, menu]),
  );

  const persistedDays = (order as Order & {
    days?: Array<{
      id: string;
      deliveryDate: Date;
      status: string;
      menuId?: string | null;
      menuSnapshot?: Prisma.JsonValue | null;
      weekday?: number;
    }>;
  }).days;
  const orderDayByMenuId = new Map(
    (persistedDays ?? [])
      .filter((d): d is typeof d & { menuId: string } => Boolean(d.menuId))
      .map((d) => [d.menuId, d]),
  );

  // `order.deliveryDate` is the calendar date of the EARLIEST selected day, i.e.
  // the day with the smallest `dayOfWeek` in the (single) menu week. Every day's
  // real date is therefore `deliveryDate + (dayOfWeek - minDayOfWeek)`. Using a
  // sequential `+ index` offset is wrong whenever days are non-consecutive
  // (e.g. Mon + Wed + Fri) — it would render Mon/Tue/Wed instead.
  const selectedDaysOfWeek = days
    .map((day) => {
      if (!day?.dayId) return undefined;
      return menuById.get(day.dayId)?.dayOfWeek ?? orderDayByMenuId.get(day.dayId)?.weekday;
    })
    .filter((n): n is number => typeof n === "number");
  const minDayOfWeek = selectedDaysOfWeek.length > 0 ? Math.min(...selectedDaysOfWeek) : 1;

  // Resolve dish names per day
  const resolvedDays: ResolvedDay[] = [];

  for (let dayIndex = 0; dayIndex < days.length; dayIndex++) {
    const day = days[dayIndex];
    const dayDishes: string[] = [];

    const dayIdStr = day?.dayId || "";
    const parsedSel = parseCustomSelectableDateDayId(dayIdStr);
    const menu =
      menuById.get(dayIdStr) ??
      (parsedSel ? menuById.get(parsedSel.templateMenuId) : undefined);
    const persistedDay = orderDayByMenuId.get(dayIdStr);
    const rawDishesSource = menu?.dishes ?? persistedDay?.menuSnapshot ?? null;

    // Calculate actual date via persisted OrderDay, custom YMD, or UTC weekday offset.
    let actualDate: Date;
    if (persistedDay?.deliveryDate) {
      actualDate = new Date(persistedDay.deliveryDate);
    } else {
      const customYmd = getYmdFromCustomDayId(dayIdStr);
      const customDate = customYmd ? dateFromIsoYmd(customYmd) : null;
      if (customDate) {
        actualDate = customDate;
      } else {
        const dayOfWeek = menu?.dayOfWeek;
        const dateOffset = typeof dayOfWeek === "number" ? dayOfWeek - minDayOfWeek : dayIndex;
        actualDate = new Date(order.deliveryDate.getTime() + dateOffset * 24 * 60 * 60 * 1000);
      }
    }

    // Handle individual package items (Indiv or custom mode / custom fixed packs)
    if (Array.isArray(day?.items) && day.dayId) {
      if (rawDishesSource) {
        const dishes =
          typeof rawDishesSource === "string"
            ? (JSON.parse(rawDishesSource) as Record<string, unknown>)
            : (rawDishesSource as Record<string, unknown>);

        const CATEGORY_SORT_ORDER: Record<string, number> = {
          breakfast: 0,
          lunch: 1,
          dinner: 2,
          snack: 3,
          extra: 4,
          dish: 5,
        };
        const sortedItems = [...day.items].sort((a, b) => {
          const pa = parseIndivDishId(a.dishId || "");
          const pb = parseIndivDishId(b.dishId || "");
          const oa = pa ? (CATEGORY_SORT_ORDER[pa.category] ?? 99) : 99;
          const ob = pb ? (CATEGORY_SORT_ORDER[pb.category] ?? 99) : 99;
          if (oa !== ob) return oa - ob;
          return (pa?.index ?? 99) - (pb?.index ?? 99);
        });

        for (const item of sortedItems) {
          const dishId = item.dishId || "";
          const quantity = typeof item.quantity === "number" ? item.quantity : 1;
          const repeatCount = Math.max(1, Math.min(20, Math.floor(quantity)));
          const parsed = parseIndivDishId(dishId);

          let line: string;
          if (parsed) {
            const categoryLabel =
              parsed.category === "dish"
                ? `Страва ${parsed.index + 1}`
                : CATEGORY_LABELS[parsed.category] || parsed.category;
            const resolved = resolveMenuDishEntry(
              dishes,
              order.packageType,
              parsed.category,
              parsed.index,
              { preferFull: true },
            );

            line = resolved
              ? `${categoryLabel}: ${resolved.name}`
              : `${categoryLabel}: Страва не знайдена`;
          } else {
            line = dishId;
          }

          for (let i = 0; i < repeatCount; i++) {
            dayDishes.push(line);
          }
        }
      }
    }

    // Handle standard package selections (supports Sport's extra category & 1.5x portions)
    if (day?.selections && typeof day.selections === "object" && day.dayId) {
      if (rawDishesSource) {
        const dishes =
          typeof rawDishesSource === "string"
            ? (JSON.parse(rawDishesSource) as Record<string, unknown>)
            : (rawDishesSource as Record<string, unknown>);

        Object.entries(day.selections).forEach(([category, selectionIndex]) => {
          const categoryLabel = CATEGORY_LABELS[category] || category;
          const resolved =
            typeof selectionIndex === "number"
              ? resolveMenuDishEntry(dishes, order.packageType, category, selectionIndex, {
                  preferFull: true,
                })
              : null;

          if (resolved) {
            dayDishes.push(`${categoryLabel}: ${resolved.name}`);
          } else {
            dayDishes.push(`${categoryLabel}: Страва не знайдена`);
          }
        });
      }
    }

    const actualKey = kyivCalendarDateKey(actualDate);
    // Match with actual OrderDay from DB by Kyiv calendar date
    const matchingOrderDay = order.days?.find(
      (d) => kyivCalendarDateKey(d.deliveryDate) === actualKey,
    );

    resolvedDays.push({
      date: matchingOrderDay?.deliveryDate ?? actualDate,
      dishes: dayDishes,
      orderDayId: matchingOrderDay?.id,
      status: matchingOrderDay?.status,
    });
  }

  return resolvedDays;
}

export default async function ProfilePage(
  props: {
    searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
  }
) {
  const searchParams = await props.searchParams;
  const page = Math.max(1, parseInt(searchParams?.page as string || "1", 10));
  const limitParam = parseInt(searchParams?.limit as string || "10", 10);
  const ITEMS_PER_PAGE = [10, 25, 50, 100].includes(limitParam) ? limitParam : 10;

  const cookieStore = await cookies();
  const token = cookieStore.get("auth_token")?.value;
  const tabParam = searchParams?.tab as string | undefined;
  const pkgParam = searchParams?.pkg as string | undefined;
  const isSubscriptionReq = tabParam === "subscription" || tabParam === "abonoment" || Boolean(pkgParam);
  const isReviewReq = tabParam === "review" || tabParam === "reviews";
  const subscriptionReturnUrl = `/profile?tab=subscription${pkgParam ? `&pkg=${encodeURIComponent(pkgParam)}` : ""}#purchase-subscription`;
  const unauthRedirect = isSubscriptionReq
    ? `/?auth=subscription&returnTo=${encodeURIComponent(subscriptionReturnUrl)}`
    : isReviewReq
      ? `/?auth=review&returnTo=${encodeURIComponent("/profile?tab=review#profile-reviews")}`
      : "/?auth=required";

  if (!token) {
    redirect(unauthRedirect);
  }

  let userId: string;
  try {
    const payload = await verifyAuthToken(token);
    if (!payload) {
      redirect(unauthRedirect);
    }
    userId = payload;
  } catch {
    redirect(unauthRedirect);
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      phone: true,
      chatId: true,
      email: true,
      googleId: true,
      address: true,
      defaultCutlery: true,
      notes: true,
    },
  });

  if (!dbUser) {
    redirect(unauthRedirect);
  }

  // Prevent onboarding bypass: redirect if phone is placeholder
  if (dbUser.phone.startsWith("google_")) {
    redirect("/onboarding");
  }

  const user = {
    id: dbUser.id,
    name: dbUser.name,
    address: dbUser.address,
    notes: dbUser.notes,
    defaultCutlery: parseCutleryCount(dbUser.defaultCutlery),
    phone: sanitizeTelegramPhone(dbUser.phone),
    chatId: dbUser.chatId,
    email: dbUser.email,
    hasGoogle: Boolean(dbUser.googleId || dbUser.email),
  };

  const rawBalances = await prisma.userBalance.findMany({
    where: { userId },
  });

  const activeBalances = rawBalances
    .filter((b: UserBalance) => b.totalDays - b.usedDays > 0)
    .map((b: UserBalance) => ({
      packageId: b.packageId,
      remainingDays: b.totalDays - b.usedDays,
    }));

  const [allOrders, allPurchases, tariffs, settings] = await Promise.all([
    prisma.order.findMany({
      where: { userId },
      select: { id: true, createdAt: true },
    }),
    prisma.subscriptionPurchase.findMany({
      where: { userId },
      select: { id: true, createdAt: true },
    }),
    getTariffs(),
    getPublicSettings()
  ]);

  const unifiedActions = [
    ...allOrders.map(o => ({ id: o.id, createdAt: o.createdAt, type: 'ORDER' as const })),
    ...allPurchases.map(p => ({ id: p.id, createdAt: p.createdAt, type: 'PURCHASE' as const }))
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const totalActions = unifiedActions.length;
  const totalPages = Math.max(1, Math.ceil(totalActions / ITEMS_PER_PAGE));
  const paginatedActions = unifiedActions.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const orderIds = paginatedActions.filter(a => a.type === 'ORDER').map(a => a.id);
  const purchaseIds = paginatedActions.filter(a => a.type === 'PURCHASE').map(a => a.id);

  const [rawOrders, rawPurchases] = await Promise.all([
    orderIds.length > 0 ? prisma.order.findMany({ 
      where: { id: { in: orderIds } }, 
      include: { days: { select: { id: true, deliveryDate: true, status: true, menuId: true, menuSnapshot: true, weekday: true } } } 
    }) : Promise.resolve([]),
    purchaseIds.length > 0
      ? prisma.subscriptionPurchase.findMany({
          where: { id: { in: purchaseIds } },
          select: {
            id: true,
            packageId: true,
            days: true,
            finalPrice: true,
            status: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  // Resolve dish names for all orders
  const ordersWithResolvedDishes: OrderWithResolvedDishes[] = await Promise.all(
    rawOrders.map(async (order: Order) => ({
      id: order.id,
      createdAt: order.createdAt,
      deliveryDate: order.deliveryDate,
      packageType: order.packageType,
      price: order.price,
      balanceDaysUsed: order.balanceDaysUsed,
      isPaid: order.isPaid,
      paymentMethod: order.paymentMethod,
      status: order.status,
      resolvedDays: await resolveOrderDishes(order),
    }))
  );

  const orderMap = new Map(ordersWithResolvedDishes.map(o => [o.id, o]));
  const purchaseMap = new Map(rawPurchases.map(p => [p.id, p]));

  const actions: UnifiedAction[] = paginatedActions.map(action => {
    if (action.type === 'ORDER') {
      return { type: 'ORDER' as const, data: orderMap.get(action.id)! };
    } else {
      return { type: 'PURCHASE' as const, data: purchaseMap.get(action.id)! };
    }
  }).filter(a => a.data !== undefined);

  const [userReviews, totalEligibleOrders, isNewClient, personalPromos] = await Promise.all([
    prisma.review.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.order.count({ where: { userId } }),
    isCustomerEligibleForTrial(prisma, userId, dbUser.phone),
    findActivePersonalPromoCodesForUser(userId),
  ]);
  const hasEligibleOrders = totalEligibleOrders > 0 || allPurchases.length > 0;

  return (
    <Suspense fallback={null}>
      <ProfilePageClient 
        user={user} 
        actions={actions} 
        balances={activeBalances} 
        tariffs={tariffs} 
        isNewClient={isNewClient}
        currentPage={page}
        totalPages={totalPages}
        totalActions={totalActions}
        itemsPerPage={ITEMS_PER_PAGE}
        ibanDetails={settings.ibanDetails}
        reviews={userReviews}
        hasEligibleOrders={hasEligibleOrders}
        personalPromos={personalPromos}
      />
    </Suspense>
  );
}
