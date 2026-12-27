import Link from "next/link";
import prisma from "@/lib/prisma";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { getPublicSettings } from "@/app/actions/settings";
import { getMenuWeekMondayYmd, parseOpenWeekMonday } from "@/lib/order-logic";
import {
  getKyivIsoWeekWindow,
  getKyivYmdString,
} from "@/lib/order-day-counts-format";
import {
  buildAdminWeekSummary,
  normalizeToMondayYmd,
  shiftYmd,
  type WeeklyOrderDaySourceRow,
} from "@/lib/admin-week-summary";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import WeekSummaryClient from "./WeekSummaryClient";

export const dynamic = "force-dynamic";

export default async function AdminWeekPage(props: {
  searchParams?: Promise<{ week?: string }> | { week?: string };
}) {
  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return (
      <main className="min-h-[100dvh] bg-gray-100 dark:bg-slate-800 px-4 py-8 text-gray-800 dark:text-slate-200 sm:px-6">
        <section className="mx-auto max-w-2xl rounded-xl bg-white dark:bg-slate-900 p-8 text-center shadow-sm ring-1 ring-gray-200">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">
            Доступ заборонено
          </h1>
          <p className="mt-3 text-sm text-gray-600 dark:text-slate-400">
            Увійдіть як адміністратор, щоб переглянути тижневу зводку.
          </p>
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

  const [searchParams, publicSettings] = await Promise.all([
    props.searchParams,
    getPublicSettings(),
  ]);

  const now = new Date();
  const todayYmd = getKyivYmdString(now);
  const currentWeekMondayYmd = normalizeToMondayYmd(todayYmd);
  const nextWeekMondayYmd = shiftYmd(currentWeekMondayYmd, 7);
  const openWeekMondayYmd = parseOpenWeekMonday(publicSettings.orderingMode)
    ? getMenuWeekMondayYmd(now, publicSettings.orderingMode)
    : null;
  const maxAllowedMondayYmd =
    openWeekMondayYmd && openWeekMondayYmd > nextWeekMondayYmd
      ? openWeekMondayYmd
      : nextWeekMondayYmd;

  const rawWeekParam = (searchParams?.week || "").trim();
  let selectedMondayYmd = /^\d{4}-\d{2}-\d{2}$/.test(rawWeekParam)
    ? normalizeToMondayYmd(rawWeekParam)
    : currentWeekMondayYmd;
  if (selectedMondayYmd > maxAllowedMondayYmd) {
    selectedMondayYmd = maxAllowedMondayYmd;
  }

  const [y, m, d] = selectedMondayYmd.split("-").map(Number);
  const weekWindow = getKyivIsoWeekWindow(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));

  // Fetch all OrderDays for the selected week
  const weekOrderDays = await prisma.orderDay.findMany({
    where: {
      deliveryDate: {
        gte: weekWindow.startUtc,
        lte: weekWindow.endUtc,
      },
    },
    select: {
      deliveryDate: true,
      status: true,
      order: {
        select: {
          id: true,
          status: true,
          packageType: true,
          price: true,
          isPaid: true,
          paymentMethod: true,
          balanceDaysUsed: true,
          notes: true,
          items: true,
          userId: true,
          user: {
            select: {
              name: true,
              phone: true,
              chatId: true,
            },
          },
        },
      },
    },
    orderBy: {
      deliveryDate: "asc",
    },
  });

  const userIdsInWeek = Array.from(
    new Set(weekOrderDays.map((od) => od.order.userId).filter(Boolean)),
  );

  // Check which clients already have active orders AFTER this week (for renewal hints)
  const nextMondayYmd = shiftYmd(selectedMondayYmd, 7);
  const [ny, nm, nd] = nextMondayYmd.split("-").map(Number);
  const afterWeekStartUtc = new Date(Date.UTC(ny, nm - 1, nd, 0, 0, 0) - 6 * 3_600_000);

  const usersWithFutureDays = new Set<string>();
  if (userIdsInWeek.length > 0) {
    const futureOrderDays = await prisma.orderDay.findMany({
      where: {
        status: { not: "cancelled" },
        deliveryDate: {
          gte: afterWeekStartUtc,
        },
        order: {
          userId: { in: userIdsInWeek },
          status: { notIn: ["cancelled", "Скасовано"] },
          NOT: {
            paymentMethod: { in: ["plata", "monobank"] },
            isPaid: false,
            price: { gt: 0 },
          },
        },
      },
      select: {
        deliveryDate: true,
        order: {
          select: {
            userId: true,
          },
        },
      },
    });

    for (const fod of futureOrderDays) {
      const fYmd = getKyivYmdString(new Date(fod.deliveryDate));
      if (fYmd >= nextMondayYmd) {
        usersWithFutureDays.add(fod.order.userId);
      }
    }
  }

  const sourceRows: WeeklyOrderDaySourceRow[] = weekOrderDays.map((od) => ({
    deliveryDate: od.deliveryDate,
    dayStatus: od.status,
    orderId: od.order.id,
    orderStatus: od.order.status,
    packageType: od.order.packageType,
    price: od.order.price || 0,
    isPaid: od.order.isPaid,
    paymentMethod: od.order.paymentMethod || "cash",
    balanceDaysUsed: od.order.balanceDaysUsed || 0,
    notes: od.order.notes,
    items: od.order.items,
    userId: od.order.userId,
    userName: od.order.user?.name || "Клієнт",
    userPhone: od.order.user?.phone || "",
    userChatId: od.order.user?.chatId || null,
  }));

  const summary = buildAdminWeekSummary({
    mondayYmd: selectedMondayYmd,
    todayYmd,
    rows: sourceRows,
    usersWithFutureDays,
  });

  return (
    <main className="min-h-[100dvh] bg-slate-50/70 dark:bg-slate-950 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-slate-100">
              🗓️ Тижнева зводка замовлень
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 font-medium">
              Скільки днів замовив кожен клієнт, у кого закінчується раціон та швидкий перехід до замовлень
            </p>
          </div>
          <Link
            href="/admin/orders"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition shadow-2xs self-start sm:self-auto"
          >
            📦 Усі замовлення →
          </Link>
        </div>

        <AdminHelpBanner
          id="week"
          title="Азбука розділу «Тиждень» — контроль кількості днів та продовжень"
          description="Тут зібрано всіх клієнтів за обраний тиждень (Пн–Нд) в одному місці — не треба вручну рахувати дні по вкладках таблиці."
          items={[
            {
              icon: "🗓️",
              title: "Сітка Пн–Нд та підсумок днів",
              text: "Зелені квадратики показують активні дні доставки клієнта, червоний «✕» — скасований день. Якщо людина дозамовила ще дні на цей самий тиждень, усі її дні сумуються автоматично.",
            },
            {
              icon: "🔔",
              title: "Фільтр «На продовження»",
              text: "Підсвічує клієнтів, у яких останній день доставки припадає на сьогодні, завтра або вже минув на цьому тижні — і при цьому вони ще НЕ оформили замовлення на наступний тиждень.",
            },
            {
              icon: "📦",
              title: "Швидкі посилання на замовлення",
              text: "Натисніть на номер будь-якого замовлення (наприклад #3bdc0f) або кнопку «Замовлення» — відкриється розділ «Замовлення», вже відфільтрований по цьому клієнту/замовленню.",
            },
            {
              icon: "💬",
              title: "Кнопка «Написати»",
              text: "Одразу відкриває розділ «Сповіщення» в режимі особистого повідомлення з уже вибраним клієнтом — можна в 1 клік запитати про продовження.",
            },
          ]}
        />

        <WeekSummaryClient
          key={summary.mondayYmd}
          summary={summary}
          todayYmd={todayYmd}
          currentWeekMondayYmd={currentWeekMondayYmd}
          openWeekMondayYmd={openWeekMondayYmd}
          maxAllowedMondayYmd={maxAllowedMondayYmd}
          closedDeliveryDates={publicSettings.closedDeliveryDates}
        />
      </div>
    </main>
  );
}
