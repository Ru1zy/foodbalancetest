"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { 
  updateAdminSettingsAction, 
  type AdminSettingsFormData,
} from "@/app/actions/settings";
import {
  importClientsFromSheet,
  type ImportResult,
} from "@/app/actions/legacy-import";
import {
  clearOrdersAction,
  clearNonAdminClientsAction,
  clearAllTestDataAction,
  updateTelegramWebhookAction,
  verifyDangerZonePinAction,
  type CleanupResult,
} from "@/app/actions/admin-cleanup";
import toast from "react-hot-toast";
import Link from "next/link";
import { 
  CreditCard, 
  Phone, 
  Save, 
  CheckCircle2, 
  Globe, 
  Clock, 
  Unlock, 
  AlertOctagon, 
  Sparkles,
  Users,
  Download,
  Loader2,
  Trash2,
  AlertTriangle,
  Radio,
  MessageSquareText,
  RotateCcw,
  Lock,
  KeyRound,
} from "lucide-react";
import { FaInstagram, FaTiktok, FaTelegram } from "react-icons/fa";
import AdminHelpBanner from "@/components/admin/AdminHelpBanner";
import AdminFloatingSaveBar from "@/components/admin/AdminFloatingSaveBar";
import {
  DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
  DELIVERY_TEMPLATE_VARIABLES,
  renderDeliveryNotificationMessage,
} from "@/lib/delivery-notification-template";
import { sanitizeTelegramPreviewHtml } from "@/lib/security-utils";
import {
  formatOpenOrderingMode,
  formatWeekRangeLabel,
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMondayYmd,
  getOrderableWeekMondayYmd,
  getSelectableMenuDayNumbers,
  parseOpenWeekMonday,
} from "@/lib/order-logic";
import { toggleClosedDeliveryDate } from "@/lib/closed-days";

interface Props {
  initialSettings: AdminSettingsFormData;
}

