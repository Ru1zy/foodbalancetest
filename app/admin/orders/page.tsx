import Link from "next/link";
import OrderStatusSelect from "@/components/admin/OrderStatusSelect";
import OrderActionButtons from "@/components/admin/OrderActionButtons";
import KitchenExport from "./KitchenExport";
import ArchiveOrdersButton from "@/components/admin/ArchiveOrdersButton";
import SyncedHorizontalScroll from "@/components/admin/SyncedHorizontalScroll";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import ExpandableComment from "@/components/admin/ExpandableComment";
import prisma from "@/lib/prisma";
import { orderHasMissingSheetConfig } from "@/lib/monthlySheets";
import type { Prisma } from "@prisma/client";
import { kyivDayRangeUtc, kyivTodayParts } from "@/lib/order-logic";

type AdminOrderWithUser = Prisma.OrderGetPayload<{
  include: {
    user: { select: { address: true; chatId: true; name: true; phone: true } };
    days: { select: { status: true; cancelReason: true } };
  };
}>;
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import {
  getOrderCancellationSummary,
  getOrderPaymentBadgeLabel,
  getOrderStatusClasses,
  getOrderStatusLabel,
} from "@/lib/order-status";
import { isUnpaidPlataOrder, resolveMenuDishEntry } from "@/lib/monthly-sheets-format";
import {
  dateFromIsoYmd,
  getYmdFromCustomDayId,
  parseCustomSelectableDateDayId,
} from "@/lib/custom-tariffs";
import { isLegacyBotOrder } from "@/lib/legacy-bot-bridge";
import { extractOrderCityId } from "@/lib/cities";
import { parseIndivDishId } from "@/lib/order-selection";

export const dynamic = "force-dynamic";

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat("uk-UA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Kyiv",
  }).format(date);
}

function getOrderDaysCount(items: unknown) {
  if (!items || typeof items !== "object") {
    return 0;
  }

  const totalDays = Reflect.get(items, "totalDays");

  if (typeof totalDays === "number") {
    return totalDays;
  }

  const days = Reflect.get(items, "days");

  return Array.isArray(days) ? days.length : 0;
}

function formatDaysLabel(daysCount: number, deliveryDate: Date) {
  const formatDate = (date: Date) => {
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const y = date.getFullYear();
    return `${d}.${m}.${y}`;
  };

  let label = "";
  if (daysCount === 1) {
    label = "1 день";
  } else if (daysCount >= 2 && daysCount <= 4) {
    label = `${daysCount} дні`;
  } else {
    label = `${daysCount} днів`;
  }

  // Add date range
  if (daysCount === 1) {
    label += ` (${formatDate(deliveryDate)})`;
  } else {
    const endDate = new Date(deliveryDate);
    endDate.setDate(endDate.getDate() + daysCount - 1);
    label += ` (${formatDate(deliveryDate)} - ${formatDate(endDate)})`;
  }

  return label;
}

function getOrderAddressLabel(order: {
  deliveryAddress: string | null;
  user: {
    address: string | null;
  };
}) {
  return order.deliveryAddress || order.user.address || "Не вказано";
}

