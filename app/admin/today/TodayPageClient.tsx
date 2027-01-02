"use client";

import { useState, useTransition, useRef, useEffect, useMemo } from "react";
import { Search, X } from "lucide-react";
import {
  updateOrderDeliveryInfo,
  notifyTodayOrders,
  notifySingleTodayOrder,
  exportToKitchenSheet,
  syncDeliveryTimesFromSheetAction,
  reconcileTodaySheetAction,
} from "@/app/actions/admin";
import SyncedHorizontalScroll from "@/components/admin/SyncedHorizontalScroll";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import ExpandableComment from "@/components/admin/ExpandableComment";
import TelegramHistoryModalButton from "@/components/admin/TelegramHistoryModalButton";
import { ALL_DELIVERY_TIME_SLOTS, DELIVERY_TIME_GROUPS } from "@/lib/delivery-time-slots";
import { isLegacyBotOrder, type BroadcastBotChannel } from "@/lib/legacy-bot-bridge";
import { extractOrderDaysCountFromItems } from "@/lib/order-day-counts-format";

type Order = {
  id: string;
  orderDayId: string | null;
  deliveryDate: Date;
  deliveryAddress: string | null;
  packageType: string;
  cutlery: number;
  notes: string | null;
  items?: unknown;
  deliveryTime: string | null;
  deliveryNote: string | null;
  price: number | null;
  isPaid?: boolean;
  paymentMethod?: string | null;
  balanceDaysUsed?: number | null;
  user: {
    id: string;
    name: string;
    phone: string;
    chatId: string | null;
    address: string | null;
  };
};

type Props = {
  initialOrders: Order[];
  initialDate: string;
  hasLegacyBot?: boolean;
};

const BOT_CHANNEL_LABELS: Record<BroadcastBotChannel, string> = {
  smart: "2 боти (без дублів)",
  new_only: "Тільки новий бот",
  legacy_only: "Тільки старий бот",
  both: "Обидва дублем",
};