export default function GeneralSettingsClient({ initialSettings }: Props) {
  const router = useRouter();
  const [formData, setFormData] = useState<AdminSettingsFormData>(initialSettings);
  const [savedSnapshot, setSavedSnapshot] = useState<AdminSettingsFormData>(initialSettings);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [importingClients, setImportingClients] = useState(false);
  const [clientsResult, setClientsResult] = useState<ImportResult | null>(null);
  const [cleaningOrders, setCleaningOrders] = useState(false);
  const [cleaningClients, setCleaningClients] = useState(false);
  const [cleaningAll, setCleaningAll] = useState(false);
  const [cleanupResult, setCleanupResult] = useState<CleanupResult | null>(null);
  const [updatingWebhook, setUpdatingWebhook] = useState(false);
  const [webhookResult, setWebhookResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [newClosedDateInput, setNewClosedDateInput] = useState("");
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null);

  const handleUnlockDangerZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pinInput.trim();
    if (!trimmed) {
      toast.error("Введіть PIN-код");
      return;
    }
    setVerifyingPin(true);
    try {
      const res = await verifyDangerZonePinAction(trimmed);
      if (res.ok) {
        setUnlockedPin(trimmed);
        setPinInput("");
        setShowPinPrompt(false);
        toast.success("Технічну зону розблоковано");
      } else {
        toast.error(res.error || "Невірний PIN-код");
        setPinInput("");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Помилка перевірки PIN");
    } finally {
      setVerifyingPin(false);
    }
  };

  const upcomingMondayYmd = getOrderableWeekMondayYmd();
  const upcomingOpenMode = formatOpenOrderingMode(upcomingMondayYmd);
  const upcomingRangeLabel = formatWeekRangeLabel(upcomingMondayYmd);
  const savedOpenMonday = parseOpenWeekMonday(formData.orderingMode);
  const activeClosedControlMondayYmd = savedOpenMonday
    ? getMenuWeekMondayYmd(new Date(), formData.orderingMode)
    : upcomingMondayYmd;
  const activeClosedWeekSlots = [1, 2, 3, 4, 5, 6, 7]
    .map((dow) => {
      const ymd = getDeliveryYmdForDayOfWeek(dow, activeClosedControlMondayYmd);
      if (!ymd) return null;
      const labels = ["", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];
      const parts = ymd.split("-");
      return {
        dow,
        label: labels[dow],
        ymd,
        ddmm: `${parts[2]}.${parts[1]}`,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);
  const isManualOpenSelected =
    formData.orderingMode === "FORCE_OPEN" || Boolean(savedOpenMonday);
  const isSavedOpenWeekActive =
    isManualOpenSelected &&
    getSelectableMenuDayNumbers(formData.orderingMode, undefined, formData.closedDeliveryDates).length > 0;
  const isSavedOpenWeekExpired = Boolean(savedOpenMonday) && !isSavedOpenWeekActive;
  const isClosedSelected = formData.orderingMode === "FORCE_CLOSED";

  const hasChanges = JSON.stringify(formData) !== JSON.stringify(savedSnapshot);

  const saveSettings = async () => {
    setIsSaving(true);

    try {
      const res = await updateAdminSettingsAction(formData);
      if (res.ok) {
        toast.success("Налаштування успішно збережено!");
        setSavedSnapshot(formData);
        setLastSaved(new Date());
        router.refresh();
      } else {
        toast.error(res.error || "Помилка при збереженні");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Помилка при збереженні";
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings();
  };

  return (
    <div className="mx-auto max-w-4xl pb-24">
      {/* Header and Subnav */}
      <div className="mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-slate-100">
              ⚙️ Налаштування сайту
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 font-medium">
              Керування прийомом замовлень, платіжними реквізитами (IBAN/картка), контактами та соцмережами
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/admin/settings/sheets"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              📊 Таблиці Sheets
            </Link>
          </div>
        </div>
      </div>

      <AdminHelpBanner
        id="general-settings"
        title="Азбука розділу «Налаштування» — головний пульт сайту"
        description="Тут керують прийомом замовлень, реквізитами IBAN, номером телефону та технічними кнопками внизу."
        items={[
          {
            icon: "🟢",
            title: "Режим прийому замовлень (ручне відкриття + старий бот)",
            text: "Автоматичне відкриття в суботу о 12:00 вимкнено! Коли меню готове — оберіть «ВІДКРИТИ замовлення» і натисніть «Зберегти зміни». Статус тижня автоматично передається і в старий Telegram-бот (Menu!N2), а прямо в зеленій плашці є кнопка швидкого переходу до розсилки відкриття тижня на обидва боти.",
          },
          {
            icon: "💳",
            title: "Реквізити IBAN, телефон, соцмережі та шаблон {orders}",
            text: "Усе, що тут написано, бачать клієнти. У шаблоні доставки можна клікнути на змінні {name}, {time}, {date}, {note} (додавати вручну не треба — вона сама дописується в кінці, коли заповнена) та {orders} (показує склад усіх раціонів, якщо в людини 2+ замовлення на день). Після змін тисніть зелену кнопку «Зберегти зміни»!",
          },
          {
            icon: "🏙️",
            title: "Прев'ю нових міст (Дніпро — лише для адмінів)",
            text: "У шапці сайту адміни з TELEGRAM_ADMIN_CHAT_ID можуть перемкнутися на «Дніпро (Прев'ю)», щоб протестувати карту з офіційним контуром Дніпра, пошук вулиць і чекаут. Звичайні клієнти при натисканні бачать заглушку «Скоро».",
          },
          {
            icon: "📊",
            title: "Кнопка «Таблиці Sheets» у правому кутку",
            text: "Швидкий перехід до списку щомісячних Google Таблиць.",
          },
          {
            icon: "📥",
            title: "Кнопка «Імпортувати клієнтів»",
            text: "Підтягує нових клієнтів зі старої CRM-таблиці (вкладка Info) на сайт. Існуючі замовлення не ламає.",
          },
          {
            icon: "🤖",
            title: "Кнопка «Оновити Webhook Telegram»",
            text: "Технічна кнопка: натискайте тільки якщо міняли самого Telegram-бота або його токен, щоб бот знову слухав сайт.",
          },
          {
            icon: "🧨",
            title: "Червоний блок внизу (Danger Zone) — НЕ ЧІПАТИ!",
            text: "Кнопки «Очистити замовлення / клієнтів / БД» зроблені тільки для стартового обнулення перед запуском. У робочі дні ТУДИ НЕ ТИСНУТИ — видалить базу!",
          },
        ]}
        tips={[
          "У суботу спершу повністю оновіть меню, а потім тут відкрийте новий тиждень і натисніть «Зберегти зміни».",
          "Змінили телефон чи IBAN — прокрутіть форму і натисніть «Зберегти зміни».",
        ]}
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Ordering Mode Section */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/40">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Режим прийому замовлень</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Відкриття щотижня вручну після готовності меню (авто-відкриття в суботу о 12:00 вимкнено)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mb-5">
            {/* MANUAL OPEN */}
            <button
              type="button"
              onClick={() => setFormData({ ...formData, orderingMode: upcomingOpenMode })}
              className={`flex flex-col text-left p-4 rounded-xl border-2 transition-all duration-150 cursor-pointer ${
                isSavedOpenWeekActive
                  ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 shadow-sm"
                  : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-950/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <Unlock className="w-3.5 h-3.5 text-emerald-500" />
                  ВІДКРИТИ замовлення
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">
                  {upcomingRangeLabel}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Ручне відкриття після оновлення меню. Дедлайн кожного дня — за 2 дні о <b>20:00</b> (для Пн — субота <b>23:00</b>). Наступний тиждень сам НЕ відкриється, доки ви не натиснете цю кнопку знову.
              </p>
            </button>

            {/* FORCE_CLOSED */}
            <button
              type="button"
              onClick={() => setFormData({ ...formData, orderingMode: "FORCE_CLOSED" })}
              className={`flex flex-col text-left p-4 rounded-xl border-2 transition-all duration-150 cursor-pointer ${
                isClosedSelected
                  ? "border-rose-500 bg-rose-50/50 dark:bg-rose-950/30 shadow-sm"
                  : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-950/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <AlertOctagon className="w-3.5 h-3.5 text-rose-500" />
                  ЗАКРИТИ (Стоп-замовлення)
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300">
                  Пауза
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Повністю блокує оформлення нових замовлень. На головній показується плашка стоп-замовлення.
              </p>
            </button>
          </div>

          {/* Context Alert / Inputs depending on selected mode */}
          {isSavedOpenWeekActive && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <b>Прийом замовлень відкрито</b> на тиждень{" "}
                  <b>
                    {savedOpenMonday
                      ? formatWeekRangeLabel(formData.orderingMode.replace("OPEN:", ""))
                      : upcomingRangeLabel}
                  </b>
                  . Дедлайн кожного дня — за 2 дні о <b>20:00</b> (для понеділка — субота <b>23:00</b>). При збереженні статус тижня автоматично передається і в <b>старий Telegram-бот</b>.
                </div>
              </div>
              <Link
                href="/admin/broadcast?template=new_week"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition whitespace-nowrap shrink-0"
              >
                📢 Розсилка відкриття тижня →
              </Link>
            </div>
          )}

          {isSavedOpenWeekExpired && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <b>Попередній тиждень завершено</b> — прийом наразі закрито (дедлайни минули). Коли меню буде готове, оберіть <b>«ВІДКРИТИ замовлення ({upcomingRangeLabel})»</b> і натисніть <b>«Зберегти зміни»</b>.
              </div>
            </div>
          )}

          {!isManualOpenSelected && !isClosedSelected && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3.5 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <b>Прийом замовлень зараз закрито.</b> Коли меню на тиждень <b>{upcomingRangeLabel}</b> буде готове — натисніть <b>«ВІДКРИТИ замовлення»</b> і потім <b>«Зберегти зміни»</b>.
              </div>
            </div>
          )}

          {isClosedSelected && (
            <div className="space-y-3 pt-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Повідомлення для клієнтів при стоп-замовленні (опціонально)
              </label>
              <textarea
                rows={2}
                value={formData.orderingCustomMessage}
                onChange={(e) => setFormData({ ...formData, orderingCustomMessage: e.target.value })}
                placeholder="Наприклад: Прийом замовлень тимчасово призупинено. Відновимо роботу в понеділок о 10:00."
                className="w-full rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/30 p-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-rose-500 focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                💡 Якщо залишити порожнім, буде показано стандартне системне попередження.
              </p>
            </div>
          )}

          {/* Excluded / Holiday delivery days */}
          <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Виключити окремі дні тижня (вихідні / свята)
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Позначені дати автоматично зникнуть із вибору днів і приберуться з кошиків (тиждень {formatWeekRangeLabel(activeClosedControlMondayYmd)}).
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {activeClosedWeekSlots.map((slot) => {
                const isClosed = (formData.closedDeliveryDates || []).includes(slot.ymd);
                return (
                  <button
                    key={slot.ymd}
                    type="button"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        closedDeliveryDates: toggleClosedDeliveryDate(
                          formData.closedDeliveryDates || [],
                          slot.ymd,
                          !isClosed,
                        ),
                      })
                    }
                    className={`rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                      isClosed
                        ? "border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 text-slate-800 dark:text-slate-200 hover:border-rose-300"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-black">
                      <span>{slot.label}</span>
                      <span className="opacity-70 font-semibold">{slot.ddmm}</span>
                    </div>
                    <div className="mt-1 text-[11px] font-bold">
                      {isClosed ? "🚫 Вихідний" : "✅ Робочий"}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="date"
                value={newClosedDateInput}
                onChange={(e) => setNewClosedDateInput(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newClosedDateInput.trim();
                  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return;
                  setFormData({
                    ...formData,
                    closedDeliveryDates: toggleClosedDeliveryDate(
                      formData.closedDeliveryDates || [],
                      clean,
                      true,
                    ),
                  });
                  setNewClosedDateInput("");
                }}
                className="rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                + Додати вихідну дату
              </button>
              {(formData.closedDeliveryDates || []).map((ymd) => (
                <span
                  key={ymd}
                  className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-200"
                >
                  <span>🚫 {ymd}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        closedDeliveryDates: toggleClosedDeliveryDate(
                          formData.closedDeliveryDates || [],
                          ymd,
                          false,
                        ),
                      })
                    }
                    className="ml-0.5 hover:text-rose-600 cursor-pointer"
                    aria-label={`Прибрати ${ymd}`}
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Payment Requisites Section */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/40">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Реквізити для оплати</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Відображаються клієнту при виборі оплати за IBAN / банківським переказом</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
              Текст реквізитів (IBAN / картка / ФОП)
            </label>
            <textarea
              rows={6}
              value={formData.ibanDetails}
              onChange={(e) => setFormData({ ...formData, ibanDetails: e.target.value })}
              placeholder="ОТРИМУВАЧ: ...&#10;ЄДРПОУ: ...&#10;IBAN: UA...&#10;Призначення платежу: ..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 leading-relaxed"
            />
            <p className="mt-2 text-xs text-slate-400 leading-relaxed">
              💡 Цей текст бачитимуть клієнти на сторінці оплати замовлення та при покупці абонементів. Рахунок IBAN автоматично підсвічується окремою кнопкою швидкого копіювання.
            </p>
          </div>
        </div>

        {/* Contact Phone Section */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/40">
              <Phone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Контактний телефон</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Номер телефону для зв&apos;язку та підтримки клієнтів</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
              Номер телефону
            </label>
            <input
              type="text"
              value={formData.contactPhone}
              onChange={(e) => setFormData({ ...formData, contactPhone: e.target.value })}
              placeholder="+380 93 015 05 07"
              className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <p className="mt-2 text-xs text-slate-400">
              💡 Відображається в футері сайту. Якщо залишити це поле <b>порожнім</b>, блок телефону автоматично сховається, і відображатимуться лише посилання на соцмережі.
            </p>
          </div>
        </div>

        {/* Social Links Section */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border border-purple-100 dark:border-purple-900/40">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Соціальні мережі та месенджери</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Посилання на офіційні канали та підтримку у футері</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                <FaTelegram className="w-3.5 h-3.5 text-sky-500" /> Telegram
              </label>
              <input
                type="url"
                value={formData.telegramUrl}
                onChange={(e) => setFormData({ ...formData, telegramUrl: e.target.value })}
                placeholder="https://t.me/foodbalancezp"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                <FaInstagram className="w-3.5 h-3.5 text-pink-500" /> Instagram
              </label>
              <input
                type="url"
                value={formData.instagramUrl}
                onChange={(e) => setFormData({ ...formData, instagramUrl: e.target.value })}
                placeholder="https://instagram.com/food.balance.zp"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                <FaTiktok className="w-3.5 h-3.5 text-slate-800 dark:text-slate-200" /> TikTok
              </label>
              <input
                type="url"
                value={formData.tiktokUrl}
                onChange={(e) => setFormData({ ...formData, tiktokUrl: e.target.value })}
                placeholder="https://www.tiktok.com/@food.balance.zp"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
              />
            </div>
          </div>
        </div>

        {/* Telegram Delivery Notification Template Section */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-900/40">
                <MessageSquareText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Шаблон повідомлення про час доставки (Telegram)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Текст, який отримує клієнт при розсилці зі сторінки «Сьогодні»
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setFormData({
                  ...formData,
                  deliveryMessageTemplate: DEFAULT_DELIVERY_MESSAGE_TEMPLATE,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Скинути за замовчуванням
            </button>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
              Вставити підстановку:
            </span>
            {DELIVERY_TEMPLATE_VARIABLES.map((v) => (
              <button
                key={v.token}
                type="button"
                onClick={() =>
                  setFormData((prev) => ({
                    ...prev,
                    deliveryMessageTemplate: `${prev.deliveryMessageTemplate}${prev.deliveryMessageTemplate.endsWith("\n") || prev.deliveryMessageTemplate.length === 0 ? "" : " "}${v.token}`,
                  }))
                }
                className="inline-flex items-center gap-1 rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 px-2 py-1 text-xs font-medium text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900 transition"
              >
                <code className="font-mono font-bold">{v.token}</code>
                <span className="text-[11px] opacity-80">— {v.label}</span>
              </button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <textarea
                rows={5}
                value={formData.deliveryMessageTemplate}
                onChange={(e) =>
                  setFormData({ ...formData, deliveryMessageTemplate: e.target.value })
                }
                placeholder={DEFAULT_DELIVERY_MESSAGE_TEMPLATE}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 leading-relaxed"
              />
              <div className="mt-2.5 rounded-xl border border-sky-200/80 dark:border-sky-800/50 bg-sky-50/80 dark:bg-sky-950/40 p-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed space-y-1">
                <p>
                  💡 <b>Про нотатку адміна (<code>{"{note}"}</code>): вручну додавати <code>{"{note}"}</code> у шаблон НЕ потрібно!</b>
                </p>
                <p>
                  Якщо у клієнта в замовленні заповнена нотатка — вона автоматично додасться в кінці повідомлення (як на прикладі праворуч). Якщо нотатки немає — цей блок не надсилається. Вставляйте <code>{"{note}"}</code> лише тоді, коли хочете перенести нотатку в інше місце тексту. Підтримується HTML: <code>&lt;b&gt;жирний&lt;/b&gt;</code>, <code>&lt;i&gt;курсив&lt;/i&gt;</code>.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100 p-4 flex flex-col justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400 mb-2">
                  Попередній перегляд у Telegram
                </div>
                <div
                  className="rounded-xl bg-slate-800/90 border border-slate-700 p-3 text-xs leading-relaxed whitespace-pre-wrap"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeTelegramPreviewHtml(
                      renderDeliveryNotificationMessage({
                        template: formData.deliveryMessageTemplate,
                        clientName: "Олена Коваленко",
                        deliveryTime: "17:00-17:30",
                        deliveryDateLabel: "07.12",
                        deliveryNote: "Очікуйте біля 2 під'їзду",
                        ordersSummary: formData.deliveryMessageTemplate.includes("{orders}")
                          ? "📦 <b>Ваші раціони на доставку (07.12) — 2 шт.:</b>\n1. <b>Balance</b>\n   • Сніданок: Пшоняна каша з творогом, родзинками і медом\n   • Обід: Суп з кльоцками та куркою\n   • Вечеря: Курочка WOK з рисом та овочами\n   • Перекус: Міні-піца рулетики з шинкою\n2. <b>Sport</b>\n   • Сніданок: Тост з авокадо та яйцем пашот\n   • Обід: Борщ український з куркою(1.5)\n   • Вечеря: Гречка з індичкою та овочами(1.5)"
                          : undefined,
                      }),
                    ),
                  }}
                />
              </div>
              <div className="mt-2 text-[11px] text-slate-400">
                Приклад із підставленими даними (не забудьте натиснути «Зберегти зміни» нижче).
              </div>
            </div>
          </div>
        </div>

        {/* Submit Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {lastSaved ? (
              <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4" /> Збережено о {lastSaved.toLocaleTimeString("uk-UA")}
              </span>
            ) : (
              <span>Зміни вступають в силу одразу після збереження</span>
            )}
          </div>
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-md hover:bg-emerald-700 transition active:scale-95 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {isSaving ? "Збереження..." : "Зберегти зміни"}
          </button>
        </div>
      </form>

      {/* PIN-Protected Technical Sync & Danger Zone */}
      <div className="mt-10">
        {!unlockedPin ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 p-4 sm:p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    Технічні інструменти та Danger Zone
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Імпорт бази, Telegram Webhook та очищення БД приховані під PIN-кодом.
                  </p>
                </div>
              </div>

              {!showPinPrompt && (
                <button
                  type="button"
                  onClick={() => setShowPinPrompt(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Розблокувати (PIN)
                </button>
              )}
            </div>

            {showPinPrompt && (
              <form
                onSubmit={handleUnlockDangerZone}
                className="mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-2"
              >
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  maxLength={16}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Введіть PIN-код"
                  className="w-44 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm font-mono tracking-widest text-slate-900 dark:text-white placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={verifyingPin}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white transition cursor-pointer disabled:opacity-50"
                >
                  {verifyingPin ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlock className="w-3.5 h-3.5" />}
                  {verifyingPin ? "Перевірка..." : "Відкрити"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPinPrompt(false);
                    setPinInput("");
                  }}
                  className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition cursor-pointer"
                >
                  Скасувати
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                <Unlock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Технічна зона та Danger Zone розблоковані для цієї сесії сторінки
              </div>
              <button
                type="button"
                onClick={() => {
                  setUnlockedPin(null);
                  setShowPinPrompt(false);
                  setPinInput("");
                  toast("Технічну зону знову заблоковано");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                Заблокувати назад
              </button>
            </div>

      {/* Legacy Data Sync Section */}
      <div className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/20 p-6 shadow-sm">
        <div className="mb-5">
          <h2 className="text-xl font-black text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <Download className="w-5 h-5" />
            Синхронізація та інтеграції
          </h2>
          <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
            Імпорт бази клієнтів із CRM таблиці (лише ті, що мають Chat ID) та налаштування вебхука бота.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* Import Clients */}
          <div className="rounded-xl bg-white dark:bg-slate-900 p-5 shadow-sm border border-amber-100 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-950">
                  <Users className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Імпорт клієнтів</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Вкладка Info → таблиця User (з Chat ID)</p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">
                Підтягує ПІБ, телефон, адресу та чат ID. Рядки без чат ID пропускаються, щоб не конфліктувати з майбутньою реєстрацією.
              </p>
            </div>
            <div>
              <button
                type="button"
                disabled={importingClients}
                onClick={async () => {
                  setImportingClients(true);
                  setClientsResult(null);
                  try {
                    const res = await importClientsFromSheet(unlockedPin);
                    setClientsResult(res);
                    if (res.ok) {
                      toast.success(`Клієнти: +${res.created} нових, ${res.updated} оновлено, ${res.skipped} пропущено`);
                    } else {
                      toast.error(res.errors[0] || "Помилка імпорту");
                    }
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Помилка");
                  } finally {
                    setImportingClients(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition active:scale-95 disabled:opacity-50"
              >
                {importingClients ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {importingClients ? "Імпортуємо..." : "Імпортувати клієнтів"}
              </button>
              {clientsResult && (
                <div className={`mt-3 rounded-lg p-3 text-xs font-medium ${
                  clientsResult.ok
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"
                    : "bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300"
                }`}>
                  <div className="flex items-center gap-3 flex-wrap">
                    <span>✅ Створено: <b>{clientsResult.created}</b></span>
                    <span>🔄 Оновлено: <b>{clientsResult.updated}</b></span>
                    <span>⏭️ Пропущено: <b>{clientsResult.skipped}</b></span>
                  </div>
                  {clientsResult.errors.length > 0 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-amber-700 dark:text-amber-400">⚠️ {clientsResult.errors.length} попередж.</summary>
                      <ul className="mt-1 space-y-0.5 text-[11px]">
                        {clientsResult.errors.slice(0, 20).map((e, idx) => <li key={idx}>{e}</li>)}
                        {clientsResult.errors.length > 20 && <li>…та ще {clientsResult.errors.length - 20}</li>}
                      </ul>
                    </details>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Telegram Webhook */}
          <div className="rounded-xl bg-white dark:bg-slate-900 p-5 shadow-sm border border-sky-100 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 dark:bg-sky-950">
                  <Radio className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Telegram Webhook</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Оновлення адреси вебхука для бота</p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">
                Реєструє адресу бота в Telegram на поточний домен (<code className="font-mono bg-sky-50 dark:bg-sky-950/50 px-1 py-0.5 rounded text-sky-700 dark:text-sky-300">/api/telegram-webhook</code>).
              </p>
            </div>
            <div>
              <button
                type="button"
                disabled={updatingWebhook}
                onClick={async () => {
                  setUpdatingWebhook(true);
                  setWebhookResult(null);
                  try {
                    const res = await updateTelegramWebhookAction(unlockedPin);
                    setWebhookResult(res);
                    if (res.ok) {
                      toast.success(res.message);
                    } else {
                      toast.error(res.message);
                    }
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Помилка");
                  } finally {
                    setUpdatingWebhook(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-700 transition active:scale-95 disabled:opacity-50"
              >
                {updatingWebhook ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radio className="w-4 h-4" />}
                {updatingWebhook ? "Оновлюємо..." : "Оновити Webhook Telegram"}
              </button>
              {webhookResult && (
                <div className={`mt-3 rounded-lg p-3 text-xs font-medium ${
                  webhookResult.ok
                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300"
                    : "bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300"
                }`}>
                  {webhookResult.message}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Danger Zone: Database Cleanup */}
      <div className="mt-8 rounded-2xl border border-red-200 dark:border-red-900/50 bg-gradient-to-br from-red-50/60 to-rose-50/40 dark:from-red-950/30 dark:to-rose-950/20 p-6 shadow-sm">
        <div className="mb-5">
          <h2 className="text-xl font-black text-red-900 dark:text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
            Очищення тестових даних (Danger Zone)
          </h2>
          <p className="mt-1 text-sm text-red-700 dark:text-red-400">
            Очищення бази від спамних замовлень та тестових користувачів перед релізом. Адміністратори із <code className="font-mono bg-red-200/50 dark:bg-red-900/40 px-1 rounded">TELEGRAM_ADMIN_CHAT_ID</code> надійно захищені від видалення.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {/* Clear Orders */}
          <div className="rounded-xl bg-white dark:bg-slate-900 p-5 shadow-sm border border-red-100 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">Тільки замовлення</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Видаляє всі замовлення, дні доставки, покупки підписок та скидає лічильники днів. Клієнти залишаються в базі.
              </p>
            </div>
            <button
              type="button"
              disabled={cleaningOrders || cleaningAll}
              onClick={async () => {
                if (!window.confirm("Ви впевнені, що хочете видалити ВСІ замовлення та підписки з бази даних? Цю дію неможливо скасувати.")) {
                  return;
                }
                setCleaningOrders(true);
                setCleanupResult(null);
                try {
                  const res = await clearOrdersAction(unlockedPin);
                  setCleanupResult(res);
                  if (res.ok) {
                    toast.success(res.message || "Замовлення видалено!");
                    router.refresh();
                  } else {
                    toast.error(res.error || "Помилка");
                  }
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Помилка");
                } finally {
                  setCleaningOrders(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 transition active:scale-95 disabled:opacity-50"
            >
              {cleaningOrders ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {cleaningOrders ? "Очищення..." : "Очистити замовлення"}
            </button>
          </div>

          {/* Clear Clients (except admins) */}
          <div className="rounded-xl bg-white dark:bg-slate-900 p-5 shadow-sm border border-red-100 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">Клієнти (крім адмінів)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Видаляє всіх користувачів, крім адмінів з Chat ID. Баланси та пов&apos;язані дані цих користувачів також видаляються.
              </p>
            </div>
            <button
              type="button"
              disabled={cleaningClients || cleaningAll}
              onClick={async () => {
                if (!window.confirm("УВАГА! Видалити ВСІХ клієнтів (крім адмінів із TELEGRAM_ADMIN_CHAT_ID)? Продовжити?")) {
                  return;
                }
                setCleaningClients(true);
                setCleanupResult(null);
                try {
                  const res = await clearNonAdminClientsAction(unlockedPin);
                  setCleanupResult(res);
                  if (res.ok) {
                    toast.success(res.message || "Клієнтів очищено!");
                    router.refresh();
                  } else {
                    toast.error(res.error || "Помилка");
                  }
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Помилка");
                } finally {
                  setCleaningClients(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition active:scale-95 disabled:opacity-50"
            >
              {cleaningClients ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {cleaningClients ? "Очищення..." : "Очистити клієнтів"}
            </button>
          </div>

          {/* Full Wipe */}
          <div className="rounded-xl bg-white dark:bg-slate-900 p-5 shadow-sm border-2 border-red-300 dark:border-red-800 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-red-700 dark:text-red-400 mb-1">Повне очищення</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Повний скид: видаляє всі замовлення та всіх користувачів (крім адмінів). Ідеально для старту з чистого аркуша.
              </p>
            </div>
            <button
              type="button"
              disabled={cleaningAll || cleaningOrders || cleaningClients}
              onClick={async () => {
                if (!window.confirm("⚠️ КРИТИЧНА ДІЯ: Буде виконано ПОВНЕ очищення бази даних (всі замовлення та всі не-адміни). Підтверджуєте?")) {
                  return;
                }
                setCleaningAll(true);
                setCleanupResult(null);
                try {
                  const res = await clearAllTestDataAction(unlockedPin);
                  setCleanupResult(res);
                  if (res.ok) {
                    toast.success(res.message || "Базу повністю очищено!");
                    router.refresh();
                  } else {
                    toast.error(res.error || "Помилка");
                  }
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Помилка");
                } finally {
                  setCleaningAll(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2 text-xs font-black text-white hover:bg-red-800 transition active:scale-95 disabled:opacity-50 shadow-sm"
            >
              {cleaningAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
              {cleaningAll ? "Очищення всієї БД..." : "Повне очищення БД"}
            </button>
          </div>
        </div>

        {cleanupResult && (
          <div className={`mt-4 rounded-xl p-4 text-xs font-medium ${
            cleanupResult.ok
              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              : "bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800"
          }`}>
            <p className="font-bold text-sm mb-1">{cleanupResult.ok ? "✅ Успішно виконано" : "❌ Помилка"}</p>
            <p>{cleanupResult.message || cleanupResult.error}</p>
            {cleanupResult.preservedAdmins && cleanupResult.preservedAdmins.length > 0 && (
              <div className="mt-2 pt-2 border-t border-emerald-200/60 dark:border-emerald-800/60">
                <p className="font-semibold text-emerald-900 dark:text-emerald-200">Збережені акаунти адміністраторів:</p>
                <ul className="list-disc list-inside mt-1 space-y-0.5">
                  {cleanupResult.preservedAdmins.map((adm, i) => (
                    <li key={i}>{adm}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
          </div>
        )}
      </div>

      <AdminFloatingSaveBar
        hasChanges={hasChanges}
        isSaving={isSaving}
        onSave={saveSettings}
        onReset={() => setFormData(savedSnapshot)}
      />
    </div>
  );
}
