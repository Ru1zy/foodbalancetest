"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Users,
  CalendarDays,
  BellRing,
  Wallet,
  MessageSquare,
  ExternalLink,
  CheckCircle2,
  Clock,
} from "lucide-react";
import type {
  AdminWeekSummary,
  RenewalStatus,
  WeekClientRow,
} from "@/lib/admin-week-summary";
import { formatUkrainianDaysPhrase } from "@/lib/order-day-counts-format";
import SyncedHorizontalScroll from "@/components/admin/SyncedHorizontalScroll";

type FilterTab = "all" | "renewal" | "unpaid" | "legacy";

type Props = {
  summary: AdminWeekSummary;
  todayYmd: string;
  currentWeekMondayYmd: string;
  openWeekMondayYmd: string | null;
  maxAllowedMondayYmd: string;
  closedDeliveryDates?: string[];
};

function formatPaymentMethodShort(method: string): string {
  const m = (method || "").trim().toLowerCase();
  if (m === "bank_transfer") return "IBAN";
  if (m === "cash") return "Готівка";
  if (m === "plata" || m === "monobank") return "Mono";
  if (m === "balance") return "Абонемент";
  if (m === "promo") return "Промо";
  return method || "Готівка";
}

function getUnpaidMethodsSummary(row: WeekClientRow): string {
  const methods = Array.from(
    new Set(
      row.orders
        .filter((o) => !o.isPaid && o.price > 0)
        .map((o) => formatPaymentMethodShort(o.paymentMethod)),
    ),
  );
  return methods.join(", ");
}

