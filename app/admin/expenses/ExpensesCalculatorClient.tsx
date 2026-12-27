"use client";

import { useMemo, useState, useTransition } from "react";
import toast from "react-hot-toast";
import {
  Calculator,
  Check,
  Eye,
  EyeOff,
  Package,
  PieChart,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import {
  calculateExpensesSummary,
  createDefaultAdminExpensesConfig,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_MAP,
  EXPENSE_PERIOD_LABELS,
  formatUah,
  normalizeItemAmounts,
  type AdminExpensesConfig,
  type CategoryExpenseBreakdown,
  type ExpenseCategoryId,
  type ExpenseItem,
  type ExpensePeriod,
} from "@/lib/admin-expenses";
import { saveAdminExpensesConfig } from "@/app/actions/expenses";

interface Props {
  initialConfig: AdminExpensesConfig;
  initialHasSavedData: boolean;
}

const DONUT_RADIUS = 72;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
const PERIOD_OPTIONS: readonly ExpensePeriod[] = ["day", "week", "month"];
const WORKDAY_OPTIONS = [5, 6, 7] as const;
const RATION_PRESETS = [30, 50, 70, 100] as const;

const QUICK_ADD_PRESETS: Array<{
  label: string;
  name: string;
  category: ExpenseCategoryId;
  period: ExpensePeriod;
}> = [
  { label: "+ Продукти", name: "Закупівля продуктів", category: "food", period: "day" },
  { label: "+ Упаковка", name: "Упаковка / контейнери", category: "packaging", period: "week" },
  { label: "+ Кур'єри", name: "Додаткові витрати на доставку", category: "couriers_fuel", period: "week" },
  { label: "+ Генератор", name: "Паливо на генератор", category: "generator", period: "week" },
  { label: "+ Непередбачене", name: "Непередбачена витрата", category: "unexpected", period: "month" },
];

function serializeComparableConfig(config: AdminExpensesConfig): string {
  return JSON.stringify({
    workingDaysPerWeek: config.workingDaysPerWeek,
    estimatedRationsPerDay: config.estimatedRationsPerDay,
    items: config.items.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      amount: item.amount,
      period: item.period,
      enabled: item.enabled,
      note: item.note ?? "",
    })),
  });
}

function formatSavedTimestamp(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Kyiv",
  }).format(date);
}