async function parseOrderMenuDetails(
  items: unknown,
  orderId: string,
  deliveryDate: Date,
  packageType: string,
): Promise<string | null> {
  if (!items || typeof items !== "object") {
    return null;
  }

  const days = Reflect.get(items, "days");
  if (!Array.isArray(days) || days.length === 0) {
    return null;
  }

  const CATEGORY_LABELS: Record<string, string> = {
    breakfast: "Сніданок",
    lunch: "Обід",
    dinner: "Вечеря",
    snack: "Перекус",
    extra: "Додатково",
    dish: "Страва",
  };

  // Fetch menu items for all dayIds in this order
  const rawDayIds = days
    .map((day: unknown) => {
      if (day && typeof day === "object" && "dayId" in day) {
        return (day as { dayId: string }).dayId;
      }
      return null;
    })
    .filter((id): id is string => Boolean(id));

  if (rawDayIds.length === 0) {
    return null;
  }

  const dayIds = [
    ...new Set(
      rawDayIds.flatMap((id) => {
        const parsedSel = parseCustomSelectableDateDayId(id);
        return parsedSel ? [id, parsedSel.templateMenuId] : [id];
      }),
    ),
  ];

  const menuItems = await prisma.menu.findMany({
    where: {
      id: {
        in: dayIds,
      },
    },
    select: {
      id: true,
      dishes: true,
      dayOfWeek: true,
    },
  });

  const menuById = new Map(menuItems.map((item: { id: string; dishes: Prisma.JsonValue; dayOfWeek: number }) => [item.id, item]));

  const needsOrderDaySnapshot = rawDayIds.some((id) => !menuById.has(id));
  const orderDays = needsOrderDaySnapshot
    ? await prisma.orderDay.findMany({
        where: { orderId },
        select: { menuId: true, deliveryDate: true, weekday: true, menuSnapshot: true },
      })
    : [];
  const orderDayByMenuId = new Map(
    orderDays
      .filter((od): od is typeof od & { menuId: string } => Boolean(od.menuId))
      .map((od) => [od.menuId, od]),
  );

  // `deliveryDate` is the calendar date of the EARLIEST selected day (smallest
  // `dayOfWeek` in the single menu week). Each day's real date is therefore
  // `deliveryDate + (dayOfWeek - minDayOfWeek)`. A sequential `+ index` offset
  // is wrong for non-consecutive day picks (e.g. Mon + Wed + Fri).
  const selectedDaysOfWeek = days
    .map((day: unknown) => {
      if (day && typeof day === "object" && "dayId" in day) {
        const id = (day as { dayId?: string }).dayId || "";
        return menuById.get(id)?.dayOfWeek ?? orderDayByMenuId.get(id)?.weekday;
      }
      return undefined;
    })
    .filter((n: unknown): n is number => typeof n === "number");
  const minDayOfWeek = selectedDaysOfWeek.length > 0 ? Math.min(...selectedDaysOfWeek) : 1;

  const CATEGORY_ORDER: Record<string, number> = {
    breakfast: 0,
    lunch: 1,
    dinner: 2,
    snack: 3,
    extra: 4,
    dish: 5,
  };

  const details = days.map((day: unknown, index: number) => {
    if (!day || typeof day !== "object") return "";

    const dayObj = day as { dayId?: string; selections?: Record<string, number>; items?: Array<{ dishId: string; quantity: number }> };
    const dayNum = index + 1;
    const selections = dayObj.selections || {};
    const items = dayObj.items || [];
    const dayIdStr = dayObj.dayId || "";
    const parsedSel = parseCustomSelectableDateDayId(dayIdStr);
    const menu =
      menuById.get(dayIdStr) ??
      (parsedSel ? menuById.get(parsedSel.templateMenuId) : undefined);
    const persistedDay = orderDayByMenuId.get(dayIdStr);
    const rawDishes = menu?.dishes ?? persistedDay?.menuSnapshot ?? null;
    const parsedDishes = rawDishes
      ? (typeof rawDishes === "string" ? JSON.parse(rawDishes) : rawDishes)
      : null;

    // Calculate actual date for this day from persisted OrderDay, custom YMD, or weekday offset.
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
        const dateOffset = typeof dayOfWeek === "number" ? dayOfWeek - minDayOfWeek : index;
        actualDate = new Date(deliveryDate);
        actualDate.setDate(actualDate.getDate() + dateOffset);
      }
    }
    const dateStr = `${String(actualDate.getDate()).padStart(2, '0')}.${String(actualDate.getMonth() + 1).padStart(2, '0')}`;

    let dayDetails = `День ${dayNum} (${dateStr}):\n`;

    // Handle regular package selections
    if (Object.keys(selections).length > 0 && parsedDishes) {
      Object.entries(selections).forEach(([category, selectionIndex]) => {
        const label = CATEGORY_LABELS[category] || category;
        const resolved =
          typeof selectionIndex === "number"
            ? resolveMenuDishEntry(parsedDishes, packageType, category, selectionIndex, { preferFull: true })
            : null;

        if (resolved) {
          dayDetails += `  • ${label}: ${resolved.name}\n`;
        } else {
          dayDetails += `  • ${label}: вибір #${(selectionIndex as number) + 1}\n`;
        }
      });
    }

    // Handle individual / custom-mode package items ("Свій вибір", "2 страви", "Indiv")
    if (items.length > 0) {
      const sortedItems = [...items].sort((a, b) => {
        const pa = parseIndivDishId(a.dishId || "");
        const pb = parseIndivDishId(b.dishId || "");
        const oa = pa ? (CATEGORY_ORDER[pa.category] ?? 99) : 99;
        const ob = pb ? (CATEGORY_ORDER[pb.category] ?? 99) : 99;
        if (oa !== ob) return oa - ob;
        return (pa?.index ?? 99) - (pb?.index ?? 99);
      });

      sortedItems.forEach((item) => {
        const dishId = item.dishId || "";
        const quantity = typeof item.quantity === "number" ? item.quantity : 1;
        const repeatCount = Math.max(1, Math.min(20, Math.floor(quantity)));
        const parsed = parseIndivDishId(dishId);

        let line: string;
        if (parsed) {
          const label =
            parsed.category === "dish"
              ? `Страва ${parsed.index + 1}`
              : CATEGORY_LABELS[parsed.category] || parsed.category;
          const resolved = parsedDishes
            ? resolveMenuDishEntry(parsedDishes, packageType, parsed.category, parsed.index, { preferFull: true })
            : null;

          line = resolved
            ? `  • ${label}: ${resolved.name}\n`
            : `  • ${label}: вибір #${parsed.index + 1}\n`;
        } else {
          line = `  • ${dishId}\n`;
        }

        dayDetails += line.repeat(repeatCount);
      });
    }

    return dayDetails;
  }).join('\n');

  return details || null;
}

