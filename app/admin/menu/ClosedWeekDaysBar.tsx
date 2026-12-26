"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { CalendarOff, Plus, X } from "lucide-react";
import { toggleClosedDeliveryDateAction } from "@/app/actions/settings";
import {
  formatWeekRangeLabel,
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMondayYmd,
  getOrderableWeekMondayYmd,
  parseOpenWeekMonday,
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

  const activeMondayYmd = parseOpenWeekMonday(orderingMode)
    ? getMenuWeekMondayYmd(new Date(), orderingMode)
    : getOrderableWeekMondayYmd();
  const weekRangeLabel = formatWeekRangeLabel(activeMondayYmd);

  const weekSlots = [1, 2, 3, 4, 5, 6, 7]
    .map((dow) => {
      const ymd = getDeliveryYmdForDayOfWeek(dow, activeMondayYmd);
      if (!ymd) return null;
      return {
        dow,
        short: WEEKDAY_SHORT[dow],
        ymd,
        ddmm: formatShortDdMm(ymd),
        isEmptyMenu: emptyWeekdays.includes(dow),
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <CalendarOff className="w-4 h-4 text-rose-500 shrink-0" />
          <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-slate-100">
            Вихідні / виключені дні тижня ({weekRangeLabel})
          </h2>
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
                      ? "⚠️ Порожнє"
                      : "✅ Відкрито"}
              </div>
            </button>
          );
        })}
      </div>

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
