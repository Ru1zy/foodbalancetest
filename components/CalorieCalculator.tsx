"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Flame, Scale, Sparkles } from "lucide-react";
import {
  ACTIVITY_OPTIONS,
  calculateCaloriePlan,
  FOODBALANCE_RATIONS,
  type ActivityLevel,
  type CalculatorRationType,
  type FoodBalanceRationMeta,
  type GoalType,
  type Sex,
} from "@/lib/calorie-calculator";
import { getSportExtraDailyPrice } from "@/lib/order-logic";
import { useOrderStore } from "@/lib/orderStore";

type Props = {
  mode?: "full" | "embedded";
  onRationPicked?: () => void;
  availableTariffNames?: string[];
};

const QUICK_RATION_ORDER: CalculatorRationType[] = [
  "Slim",
  "Balance",
  "Active",
  "Sport",
  "Sushka XS",
  "Sushka S",
  "Sushka M",
];

const DONUT_RADIUS = 46;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

export default function CalorieCalculator({
  mode = "full",
  onRationPicked,
  availableTariffNames,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();

  const [sex, setSex] = useState<Sex>("female");
  const [age, setAge] = useState<number>(28);
  const [heightCm, setHeightCm] = useState<number>(168);
  const [weightKg, setWeightKg] = useState<number>(62);
  const [activity, setActivity] = useState<ActivityLevel>("light");
  const [goal, setGoal] = useState<GoalType>("lose");
  const [wantsSushka, setWantsSushka] = useState<boolean>(false);

  const availableSet = useMemo(
    () =>
      availableTariffNames
        ? new Set(availableTariffNames.map((n) => n.trim().toLowerCase()))
        : null,
    [availableTariffNames],
  );
  const hasAnySushka =
    !availableSet ||
    ["sushka xs", "sushka s", "sushka m"].some((n) => availableSet.has(n));
  const visibleQuickRationOrder = useMemo(
    () =>
      availableSet
        ? QUICK_RATION_ORDER.filter((key) =>
            availableSet.has(FOODBALANCE_RATIONS[key].packageType.toLowerCase()),
          )
        : QUICK_RATION_ORDER,
    [availableSet],
  );

  const plan = useMemo(
    () =>
      calculateCaloriePlan({
        sex,
        age,
        heightCm,
        weightKg,
        activity,
        goal,
        wantsSushka: hasAnySushka && wantsSushka,
      }),
    [sex, age, heightCm, weightKg, activity, goal, hasAnySushka, wantsSushka],
  );

  const isPrimaryAvailable =
    !availableSet || availableSet.has(plan.primaryRation.packageType.toLowerCase());
  const isSecondaryAvailable =
    !availableSet || availableSet.has(plan.secondaryRation.packageType.toLowerCase());

  const handlePickRation = (ration: FoodBalanceRationMeta, extraKcal = 0) => {
    const effectiveExtra =
      ration.packageType === "Sport" && extraKcal > 0
        ? Math.min(1000, Math.floor(Math.round(extraKcal) / 100) * 100)
        : 0;

    const store = useOrderStore.getState();
    store.selectWizardPackage(ration.packageType);
    store.setDraftExtraKcal(effectiveExtra);
    store.setShowSushkaOptions(false);

    if (pathname !== "/") {
      const params = new URLSearchParams({ pkg: ration.packageType });
      if (effectiveExtra > 0) {
        params.set("extraKcal", String(effectiveExtra));
      }
      router.push(`/?${params.toString()}`);
    } else if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
      onRationPicked?.();
    }
  };

  // Donut dash calculations
  const proteinLen = (plan.macros.proteinPct / 100) * DONUT_CIRCUMFERENCE;
  const fatLen = (plan.macros.fatPct / 100) * DONUT_CIRCUMFERENCE;
  const carbsLen = (plan.macros.carbsPct / 100) * DONUT_CIRCUMFERENCE;

  const isEmbedded = mode === "embedded";

  return (
    <div
      data-testid="calorie-calculator"
      className={`w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm ${
        isEmbedded ? "p-4 sm:p-6" : "p-5 sm:p-8"
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
            <Scale className="w-3.5 h-3.5" />
            <span>Формула Міффліна-Сан Жеора</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white leading-tight">
            Калькулятор калорій та КБЖВ
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Вкажіть параметри та оберіть ціль - ми розрахуємо норму й підберемо готовий раціон Food Balance.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Left: User Parameters */}
        <div className="lg:col-span-5 space-y-5">
          {/* Sex selector */}
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Стать
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "female", label: "👩 Жінка" },
                  { id: "male", label: "👨 Чоловік" },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setSex(option.id)}
                  className={`min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-black transition-all border ${
                    sex === option.id
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {/* Numeric Sliders: Age, Height, Weight */}
          <div className="space-y-4">
            {/* Age */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <label htmlFor={`calc-age-${mode}`} className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Вік (років)
                </label>
                <input
                  id={`calc-age-${mode}`}
                  type="number"
                  min={14}
                  max={90}
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value) || 14)}
                  className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-right text-sm font-black text-slate-900 dark:text-white"
                />
              </div>
              <input
                type="range"
                aria-label="Вік"
                min={14}
                max={90}
                value={age}
                onChange={(e) => setAge(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>

            {/* Height */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <label htmlFor={`calc-height-${mode}`} className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Зріст (см)
                </label>
                <input
                  id={`calc-height-${mode}`}
                  type="number"
                  min={130}
                  max={225}
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value) || 130)}
                  className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-right text-sm font-black text-slate-900 dark:text-white"
                />
              </div>
              <input
                type="range"
                aria-label="Зріст"
                min={130}
                max={225}
                value={heightCm}
                onChange={(e) => setHeightCm(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>

            {/* Weight */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <label htmlFor={`calc-weight-${mode}`} className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Вага (кг)
                </label>
                <input
                  id={`calc-weight-${mode}`}
                  type="number"
                  min={35}
                  max={200}
                  value={weightKg}
                  onChange={(e) => setWeightKg(Number(e.target.value) || 35)}
                  className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-right text-sm font-black text-slate-900 dark:text-white"
                />
              </div>
              <input
                type="range"
                aria-label="Вага"
                min={35}
                max={200}
                value={weightKg}
                onChange={(e) => setWeightKg(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>
          </div>

          {/* Activity Level */}
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Фізична активність
            </label>
            <div className="space-y-1.5">
              {ACTIVITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setActivity(opt.value)}
                  className={`w-full text-left rounded-xl px-3.5 py-2.5 border transition-all flex items-center justify-between gap-2 ${
                    activity === opt.value
                      ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-200 shadow-2xs"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold leading-tight">{opt.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {opt.description}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] font-black px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    ×{opt.multiplier}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Goal selector */}
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Ваша ціль
            </label>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {(
                [
                  { id: "lose", icon: "📉", label: "Схуднути" },
                  { id: "maintain", icon: "⚖️", label: "Форма" },
                  { id: "gain", icon: "💪", label: "Набрати" },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setGoal(g.id);
                    if (g.id === "gain") setWantsSushka(false);
                  }}
                  className={`min-w-0 min-h-[44px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 rounded-xl px-1.5 sm:px-2 py-2 text-xs font-black transition-all border text-center leading-tight ${
                    goal === g.id && !wantsSushka
                      ? "bg-slate-900 dark:bg-emerald-600 text-white border-slate-900 dark:border-emerald-600 shadow-sm"
                      : "bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-400"
                  }`}
                >
                  <span aria-hidden="true">{g.icon}</span>
                  <span className="truncate max-w-full">{g.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Sushka sub-option */}
          {hasAnySushka && (
            <button
              type="button"
              role="switch"
              aria-checked={wantsSushka}
              onClick={() => setWantsSushka((prev) => !prev)}
              className={`w-full rounded-2xl border p-3.5 text-left transition-all flex items-center justify-between gap-3 ${
                wantsSushka
                  ? "border-amber-500 bg-amber-50 dark:bg-amber-950/40 shadow-xs"
                  : "border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 hover:border-amber-400/70"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  <Flame className={`w-4 h-4 shrink-0 ${wantsSushka ? "text-amber-500" : "text-slate-400"}`} />
                  <span>Хочете посушитися?</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                  Спеціальна білкова програма «Сушка Light» на 7–21 день для швидкого рельєфу.
                </p>
              </div>
              <span
                className={`shrink-0 inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${
                  wantsSushka ? "bg-amber-500" : "bg-slate-300 dark:bg-slate-700"
                }`}
              >
                <span
                  className={`h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    wantsSushka ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          )}
        </div>

        {/* Right: Results, SVG Charts & Ration Links */}
        <div className="lg:col-span-7 space-y-5">
          {/* 3 Summary Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
            <div className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 sm:p-4">
              <div className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Базовий BMR
              </div>
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white mt-1">
                {plan.bmr}
              </div>
              <div className="text-[11px] text-slate-400">ккал / добу</div>
            </div>

            <div className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 sm:p-4">
              <div className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Підтримка TDEE
              </div>
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white mt-1">
                {plan.tdee}
              </div>
              <div className="text-[11px] text-slate-400">ккал / добу</div>
            </div>

            <div className="min-w-0 col-span-2 sm:col-span-1 rounded-2xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 p-3 sm:p-4">
              <div className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Ваша ціль
              </div>
              <div
                data-testid="calc-target-kcal"
                className="text-xl sm:text-3xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5 leading-tight"
              >
                {plan.targetKcal}
              </div>
              <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                {plan.goalDeltaKcal === 0
                  ? "підтримка ваги"
                  : plan.goalDeltaKcal < 0
                    ? `${plan.goalDeltaKcal} ккал дефіцит`
                    : `+${plan.goalDeltaKcal} ккал профіцит`}
              </div>
            </div>
          </div>

          {/* SVG Macro Donut Chart + Macro Breakdown */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
                <svg
                  data-testid="calc-macro-donut"
                  viewBox="0 0 120 120"
                  className="h-32 w-32 -rotate-90"
                  role="img"
                  aria-label={`Розподіл КБЖВ: Білки ${plan.macros.proteinPct}%, Жири ${plan.macros.fatPct}%, Вуглеводи ${plan.macros.carbsPct}%`}
                >
                  <circle
                    cx="60"
                    cy="60"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="14"
                    className="text-slate-200 dark:text-slate-800"
                  />
                  {/* Protein segment (emerald) */}
                  <circle
                    cx="60"
                    cy="60"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="14"
                    strokeDasharray={`${proteinLen} ${DONUT_CIRCUMFERENCE}`}
                    strokeDashoffset={0}
                  />
                  {/* Fat segment (amber) */}
                  <circle
                    cx="60"
                    cy="60"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="14"
                    strokeDasharray={`${fatLen} ${DONUT_CIRCUMFERENCE}`}
                    strokeDashoffset={-proteinLen}
                  />
                  {/* Carbs segment (sky) */}
                  <circle
                    cx="60"
                    cy="60"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke="#0ea5e9"
                    strokeWidth="14"
                    strokeDasharray={`${carbsLen} ${DONUT_CIRCUMFERENCE}`}
                    strokeDashoffset={-(proteinLen + fatLen)}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  <span className="text-base font-black text-slate-900 dark:text-white leading-none">
                    {plan.targetKcal}
                  </span>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                    ккал
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full grid grid-cols-3 gap-1.5 sm:gap-2.5">
                <div className="min-w-0 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2 sm:p-3">
                  <div className="flex items-center gap-1 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 min-w-0">
                    <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-emerald-500 inline-block shrink-0" />
                    <span className="truncate">Білки</span>
                  </div>
                  <div className="text-sm sm:text-lg font-black text-slate-900 dark:text-white mt-1 whitespace-nowrap">
                    {plan.macros.proteinGrams} г
                  </div>
                  <div className="text-[11px] font-bold text-slate-400">{plan.macros.proteinPct}%</div>
                </div>

                <div className="min-w-0 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2 sm:p-3">
                  <div className="flex items-center gap-1 text-[11px] font-extrabold text-amber-600 dark:text-amber-400 min-w-0">
                    <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-amber-500 inline-block shrink-0" />
                    <span className="truncate">Жири</span>
                  </div>
                  <div className="text-sm sm:text-lg font-black text-slate-900 dark:text-white mt-1 whitespace-nowrap">
                    {plan.macros.fatGrams} г
                  </div>
                  <div className="text-[11px] font-bold text-slate-400">{plan.macros.fatPct}%</div>
                </div>

                <div className="min-w-0 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2 sm:p-3">
                  <div className="flex items-center gap-1 text-[11px] font-extrabold text-sky-600 dark:text-sky-400 min-w-0">
                    <span className="h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-sky-500 inline-block shrink-0" />
                    <span className="truncate">Вуглеводи</span>
                  </div>
                  <div className="text-sm sm:text-lg font-black text-slate-900 dark:text-white mt-1 whitespace-nowrap">
                    {plan.macros.carbsGrams} г
                  </div>
                  <div className="text-[11px] font-bold text-slate-400">{plan.macros.carbsPct}%</div>
                </div>
              </div>
            </div>

            {/* Calorie Spectrum Bar */}
            <div className="mt-5 pt-4 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-2">
                <span>Шкала програм Food Balance</span>
                <span>{plan.targetKcal} ккал</span>
              </div>
              <div data-testid="calc-spectrum-bar" className="relative pt-3 pb-1">
                <div className="grid grid-cols-4 h-3 rounded-full overflow-hidden">
                  <div className="bg-emerald-400" title="Slim 1200–1300" />
                  <div className="bg-teal-500" title="Balance 1500–1600" />
                  <div className="bg-orange-400" title="Active 1800–2000" />
                  <div className="bg-rose-500" title="Sport 2200–3400" />
                </div>
                <div
                  className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none transition-all duration-200"
                  style={{ left: `${plan.spectrumPercent}%` }}
                >
                  <span className="h-5 w-2.5 rounded-full bg-slate-900 dark:bg-white border-2 border-white dark:border-slate-900 shadow-sm" />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1 text-[11px] leading-tight font-bold text-slate-500 dark:text-slate-400 mt-1 text-center">
                <span>Slim ~1250</span>
                <span>Balance ~1550</span>
                <span>Active ~1900</span>
                <span>Sport 2400+</span>
              </div>
            </div>
          </div>

          {/* Primary + Secondary Recommendation Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Primary */}
            <div
              data-testid="calc-primary-ration"
              className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35 p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Рекомендовано</span>
                  </span>
                  <span className="text-xs font-black text-emerald-700 dark:text-emerald-300">
                    {plan.primaryRation.pricePerDay} ₴/день
                  </span>
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white">
                  {plan.primaryRation.title}
                </div>
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {plan.primaryRation.kcalRange} • {plan.primaryRation.mealsLabel}
                </div>
                {plan.primaryRation.packageType === "Sport" && plan.recommendedExtraKcal > 0 && (
                  <div className="mt-1.5 inline-block rounded-lg bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 text-[11px] font-extrabold text-amber-800 dark:text-amber-200">
                    +{plan.recommendedExtraKcal} ккал/день (+{getSportExtraDailyPrice(plan.recommendedExtraKcal)} ₴/день) під вашу норму
                  </div>
                )}
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-snug">
                  {plan.primaryRation.tagline}
                </p>
              </div>
              <button
                type="button"
                disabled={!isPrimaryAvailable}
                onClick={() => handlePickRation(plan.primaryRation, plan.recommendedExtraKcal)}
                className="w-full min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] px-4 py-2.5 text-xs sm:text-sm font-black text-white shadow-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-emerald-600"
              >
                {isPrimaryAvailable ? (
                  <>
                    <span>Замовити {plan.primaryRation.title}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <span>Тимчасово недоступно</span>
                )}
              </button>
            </div>

            {/* Secondary */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Альтернатива
                  </span>
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200">
                    {plan.secondaryRation.pricePerDay} ₴/день
                  </span>
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white">
                  {plan.secondaryRation.title}
                </div>
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                  {plan.secondaryRation.kcalRange} • {plan.secondaryRation.mealsLabel}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 leading-snug">
                  {plan.secondaryRation.tagline}
                </p>
              </div>
              <button
                type="button"
                disabled={!isSecondaryAvailable}
                onClick={() => handlePickRation(plan.secondaryRation, 0)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 px-4 py-2.5 text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 transition disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-slate-300 disabled:hover:text-slate-800 dark:disabled:hover:border-slate-700 dark:disabled:hover:text-slate-100"
              >
                {isSecondaryAvailable ? (
                  <>
                    <span>Обрати {plan.secondaryRation.title}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <span>Тимчасово недоступно</span>
                )}
              </button>
            </div>
          </div>

          {/* All Rations Quick-Links Strip */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 sm:p-4">
            <div className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Швидкий перехід до всіх програм за калоражем
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {visibleQuickRationOrder.map((key) => {
                const ration = FOODBALANCE_RATIONS[key];
                const isRec = plan.primaryRation.packageType === ration.packageType;
                return (
                  <button
                    key={ration.packageType}
                    type="button"
                    onClick={() =>
                      handlePickRation(
                        ration,
                        ration.packageType === "Sport" ? plan.recommendedExtraKcal : 0,
                      )
                    }
                    className={`rounded-xl p-2.5 text-left border transition-all ${
                      isRec
                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50"
                        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-400"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                        {ration.title}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        {ration.pricePerDay}₴
                      </span>
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {ration.kcalRange}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
