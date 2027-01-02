"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CalendarOff, ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { toggleClosedDeliveryDateAction } from "@/app/actions/settings";
import {
  formatWeekRangeLabel,
  getAdminTargetWeekMondayYmd,
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMondayYmd,
  getSelectableMenuDayNumbers,
  shiftWeekMondayYmd,
  type OrderingMode,
} from "@/lib/order-logic";

const WEEKDAY_SHORT: Record<number, string> = {
  1: "Пн",
  2: "Вт",
  3: "Ср",
  4: "Чт",
  5: "Пт",
  6: "Сб",
  7: "Нд",
};

const WEEKDAY_FULL: Record<number, string> = {
  1: "Понеділок",
  2: "Вівторок",
  3: "Середа",
  4: "Четвер",
  5: "П'ятниця",
  6: "Субота",
  7: "Неділя",
};

function formatShortDdMm(ymd: string): string {
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  return `${parts[2]}.${parts[1]}`;
}

interface Props {
  initialClosedDates: string[];
  orderingMode: OrderingMode;
  emptyWeekdays?: number[];
}

export default function ClosedWeekDaysBar({
  initialClosedDates,
  orderingMode,
  emptyWeekdays = [],
}: Props) {
  const router = useRouter();
  const [closedDates, setClosedDates] = useState<string[]>(initialClosedDates);
  const [busyDate, setBusyDate] = useState<string | null>(null);
  const [customDate, setCustomDate] = useState("");
  const [weekOffset, setWeekOffset] = useState(0);

  const defaultMondayYmd = getAdminTargetWeekMondayYmd(orderingMode);
  const activeMondayYmd = shiftWeekMondayYmd(defaultMondayYmd, weekOffset);
  const weekRangeLabel = formatWeekRangeLabel(activeMondayYmd);

  const isViewedWeekOpen =
    (orderingMode === "FORCE_OPEN" ||
      getMenuWeekMondayYmd(new Date(), orderingMode) === activeMondayYmd) &&
    getSelectableMenuDayNumbers(orderingMode).length > 0;

  const weekSlots = [1, 2, 3, 4, 5, 6, 7]
    .map((dow) => {
      const ymd = getDeliveryYmdForDayOfWeek(dow, activeMondayYmd);
      if (!ymd) return null;
      return {
        dow,
        short: WEEKDAY_SHORT[dow],
        fullName: WEEKDAY_FULL[dow],
        ymd,
        ddmm: formatShortDdMm(ymd),
        isEmptyMenu: emptyWeekdays.includes(dow),
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const unfilledOpenDays = weekSlots.filter(
    (slot) => !closedDates.includes(slot.ymd) && slot.isEmptyMenu,
  );

  const handleToggle = async (ymd: string, nextClosed: boolean) => {
    setBusyDate(ymd);
    try {
      const res = await toggleClosedDeliveryDateAction(ymd, nextClosed);
      if (res.ok && res.closedDeliveryDates) {
        setClosedDates(res.closedDeliveryDates);
        toast.success(
          nextClosed
            ? `День ${formatShortDdMm(ymd)} позначено як вихідний (закрито для замовлень)`
            : `День ${formatShortDdMm(ymd)} знову відкрито для замовлень`,
        );
        router.refresh();
      } else {
        toast.error(res.error || "Не вдалося оновити день");
      }
    } catch {
      toast.error("Помилка мережі при оновленні дня");
    } finally {
      setBusyDate(null);
    }
  };

  const handleAddCustomDate = async () => {
    const clean = customDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      toast.error("Оберіть дату в календарі");
      return;
    }
    await handleToggle(clean, true);
    setCustomDate("");
  };

  const weekYmdSet = new Set(weekSlots.map((s) => s.ymd));
  const extraClosedDates = closedDates.filter((d) => !weekYmdSet.has(d));

  return (
    <div className="mb-6 rounded-2xl bg-white dark:bg-slate-900 shadow-sm ring-1 ring-gray-200 dark:ring-slate-800 p-4 sm:p-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarOff className="w-4 h-4 text-rose-500 shrink-0" />
          <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-slate-100">
            Вихідні / виключені дні тижня ({weekRangeLabel})
          </h2>
          <div className="inline-flex items-center gap-1 rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-950 p-0.5">
            <button
              type="button"
              disabled={weekOffset <= -1}
              onClick={() => setWeekOffset((prev) => Math.max(-1, prev - 1))}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer transition"
              aria-label="Попередній тиждень"
              title="Попередній тиждень"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={weekOffset >= 2}
              onClick={() => setWeekOffset((prev) => Math.min(2, prev + 1))}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer transition"
              aria-label="Наступний тиждень"
              title="Наступний тиждень"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {weekOffset !== 0 && (
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className="rounded-full border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer transition"
            >
              До актуального
            </button>
          )}
          {!isViewedWeekOpen && weekOffset === 0 && (
            <Link
              href="/admin/settings"
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
            >
              Тиждень ще не відкритий → Налаштування
            </Link>
          )}
        </div>
        <span className="text-xs text-gray-500 dark:text-slate-400">
          Клік по дню миттєво закриває або відкриває його для клієнтів
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
        {weekSlots.map((slot) => {
          const isClosed = closedDates.includes(slot.ymd);
          const isLoading = busyDate === slot.ymd;
          return (
            <button
              key={slot.ymd}
              type="button"
              disabled={busyDate !== null}
              onClick={() => handleToggle(slot.ymd, !isClosed)}
              className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer disabled:opacity-60 ${
                isClosed
                  ? "border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200"
                  : slot.isEmptyMenu
                    ? "border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 hover:border-rose-400"
                    : "border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 text-gray-900 dark:text-slate-100 hover:border-rose-300"
              }`}
              title={
                isClosed
                  ? "Натисніть, щоб знову відкрити цей день"
                  : slot.isEmptyMenu
                    ? "День відкритий у календарі, але в меню «Template» ще немає страв — додайте їх у таблиці нижче. Клік — закрити як вихідний."
                    : "Натисніть, щоб зробити цей день вихідним (виключити з замовлень)"
              }
            >
              <div className="flex items-center justify-between text-xs font-black">
                <span>{slot.short}</span>
                <span className="opacity-75 font-semibold">{slot.ddmm}</span>
              </div>
              <div className="mt-1 text-[11px] font-bold truncate">
                {isLoading
                  ? "..."
                  : isClosed
                    ? "🚫 Вихідний"
                    : slot.isEmptyMenu
                      ? "⚠️ Немає страв"
                      : "✅ Відкрито"}
              </div>
            </button>
          );
        })}
      </div>

      {unfilledOpenDays.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
          ⚠️ Дні з позначкою «Немає страв» ({unfilledOpenDays.map((d) => d.fullName).join(", ")}) не закриті як вихідні, але автоматично приховані від клієнтів, доки ви не додасте страви у таблиці «Template» нижче («Редагувати страви»).
        </div>
      )}

      <div className="mt-3 pt-3 border-t border-gray-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-gray-500 dark:text-slate-400">
          Закрити іншу дату наперед:
        </span>
        <input
          type="date"
          value={customDate}
          onChange={(e) => setCustomDate(e.target.value)}
          className="rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs text-gray-900 dark:text-slate-100"
        />
        <button
          type="button"
          disabled={busyDate !== null || !customDate}
          onClick={handleAddCustomDate}
          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Закрити дату
        </button>

        {extraClosedDates.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            {extraClosedDates.map((ymd) => (
              <span
                key={ymd}
                className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-200"
              >
                <span>🚫 {formatShortDdMm(ymd)}</span>
                <button
                  type="button"
                  disabled={busyDate !== null}
                  onClick={() => handleToggle(ymd, false)}
                  className="hover:text-rose-600 cursor-pointer"
                  aria-label={`Відкрити ${ymd}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