export default function TodayPageClient({
  initialOrders,
  initialDate,
  hasLegacyBot = false,
}: Props) {
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [globalNote, setGlobalNote] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "site" | "legacy">("all");
  const [botChannel, setBotChannel] = useState<BroadcastBotChannel>(
    hasLegacyBot ? "smart" : "new_only",
  );
  const [orders, setOrders] = useState(initialOrders);

  const dayStats = useMemo(() => {
    const clientIds = new Set<string>();
    let legacyCount = 0;
    let siteCount = 0;
    let revenueRaw = 0;
    let paidRevenueRaw = 0;
    let unpaidRevenueRaw = 0;
    let subscriptionCount = 0;

    for (const o of orders) {
      clientIds.add(o.user.id);
      if (isLegacyBotOrder(o.notes, o.items)) {
        legacyCount += 1;
      } else {
        siteCount += 1;
      }
      const totalOrderDays = Math.max(1, extractOrderDaysCountFromItems(o.items));
      const price = o.price || 0;
      const dayShare = price > 0 ? price / totalOrderDays : 0;
      if (dayShare > 0) {
        revenueRaw += dayShare;
        if (o.isPaid) {
          paidRevenueRaw += dayShare;
        } else {
          unpaidRevenueRaw += dayShare;
        }
      } else if ((o.balanceDaysUsed || 0) > 0) {
        subscriptionCount += 1;
      }
    }

    return {
      totalCount: orders.length,
      uniqueClientsCount: clientIds.size,
      siteCount,
      legacyCount,
      estimatedDayRevenue: Math.round(revenueRaw),
      paidDayRevenue: Math.round(paidRevenueRaw),
      unpaidDayRevenue: Math.round(unpaidRevenueRaw),
      subscriptionCount,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    const hasDigitQuery = qDigits.length >= 3;

    return orders.filter((order) => {
      const legacy = isLegacyBotOrder(order.notes, order.items);
      if (sourceFilter === "site" && legacy) return false;
      if (sourceFilter === "legacy" && !legacy) return false;

      if (!q) return true;

      const haystacks = [
        order.id,
        order.orderDayId ?? "",
        order.user.id,
        order.user.chatId ?? "",
        order.user.name,
        order.user.phone,
        order.deliveryAddress ?? "",
        order.user.address ?? "",
        order.packageType,
        order.notes ?? "",
        order.deliveryNote ?? "",
      ];

      if (haystacks.some((v) => v.toLowerCase().includes(q))) {
        return true;
      }

      if (hasDigitQuery) {
        const phoneDigits = order.user.phone.replace(/\D/g, "");
        if (phoneDigits.includes(qDigits) || (order.user.chatId ?? "").includes(qDigits)) {
          return true;
        }
      }

      return false;
    });
  }, [orders, searchQuery, sourceFilter]);
  const latestOrdersRef = useRef(initialOrders);
  useEffect(() => {
    latestOrdersRef.current = orders;
  }, [orders]);
  const [isPending, startTransition] = useTransition();
  const [isSendingId, setIsSendingId] = useState<string | null>(null);
  const [notifyMessage, setNotifyMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const debounceTimers = useRef<Record<string, NodeJS.Timeout>>({});

  const handleDateChange = (newDate: string) => {
    setSelectedDate(newDate);
    // Only fetch if format matches DD.MM
    if (/^\d{1,2}\.\d{1,2}$/.test(newDate)) {
      startTransition(async () => {
        const response = await fetch(`/api/admin/today-orders?date=${newDate}`);
        if (response.ok) {
          const data = await response.json();
          setOrders(data.orders);
        }
      });
    }
  };

  const handleFieldUpdate = (
    orderId: string,
    orderDayId: string | null,
    field: "deliveryTime" | "deliveryNote",
    value: string
  ) => {
    // Optimistic update
    setOrders((prev) => {
      const next = prev.map((order) =>
        (orderDayId ? order.orderDayId === orderDayId : order.id === orderId)
          ? { ...order, [field]: value }
          : order
      );
      latestOrdersRef.current = next;
      return next;
    });

    // Clear existing timer for this field
    const timerKey = `${orderDayId ?? orderId}-${field}`;
    if (debounceTimers.current[timerKey]) {
      clearTimeout(debounceTimers.current[timerKey]);
    }

    // Set new debounced save
    debounceTimers.current[timerKey] = setTimeout(() => {
      startTransition(async () => {
        const order = latestOrdersRef.current.find((o) =>
          orderDayId ? o.orderDayId === orderDayId : o.id === orderId
        );
        if (!order) return;

        await updateOrderDeliveryInfo(
          orderId,
          orderDayId,
          field === "deliveryTime" ? value : order.deliveryTime,
          field === "deliveryNote" ? value : order.deliveryNote
        );
      });
    }, 800);
  };

  const handleSyncFromSheet = (sendNotifications: boolean) => {
    const channelHint = hasLegacyBot ? `\nКанал: ${BOT_CHANNEL_LABELS[botChannel]}.` : "";
    if (
      sendNotifications &&
      !confirm(
        `Зчитати час доставки та нотатки зі стовпців S–X вкладки ${selectedDate} та одразу розіслати всім клієнтам у Telegram?${channelHint}`,
      )
    ) {
      return;
    }

    setNotifyMessage(null);
    startTransition(async () => {
      const result = await syncDeliveryTimesFromSheetAction(
        selectedDate,
        sendNotifications,
        globalNote,
        botChannel,
      );
      if (result.orders) {
        setOrders(result.orders);
        latestOrdersRef.current = result.orders;
      }
      setNotifyMessage({
        type: result.ok ? "success" : "error",
        text: result.message,
      });
    });
  };

  const handleReconcileWithDb = () => {
    setNotifyMessage(null);
    startTransition(async () => {
      const checkRes = await reconcileTodaySheetAction(selectedDate, "check");
      if (!checkRes.ok) {
        setNotifyMessage({ type: "error", text: `✗ ${checkRes.message}` });
        return;
      }

      const inSync = checkRes.missingInSheet === 0 && checkRes.extraInSheet === 0;
      const confirmPrompt = inSync
        ? `${checkRes.message}\n\nОновити оформлення та перерахувати «ПІДСУМОК ДНЯ» з БД? (Правий блок S:X не чіпатиметься.)`
        : `${checkRes.message}\n\nПерезібрати ліву таблицю (B:Q) строго за даними БД? Правий блок кур'єра (S:X) не постраждає.`;

      if (!confirm(confirmPrompt)) {
        setNotifyMessage({
          type: inSync ? "success" : "error",
          text: checkRes.message,
        });
        return;
      }

      const rebuildRes = await reconcileTodaySheetAction(selectedDate, "rebuild");
      setNotifyMessage({
        type: rebuildRes.ok ? "success" : "error",
        text: rebuildRes.ok ? rebuildRes.message : `✗ ${rebuildRes.message}`,
      });
    });
  };

  const handleNotifyAll = () => {
    setNotifyMessage(null);
    startTransition(async () => {
      const result = await notifyTodayOrders(selectedDate, globalNote, botChannel);

      if (result.ok) {
        const reasons = result.skippedReasons?.length
          ? ` Причини: ${result.skippedReasons.join("; ")}`
          : "";
        const groupedSuffix =
          typeof result.messagesSent === "number" &&
          result.messagesSent > 0 &&
          result.messagesSent < (result.sent ?? 0)
            ? ` (у ${result.messagesSent === 1 ? "1 повідомленні" : `${result.messagesSent} повідомленнях`})`
            : "";
        setNotifyMessage({
          type: "success",
          text: `✓ Надіслано ${result.sent} сповіщень${groupedSuffix}. Пропущено: ${result.skipped}.${reasons}`,
        });
      } else {
        setNotifyMessage({
          type: "error",
          text: `✗ ${result.message}`,
        });
      }
    });
  };
const handleExportToKitchen = () => {
  setNotifyMessage(null);
  startTransition(async () => {
    const result = await exportToKitchenSheet(selectedDate);

    if (result.ok) {
      setNotifyMessage({
          type: "success",
          text: `✓ Успішно експортовано ${result.exported} замовлень в Google Sheets!`,
        });
      } else {
        setNotifyMessage({
          type: "error",
          text: `✗ ${result.message}`,
        });
      }
    });
  };

  const handleNotifySingle = async (order: Order) => {
    if (!order.deliveryTime && !order.deliveryNote && !globalNote.trim()) {
      alert(`Вкажіть час доставки або напишіть нотатку для клієнта ${order.user.name} перед відправкою.`);
      return;
    }

    const rowId = order.orderDayId ?? order.id;

    // Clear pending debounce timers for this row so delayed callbacks don't race
    const timeKey = `${rowId}-deliveryTime`;
    const noteKey = `${rowId}-deliveryNote`;
    if (debounceTimers.current[timeKey]) {
      clearTimeout(debounceTimers.current[timeKey]);
      delete debounceTimers.current[timeKey];
    }
    if (debounceTimers.current[noteKey]) {
      clearTimeout(debounceTimers.current[noteKey]);
      delete debounceTimers.current[noteKey];
    }

    setIsSendingId(rowId);
    setNotifyMessage(null);

    try {
      const res = await notifySingleTodayOrder(
        order.id,
        order.orderDayId,
        order.deliveryTime,
        order.deliveryNote,
        globalNote,
        botChannel,
      );
      setNotifyMessage({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Помилка при відправці";
      setNotifyMessage({
        type: "error",
        text: `✗ ${message}`,
      });
    } finally {
      setIsSendingId(null);
    }
  };

  const handleCancelOrderDay = async (order: Order, silent: boolean = false) => {
    if (!order.orderDayId) return;

    const isPaidWithMoney = Boolean(
      order.isPaid &&
      (order.price ?? 0) > 0 &&
      !(order.balanceDaysUsed && order.balanceDaysUsed > 0)
    );

    const silentHeader = silent
      ? "🔕 ТИХЕ СКАСУВАННЯ (клієнту в Telegram нічого не прийде!)\n\n"
      : "";

    const confirmMsg = isPaidWithMoney
      ? `${silentHeader}⚠️ УВАГА: За це замовлення клієнт сплатив ${order.price} ₴ (${order.paymentMethod || "картка/IBAN"})!\n\nПісля скасування воно автоматично потрапить у вкладку «Оплати → 💸 До повернення», де ви повинні:\n1) Або нарахувати клієнту день на баланс (+1д компенсація)\n2) Або повернути гроші на картку вручну.\n\nВи дійсно хочете скасувати цю доставку?`
      : `${silentHeader}Ви впевнені, що хочете скасувати це замовлення? 1 день буде автоматично повернуто клієнту на баланс абонемента, а рядок в Google Sheets стане червоним.`;

    if (!confirm(confirmMsg)) return;

    try {
      const { adminCancelOrderDay } = await import("@/app/actions/order-cancel");
      await adminCancelOrderDay(order.orderDayId, { silent });
      setOrders((prev) => prev.filter((o) => o.orderDayId !== order.orderDayId));

      if (isPaidWithMoney) {
        alert(
          `✅ Доставку скасовано!\n\n🚨 НАГАДУВАННЯ: Замовлення очікує вашого рішення у вкладці «Оплати → 💸 До повернення». Будь ласка, перейдіть туди, щоб нарахувати клієнту день або повернути кошти.`
        );
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Помилка при скасуванні";
      alert(message);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gray-50 dark:bg-slate-950 p-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-slate-100">
            📅 Доставки на сьогодні
          </h1>
          <TelegramHistoryModalButton
            scope="delivery"
            buttonLabel="Надіслані доставки (48 год)"
            modalTitle="Історія надісланих повідомлень про доставку (48 год)"
          />
        </div>

        <AdminHelpBanner
          id="today"
          title="Азбука розділу «Сьогодні» — що робить кожна кнопка"
          description="Головний пульт на день: тут видно, кому й куди везти їжу на вибрану дату, який час доставки та які кнопки натискати."
          items={[
            {
              icon: "📅",
              title: "Дата доставки (ДД.ММ)",
              text: "Введіть день і місяць (наприклад, 07.12) — таблиця покаже всі замовлення на цей день. За замовчуванням відкривається сьогодні.",
            },
            {
              icon: "📥",
              title: "Кнопка «Підтягнути час і нотатки (S:X)»",
              text: "Бере час доставки (W) та особисту нотатку клієнта (X) з правого блоку Google Таблиці і підставляє сюди всім клієнтам. Якщо у стовпці X порожньо — стара особиста нотатка очищається (таблиця головніша).",
            },
            {
              icon: "🚀",
              title: "Кнопка «З таблиці → в Telegram»",
              text: "Робить те саме, що й «Підтягнути час і нотатки (S:X)», і після вашого підтвердження одразу розсилає кожному клієнту його час та нотатку в Telegram.",
            },
            {
              icon: "🔄",
              title: "Кнопка «Звірити / перезібрати з БД»",
              text: "Перевіряє розбіжності з сайтом і перемальовує ліву частину таблиці (B:Q) строго за БД (включно з актуальною кількістю днів у стовпці G і «ПІДСУМКОМ ДНЯ»), не чіпаючи правий блок кур'єра S:X.",
            },
            {
              icon: "🍳",
              title: "Кнопка «Експорт на кухню»",
              text: "Запасна кнопка: дозаписує замовлення вибраного дня в таблицю, якщо це знадобилося вручну (у нормі замовлення летять туди самі одразу при оформленні).",
            },
            {
              icon: "📢",
              title: "Кнопка «Відправити сповіщення (Telegram)» і загальна нотатка",
              text: "Розсилає всім клієнтам із галочкою ✓ їхній час доставки, особисту нотатку (зі стовпця X чи таблиці нижче) та, за потреби, загальну нотатку дня — якщо заповнені обидві, клієнт отримає обидва тексти в одному повідомленні.",
            },
            {
              icon: "⏰",
              title: "Час доставки (вікно 30 хв, крок 10 хв) та автопам'ять",
              text: "Обирайте півгодинний інтервал із кроком 10 хвилин (16:00-16:30, 16:10-16:40...). Сайт сам зберігає останній час клієнта і підставляє його як стандартний на наступні дні, а таблиця при синхронізації завжди має пріоритет.",
            },
            {
              icon: "💬",
              title: "Коментар клієнта (кнопка «ще»)",
              text: "Довгі коментарі згортаються в 3 рядки — натисніть синю кнопку «ще», щоб прочитати повністю. У «Нотатка адміна» пишіть особисту підказку для конкретного клієнта.",
            },
            {
              icon: "❌",
              title: "Кнопки «Скасувати» та «🔕 Тихо» у рядку клієнта",
              text: "«❌ Скасувати» скасовує ЦЕЙ день, повертає баланс/оплату, закреслює рядок у таблиці й шле сповіщення в Telegram. Додаткова «🔕 Тихо» робить усе те саме, але БЕЗ повідомлення клієнту в Telegram.",
            },
            {
              icon: "👨‍👩‍👧‍👦",
              title: "Кілька замовлень на одного клієнта (авто-об’єднання)",
              text: "Якщо на один Telegram chatId оформлено 2+ раціони на день (наприклад, на всю сім’ю), бот сам об’єднає їх в одне повідомлення зі складом кожного раціону і підтягне час доставки на всі.",
            },
            {
              icon: "⏱️",
              title: "Авто-синхронізація таблиці кожні 30 хв",
              text: "Сайт сам кожні пів години перевіряє таблицю і тихо дописує пропущені замовлення, НЕ чіпаючи ваші ручні рядки з Instagram і блок S:X. Кнопка «🔄 Звірити / перезібрати з БД» потрібна лише якщо хтось випадково стер B:Q.",
            },
            {
              icon: "🍽️",
              title: "Позначка «(1.5)» біля страв",
              text: "Означає збільшену в 1,5 раза порцію обіду або вечері у програмах Active, Sport і Сушка M — так кухарі й пакувальники одразу бачать більшу грамовку.",
            },
          ]}
          tips={[
            "У рядку клієнта є маленька кнопка «📢 Надіслати» — відправляє час тільки одній цій людині.",
            "Якщо замість зеленої галочки ✓ червоний хрестик — клієнт не підключив бота, зателефонуйте йому самі.",
            "Текст шаблонного повідомлення у Telegram («🚚 Доставка FoodBalance...») та змінну {orders} можна налаштувати у розділі «⚙️ Налаштування».",
            "НІКОЛИ не видаляйте рядки руками в Google Таблиці — скасовуйте тільки кнопкою «❌ Скасувати» тут.",
          ]}
        />

        {/* Date Picker and Notify Button */}
        <div className="mb-6 rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-2">
              <label htmlFor="date-picker" className="text-sm font-semibold text-gray-700 dark:text-slate-300">
                Дата доставки (формат: ДД.МM):
              </label>
              <input
                id="date-picker"
                type="text"
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                placeholder="19.04"
                className="rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-slate-100 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => handleSyncFromSheet(false)}
                disabled={isPending || orders.length === 0}
                title="Зчитати час і особисті нотатки з правого блоку таблиці (стовпці S:X) та підставити сюди"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-amber-700 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{isPending ? "⏳" : "📥"}</span>
                <span>{isPending ? "Синхронізація..." : "Підтягнути час і нотатки (S:X)"}</span>
              </button>

              <button
                onClick={() => handleSyncFromSheet(true)}
                disabled={isPending || orders.length === 0}
                title="Зчитати час і нотатки з S:X і одразу розіслати клієнтам в Telegram"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-emerald-700 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{isPending ? "⏳" : "🚀"}</span>
                <span>{isPending ? "Відправка..." : "З таблиці → в Telegram"}</span>
              </button>

              <button
                onClick={handleReconcileWithDb}
                disabled={isPending}
                title="Перевірити розбіжності з БД і перезібрати B:Q без втрати S:X"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-indigo-700 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{isPending ? "⏳" : "🔄"}</span>
                <span>{isPending ? "Звірка..." : "Звірити / перезібрати з БД"}</span>
              </button>

              <button
                onClick={handleExportToKitchen}
                disabled={isPending || orders.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition-all hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{isPending ? "⏳" : "🍳"}</span>
                <span>{isPending ? "Експорт..." : "Експорт на кухню"}</span>
              </button>

              <button
                onClick={handleNotifyAll}
                disabled={isPending || orders.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition-all hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{isPending ? "⏳" : "📢"}</span>
                <span>{isPending ? "Відправка..." : "Відправити сповіщення (Telegram)"}</span>
              </button>
            </div>
          </div>

          {hasLegacyBot && (
            <div className="mt-4 pt-4 border-t border-gray-100 dark:border-slate-800">
              <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                    🤖 Канал Telegram-ботів (для сповіщень про доставку)
                  </span>
                  <span className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                    {botChannel === "smart"
                      ? "Новий бот + досилка клієнтам старого (без дублів)"
                      : botChannel === "legacy_only"
                        ? "Тільки через старий Telegram-бот"
                        : botChannel === "both"
                          ? "Надішле в обидва боти одночасно"
                          : "Тільки підписникам нового бота"}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBotChannel("smart")}
                    className={`rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                      botChannel === "smart"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    ✨ 2 боти (без дублів)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBotChannel("new_only")}
                    className={`rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                      botChannel === "new_only"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    🚀 Тільки новий бот
                  </button>
                  <button
                    type="button"
                    onClick={() => setBotChannel("legacy_only")}
                    className={`rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                      botChannel === "legacy_only"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    🕰️ Тільки старий бот
                  </button>
                  <button
                    type="button"
                    onClick={() => setBotChannel("both")}
                    className={`rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                      botChannel === "both"
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    🔁 Обидва дублем
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-gray-100 dark:border-slate-800">
            <label
              htmlFor="global-day-note"
              className="block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5"
            >
              📢 Загальна нотатка для всіх на цей день (опціонально):
            </label>
            <textarea
              id="global-day-note"
              rows={2}
              maxLength={1000}
              value={globalNote}
              onChange={(e) => setGlobalNote(e.target.value)}
              placeholder="Наприклад: Сьогодні можлива затримка через перекриття мосту..."
              className="w-full resize-y rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100 leading-snug"
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Надсилається всім клієнтам РАЗОМ з їхньою особистою нотаткою зі стовпця X або таблиці нижче.
            </p>
          </div>

          {notifyMessage && (
            <div
              className={`mt-4 rounded-xl px-4 py-3 text-sm font-medium shadow-sm ${
                notifyMessage.type === "success"
                  ? "bg-green-50 dark:bg-emerald-950/40 text-green-800 dark:text-emerald-300 border border-green-200 dark:border-emerald-800"
                  : "bg-red-50 dark:bg-red-900/40 text-red-800 dark:text-red-400 border border-red-200 dark:border-red-800"
              }`}
            >
              {notifyMessage.text}
            </div>
          )}
        </div>

        {/* Day Totals & Source Breakdown KPI Cards */}
        {orders.length > 0 && (
          <div className="mb-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setSourceFilter("all")}
              className={`rounded-2xl border p-4 text-left transition cursor-pointer shadow-2xs min-w-0 ${
                sourceFilter === "all"
                  ? "border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                  : "border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:border-slate-400"
              }`}
            >
              <div className="text-xs font-bold opacity-80 truncate">
                Всього чеків ({selectedDate})
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-black leading-none">
                {dayStats.totalCount}
              </div>
              <div className="mt-1 text-xs opacity-75">
                Клієнтів: <b>{dayStats.uniqueClientsCount}</b>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter((prev) => (prev === "site" ? "all" : "site"))}
              className={`rounded-2xl border p-4 text-left transition cursor-pointer shadow-2xs min-w-0 ${
                sourceFilter === "site"
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 ring-2 ring-emerald-500/40"
                  : "border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-400"
              }`}
            >
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 truncate">
                🌐 З сайту
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 leading-none">
                {dayStats.siteCount}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {sourceFilter === "site" ? "Фільтр увімкнено" : "Натисніть для фільтру"}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter((prev) => (prev === "legacy" ? "all" : "legacy"))}
              className={`rounded-2xl border p-4 text-left transition cursor-pointer shadow-2xs min-w-0 ${
                sourceFilter === "legacy"
                  ? "border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-950/60 ring-2 ring-fuchsia-500/40"
                  : "border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-fuchsia-400"
              }`}
            >
              <div className="text-xs font-bold text-fuchsia-700 dark:text-fuchsia-400 truncate">
                🤖 Зі старого бота
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 leading-none">
                {dayStats.legacyCount}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {sourceFilter === "legacy" ? "Фільтр увімкнено" : "Натисніть для фільтру"}
              </div>
            </button>

            <div className="rounded-2xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs min-w-0">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 truncate">
                💰 Денна сума (орієнтовно)
              </div>
              <div className="mt-1.5 text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 leading-none truncate">
                ~{dayStats.estimatedDayRevenue.toLocaleString("uk-UA")} ₴
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Оплачено:{" "}
                <b className="text-emerald-600 dark:text-emerald-400">
                  {dayStats.paidDayRevenue.toLocaleString("uk-UA")} ₴
                </b>
                {" · "}Очікує:{" "}
                <b className="text-amber-600 dark:text-amber-400">
                  {dayStats.unpaidDayRevenue.toLocaleString("uk-UA")} ₴
                </b>
                {dayStats.subscriptionCount > 0 && (
                  <>
                    {" · "}
                    <span className="text-blue-600 dark:text-blue-400 font-semibold">
                      🎟️ {dayStats.subscriptionCount} абон.
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Search Bar */}
        {orders.length > 0 && (
          <div className="mb-4 rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Пошук за ПІБ, телефоном, ID, ChatID, адресою або тарифом..."
                  className="w-full rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-9 py-2.5 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-400 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/40"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Очистити пошук"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="shrink-0 rounded-xl bg-gray-900 dark:bg-slate-800 px-4 py-2.5 text-center text-sm font-bold text-white shadow-sm">
                {searchQuery.trim() || sourceFilter !== "all"
                  ? `${filteredOrders.length} із ${orders.length} доставок`
                  : `${orders.length} доставок`}
              </div>
            </div>
          </div>
        )}

        {/* Orders List / Table */}
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 shadow-sm text-center">
            <p className="text-lg text-gray-600 dark:text-slate-400">Немає замовлень на цю дату</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 shadow-sm text-center space-y-3">
            <p className="text-base font-medium text-gray-700 dark:text-slate-300">
              За запитом «{searchQuery}» нічого не знайдено
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              Скинути пошук
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
            {/* Mobile View: Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOrders.map((order) => {
                const rowId = order.orderDayId ?? order.id;

                return (
                  <div key={rowId} className="p-4 space-y-3.5 bg-white dark:bg-slate-900">
                    {/* Header: Customer info & clickable phone */}
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                          <span>{order.user.name}</span>
                          {isLegacyBotOrder(order.notes, order.items) ? (
                            <span className="rounded-md bg-fuchsia-50 dark:bg-fuchsia-950/60 border border-fuchsia-200 dark:border-fuchsia-800/60 px-1.5 py-0.5 text-[10px] font-black text-fuchsia-700 dark:text-fuchsia-300">
                              🤖 Старий бот
                            </span>
                          ) : (
                            <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              🌐 Сайт
                            </span>
                          )}
                        </div>
                        <a
                          href={`tel:${order.user.phone}`}
                          className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                        >
                          {order.user.phone}
                        </a>
                      </div>

                      <div className="text-right">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {order.price ? `${order.price} ₴` : "0 ₴"}
                        </span>
                        <div className="text-[11px] text-slate-500">
                          {order.packageType}
                        </div>
                      </div>
                    </div>

                    {/* Address & cutlery */}
                    <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <span className="text-slate-400 shrink-0 mt-0.5">📍</span>
                      <span className="font-medium leading-relaxed">
                        {order.deliveryAddress || order.user.address || "Адреса не вказана"}
                      </span>
                    </div>

                    {order.cutlery > 0 && (
                      <div className="text-xs text-slate-500">
                        🍴 Прибори: <b>{order.cutlery} шт</b>
                      </div>
                    )}

                    {order.notes && (
                      <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                        <ExpandableComment
                          text={order.notes}
                          prefix={<>💬 <b>Клієнт:</b> </>}
                        />
                      </div>
                    )}

                    {/* Delivery Time & Admin Note inputs */}
                    <div className="space-y-2 pt-1 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1">
                          ⏰ Час доставки:
                        </label>
                        <select
                          value={order.deliveryTime || ""}
                          onChange={(e) =>
                            handleFieldUpdate(order.id, order.orderDayId, "deliveryTime", e.target.value)
                          }
                          className="w-full rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-gray-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                        >
                          <option value="">Не обрано</option>
                          {order.deliveryTime && !ALL_DELIVERY_TIME_SLOTS.includes(order.deliveryTime) && (
                            <option value={order.deliveryTime}>{order.deliveryTime}</option>
                          )}
                          {DELIVERY_TIME_GROUPS.map((group) => (
                            <optgroup key={group.label} label={group.label}>
                              {group.slots.map((slot) => (
                                <option key={slot} value={slot}>
                                  {slot}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1">
                          📝 Нотатка для клієнта:
                        </label>
                        <textarea
                          rows={2}
                          value={order.deliveryNote || ""}
                          onChange={(e) =>
                            handleFieldUpdate(order.id, order.orderDayId, "deliveryNote", e.target.value)
                          }
                          placeholder="Нотатка для клієнта (кур'єр, під'їзд...)"
                          className="w-full resize-y rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-gray-900 dark:text-slate-100 placeholder-gray-400 focus:border-blue-500 focus:outline-none leading-snug"
                        />
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      {order.user.chatId ? (
                        <button
                          type="button"
                          onClick={() => handleNotifySingle(order)}
                          disabled={isSendingId === rowId}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
                        >
                          <span>{isSendingId === rowId ? "⏳" : "📢"}</span>
                          <span>Надіслати в Telegram</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 italic">
                          Без Telegram
                        </span>
                      )}

                      {order.orderDayId && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCancelOrderDay(order, false)}
                            className="inline-flex items-center justify-center rounded-xl bg-red-50 dark:bg-red-900/20 px-3 py-2 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition cursor-pointer"
                          >
                            Скасувати
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelOrderDay(order, true)}
                            className="inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                            title="Тихо скасувати день (без повідомлення клієнту в Telegram)"
                          >
                            🔕 Тихо
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop View: Synced Table */}
            <div className="hidden md:block">
              <SyncedHorizontalScroll>
                <table className="w-full">
                  <thead className="bg-gray-50 dark:bg-slate-950">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        ПІБ
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Телефон
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Адреса
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Пакет
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Прибори
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Коментар клієнта
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Час доставки
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Нотатка адміна
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Ціна
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Telegram
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                        Дії
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredOrders.map((order) => (
                      <tr key={order.orderDayId ?? order.id} className="hover:bg-blue-50/50 dark:hover:bg-blue-900/20 transition">
                        <td className="px-4 py-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                          <div>{order.user.name}</div>
                          <div className="mt-1">
                            {isLegacyBotOrder(order.notes, order.items) ? (
                              <span className="inline-flex items-center rounded-md bg-fuchsia-50 dark:bg-fuchsia-950/60 border border-fuchsia-200 dark:border-fuchsia-800/60 px-1.5 py-0.5 text-[10px] font-black text-fuchsia-700 dark:text-fuchsia-300 whitespace-nowrap">
                                🤖 Старий бот
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                                🌐 Сайт
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
                          {order.user.phone}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
                          {order.deliveryAddress || order.user.address || "—"}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
                          {order.packageType}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
                          {order.cutlery}
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-400">
                          {order.notes ? (
                            <ExpandableComment
                              text={order.notes}
                              className="max-w-xs text-xs italic text-slate-500 dark:text-slate-400"
                            />
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={order.deliveryTime || ""}
                            onChange={(e) =>
                              handleFieldUpdate(order.id, order.orderDayId, "deliveryTime", e.target.value)
                            }
                            className="min-w-[135px] w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-gray-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                          >
                            <option value="">Не обрано</option>
                            {order.deliveryTime && !ALL_DELIVERY_TIME_SLOTS.includes(order.deliveryTime) && (
                              <option value={order.deliveryTime}>{order.deliveryTime}</option>
                            )}
                            {DELIVERY_TIME_GROUPS.map((group) => (
                              <optgroup key={group.label} label={group.label}>
                                {group.slots.map((slot) => (
                                  <option key={slot} value={slot}>
                                    {slot}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <textarea
                            rows={2}
                            value={order.deliveryNote || ""}
                            onChange={(e) =>
                              handleFieldUpdate(order.id, order.orderDayId, "deliveryNote", e.target.value)
                            }
                            placeholder="Нотатка для клієнта..."
                            className="min-w-[220px] min-h-[42px] w-full resize rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-gray-900 dark:text-slate-100 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 leading-snug"
                          />
                        </td>
                        <td className="px-4 py-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {order.price ? `${order.price} ₴` : "—"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {order.user.chatId ? (
                            <div className="flex flex-col items-center gap-1.5">
                              <span className="text-green-600 font-bold text-base leading-none" title="Telegram підключено">✓</span>
                              <button
                                type="button"
                                onClick={() => handleNotifySingle(order)}
                                disabled={isSendingId === (order.orderDayId ?? order.id)}
                                className="inline-flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900 transition active:scale-95 disabled:opacity-50"
                                title="Надіслати сповіщення (час та/або нотатку) тільки цьому клієнту"
                              >
                                <span>{isSendingId === (order.orderDayId ?? order.id) ? "⏳" : "📢"}</span>
                                <span>Надіслати</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-red-500 font-bold text-base" title="Немає Telegram ChatID">✗</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {order.orderDayId && (
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <button
                                onClick={() => handleCancelOrderDay(order, false)}
                                className="inline-flex items-center justify-center rounded-lg bg-red-50 dark:bg-red-900/20 px-2.5 py-1.5 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors cursor-pointer"
                                title="Скасувати день (зі сповіщенням у Telegram)"
                              >
                                ❌ Скасувати
                              </button>
                              <button
                                onClick={() => handleCancelOrderDay(order, true)}
                                className="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                                title="Тихо скасувати день (без повідомлення клієнту в Telegram)"
                              >
                                🔕 Тихо
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </SyncedHorizontalScroll>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
