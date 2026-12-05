import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import PendingPaymentsClient, { type RefundItem } from "./PendingPaymentsClient";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";

export const dynamic = "force-dynamic";

export default async function PendingPaymentsPage(props: {
  searchParams: Promise<{ tab?: string; type?: string }>;
}) {
  const admin = await getAuthenticatedAdminUser();

  if (!admin) {
    redirect("/");
  }

  const searchParams = await props.searchParams;
  const tab = searchParams?.tab === "history" ? "history" : "pending";
  const type =
    searchParams?.type === "refunds"
      ? "refunds"
      : searchParams?.type === "orders"
      ? "orders"
      : "subscriptions";

  const isHistory = tab === "history";

  // 1. Pending counts for subscription purchases (IBAN)
  const pendingPurchasesCount = await prisma.subscriptionPurchase.count({
    where: { status: "CREDITED_PENDING_CONFIRMATION" },
  });

  // 2. Pending counts for daily ration orders (IBAN / receipt unconfirmed)
  const pendingOrdersCount = await prisma.order.count({
    where: {
      AND: [
        {
          OR: [
            { paymentMethod: "bank_transfer" },
            { receiptUrl: { not: null } },
          ],
        },
        {
          isPaid: false,
          NOT: [
            { status: "Скасовано" },
            { status: "cancelled" },
          ],
        },
      ],
    },
  });

  // 3. Fetch potential refund orders:
  // Orders where money was paid (isPaid: true) OR payment was IBAN/receipt,
  // and either order.status is "cancelled"/"Скасовано" or some days are "cancelled"
  const potentialRefundOrders = await prisma.order.findMany({
    where: {
      price: { gt: 0 },
      OR: [
        { isPaid: true },
        { receiptUrl: { not: null } },
        { paymentMethod: "bank_transfer" },
      ],
      AND: [
        {
          OR: [
            { status: "cancelled" },
            { status: "Скасовано" },
            { days: { some: { status: "cancelled" } } },
          ],
        },
      ],
    },
    include: {
      user: {
        select: {
          name: true,
          phone: true,
          address: true,
        },
      },
      days: {
        orderBy: { deliveryDate: "asc" },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  // 4. Fetch potential refund subscriptions:
  // Subscriptions that were cancelled but had payment method IBAN or receipt attached
  const potentialRefundPurchases = await prisma.subscriptionPurchase.findMany({
    where: {
      status: "CANCELLED",
      finalPrice: { gt: 0 },
      OR: [
        { receiptUrl: { not: null } },
        { paymentMethod: "bank_transfer" },
        { confirmedBy: { contains: "NEED_REFUND" } },
      ],
    },
    include: {
      user: {
        select: {
          name: true,
          phone: true,
          address: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  // Map into structured RefundItem for orders
  const orderRefundItems: RefundItem[] = potentialRefundOrders
    .map((order) => {
      const cancelledDays = order.days.filter((d) => d.status === "cancelled");
      const totalDaysCount = order.days.length || 1;
      
      // How many cancelled days are fiat (not covered by subscription balance)
      const fiatCancelledCount =
        order.days.length > 0
          ? Math.max(0, cancelledDays.length - order.balanceDaysUsed)
          : order.status === "cancelled" || order.status === "Скасовано"
          ? 1
          : 0;

      const isResolved =
        cancelledDays.length > 0
          ? cancelledDays.every((d) => d.cancelReason?.includes("[RESOLVED"))
          : Boolean(order.notes?.includes("[RESOLVED"));

      // Estimate refund amount: divide fiat price only over fiat days (excluding balance-covered days)
      const fiatTotalDays = Math.max(1, totalDaysCount - (order.balanceDaysUsed || 0));
      const refundAmount =
        order.days.length > 0 && order.price
          ? cancelledDays.length === order.days.length || fiatCancelledCount >= fiatTotalDays
            ? order.price
            : Math.round((order.price / fiatTotalDays) * fiatCancelledCount)
          : order.price || 0;

      const latestCancelledAt = cancelledDays.reduce<Date | null>((latest, d) => {
        if (!d.cancelledAt) return latest;
        return !latest || d.cancelledAt > latest ? d.cancelledAt : latest;
      }, null);

      return {
        id: order.id,
        itemType: "order" as const,
        packageType: order.packageType,
        totalPrice: order.price || 0,
        refundAmount,
        paymentMethod: order.paymentMethod,
        receiptUrl: order.receiptUrl,
        isPaid: order.isPaid,
        createdAt: order.createdAt,
        cancelledAt: latestCancelledAt,
        cancelledDaysCount: cancelledDays.length || (order.status === "cancelled" || order.status === "Скасовано" ? 1 : 0),
        totalDaysCount,
        fiatCancelledCount,
        cancelledDates: cancelledDays.map((d) => d.deliveryDate),
        cancelReason: cancelledDays[0]?.cancelReason || order.notes || null,
        isResolved,
        user: order.user,
      };
    })
    .filter((item) => item.fiatCancelledCount > 0 || item.cancelledDaysCount > 0);

  // Map into structured RefundItem for subscriptions
  const subscriptionRefundItems: RefundItem[] = potentialRefundPurchases.map((purchase) => {
    const isResolved = Boolean(purchase.confirmedBy?.includes("[RESOLVED"));
    return {
      id: purchase.id,
      itemType: "subscription" as const,
      packageType: `Абонемент ${purchase.packageId}`,
      totalPrice: purchase.finalPrice,
      refundAmount: purchase.finalPrice,
      paymentMethod: purchase.paymentMethod,
      receiptUrl: purchase.receiptUrl,
      isPaid: false,
      createdAt: purchase.createdAt,
      cancelledAt: purchase.confirmedAt || purchase.updatedAt,
      cancelledDaysCount: purchase.days,
      totalDaysCount: purchase.days,
      fiatCancelledCount: purchase.days,
      cancelledDates: [],
      cancelReason: purchase.confirmedBy || "Скасовано клієнтом (перевірте виписку)",
      isResolved,
      user: {
        name: purchase.user.name,
        phone: purchase.user.phone,
        address: purchase.user.address || null,
      },
    };
  });

  const refundItems = [...orderRefundItems, ...subscriptionRefundItems].sort((a, b) => {
    const dateA = a.cancelledAt ? new Date(a.cancelledAt).getTime() : new Date(a.createdAt).getTime();
    const dateB = b.cancelledAt ? new Date(b.cancelledAt).getTime() : new Date(b.createdAt).getTime();
    return dateB - dateA;
  });

  const pendingRefunds = refundItems.filter((item) => !item.isResolved);
  const historyRefunds = refundItems.filter((item) => item.isResolved);
  const pendingRefundsCount = pendingRefunds.length;
  const displayedRefunds = isHistory ? historyRefunds : pendingRefunds;

  // Fetch subscription purchases
  const purchases = await prisma.subscriptionPurchase.findMany({
    where: isHistory
      ? { status: { not: "CREDITED_PENDING_CONFIRMATION" } }
      : { status: "CREDITED_PENDING_CONFIRMATION" },
    include: {
      user: {
        select: {
          name: true,
          phone: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    ...(isHistory ? { take: 100 } : {}),
  });

  // Fetch daily ration orders with bank_transfer or receipt
  const orders = await prisma.order.findMany({
    where: isHistory
      ? {
          AND: [
            {
              OR: [
                { paymentMethod: "bank_transfer" },
                { receiptUrl: { not: null } },
              ],
            },
            {
              OR: [
                { isPaid: true },
                { status: "Скасовано" },
                { status: "cancelled" },
              ],
            },
          ],
        }
      : {
          AND: [
            {
              OR: [
                { paymentMethod: "bank_transfer" },
                { receiptUrl: { not: null } },
              ],
            },
            {
              isPaid: false,
              NOT: [
                { status: "Скасовано" },
                { status: "cancelled" },
              ],
            },
          ],
        },
    include: {
      user: {
        select: {
          name: true,
          phone: true,
          address: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    ...(isHistory ? { take: 100 } : {}),
  });

  const totalPending = pendingPurchasesCount + pendingOrdersCount + pendingRefundsCount;

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">
            Оплати та повернення
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
            Підтвердження банківських оплат (IBAN) та врегулювання скасованих раціонів (Refunds)
          </p>
        </div>
        {!isHistory && totalPending > 0 && (
          <div className="rounded-full bg-yellow-100 dark:bg-yellow-950/60 dark:text-yellow-300 px-3.5 py-1 text-sm font-semibold text-yellow-800 border border-yellow-200 dark:border-yellow-800">
            Потребують уваги: {totalPending}
          </div>
        )}
      </div>

      <AdminHelpBanner
        id="pending-payments"
        title="Азбука розділу «Оплати» — перевірка чеків та повернення"
        description="Сюди приходять усі оплати за банківськими реквізитами (IBAN) та скасовані клієнтами замовлення, за які вони вже заплатили."
        items={[
          {
            icon: "🎫",
            title: "Вкладки «Абонементи» та «Окремі раціони»",
            text: "Перевіряйте платежі за пакети днів (абонементи) та разові замовлення. Натисніть на прев'ю чека чи «Відкрити PDF», щоб звірити з випискою в банку.",
          },
          {
            icon: "✅",
            title: "Зелена кнопка «Підтвердити»",
            text: "Тисніть ТІЛЬКИ після того, як побачили гроші на рахунку ФОП у своєму банку! Клієнту зарахуються дні, а замовлення стане «Оплачено».",
          },
          {
            icon: "❌",
            title: "Червона кнопка «Відхилити»",
            text: "Система чесно перепитає: чи зайшли реально гроші в банк? Якщо ні — замовлення скасується. Якщо гроші все ж зайшли — заявка перелетить у «До повернення».",
          },
          {
            icon: "💸",
            title: "Вкладка «До повернення» (Refunds)",
            text: "Сюди падають замовлення, які клієнт встиг оплатити (Моно або IBAN), а потім скасував. Біля вкладки горить червона цифра, поки ви не розберетеся з клієнтом.",
          },
          {
            icon: "🟢",
            title: "«Нарахувати баланс (+Xд)» (у поверненнях)",
            text: "Якщо клієнт згоден замовити іншого дня — тисніть цю кнопку: гроші лишаються у нас, а дні додаються йому на баланс абонемента.",
          },
          {
            icon: "⚪",
            title: "«Повернено вручну» або «❌ Оплати не було»",
            text: "«Повернено вручну» тисніть, коли вже переказали гроші клієнту назад на карту. «Оплати не було» — якщо він прикріпив пустий чек і гроші насправді не заходили.",
          },
        ]}
        tips={[
          "НІКОЛИ не натискайте «Підтвердити» чи «Відхилити» навмання — спочатку відкрийте додаток банку й перевірте реальне надходження грошей.",
          "Перемикач «📜 Історія» показує всі старі вже перевірені чеки та повернення.",
        ]}
      />

      <PendingPaymentsClient
        purchases={purchases}
        orders={orders}
        refunds={displayedRefunds}
        activeType={type}
        activeTab={tab}
        pendingPurchasesCount={pendingPurchasesCount}
        pendingOrdersCount={pendingOrdersCount}
        pendingRefundsCount={pendingRefundsCount}
      />
    </div>
  );
}