function RenewalBadge({ row }: { row: WeekClientRow }) {
  if (row.hasFutureOrders) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        Вже продовжив
      </span>
    );
  }

  const map: Record<
    Exclude<RenewalStatus, "ok" | "none">,
    { label: string; className: string }
  > = {
    ending_today: {
      label: "🔥 Останній сьогодні",
      className:
        "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300",
    },
    ending_tomorrow: {
      label: "🔔 Закінчується завтра",
      className:
        "bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300",
    },
    ended_this_week: {
      label: `⏰ Останній був ${row.lastActiveWeekday} ${row.lastActiveDdMm}`,
      className:
        "bg-orange-50 dark:bg-orange-950/60 border-orange-200 dark:border-orange-800/60 text-orange-800 dark:text-orange-300",
    },
  };

  if (
    row.renewalStatus === "ending_today" ||
    row.renewalStatus === "ending_tomorrow" ||
    row.renewalStatus === "ended_this_week"
  ) {
    const cfg = map[row.renewalStatus];
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${cfg.className}`}
      >
        {cfg.label}
      </span>
    );
  }

  if (row.lastActiveDdMm && row.lastActiveWeekday) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
        До {row.lastActiveWeekday} {row.lastActiveDdMm}
      </span>
    );
  }

  return null;
}

export default function WeekSummaryClient({
  summary,
  todayYmd,
  currentWeekMondayYmd,
  openWeekMondayYmd,
  maxAllowedMondayYmd,
  closedDeliveryDates = [],
}: Props) {
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [selectedDayYmd, setSelectedDayYmd] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const canGoNext = summary.nextMondayYmd <= maxAllowedMondayYmd;
  const closedDateSet = useMemo(() => new Set(closedDeliveryDates), [closedDeliveryDates]);
  const closedDaysInWeek = useMemo(
    () => summary.weekDays.filter((d) => closedDateSet.has(d.ymd)),
    [summary.weekDays, closedDateSet],
  );

  const selectedDayStat = useMemo(
    () => (selectedDayYmd ? summary.dailyStats.find((d) => d.ymd === selectedDayYmd) ?? null : null),
    [selectedDayYmd, summary.dailyStats],
  );

  const legacyClientsCount = useMemo(
    () => summary.clients.filter((c) => c.hasLegacyBot).length,
    [summary.clients],
  );

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.clients.filter((row) => {
      if (
        selectedDayYmd &&
        !row.days.some((d) => d.ymd === selectedDayYmd && d.status === "active")
      ) {
        return false;
      }
      if (
        activeTab === "renewal" &&
        row.renewalStatus !== "ending_today" &&
        row.renewalStatus !== "ending_tomorrow" &&
        row.renewalStatus !== "ended_this_week"
      ) {
        return false;
      }
      if (activeTab === "unpaid" && !row.hasUnpaid) return false;
      if (activeTab === "legacy" && !row.hasLegacyBot) return false;

      if (!q) return true;
      const haystack = [
        row.name,
        row.phone,
        row.chatId || "",
        ...row.orders.map((o) => `${o.id} ${o.shortId} ${o.packageType}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [activeTab, searchQuery, selectedDayYmd, summary.clients]);

  const isCurrentWeek = summary.mondayYmd === currentWeekMondayYmd;
  const isOpenWeek = Boolean(openWeekMondayYmd && summary.mondayYmd === openWeekMondayYmd);

  return (
    <div className="space-y-6 min-w-0">
      {/* Week Switcher Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href={`/admin/week?week=${summary.prevMondayYmd}`}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Попередній</span>
          </Link>

          <div className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3.5 py-2 text-xs sm:text-sm font-black">
            <CalendarDays className="w-4 h-4 shrink-0" />
            <span>{summary.weekRangeLabel}</span>
            {isCurrentWeek && (
              <span className="rounded-md bg-emerald-500/25 text-emerald-200 dark:bg-emerald-600/20 dark:text-emerald-800 px-1.5 py-0.5 text-[10px] font-bold">
                Поточний
              </span>
            )}
          </div>

          {canGoNext ? (
            <Link
              href={`/admin/week?week=${summary.nextMondayYmd}`}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
            >
              <span>Наступний</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          ) : (
            <span
              title="Вперед доступний лише наступний тиждень"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-400 dark:text-slate-600 cursor-not-allowed select-none"
            >
              <span>Наступний</span>
              <ChevronRight className="w-4 h-4" />
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {closedDaysInWeek.length > 0 && (
            <span
              title="Вихідні дні, закриті для замовлень в адмінці Меню"
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300/80 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300"
            >
              <span>🚫 Вихідні:</span>
              <span>
                {closedDaysInWeek.map((d) => `${d.shortWeekday} ${d.ddmm}`).join(", ")}
              </span>
            </span>
          )}
          {!isCurrentWeek && (
            <Link
              href={`/admin/week?week=${currentWeekMondayYmd}`}
              className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition"
            >
              До поточного тижня
            </Link>
          )}
          {openWeekMondayYmd && !isOpenWeek && (
            <Link
              href={`/admin/week?week=${openWeekMondayYmd}`}
              className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition"
            >
              До відкритого тижня ({openWeekMondayYmd.slice(8, 10)}.{openWeekMondayYmd.slice(5, 7)})
            </Link>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-1 text-xs font-bold text-slate-500 dark:text-slate-400">
            <span className="truncate">Клієнтів на тижні</span>
            <Users className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100">
            {summary.totals.clientsCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Замовлень: <b>{summary.totals.ordersCount}</b>
            {summary.totals.legacyOrdersCount > 0 && (
              <span className="ml-1.5 text-[11px] whitespace-nowrap">
                (🌐 {summary.totals.siteOrdersCount} · 🤖 {summary.totals.legacyOrdersCount})
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-1 text-xs font-bold text-slate-500 dark:text-slate-400">
            <span className="truncate">Раціоно-днів</span>
            <CalendarDays className="w-4 h-4 text-indigo-500 shrink-0" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100">
            {summary.totals.activeDaysTotal}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {summary.totals.legacyDeliveriesTotal > 0 ? (
              <span>
                🌐 {summary.totals.siteDeliveriesTotal} · 🤖 {summary.totals.legacyDeliveriesTotal}
              </span>
            ) : (
              `Доставок за ${summary.weekRangeLabel}`
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-1 text-xs font-bold text-slate-500 dark:text-slate-400">
            <span className="truncate">Сума за тиждень</span>
            <Wallet className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="mt-2 text-xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 truncate">
            {summary.totals.totalRevenue.toLocaleString("uk-UA")} ₴
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-snug">
            Оплачено:{" "}
            <b className="text-emerald-600 dark:text-emerald-400">
              {summary.totals.paidRevenue.toLocaleString("uk-UA")} ₴
            </b>
            {summary.totals.unpaidRevenue > 0 && (
              <>
                {" · "}Очікує:{" "}
                <b className="text-amber-600 dark:text-amber-400">
                  {summary.totals.unpaidRevenue.toLocaleString("uk-UA")} ₴
                </b>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab((prev) => (prev === "renewal" ? "all" : "renewal"))}
          className={`text-left rounded-2xl border p-4 shadow-2xs transition cursor-pointer min-w-0 ${
            activeTab === "renewal"
              ? "border-amber-400 bg-amber-50/70 dark:bg-amber-950/40 dark:border-amber-600"
              : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-300 dark:hover:border-amber-700"
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-xs font-bold text-slate-500 dark:text-slate-400">
            <span className="truncate">На продовження</span>
            <BellRing className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400">
            {summary.totals.renewalCandidatesCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Закінчуються й ще не продовжили
          </div>
        </button>
      </div>

      {/* Per-day Breakdown Strip (Checks, Sources & Estimated Revenue) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            📊 Розбивка по днях тижня (чеки та суми)
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Натисніть на день, щоб відфільтрувати клієнтів
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {summary.dailyStats.map((stat) => {
            const isSelected = selectedDayYmd === stat.ymd;
            const isToday = stat.ymd === todayYmd;
            const isClosed = closedDateSet.has(stat.ymd);
            return (
              <button
                key={stat.ymd}
                type="button"
                onClick={() =>
                  setSelectedDayYmd((prev) => (prev === stat.ymd ? null : stat.ymd))
                }
                className={`rounded-xl border p-2.5 text-left transition cursor-pointer min-w-0 ${
                  isSelected
                    ? "border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/50 ring-2 ring-emerald-500/40"
                    : isClosed
                      ? "border-dashed border-rose-400/80 dark:border-rose-700/80 bg-rose-50/50 dark:bg-rose-950/30 hover:border-rose-500"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-emerald-400 dark:hover:border-emerald-700"
                } ${isToday && !isSelected ? "ring-2 ring-blue-500/50" : ""}`}
                title={
                  isClosed
                    ? `${stat.shortWeekday} ${stat.ddmm}: вихідний день`
                    : `${stat.shortWeekday} ${stat.ddmm}: ${stat.deliveriesCount} чек. (сайт: ${stat.siteDeliveriesCount}, старий бот: ${stat.legacyDeliveriesCount})`
                }
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-black text-slate-700 dark:text-slate-200">
                  <span>{stat.shortWeekday}</span>
                  <span className="font-mono text-[10px] opacity-75">
                    {isClosed ? "🚫 " : ""}
                    {stat.ddmm}
                  </span>
                </div>

                <div
                  className={`mt-1.5 text-sm font-black leading-none ${
                    stat.deliveriesCount > 0
                      ? "text-slate-900 dark:text-white"
                      : "text-slate-400 dark:text-slate-600"
                  }`}
                >
                  {stat.deliveriesCount > 0 ? `${stat.deliveriesCount} чек.` : "0"}
                </div>

                {stat.deliveriesCount > 0 && (
                  <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] font-bold">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      🌐 {stat.siteDeliveriesCount}
                    </span>
                    {stat.legacyDeliveriesCount > 0 && (
                      <span className="text-fuchsia-700 dark:text-fuchsia-400">
                        🤖 {stat.legacyDeliveriesCount}
                      </span>
                    )}
                  </div>
                )}

                <div className="mt-1 text-[11px] font-bold truncate">
                  {stat.estimatedRevenue > 0 ? (
                    <span className="text-slate-600 dark:text-slate-300">
                      ~{stat.estimatedRevenue.toLocaleString("uk-UA")} ₴
                    </span>
                  ) : stat.subscriptionDeliveriesCount > 0 ? (
                    <span className="text-blue-600 dark:text-blue-400">🎟️ абон.</span>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-600">—</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {selectedDayStat && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
            <div className="text-emerald-950 dark:text-emerald-100 leading-relaxed">
              <b>
                📅 {selectedDayStat.shortWeekday} {selectedDayStat.ddmm}
              </b>
              {" · "}Чеків: <b>{selectedDayStat.deliveriesCount}</b> (🌐 сайт:{" "}
              <b>{selectedDayStat.siteDeliveriesCount}</b> · 🤖 старий бот:{" "}
              <b>{selectedDayStat.legacyDeliveriesCount}</b>)
              {" · "}Клієнтів: <b>{selectedDayStat.uniqueClientsCount}</b>
              {" · "}Денна сума:{" "}
              <b>~{selectedDayStat.estimatedRevenue.toLocaleString("uk-UA")} ₴</b> (оплачено:{" "}
              {selectedDayStat.paidEstimatedRevenue.toLocaleString("uk-UA")} ₴ · очікує:{" "}
              {selectedDayStat.unpaidEstimatedRevenue.toLocaleString("uk-UA")} ₴)
              {selectedDayStat.subscriptionDeliveriesCount > 0 && (
                <> · 🎟️ {selectedDayStat.subscriptionDeliveriesCount} абон.</>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href={`/admin/today?date=${selectedDayStat.ddmm}`}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white transition whitespace-nowrap"
              >
                Відкрити в «Сьогодні» →
              </Link>
              <button
                type="button"
                onClick={() => setSelectedDayYmd(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition cursor-pointer whitespace-nowrap"
              >
                Скинути день ✕
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("all")}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "all"
                ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-xs"
                : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            }`}
          >
            Всі ({summary.totals.clientsCount})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("renewal")}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "renewal"
                ? "bg-amber-600 text-white shadow-xs"
                : "bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-50 dark:hover:bg-amber-950/40"
            }`}
          >
            🔔 На продовження ({summary.totals.renewalCandidatesCount})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("unpaid")}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === "unpaid"
                ? "bg-rose-600 text-white shadow-xs"
                : "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            }`}
          >
            ⏳ Неоплачені ({summary.totals.unpaidClientsCount})
          </button>

          {legacyClientsCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("legacy")}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                activeTab === "legacy"
                  ? "bg-fuchsia-600 text-white shadow-xs"
                  : "bg-white dark:bg-slate-900 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-200 dark:border-fuchsia-800/60 hover:bg-fuchsia-50 dark:hover:bg-fuchsia-950/40"
              }`}
            >
              🤖 Старий бот ({legacyClientsCount})
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Пошук: ім'я, телефон, пакет, ID..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
          />
        </div>
      </div>

      {/* Empty State */}
      {filteredClients.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center shadow-sm">
          <div className="text-4xl mb-2">🗓️</div>
          <p className="text-base font-bold text-slate-800 dark:text-slate-100">
            За цим фільтром клієнтів на тиждень {summary.weekRangeLabel} не знайдено
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Спробуйте переключити тиждень або скинути фільтр.
          </p>
        </div>
      ) : (
        <>
          {/* Responsive Cards for Mobile, Tablet & Compact Laptops (< xl / 1280px) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 xl:hidden">
            {filteredClients.map((row) => (
              <div
                key={row.userId}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3 min-w-0 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1.5 break-words">
                        <span>{row.name}</span>
                        {row.hasLegacyBot && (
                          <span className="rounded-md bg-fuchsia-50 dark:bg-fuchsia-950/60 border border-fuchsia-200 dark:border-fuchsia-800/60 px-1.5 py-0.5 text-[10px] font-black text-fuchsia-700 dark:text-fuchsia-300">
                            🤖 Старий бот
                          </span>
                        )}
                        {row.hasDnipro && (
                          <span className="rounded-md bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/60 px-1.5 py-0.5 text-[10px] font-black text-sky-700 dark:text-sky-300">
                            📍 Дніпро
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {row.phone}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="inline-flex items-center rounded-lg bg-emerald-100 dark:bg-emerald-950/70 px-2.5 py-1 text-xs font-black text-emerald-800 dark:text-emerald-300">
                        {formatUkrainianDaysPhrase(row.activeDaysCount)}
                      </div>
                      {row.orders.length > 1 && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {row.orders.length} замовл.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 7-day strip */}
                  <div className="grid grid-cols-7 gap-1">
                    {row.days.map((day) => {
                      const isToday = day.ymd === todayYmd;
                      const isClosedDay = day.status === "empty" && closedDateSet.has(day.ymd);
                      return (
                        <div
                          key={day.ymd}
                          title={
                            day.status === "active"
                              ? `${day.shortWeekday} ${day.ddmm}: ${day.packages.join(", ")}`
                              : day.status === "cancelled"
                                ? `${day.shortWeekday} ${day.ddmm}: замовлення скасовано`
                                : isClosedDay
                                  ? `${day.shortWeekday} ${day.ddmm}: вихідний (день недоступний для замовлення)`
                                  : `${day.shortWeekday} ${day.ddmm}: немає доставки`
                          }
                          className={`rounded-lg py-1.5 text-center border text-[10px] font-bold ${
                            day.status === "active"
                              ? "bg-emerald-500/15 dark:bg-emerald-500/20 border-emerald-400/60 text-emerald-800 dark:text-emerald-200"
                              : day.status === "cancelled"
                                ? "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700/70 text-rose-600 dark:text-rose-400 line-through"
                                : isClosedDay
                                  ? "bg-rose-500/10 dark:bg-rose-950/50 border-dashed border-rose-400/70 dark:border-rose-700/80 text-rose-600 dark:text-rose-400"
                                  : "bg-slate-50 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-800 text-slate-400"
                          } ${isToday ? "ring-2 ring-blue-500/60" : ""} ${selectedDayYmd === day.ymd ? "ring-2 ring-emerald-500" : ""}`}
                        >
                          <div>{day.shortWeekday}</div>
                          <div className="text-[9px] opacity-80">{day.ddmm}</div>
                          <div className="mt-0.5">
                            {day.status === "active"
                              ? day.activeCount > 1
                                ? `${day.activeCount}×`
                                : "✓"
                              : day.status === "cancelled"
                                ? "✕"
                                : isClosedDay
                                  ? "⊘"
                                  : "·"}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <RenewalBadge row={row} />
                    {row.orders.map((ord) => (
                      <Link
                        key={ord.id}
                        href={`/admin/orders?filter=all&q=${encodeURIComponent(ord.id)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/50 px-2 py-1 text-[11px] font-bold text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition"
                      >
                        <span>{ord.packageType}</span>
                        <span className="opacity-70">({ord.daysInWeek}д)</span>
                        {ord.price > 0 ? (
                          <span
                            className={
                              ord.isPaid
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            }
                          >
                            {ord.price}₴ · {formatPaymentMethodShort(ord.paymentMethod)}{" "}
                            {ord.isPaid ? "✅" : "⏳"}
                          </span>
                        ) : (
                          <span className="text-blue-600 dark:text-blue-400">🎟️ Абон.</span>
                        )}
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    {row.totalPrice > 0 ? `${row.totalPrice.toLocaleString("uk-UA")} ₴` : "Абонемент"}
                    {row.hasUnpaid && (
                      <span className="ml-1.5 text-amber-600 dark:text-amber-400 font-semibold">
                        (очікує {row.unpaidPrice} ₴ · {getUnpaidMethodsSummary(row)})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {row.chatId && (
                      <Link
                        href={`/admin/broadcast?chatId=${encodeURIComponent(row.chatId)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-2.5 py-1.5 font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Написати</span>
                      </Link>
                    )}
                    <Link
                      href={`/admin/orders?filter=all&q=${encodeURIComponent(row.phone || row.name)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 transition"
                    >
                      <span>Замовлення</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Compact 4-Column Desktop Table (xl: 1280px+, fits cleanly alongside 288px sidebar with ZERO clipping + floating scroll fallback) */}
          <div className="hidden xl:block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
            <SyncedHorizontalScroll>
              <table className="w-full table-auto text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-4 pr-3 w-[22%]">Клієнт та статус</th>
                    <th className="py-3 px-3 w-[28%]">
                      <div className="flex items-center justify-between gap-2">
                        <span>Дні ({summary.weekRangeLabel})</span>
                      </div>
                    </th>
                    <th className="py-3 px-3">Замовлення</th>
                    <th className="py-3 pl-2 pr-4 text-right w-[130px]">Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {filteredClients.map((row) => (
                    <tr
                      key={row.userId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Col 1: Client + Renewal Status */}
                      <td className="py-3 pl-4 pr-3 align-middle">
                        <div className="font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1 leading-snug">
                          <span>{row.name}</span>
                          {row.hasLegacyBot && (
                            <span
                              title="Замовлення зі старого бота"
                              className="rounded-md bg-fuchsia-50 dark:bg-fuchsia-950/60 border border-fuchsia-200 dark:border-fuchsia-800/60 px-1 py-0.5 text-[10px] font-black text-fuchsia-700 dark:text-fuchsia-300"
                            >
                              🤖
                            </span>
                          )}
                          {row.hasDnipro && (
                            <span className="rounded-md bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/60 px-1.5 py-0.5 text-[10px] font-black text-sky-700 dark:text-sky-300">
                              📍 Дніпро
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          {row.phone}
                        </div>
                        <div className="mt-1.5">
                          <RenewalBadge row={row} />
                        </div>
                      </td>

                      {/* Col 2: Compact 7-Day Matrix + Count */}
                      <td className="py-3 px-3 align-middle">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="inline-flex items-center rounded-lg bg-emerald-100 dark:bg-emerald-950/70 px-2 py-0.5 text-xs font-black text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                            {formatUkrainianDaysPhrase(row.activeDaysCount)}
                          </span>
                          {row.orders.length > 1 && (
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              · {row.orders.length} замовл.
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-7 gap-1 max-w-[260px]">
                          {row.days.map((day) => {
                            const isToday = day.ymd === todayYmd;
                            const isClosedDay =
                              day.status === "empty" && closedDateSet.has(day.ymd);
                            return (
                              <div
                                key={day.ymd}
                                title={
                                  day.status === "active"
                                    ? `${day.shortWeekday} ${day.ddmm}: ${day.packages.join(", ")}`
                                    : day.status === "cancelled"
                                      ? `${day.shortWeekday} ${day.ddmm}: замовлення скасовано`
                                      : isClosedDay
                                        ? `${day.shortWeekday} ${day.ddmm}: вихідний (день недоступний для замовлення)`
                                        : `${day.shortWeekday} ${day.ddmm}: немає доставки`
                                }
                                className={`flex flex-col items-center justify-center rounded-md border py-1 text-[10px] font-extrabold leading-none ${
                                  day.status === "active"
                                    ? "bg-emerald-500/15 dark:bg-emerald-500/20 border-emerald-400/70 text-emerald-700 dark:text-emerald-300"
                                    : day.status === "cancelled"
                                      ? "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700/70 text-rose-600 dark:text-rose-400"
                                      : isClosedDay
                                        ? "bg-rose-500/10 dark:bg-rose-950/50 border-dashed border-rose-400/70 dark:border-rose-700/80 text-rose-600 dark:text-rose-400"
                                        : "bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/60 dark:border-slate-800 text-slate-400 dark:text-slate-600"
                                } ${isToday ? "ring-1 ring-blue-500" : ""} ${selectedDayYmd === day.ymd ? "ring-2 ring-emerald-500" : ""}`}
                              >
                                <span className="text-[9px] font-bold opacity-80">
                                  {day.shortWeekday}
                                </span>
                                <span className="mt-0.5 text-[11px]">
                                  {day.status === "active"
                                    ? day.activeCount > 1
                                      ? `${day.activeCount}×`
                                      : "✓"
                                    : day.status === "cancelled"
                                      ? "✕"
                                      : isClosedDay
                                        ? "⊘"
                                        : "·"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </td>

                      {/* Col 3: Clickable Orders */}
                      <td className="py-3 px-3 align-middle">
                        <div className="flex flex-wrap gap-1.5">
                          {row.orders.map((ord) => (
                            <Link
                              key={ord.id}
                              href={`/admin/orders?filter=all&q=${encodeURIComponent(ord.id)}`}
                              title={`Відкрити замовлення #${ord.shortId} (${ord.packageType}, ${ord.price} ₴)`}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/50 px-2 py-1 text-[11px] font-bold text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition whitespace-nowrap"
                            >
                              <span className="font-mono text-[10px] opacity-65">
                                #{ord.shortId}
                              </span>
                              <span>{ord.packageType}</span>
                              <span className="opacity-75">({ord.daysInWeek}д)</span>
                              {ord.price > 0 ? (
                                <span
                                  className={
                                    ord.isPaid
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-amber-600 dark:text-amber-400"
                                  }
                                >
                                  {ord.price}₴ · {formatPaymentMethodShort(ord.paymentMethod)}{" "}
                                  {ord.isPaid ? "✅" : "⏳"}
                                </span>
                              ) : (
                                <span className="text-blue-600 dark:text-blue-400">
                                  🎟️ Абон.
                                </span>
                              )}
                            </Link>
                          ))}
                        </div>
                        {row.hasUnpaid && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              Очікує: {row.unpaidPrice.toLocaleString("uk-UA")} ₴ (
                              {getUnpaidMethodsSummary(row)})
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Col 4: Stacked Compact Actions (zero horizontal overflow) */}
                      <td className="py-3 pl-2 pr-4 text-right align-middle">
                        <div className="inline-flex flex-col items-stretch gap-1.5 w-[112px]">
                          {row.chatId && (
                            <Link
                              href={`/admin/broadcast?chatId=${encodeURIComponent(row.chatId)}`}
                              title="Написати клієнту особисте повідомлення в Telegram"
                              className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-2.5 py-1.5 text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition whitespace-nowrap"
                            >
                              <MessageSquare className="w-3 h-3 shrink-0" />
                              <span>Написати</span>
                            </Link>
                          )}
                          <Link
                            href={`/admin/orders?filter=all&q=${encodeURIComponent(row.phone || row.name)}`}
                            title="Показати всі замовлення клієнта"
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition whitespace-nowrap"
                          >
                            <span>Замовлення</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </SyncedHorizontalScroll>
          </div>
        </>
      )}
    </div>
  );
}