export default async function AdminOrdersPage(props: {
  searchParams?:
    | Promise<{ filter?: string; pay?: string; method?: string; q?: string }>
    | { filter?: string; pay?: string; method?: string; q?: string };
}) {
  const adminUser = await getAuthenticatedAdminUser();

  if (!adminUser) {
    return (
      <main className="min-h-[100dvh] bg-gray-100 dark:bg-slate-800 px-4 py-8 text-gray-800 dark:text-slate-200 sm:px-6">
        <section className="mx-auto max-w-2xl rounded-xl bg-white dark:bg-slate-900 p-8 text-center shadow-sm ring-1 ring-gray-200">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Доступ заборонено</h1>
          <p className="mt-3 text-sm text-gray-600 dark:text-slate-400">Увійдіть як адміністратор, щоб переглянути замовлення.</p>
          <Link
            href="/"
            className="mt-6 inline-flex rounded-xl bg-gray-900 dark:bg-slate-800 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-600"
          >
            Повернутися на головну
          </Link>
        </section>
      </main>
    );
  }

  // Get today's date in Kyiv timezone
  const { year, month, day } = kyivTodayParts();
  const { start: todayStart, end: todayEnd } = kyivDayRangeUtc(year, month, day);

  const searchParams = await props.searchParams;
  const currentFilter = searchParams?.filter || "active";
  const currentPay = searchParams?.pay === "paid" || searchParams?.pay === "unpaid" ? searchParams.pay : "all";
  const currentMethod = ["plata", "bank_transfer", "cash", "balance"].includes(searchParams?.method || "")
    ? (searchParams?.method as string)
    : "all";
  const searchQuery = (searchParams?.q || "").trim();

  const unpaidPlataWhere: Prisma.OrderWhereInput = {
    paymentMethod: { in: ["plata", "monobank"] },
    isPaid: false,
    price: { gt: 0 },
  };

  let baseWhere: Prisma.OrderWhereInput = {};
  if (currentFilter === "active") {
    baseWhere = {
      status: { notIn: ["archived", "cancelled", "Скасовано"] },
      NOT: unpaidPlataWhere,
    };
  } else if (currentFilter === "unpaid_mono") {
    baseWhere = {
      status: { notIn: ["archived", "cancelled", "Скасовано"] },
      ...unpaidPlataWhere,
    };
  } else if (currentFilter === "today") {
    baseWhere = {
      deliveryDate: {
        gte: todayStart,
        lte: todayEnd,
      },
      status: { not: "archived" },
      NOT: unpaidPlataWhere,
    };
  } else if (currentFilter === "archived") {
    baseWhere = {
      status: "archived",
    };
  } else if (currentFilter === "all") {
    baseWhere = {};
  }

  const andFilters: Prisma.OrderWhereInput[] = [baseWhere];
  if (currentPay === "paid") {
    andFilters.push({ isPaid: true });
  } else if (currentPay === "unpaid") {
    andFilters.push({ isPaid: false });
  }

  if (currentMethod === "plata") {
    andFilters.push({ paymentMethod: { in: ["plata", "monobank"] } });
  } else if (currentMethod === "bank_transfer") {
    andFilters.push({ paymentMethod: "bank_transfer" });
  } else if (currentMethod === "cash") {
    andFilters.push({ paymentMethod: "cash" });
  } else if (currentMethod === "balance") {
    andFilters.push({
      OR: [
        { paymentMethod: "balance" },
        { balanceDaysUsed: { gt: 0 } },
      ],
    });
  }

  if (searchQuery) {
    andFilters.push({
      OR: [
        { id: { contains: searchQuery, mode: "insensitive" } },
        { packageType: { contains: searchQuery, mode: "insensitive" } },
        { notes: { contains: searchQuery, mode: "insensitive" } },
        { user: { name: { contains: searchQuery, mode: "insensitive" } } },
        { user: { phone: { contains: searchQuery, mode: "insensitive" } } },
        { user: { chatId: { contains: searchQuery, mode: "insensitive" } } },
      ],
    });
  }

  const whereClause: Prisma.OrderWhereInput = andFilters.length === 1 ? baseWhere : { AND: andFilters };

  const [
    activeCount,
    unpaidMonoCount,
    todayCount,
    archivedCount,
    allCount,
    orders,
  ] = await Promise.all([
    prisma.order.count({
      where: {
        status: { notIn: ["archived", "cancelled", "Скасовано"] },
        NOT: unpaidPlataWhere,
      },
    }),
    prisma.order.count({
      where: {
        status: { notIn: ["archived", "cancelled", "Скасовано"] },
        ...unpaidPlataWhere,
      },
    }),
    prisma.order.count({
      where: {
        deliveryDate: {
          gte: todayStart,
          lte: todayEnd,
        },
        status: { not: "archived" },
        NOT: unpaidPlataWhere,
      },
    }),
    prisma.order.count({
      where: {
        status: "archived",
      },
    }),
    prisma.order.count(),
    prisma.order.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            address: true,
            chatId: true,
            name: true,
            phone: true,
          },
        },
        days: {
          select: {
            status: true,
            cancelReason: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    }),
  ]);

  const buildFilterHref = (next: { filter?: string; pay?: string; method?: string }) => {
    const params = new URLSearchParams();
    const f = next.filter ?? currentFilter;
    const p = next.pay ?? currentPay;
    const m = next.method ?? currentMethod;
    params.set("filter", f);
    if (p !== "all") params.set("pay", p);
    if (m !== "all") params.set("method", m);
    return `/admin/orders?${params.toString()}`;
  };

  const tabs = [
    {
      id: "active",
      label: "Активні",
      count: activeCount,
      href: buildFilterHref({ filter: "active", pay: "all", method: "all" }),
      icon: "⚡",
      highlightUnpaid: false,
    },
    {
      id: "unpaid_mono",
      label: "Неоплачене Моно",
      count: unpaidMonoCount,
      href: buildFilterHref({ filter: "unpaid_mono", pay: "all", method: "all" }),
      icon: "💳",
      highlightUnpaid: unpaidMonoCount > 0,
    },
    {
      id: "today",
      label: "Доставки сьогодні",
      count: todayCount,
      href: buildFilterHref({ filter: "today", pay: "all", method: "all" }),
      icon: "📅",
      highlightUnpaid: false,
    },
    {
      id: "archived",
      label: "Архів",
      count: archivedCount,
      href: buildFilterHref({ filter: "archived", pay: "all", method: "all" }),
      icon: "📦",
      highlightUnpaid: false,
    },
    {
      id: "all",
      label: "Всі замовлення",
      count: allCount,
      href: buildFilterHref({ filter: "all", pay: "all", method: "all" }),
      icon: "📋",
      highlightUnpaid: false,
    },
  ];

  // Fetch menu details for all orders
  const ordersWithMenuDetails = await Promise.all(
    orders.map(async (order: AdminOrderWithUser) => {
      const [menuDetails, sheetConfigMissing] = await Promise.all([
        parseOrderMenuDetails(order.items, order.id, order.deliveryDate, order.packageType),
        orderHasMissingSheetConfig(order),
      ]);

      return {
        ...order,
        menuDetails,
        sheetConfigMissing,
      };
    })
  );

  return (
    <main className="min-h-[100dvh] bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 px-4 py-8 text-gray-800 dark:text-slate-200 sm:px-6">
      <section className="mx-auto w-full px-6">
        <div className="mb-8 flex flex-col gap-4 rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-sm sm:flex-row sm:items-end sm:justify-between sm:p-8">
          <div>
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 transition hover:text-blue-700">
              <span>←</span> Повернутися до сайту
            </Link>
            <h1 className="mt-4 text-4xl font-bold text-gray-900 dark:text-slate-100">
              Замовлення
            </h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-slate-400">
              Панель адміністратора для перегляду нових замовлень і оновлення статусів.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/admin/week"
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-sm font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition shadow-2xs"
            >
              <span>🗓️</span>
              <span>Тижнева зводка</span>
            </Link>
            <div className="rounded-xl bg-gray-900 dark:bg-slate-800 px-5 py-3 text-sm text-white shadow-sm">
              <div className="flex items-center gap-2">
                <span className="text-gray-300">👤</span>
                <span className="font-semibold">{adminUser.name}</span>
              </div>
            </div>
          </div>
        </div>

        {searchQuery && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/90 dark:bg-blue-950/40 px-4 py-3 text-sm text-blue-900 dark:text-blue-200 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">🔎 Активний фільтр пошуку:</span>
              <code className="rounded-lg bg-white/80 dark:bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                {searchQuery}
              </code>
              <span className="text-xs opacity-80">
                (знайдено: {ordersWithMenuDetails.length})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/admin/week"
                className="rounded-lg border border-blue-300 dark:border-blue-700 bg-white/80 dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition"
              >
                ← До «Тижня»
              </Link>
              <Link
                href={`/admin/orders?filter=${currentFilter}`}
                className="rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white transition"
              >
                ✕ Скинути пошук
              </Link>
            </div>
          </div>
        )}

        <AdminHelpBanner
          id="orders"
          title="Азбука розділу «Замовлення» — що робить кожна кнопка"
          description="Тут зберігаються абсолютно всі замовлення клієнтів із сайту. Саме звідси замовлення йдуть у Google Таблиці та на баланс абонементів."
          items={[
            {
              icon: "📥",
              title: "Блок «Експорт на кухню» (CSV / Google Sheets)",
              text: "Введіть дату (наприклад, 07.12) і натисніть «📥 CSV» щоб скачати файл, або «📊 Google Sheets», щоб вручну дописати замовлення на цю дату в таблицю.",
            },
            {
              icon: "📦",
              title: "Кнопка «Очистити стару базу»",
              text: "Переносить старі виконані/оплачені замовлення у вкладку «📦 Архів» та прибирає старі неоплачені чернетки, щоб не заважали в активному списку.",
            },
            {
              icon: "🔄",
              title: "Статус замовлення (випадаючий список)",
              text: "Змінює етап виконання («Нове», «Оплачено», «Готується», «Доставлено», «Скасовано»). На таблицю кухні не впливає — просто порядок для вас.",
            },
            {
              icon: "✓",
              title: "Зелена кнопка «Підтвердити»",
              text: "Натискайте, коли клієнт заплатив готівкою кур'єру або скинув гроші на карту/IBAN. Статус оплати стане зеленим, а в таблиці оновиться колонка «Оплата».",
            },
            {
              icon: "💳",
              title: "Чорна кнопка «Посилання Mono»",
              text: "Створює посилання на оплату картою Monobank (Apple/Google Pay) на потрібну суму — дуже зручно для «Індивідуального» тарифу. Копіюєте і шлете клієнту.",
            },
            {
              icon: "❌",
              title: "Жовта кнопка «Скасувати» (для реального клієнта!)",
              text: "Безпечне скасування всього замовлення: зберігає історію, повертає дні абонемента на баланс, перекреслює червоним у Google Таблиці і (якщо було оплачено) створює заявку в «💳 Оплати → До повернення».",
            },
            {
              icon: "🗑️",
              title: "Червона кнопка «Видалити з БД» (гумка ТІЛЬКИ для тестів!)",
              text: "Повністю й безповоротно стирає тестове замовлення або випадковий дубль із сайту та вирізає його рядок із Google Таблиці. Для реальних клієнтів натискайте жовту «❌ Скасувати»!",
            },
            {
              icon: "💬",
              title: "Кнопка «ще» у коментарях",
              text: "Якщо клієнт написав довге полотно тексту в коментарі, воно стискається в 3 рядки — натисніть «ще», щоб розгорнути весь текст.",
            },
            {
              icon: "🤖",
              title: "Позначки «🤖 Старий бот» та «📍 Дніпро»",
              text: "Замовлення зі старого Telegram-бота автоматично дублюються сюди (з повними назвами страв), летять у нові місячні таблиці й приходять окремим сповіщенням у новий бот. Тестові замовлення з прев'ю Дніпра мають бейдж «📍 Дніпро».",
            },
            {
              icon: "🗓️",
              title: "Кнопка «Тижнева зводка» вгорі",
              text: "Перехід у розділ «🗓️ Тиждень» — зведена матриця Пн–Нд по кожному клієнту, сума днів за тиждень та підсвітка тих, кому час написати про продовження.",
            },
          ]}
          tips={[
            "Головне правило: скасовуйте чи видаляйте замовлення ТУТ (кнопками «❌ Скасувати» або «🗑️ Видалити з БД»), а НЕ руками в Google Таблиці!",
            "У Telegram-сповіщеннях адмінам і в колонці G місячних таблиць сайт автоматично пише кількість днів замовлення, а при дозамовленні на той самий тиждень — ще й загальну суму днів за тиждень (наприклад, «Slim (3 дн., тижд.: 6)»).",
            "Тариф «2 страви» (440 ₴/день) і збільшені порції «(1.5)» в Active/Sport/Сушка M автоматично передаються у деталях і Google Sheets. Кожні 30 хв сайт сам тихо дописує пропущені замовлення в таблицю.",
            "У «⚡ Активні» показуються лише готові до роботи замовлення (IBAN, готівка, абонемент та оплачений Моно). Кинуті/неоплачені спроби Monobank винесено в окрему вкладку «💳 Неоплачене Моно» — вони НЕ потрапляють у Google Таблицю кухні, поки клієнт не оплатить.",
            "Нижче під вкладками є швидкі фільтри за оплатою (Оплачені / Неоплачені) та способом оплати (Моно / IBAN / Готівка / Абонемент).",
            "Якщо бачите червоне попередження «ТАБЛИЦЯ НЕ ЗНАЙДЕНА» — перейдіть у «📊 Таблиці» і перевірте, чи додано таблицю на потрібний місяць.",
          ]}
        />

        <KitchenExport />

        {/* Navigation Tabs and Archive Action */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex flex-wrap rounded-2xl bg-slate-200/80 dark:bg-slate-800/80 p-1.5 shadow-inner gap-1.5">
            {tabs.map((tab) => {
              const isActive = currentFilter === tab.id;
              return (
                <Link
                  key={tab.id}
                  href={tab.href}
                  scroll={false}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all cursor-pointer select-none ${
                    isActive
                      ? tab.id === "unpaid_mono"
                        ? "bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-sm"
                        : "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <span className="pointer-events-none">{tab.icon}</span>
                  <span className="pointer-events-none">{tab.label}</span>
                  <span
                    className={`pointer-events-none rounded-full px-2 py-0.5 text-xs font-bold ${
                      isActive
                        ? tab.id === "unpaid_mono"
                          ? "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                          : "bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                        : tab.highlightUnpaid
                        ? "bg-amber-500 text-white"
                        : "bg-slate-300/60 dark:bg-slate-700/60 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {tab.count}
                  </span>
                </Link>
              );
            })}
          </div>

          <ArchiveOrdersButton />
        </div>

        {/* Secondary Payment Status & Payment Method Filters */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 px-4 py-3 shadow-2xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mr-1">
              Оплата:
            </span>
            {[
              { id: "all", label: "Усі" },
              { id: "paid", label: "✅ Оплачені" },
              { id: "unpaid", label: "⏳ Очікують оплати" },
            ].map((item) => {
              const active = currentPay === item.id;
              return (
                <Link
                  key={item.id}
                  href={buildFilterHref({ pay: item.id })}
                  scroll={false}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-2xs"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mr-1">
              Спосіб:
            </span>
            {[
              { id: "all", label: "Усі" },
              { id: "plata", label: "💳 Monobank" },
              { id: "bank_transfer", label: "🏦 IBAN" },
              { id: "cash", label: "💵 Готівка" },
              { id: "balance", label: "🎟️ Абонемент" },
            ].map((item) => {
              const active = currentMethod === item.id;
              return (
                <Link
                  key={item.id}
                  href={buildFilterHref({ method: item.id })}
                  scroll={false}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? "bg-emerald-600 text-white shadow-2xs"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl bg-white dark:bg-slate-900 shadow-sm">
          {ordersWithMenuDetails.length === 0 ? (
            <div className="p-12 text-center">
              <div className="text-6xl mb-4">
                {currentFilter === "archived"
                  ? "📦"
                  : currentFilter === "today"
                  ? "📅"
                  : currentFilter === "unpaid_mono"
                  ? "💳"
                  : "✨"}
              </div>
              <p className="text-lg font-semibold text-gray-700 dark:text-slate-300">
                {currentFilter === "active"
                  ? "Активних замовлень немає"
                  : currentFilter === "unpaid_mono"
                    ? "Немає неоплачених замовлень Monobank"
                    : currentFilter === "today"
                      ? "На сьогодні доставок немає"
                      : currentFilter === "archived"
                        ? "Архів порожній"
                        : "Замовлень за обраними фільтрами немає"}
              </p>
              <p className="text-sm text-gray-500 dark:text-slate-400 mt-2">
                {currentFilter === "unpaid_mono"
                  ? "Усі онлайн-оплати Monobank завершені або відсутні"
                  : currentFilter === "active"
                    ? "Всі замовлення виконані або перенесені в архів"
                    : "Спробуйте змінити фільтри або зачекайте нових замовлень"}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile View: Clean, touch-friendly cards (Zero horizontal scroll needed) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {ordersWithMenuDetails.map((order) => {
                  const daysCount = getOrderDaysCount(order.items);
                  const cancelSummary = getOrderCancellationSummary(order);

                  return (
                    <div
                      key={order.id}
                      className={`p-4 space-y-3.5 transition-colors ${
                        cancelSummary?.isCancelled
                          ? "bg-rose-50/45 dark:bg-rose-950/15"
                          : "bg-white dark:bg-slate-900"
                      }`}
                    >
                      {/* Top Header: ID, Date, Paid Badge */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                            #{order.id.slice(0, 8)}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {formatDateTime(order.createdAt)}
                          </span>
                        </div>

                        <div
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs ${
                            order.isPaid
                              ? "bg-gradient-to-r from-green-500 to-emerald-600 text-white"
                              : isUnpaidPlataOrder(order)
                              ? "bg-gradient-to-r from-rose-500 to-red-600 text-white"
                              : "bg-gradient-to-r from-amber-400 to-orange-500 text-white"
                          }`}
                        >
                          <span>{order.isPaid ? "✓" : isUnpaidPlataOrder(order) ? "!" : "⏳"}</span>
                          <span>
                            {order.isPaid
                              ? "Оплачено"
                              : isUnpaidPlataOrder(order)
                              ? "Моно не оплачено"
                              : "Очікує"}
                          </span>
                        </div>
                      </div>

                      {/* Customer Row with Call Button */}
                      <div className="flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 text-white font-bold text-xs">
                            {order.user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {order.user.name}
                            </div>
                            <a
                              href={`tel:${order.user.phone}`}
                              className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                            >
                              {order.user.phone}
                            </a>
                          </div>
                        </div>

                        {order.user.chatId ? (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                            Telegram ✓
                          </span>
                        ) : (
                          <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-500 text-[10px] font-medium">
                            Без TG
                          </span>
                        )}
                      </div>

                      {/* Address */}
                      <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <span className="text-slate-400 shrink-0 mt-0.5">📍</span>
                        <span className="font-medium leading-relaxed">{getOrderAddressLabel(order)}</span>
                      </div>

                      {/* Package details, sum, payment method */}
                      <div className="space-y-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold border border-indigo-100 dark:border-indigo-900/40">
                            📦 {order.packageType}
                          </span>
                          {isLegacyBotOrder(order.notes, order.items) && (
                            <span
                              title="Замовлення оформлено через старий Telegram-бот"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300 text-xs font-black border border-fuchsia-200 dark:border-fuchsia-800/60"
                            >
                              🤖 Старий бот
                            </span>
                          )}
                          {extractOrderCityId(order.notes, order.items) === "dnipro" && (
                            <span
                              title="Замовлення для м. Дніпро"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-black border border-sky-200 dark:border-sky-800/60"
                            >
                              📍 Дніпро
                            </span>
                          )}
                          {cancelSummary && (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border ${
                                cancelSummary.isCancelled
                                  ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"
                                  : "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60"
                              }`}
                            >
                              {cancelSummary.label}
                            </span>
                          )}
                          <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">
                            📅 {formatDaysLabel(daysCount, order.deliveryDate)}
                          </span>
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            🍴 {order.cutlery} шт
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 text-xs font-bold border border-emerald-200 dark:border-emerald-800">
                            💰 {order.price !== null && order.price > 0 ? `${order.price} ₴` : order.packageType.toLowerCase().includes("ind") ? "Індивідуально" : "0 ₴"}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {getOrderPaymentBadgeLabel(order)}
                          </span>

                          {order.receiptUrl ? (
                            <a
                              href={order.receiptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 px-2.5 py-1 text-xs font-bold border border-blue-200 dark:border-blue-800 transition"
                            >
                              <span>{order.receiptUrl.toLowerCase().includes(".pdf") ? "📄 PDF Чек" : "🧾 Квитанція"}</span>
                              <span className="text-[10px]">↗</span>
                            </a>
                          ) : order.paymentMethod === 'bank_transfer' && !order.isPaid ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 px-2 py-0.5 text-[11px] font-medium border border-amber-200 dark:border-amber-800">
                              Без чека
                            </span>
                          ) : null}
                        </div>

                        {order.sheetConfigMissing && (
                          <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs font-bold text-red-700 dark:text-red-300">
                            ⚠️ ТАБЛИЦЯ НЕ ЗНАЙДЕНА — ВНЕСТИ ВРУЧНУ
                          </div>
                        )}

                        {order.notes && (
                          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                            <ExpandableComment
                              text={order.notes}
                              prefix={<>💬 <b>Коментар:</b> </>}
                            />
                          </div>
                        )}

                        {order.menuDetails && (
                          <details className="group pt-1">
                            <summary className="cursor-pointer text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1">
                              <span className="group-open:rotate-90 transition-transform">▶</span>
                              Деталі раціону
                            </summary>
                            <div className="mt-2 rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5 border border-slate-200 dark:border-slate-800">
                              <pre className="whitespace-pre-wrap text-[11px] text-slate-600 dark:text-slate-400 font-mono leading-relaxed">
                                {order.menuDetails}
                              </pre>
                            </div>
                          </details>
                        )}
                      </div>

                      {/* Status Selector & Actions */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-500 font-medium">Статус:</span>
                          <OrderStatusSelect orderId={order.id} currentStatus={order.status} />
                        </div>

                        <OrderActionButtons
                          orderId={order.id}
                          isPaid={order.isPaid}
                          hasChatId={!!order.user.chatId}
                          orderStatus={order.status}
                          orderPrice={order.price}
                          packageType={order.packageType}
                          customerName={order.user.name}
                          customerPhone={order.user.phone}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block">
                <SyncedHorizontalScroll>
                  <table className="min-w-full border-collapse">
                    <thead className="bg-gray-50 dark:bg-slate-950 text-left text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-4 sm:px-6 w-32">ID / Дата</th>
                        <th className="px-4 py-4 sm:px-6 w-40">Клієнт</th>
                        <th className="px-4 py-4 sm:px-6 w-56">Таблиця</th>
                        <th className="px-4 py-4 sm:px-6 w-48">Адреса</th>
                        <th className="px-4 py-4 sm:px-6 min-w-[300px]">Пакет</th>
                        <th className="px-4 py-4 sm:px-6 w-32">Оплата</th>
                        <th className="px-4 py-4 sm:px-6 w-40">Статус</th>
                        <th className="px-4 py-4 sm:px-6 w-48">Коментар</th>
                        <th className="sticky right-0 bg-gradient-to-r from-slate-50 to-blue-50 dark:from-slate-900 dark:to-slate-800 px-4 py-4 shadow-[-8px_0_20px_-5px_rgba(0,0,0,0.1)] sm:px-6 z-10 w-32">Дії</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {ordersWithMenuDetails.map((order) => {
                        const daysCount = getOrderDaysCount(order.items);
                        const cancelSummary = getOrderCancellationSummary(order);

                        return (
                          <tr
                            key={order.id}
                            className={`transition-colors duration-150 align-top ${
                              cancelSummary?.isCancelled
                                ? "bg-rose-50/40 dark:bg-rose-950/15 hover:bg-rose-50/70 dark:hover:bg-rose-950/25"
                                : "hover:bg-blue-50/50 dark:hover:bg-blue-900/20"
                            }`}
                          >
                            <td className="px-4 py-5 sm:px-6 align-top">
                              <div className="inline-flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5">
                                <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300">{order.id.slice(0, 8)}</span>
                              </div>
                              <div className="mt-2 text-xs text-slate-500">{formatDateTime(order.createdAt)}</div>
                            </td>
                            <td className="px-4 py-5 sm:px-6 align-top">
                              <div className="flex items-center gap-2">
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 text-white font-bold text-sm">
                                  {order.user.name.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{order.user.name}</div>
                                  <div className="text-xs text-slate-500">{order.user.phone}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-5 sm:px-6 align-top">
                              {order.sheetConfigMissing ? (
                                <div className="max-w-56 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-bold text-red-700 dark:text-red-300">
                                  ТАБЛИЦЯ НЕ ЗНАЙДЕНА — ВНЕСТИ ВРУЧНУ
                                </div>
                              ) : null}
                            </td>
                            <td className="px-4 py-5 sm:px-6 align-top">
                              <div className="flex items-start gap-2">
                                <span className="text-slate-400 mt-0.5">📍</span>
                                <div className="text-sm text-slate-700 dark:text-slate-300 max-w-xs">{getOrderAddressLabel(order)}</div>
                              </div>
                            </td>
                            <td className="px-4 py-5 sm:px-6 align-top min-w-[300px]">
                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="inline-flex items-center gap-2 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 px-3 py-1.5">
                                    <span className="text-sm font-bold text-indigo-700 dark:text-indigo-300">{order.packageType}</span>
                                  </div>
                                  {isLegacyBotOrder(order.notes, order.items) && (
                                    <span
                                      title="Замовлення оформлено через старий Telegram-бот"
                                      className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-200 dark:border-fuchsia-800/60 bg-fuchsia-50 dark:bg-fuchsia-950/60 px-2.5 py-1 text-xs font-black text-fuchsia-700 dark:text-fuchsia-300"
                                    >
                                      🤖 Старий бот
                                    </span>
                                  )}
                                  {extractOrderCityId(order.notes, order.items) === "dnipro" && (
                                    <span
                                      title="Замовлення для м. Дніпро"
                                      className="inline-flex items-center gap-1 rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/60 px-2.5 py-1 text-xs font-black text-sky-700 dark:text-sky-300"
                                    >
                                      📍 Дніпро
                                    </span>
                                  )}
                                  {cancelSummary && (
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                                        cancelSummary.isCancelled
                                          ? "border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300"
                                          : "border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300"
                                      }`}
                                    >
                                      {cancelSummary.label}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-600 dark:text-slate-400">📅 {formatDaysLabel(daysCount, order.deliveryDate)}</div>
                                <div className="text-xs text-slate-600 dark:text-slate-400">🍴 Прибори: {order.cutlery}</div>
                                {order.packageType && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <div className="inline-flex items-center gap-1 rounded-lg bg-green-100 dark:bg-green-950/60 px-2.5 py-1 text-sm font-bold text-green-700 dark:text-green-300">
                                      <span>💰</span>
                                      <span>
                                        {order.price !== null && order.price > 0 
                                          ? `${order.price} ₴` 
                                          : order.packageType.toLowerCase().includes("ind") 
                                            ? "Індивідуально" 
                                            : "0 ₴"}
                                      </span>
                                    </div>
                                    <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600">
                                      {getOrderPaymentBadgeLabel(order)}
                                    </div>
                                    {order.receiptUrl ? (
                                      <a
                                        href={order.receiptUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/80 px-2.5 py-1 text-xs font-bold border border-blue-200 dark:border-blue-800 transition shadow-xs"
                                        title="Переглянути прикріплену квитанцію"
                                      >
                                        <span>{order.receiptUrl.toLowerCase().includes(".pdf") ? "📄" : "🧾"}</span>
                                        <span>{order.receiptUrl.toLowerCase().includes(".pdf") ? "PDF Чек" : "Квитанція"}</span>
                                        <span className="text-[10px]">↗</span>
                                      </a>
                                    ) : order.paymentMethod === 'bank_transfer' && !order.isPaid ? (
                                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 px-2 py-0.5 text-[11px] font-medium border border-amber-200 dark:border-amber-800">
                                        Без чека
                                      </span>
                                    ) : null}
                                  </div>
                                )}
                                {order.menuDetails && (
                                  <details className="mt-3 group">
                                    <summary className="cursor-pointer text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1">
                                      <span className="group-open:rotate-90 transition-transform">▶</span>
                                      Деталі раціону
                                    </summary>
                                    <div className="mt-2 rounded-lg bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-700">
                                      <pre className="whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-400 font-mono leading-relaxed">
                                        {order.menuDetails}
                                      </pre>
                                    </div>
                                  </details>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-5 sm:px-6 align-top">
                              <div
                                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold shadow-sm whitespace-nowrap ${
                                  order.isPaid
                                    ? "bg-gradient-to-r from-green-400 to-emerald-500 text-white"
                                    : isUnpaidPlataOrder(order)
                                    ? "bg-gradient-to-r from-rose-500 to-red-600 text-white"
                                    : "bg-gradient-to-r from-amber-400 to-orange-500 text-white"
                                }`}
                              >
                                <span>{order.isPaid ? "✓" : isUnpaidPlataOrder(order) ? "!" : "⏳"}</span>
                                <span>
                                  {order.isPaid
                                    ? "Оплачено"
                                    : isUnpaidPlataOrder(order)
                                    ? "Моно не оплачено"
                                    : "Очікує"}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-5 sm:px-6 align-top">
                              <div className="space-y-3">
                                <div
                                  className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold shadow-sm ${getOrderStatusClasses(order.status)}`}
                                >
                                  {getOrderStatusLabel(order.status)}
                                </div>
                                {cancelSummary && (
                                  <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                                    {cancelSummary.label}
                                  </div>
                                )}
                                <OrderStatusSelect orderId={order.id} currentStatus={order.status} />
                              </div>
                            </td>
                            <td className="px-4 py-5 sm:px-6 align-top">
                              <div className="max-w-xs">
                                {order.notes ? (
                                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                                    <div className="flex items-start gap-2">
                                      <span className="text-amber-500 mt-0.5 shrink-0">💬</span>
                                      <ExpandableComment text={order.notes} className="min-w-0 flex-1" />
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400 italic">Немає коментаря</span>
                                )}
                              </div>
                            </td>
                            <td className="sticky right-0 bg-white dark:bg-slate-900 px-4 py-5 shadow-[-8px_0_20px_-5px_rgba(0,0,0,0.1)] sm:px-6 z-10">
                              <OrderActionButtons
                                orderId={order.id}
                                isPaid={order.isPaid}
                                hasChatId={!!order.user.chatId}
                                orderStatus={order.status}
                                orderPrice={order.price}
                                packageType={order.packageType}
                                customerName={order.user.name}
                                customerPhone={order.user.phone}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </SyncedHorizontalScroll>
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