function generateItemId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `exp-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function ExpensesCalculatorClient({
  initialConfig,
  initialHasSavedData,
}: Props) {
  const [savedConfig, setSavedConfig] = useState<AdminExpensesConfig>(initialConfig);
  const [hasSavedData, setHasSavedData] = useState<boolean>(initialHasSavedData);
  const [config, setConfig] = useState<AdminExpensesConfig>(initialConfig);
  const [chartScale, setChartScale] = useState<ExpensePeriod>("month");
  const [activeCategoryId, setActiveCategoryId] = useState<ExpenseCategoryId | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategoryId | "all">("all");
  const [isPending, startTransition] = useTransition();

  const summary = useMemo(() => calculateExpensesSummary(config), [config]);

  const isDirty = useMemo(
    () => serializeComparableConfig(config) !== serializeComparableConfig(savedConfig),
    [config, savedConfig],
  );

  const visibleItems = useMemo(() => {
    if (categoryFilter === "all") return config.items;
    return config.items.filter((item) => item.category === categoryFilter);
  }, [config.items, categoryFilter]);

  const activeCategory = useMemo(() => {
    if (!activeCategoryId) return null;
    return summary.categories.find((c) => c.id === activeCategoryId) ?? null;
  }, [activeCategoryId, summary.categories]);

  const donutSegments = useMemo(() => {
    const count = summary.categories.length;
    const segments: Array<
      CategoryExpenseBreakdown & { dashLength: number; dashOffset: number }
    > = [];
    let offset = 0;

    for (const cat of summary.categories) {
      const rawLength = (cat.exactSharePct / 100) * DONUT_CIRCUMFERENCE;
      const gap = count > 1 && rawLength > 4 ? 2 : 0;
      const dashLength = Math.max(0.5, rawLength - gap);
      segments.push({
        ...cat,
        dashLength,
        dashOffset: -offset,
      });
      offset += rawLength;
    }

    return segments;
  }, [summary.categories]);

  const getScaleValue = (
    amounts: { day: number; week: number; month: number },
    scale: ExpensePeriod,
  ) => {
    if (scale === "day") return amounts.day;
    if (scale === "week") return amounts.week;
    return amounts.month;
  };

  const chartTotalValue = getScaleValue(
    { day: summary.totalDay, week: summary.totalWeek, month: summary.totalMonth },
    chartScale,
  );

  const updateItem = (id: string, patch: Partial<ExpenseItem>) => {
    setConfig((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const handleAddItem = (preset?: {
    name: string;
    category: ExpenseCategoryId;
    period: ExpensePeriod;
  }) => {
    const targetCategory =
      preset?.category ?? (categoryFilter !== "all" ? categoryFilter : "unexpected");
    const newItem: ExpenseItem = {
      id: generateItemId(),
      name: preset?.name ?? "Нова стаття витрат",
      category: targetCategory,
      amount: 0,
      period: preset?.period ?? "month",
      enabled: true,
    };
    setConfig((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
    if (categoryFilter !== "all" && categoryFilter !== targetCategory) {
      setCategoryFilter("all");
    }
  };

  const handleRemoveItem = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== id),
    }));
  };

  const handleResetUnsaved = () => {
    setConfig(savedConfig);
    toast("Зміни скасовано");
  };

  const handleResetToStarterTemplate = () => {
    if (
      typeof window !== "undefined" &&
      !window.confirm("Скинути список статей до базового шаблону з нульовими сумами? Не забудьте потім зберегти в БД.")
    ) {
      return;
    }
    setConfig(createDefaultAdminExpensesConfig());
    setCategoryFilter("all");
    setActiveCategoryId(null);
  };

  const handleSave = () => {
    startTransition(async () => {
      const result = await saveAdminExpensesConfig(config);
      if (!result.success) {
        toast.error(result.error || "Помилка збереження");
        return;
      }
      setSavedConfig(result.config);
      setConfig(result.config);
      setHasSavedData(true);
      toast.success("Модель витрат збережено в БД");
    });
  };

  const savedAtLabel = formatSavedTimestamp(savedConfig.updatedAt);

  return (
    <div className="space-y-6">
      {/* Top Action & Global Parameters Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isDirty ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 px-3 py-1 font-bold text-amber-800 dark:text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                Є незбережені зміни
              </span>
            ) : hasSavedData ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 px-3 py-1 font-bold text-emerald-800 dark:text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                Збережено в БД
                {savedAtLabel ? ` · ${savedAtLabel}` : ""}
                {savedConfig.updatedBy ? ` (${savedConfig.updatedBy})` : ""}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 font-semibold text-slate-600 dark:text-slate-300">
                Базовий шаблон — заповніть суми та натисніть «Зберегти»
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isDirty && (
              <button
                type="button"
                onClick={handleResetUnsaved}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Скасувати
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={isPending}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-black transition cursor-pointer disabled:opacity-50 shadow-sm ${
                isDirty || !hasSavedData
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white"
              }`}
            >
              <Save className="h-4 w-4" />
              {isPending ? "Збереження..." : "Зберегти в БД"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          {/* Working days per week */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                Робочих днів на тиждень
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                ≈ {Math.round(summary.workingDaysPerMonth * 10) / 10} роб. днів / міс.
              </div>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-700">
              {WORKDAY_OPTIONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({ ...prev, workingDaysPerWeek: days }))
                  }
                  className={`min-w-[38px] rounded-md px-2.5 py-1 text-xs font-black transition cursor-pointer ${
                    config.workingDaysPerWeek === days
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {days} дн.
                </button>
              ))}
            </div>
          </div>

          {/* Optional rations per day for unit economics */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                Раціонів на день (для орієнтиру)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Покаже собівартість 1 раціону · 0 = приховати
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="hidden sm:flex items-center gap-1">
                {RATION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, estimatedRationsPerDay: preset }))
                    }
                    className={`rounded-md px-2 py-1 text-[11px] font-bold transition cursor-pointer border ${
                      config.estimatedRationsPerDay === preset
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={0}
                max={10000}
                step={1}
                aria-label="Орієнтовна кількість раціонів на день"
                value={config.estimatedRationsPerDay === 0 ? "" : config.estimatedRationsPerDay}
                placeholder="0"
                onChange={(e) => {
                  const val = e.target.value === "" ? 0 : Math.max(0, Math.round(Number(e.target.value) || 0));
                  setConfig((prev) => ({ ...prev, estimatedRationsPerDay: Math.min(10000, val) }));
                }}
                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-right text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3 Primary KPI Cards: Day / Week / Month */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {(
          [
            {
              scale: "day" as const,
              title: "Витрати за день",
              subtitle: "Орієнтовно на 1 робочий день",
              value: summary.totalDay,
              accent:
                "border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-700",
              activeRing:
                "ring-2 ring-emerald-500 border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/25",
            },
            {
              scale: "week" as const,
              title: "Витрати за тиждень",
              subtitle: `За ${summary.workingDaysPerWeek} робочих днів`,
              value: summary.totalWeek,
              accent:
                "border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-700",
              activeRing:
                "ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/25",
            },
            {
              scale: "month" as const,
              title: "Витрати за місяць",
              subtitle: `≈ ${Math.round(summary.workingDaysPerMonth * 10) / 10} роб. днів (4.33 тиж.)`,
              value: summary.totalMonth,
              accent:
                "border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-700",
              activeRing:
                "ring-2 ring-amber-500 border-amber-500 bg-amber-50/40 dark:bg-amber-950/25",
            },
          ] as const
        ).map((card) => {
          const isSelected = chartScale === card.scale;
          return (
            <button
              key={card.scale}
              type="button"
              onClick={() => setChartScale(card.scale)}
              className={`text-left rounded-2xl border bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm transition cursor-pointer ${
                isSelected ? card.activeRing : card.accent
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {card.title}
                </span>
                {isSelected && (
                  <span className="rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-2 py-0.5 text-[10px] font-black">
                    На графіку
                  </span>
                )}
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight whitespace-nowrap">
                {formatUah(card.value)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {card.subtitle}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main 2-column Calculator Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Editable Expense Lines */}
        <section className="xl:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Calculator className="h-5 w-5 text-emerald-500" />
                  Статті витрат
                  <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                    {summary.enabledCount} акт.
                    {summary.disabledCount > 0 ? ` / ${summary.disabledCount} вимк.` : ""}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Вкажіть суму й зручний період (день / тиждень / місяць) — усе інше перерахується автоматично.
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleAddItem()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 px-3.5 py-2 text-xs font-black text-white transition cursor-pointer shadow-xs"
              >
                <Plus className="h-4 w-4" />
                Додати статтю
              </button>
            </div>

            {/* Category filter strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                className={`flex-shrink-0 rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer border ${
                  categoryFilter === "all"
                    ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white"
                    : "bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                Усі ({config.items.length})
              </button>
              {EXPENSE_CATEGORIES.map((cat) => {
                const count = config.items.filter((i) => i.category === cat.id).length;
                if (count === 0 && categoryFilter !== cat.id) return null;
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(active ? "all" : cat.id)}
                    className={`flex-shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer border ${
                      active
                        ? "text-white border-transparent shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                    style={active ? { backgroundColor: cat.color } : undefined}
                  >
                    <span>{cat.emoji}</span>
                    <span>{cat.shortLabel}</span>
                    <span className="opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>

            {/* Expense rows */}
            {visibleItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  У цій категорії поки немає статей витрат.
                </p>
                <button
                  type="button"
                  onClick={() => handleAddItem()}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Додати першу статтю
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleItems.map((item) => {
                  const cat =
                    EXPENSE_CATEGORY_MAP[item.category] ?? EXPENSE_CATEGORY_MAP.unexpected;
                  const normalized = normalizeItemAmounts(
                    item.amount,
                    item.period,
                    config.workingDaysPerWeek,
                  );

                  return (
                    <div
                      key={item.id}
                      onMouseEnter={() => {
                        if (item.enabled && item.amount > 0) setActiveCategoryId(cat.id);
                      }}
                      onMouseLeave={() => setActiveCategoryId(null)}
                      className={`relative overflow-hidden rounded-xl border transition ${
                        item.enabled
                          ? "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
                          : "border-slate-200/60 dark:border-slate-800/60 bg-slate-100/60 dark:bg-slate-900/40 opacity-60"
                      }`}
                    >
                      {/* Category accent stripe */}
                      <div
                        className="absolute inset-y-0 left-0 w-1"
                        style={{ backgroundColor: item.enabled ? cat.color : "#64748b" }}
                      />

                      <div className="pl-3.5 pr-3 py-3 space-y-2.5">
                        {/* Row 1: Toggle + Name + Delete */}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateItem(item.id, { enabled: !item.enabled })}
                            title={item.enabled ? "Вимкнути з розрахунку" : "Увімкнути в розрахунок"}
                            aria-label={item.enabled ? "Вимкнути статтю" : "Увімкнути статтю"}
                            className={`flex-shrink-0 inline-flex h-8 w-8 items-center justify-center rounded-lg border transition cursor-pointer ${
                              item.enabled
                                ? "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 hover:border-emerald-400"
                                : "bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500"
                            }`}
                          >
                            {item.enabled ? (
                              <Eye className="h-4 w-4" />
                            ) : (
                              <EyeOff className="h-4 w-4" />
                            )}
                          </button>

                          <input
                            type="text"
                            value={item.name}
                            maxLength={120}
                            aria-label="Назва статті витрат"
                            placeholder="Назва статті..."
                            onChange={(e) => updateItem(item.id, { name: e.target.value })}
                            className="min-w-0 flex-1 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-emerald-500 bg-transparent focus:bg-white dark:focus:bg-slate-900 px-2 py-1 text-sm font-bold text-slate-900 dark:text-white focus:outline-none transition"
                          />

                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            title="Видалити статтю"
                            aria-label="Видалити статтю"
                            className="flex-shrink-0 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        {/* Row 2: Category + Amount + Period */}
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          {/* Category select */}
                          <div className="sm:col-span-5">
                            <select
                              aria-label="Категорія витрат"
                              value={item.category}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  category: e.target.value as ExpenseCategoryId,
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              {EXPENSE_CATEGORIES.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.emoji} {option.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Amount input */}
                          <div className="sm:col-span-3 relative">
                            <input
                              type="number"
                              min={0}
                              max={100000000}
                              step="any"
                              aria-label="Сума в гривнях"
                              value={item.amount === 0 ? "" : item.amount}
                              placeholder="0"
                              onChange={(e) => {
                                const raw = e.target.value;
                                const parsed = raw === "" ? 0 : Math.max(0, Number(raw) || 0);
                                updateItem(item.id, { amount: parsed });
                              }}
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3 pr-7 py-2 text-right text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                              ₴
                            </span>
                          </div>

                          {/* Period segmented switcher */}
                          <div className="sm:col-span-4 grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5">
                            {PERIOD_OPTIONS.map((periodOption) => {
                              const active = item.period === periodOption;
                              return (
                                <button
                                  key={periodOption}
                                  type="button"
                                  onClick={() => updateItem(item.id, { period: periodOption })}
                                  className={`rounded-md py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                                    active
                                      ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs"
                                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                                  }`}
                                >
                                  {EXPENSE_PERIOD_LABELS[periodOption].short}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Row 3: Live normalized equivalents & note */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.amount > 0 ? (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span
                                className={
                                  item.period === "day"
                                    ? "font-bold text-slate-800 dark:text-slate-200"
                                    : ""
                                }
                              >
                                {formatUah(normalized.day)}/день
                              </span>
                              <span className="opacity-40">·</span>
                              <span
                                className={
                                  item.period === "week"
                                    ? "font-bold text-slate-800 dark:text-slate-200"
                                    : ""
                                }
                              >
                                {formatUah(normalized.week)}/тиж.
                              </span>
                              <span className="opacity-40">·</span>
                              <span
                                className={
                                  item.period === "month"
                                    ? "font-bold text-slate-800 dark:text-slate-200"
                                    : ""
                                }
                              >
                                {formatUah(normalized.month)}/міс.
                              </span>
                            </div>
                          ) : (
                            <span className="italic opacity-75">
                              {item.note || "Сума не задана"}
                            </span>
                          )}

                          {!item.enabled && (
                            <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-400">
                              Не враховується в сумі
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick-add bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_ADD_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleAddItem(preset)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:border-emerald-400 dark:hover:border-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleResetToStarterTemplate}
                className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 transition cursor-pointer"
              >
                Скинути шаблон
              </button>
            </div>
          </div>
        </section>

        {/* Right: Sticky Donut Chart & Unit Economics */}
        <aside className="xl:col-span-5 xl:sticky xl:top-6 space-y-5">
          {/* Donut Chart Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <PieChart className="h-5 w-5 text-indigo-500" />
                Структура витрат (%)
              </h2>
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                {PERIOD_OPTIONS.map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    onClick={() => setChartScale(scale)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                      chartScale === scale
                        ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    }`}
                  >
                    {EXPENSE_PERIOD_LABELS[scale].short}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive SVG Donut */}
            <div className="flex flex-col items-center">
              <div className="relative h-52 w-52 sm:h-56 sm:w-56 flex items-center justify-center">
                <svg
                  viewBox="0 0 200 200"
                  className="h-full w-full -rotate-90"
                  role="img"
                  aria-label="Кругова діаграма витрат за категоріями"
                >
                  {/* Background track */}
                  <circle
                    cx="100"
                    cy="100"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="24"
                    strokeDasharray={donutSegments.length === 0 ? "6 6" : undefined}
                    className="text-slate-200 dark:text-slate-800"
                  />

                  {donutSegments.map((seg) => {
                    const isHighlighted = activeCategoryId === seg.id;
                    const isDimmed =
                      activeCategoryId !== null && activeCategoryId !== seg.id;
                    return (
                      <circle
                        key={seg.id}
                        cx="100"
                        cy="100"
                        r={DONUT_RADIUS}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isHighlighted ? 29 : 24}
                        strokeDasharray={`${seg.dashLength} ${DONUT_CIRCUMFERENCE}`}
                        strokeDashoffset={seg.dashOffset}
                        className="transition-all duration-300 cursor-pointer"
                        style={{ opacity: isDimmed ? 0.35 : 1 }}
                        onMouseEnter={() => setActiveCategoryId(seg.id)}
                        onMouseLeave={() => setActiveCategoryId(null)}
                        onClick={() =>
                          setActiveCategoryId((prev) => (prev === seg.id ? null : seg.id))
                        }
                      />
                    );
                  })}
                </svg>

                {/* Center readout */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                  {activeCategory ? (
                    <>
                      <span className="text-lg leading-none">{activeCategory.emoji}</span>
                      <span className="mt-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 line-clamp-1">
                        {activeCategory.shortLabel}
                      </span>
                      <span className="mt-0.5 text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                        {formatUah(getScaleValue(activeCategory, chartScale))}
                      </span>
                      <span
                        className="mt-0.5 rounded-full px-2 py-0.5 text-[11px] font-black text-white"
                        style={{ backgroundColor: activeCategory.color }}
                      >
                        {activeCategory.sharePct.toFixed(1)}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {EXPENSE_PERIOD_LABELS[chartScale].full}
                      </span>
                      <span className="mt-1 text-xl sm:text-2xl font-black text-slate-900 dark:text-white leading-tight whitespace-nowrap">
                        {formatUah(chartTotalValue)}
                      </span>
                      <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {summary.categories.length > 0
                          ? `${summary.categories.length} катег.`
                          : "Поки 0 ₴"}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Category Breakdown Legend */}
            {summary.categories.length === 0 ? (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Введіть суми в статтях зліва — діаграма й відсотки по кожній категорії оновляться миттєво.
              </div>
            ) : (
              <div className="space-y-2">
                {summary.categories.map((cat) => {
                  const isActive = activeCategoryId === cat.id;
                  const scaleAmount = getScaleValue(cat, chartScale);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onMouseEnter={() => setActiveCategoryId(cat.id)}
                      onMouseLeave={() => setActiveCategoryId(null)}
                      onClick={() =>
                        setActiveCategoryId((prev) => (prev === cat.id ? null : cat.id))
                      }
                      className={`w-full text-left rounded-xl border px-3 py-2.5 transition cursor-pointer ${
                        isActive
                          ? "border-slate-400 dark:border-slate-500 bg-slate-100/90 dark:bg-slate-800"
                          : "border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:bg-slate-100/70 dark:hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2.5 w-2.5 rounded-full flex-shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="truncate font-bold text-slate-800 dark:text-slate-100">
                            {cat.emoji} {cat.shortLabel}
                          </span>
                          {cat.itemCount > 1 && (
                            <span className="text-[10px] text-slate-400">
                              ({cat.itemCount})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="font-black text-slate-900 dark:text-white whitespace-nowrap">
                            {formatUah(scaleAmount)}
                          </span>
                          <span
                            className="min-w-[46px] text-right font-black tabular-nums"
                            style={{ color: cat.color }}
                          >
                            {cat.sharePct.toFixed(1)}%
                          </span>
                        </div>
                      </div>

                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(2, cat.exactSharePct))}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unit Economics per 1 Ration-Day */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Package className="h-4 w-4 text-emerald-500" />
                Собівартість 1 раціоно-дня
              </h3>
              {summary.perRation && (
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  при {summary.perRation.rationsPerDay} / день
                </span>
              )}
            </div>

            {summary.perRation ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/70 p-3.5 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      Повна собівартість (усі витрати)
                    </div>
                    <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                      {summary.perRation.rationsPerWeek} рац./тиж · ~{summary.perRation.rationsPerMonth} рац./міс
                    </div>
                  </div>
                  <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                    {formatUah(summary.perRation.totalPerRation)}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      🥩 Їжа + тара
                    </div>
                    <div className="mt-1 text-sm font-black text-slate-900 dark:text-white whitespace-nowrap">
                      {formatUah(summary.perRation.directPerRation)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      🚗 Доставка
                    </div>
                    <div className="mt-1 text-sm font-black text-slate-900 dark:text-white whitespace-nowrap">
                      {formatUah(summary.perRation.logisticsPerRation)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-2.5">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      🏢 Постійні
                    </div>
                    <div className="mt-1 text-sm font-black text-slate-900 dark:text-white whitespace-nowrap">
                      {formatUah(summary.perRation.overheadPerRation)}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3.5 text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <p>
                  Вкажіть зверху орієнтовну кількість раціонів на день (наприклад, 30 або 70), щоб побачити, скільки коштує один раціон за продуктами, доставкою та постійними витратами.
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {RATION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({ ...prev, estimatedRationsPerDay: preset }))
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                    >
                      Спробувати {preset} / день
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
