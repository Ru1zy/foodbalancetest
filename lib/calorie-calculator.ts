import { ENABLE_SUSHKA_ACTIVE } from "./order-logic.ts";

export type Sex = "male" | "female";

export type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "very_active";

export type GoalType = "lose" | "maintain" | "gain";

export type CalculatorRationType =
  | "Slim"
  | "Balance"
  | "Active"
  | "Sport"
  | "Sushka XS"
  | "Sushka S"
  | "Sushka Active";

export type CalorieInput = {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: GoalType;
  wantsSushka: boolean;
};

export type ActivityOption = {
  value: ActivityLevel;
  multiplier: number;
  label: string;
  description: string;
};

export const ACTIVITY_OPTIONS: ActivityOption[] = [
  {
    value: "sedentary",
    multiplier: 1.2,
    label: "Мінімальна",
    description: "Офіс, мало руху, без тренувань",
  },
  {
    value: "light",
    multiplier: 1.375,
    label: "Легка",
    description: "Прогулянки або спорт 1–3 рази на тиждень",
  },
  {
    value: "moderate",
    multiplier: 1.55,
    label: "Помірна",
    description: "Тренування 3–5 разів на тиждень",
  },
  {
    value: "active",
    multiplier: 1.725,
    label: "Висока",
    description: "Інтенсивний спорт 6–7 разів на тиждень",
  },
  {
    value: "very_active",
    multiplier: 1.9,
    label: "Екстра",
    description: "Щодня важкий спорт або фізична праця",
  },
];

export type FoodBalanceRationMeta = {
  packageType: CalculatorRationType;
  title: string;
  kcalRange: string;
  minKcal: number;
  maxKcal: number;
  pricePerDay: number;
  mealsLabel: string;
  badge: string;
  tagline: string;
  isSushka?: boolean;
};

export const FOODBALANCE_RATIONS: Record<CalculatorRationType, FoodBalanceRationMeta> = {
  Slim: {
    packageType: "Slim",
    title: "Slim",
    kcalRange: "1200–1300 ккал",
    minKcal: 1200,
    maxKcal: 1300,
    pricePerDay: 610,
    mealsLabel: "3 прийоми",
    badge: "🌱 Зниження ваги",
    tagline: "Комфортний дефіцит без голоду для плавного схуднення",
  },
  Balance: {
    packageType: "Balance",
    title: "Balance",
    kcalRange: "1500–1600 ккал",
    minKcal: 1500,
    maxKcal: 1600,
    pricePerDay: 670,
    mealsLabel: "4 прийоми",
    badge: "⚖️ Хіт балансу",
    tagline: "Оптимальний баланс для підтримки форми або м’якого схуднення",
  },
  Active: {
    packageType: "Active",
    title: "Active",
    kcalRange: "1800–2000 ккал",
    minKcal: 1800,
    maxKcal: 2000,
    pricePerDay: 750,
    mealsLabel: "4 прийоми • 1.5x",
    badge: "⚡ Більше енергії",
    tagline: "Збільшені порції на обід і вечерю для активного ритму",
  },
  Sport: {
    packageType: "Sport",
    title: "Sport Active+",
    kcalRange: "2200–2400+ ккал",
    minKcal: 2200,
    maxKcal: 3400,
    pricePerDay: 850,
    mealsLabel: "5 прийомів • 1.5x",
    badge: "💪 Спортивний",
    tagline: "Для набору м’язової маси та високих навантажень (+додаток ккал)",
  },
  "Sushka XS": {
    packageType: "Sushka XS",
    title: "Сушка XS",
    kcalRange: "1200–1300 ккал",
    minKcal: 1200,
    maxKcal: 1300,
    pricePerDay: 710,
    mealsLabel: "3 прийоми • білкова",
    badge: "🔥 Експрес-сушка",
    tagline: "Максимум чистого білка та мінімум вуглеводів для швидкого рельєфу",
    isSushka: true,
  },
  "Sushka S": {
    packageType: "Sushka S",
    title: "Сушка S",
    kcalRange: "1500–1600 ккал",
    minKcal: 1500,
    maxKcal: 1600,
    pricePerDay: 770,
    mealsLabel: "4 прийоми • білкова",
    badge: "🔥 Збалансована сушка",
    tagline: "Інтенсивна сушка з перекусом для збереження м’язів",
    isSushka: true,
  },
  "Sushka Active": {
    packageType: "Sushka Active",
    title: "Сушка Active (1.5)",
    kcalRange: "1800–2000 ккал",
    minKcal: 1800,
    maxKcal: 2000,
    pricePerDay: 830,
    mealsLabel: "4 прийоми • 1.5x • білкова",
    badge: "🔥 Інтенсив-сушка 1.5x",
    tagline: "Високобілкова сушка зі збільшеними порціями (1.5x) для активних тренувань",
    isSushka: true,
  },
};

export type MacroBreakdown = {
  proteinGrams: number;
  fatGrams: number;
  carbsGrams: number;
  proteinPct: number;
  fatPct: number;
  carbsPct: number;
};

export type CaloriePlan = {
  bmr: number;
  tdee: number;
  targetKcal: number;
  goalDeltaKcal: number;
  macros: MacroBreakdown;
  primaryRation: FoodBalanceRationMeta;
  secondaryRation: FoodBalanceRationMeta;
  sushkaSuggestion: FoodBalanceRationMeta;
  recommendedExtraKcal: number;
  spectrumPercent: number;
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function calculateCaloriePlan(input: CalorieInput): CaloriePlan {
  const age = clamp(input.age, 14, 90);
  const heightCm = clamp(input.heightCm, 130, 225);
  const weightKg = clamp(input.weightKg, 35, 200);
  const activityMeta =
    ACTIVITY_OPTIONS.find((item) => item.value === input.activity) ?? ACTIVITY_OPTIONS[1];

  // Mifflin-St Jeor BMR equation
  const sexOffset = input.sex === "male" ? 5 : -161;
  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset);
  const tdee = Math.round(bmr * activityMeta.multiplier);

  let targetKcal: number;
  if (input.wantsSushka) {
    targetKcal = Math.max(input.sex === "male" ? 1300 : 1200, Math.round(tdee * 0.78));
  } else if (input.goal === "lose") {
    targetKcal = Math.max(input.sex === "male" ? 1400 : 1200, Math.round(tdee * 0.82));
  } else if (input.goal === "gain") {
    targetKcal = Math.round(tdee * 1.15);
  } else {
    targetKcal = tdee;
  }

  let proteinPct: number;
  let fatPct: number;
  let carbsPct: number;

  if (input.wantsSushka) {
    proteinPct = 35;
    fatPct = 25;
    carbsPct = 40;
  } else if (input.goal === "lose") {
    proteinPct = 30;
    fatPct = 30;
    carbsPct = 40;
  } else if (input.goal === "gain") {
    proteinPct = 25;
    fatPct = 25;
    carbsPct = 50;
  } else {
    proteinPct = 25;
    fatPct = 30;
    carbsPct = 45;
  }

  const macros: MacroBreakdown = {
    proteinGrams: Math.round((targetKcal * (proteinPct / 100)) / 4),
    fatGrams: Math.round((targetKcal * (fatPct / 100)) / 9),
    carbsGrams: Math.round((targetKcal * (carbsPct / 100)) / 4),
    proteinPct,
    fatPct,
    carbsPct,
  };

  let primaryKey: CalculatorRationType;
  let secondaryKey: CalculatorRationType;
  let recommendedExtraKcal = 0;

  if (input.wantsSushka) {
    if (targetKcal <= 1400) {
      primaryKey = "Sushka XS";
      secondaryKey = "Sushka S";
    } else if (ENABLE_SUSHKA_ACTIVE && targetKcal > 1700) {
      primaryKey = "Sushka Active";
      secondaryKey = "Sushka S";
    } else {
      primaryKey = "Sushka S";
      secondaryKey = targetKcal <= 1700 ? "Sushka XS" : "Active";
    }
  } else if (targetKcal <= 1400) {
    primaryKey = "Slim";
    secondaryKey = "Balance";
  } else if (targetKcal <= 1700) {
    primaryKey = "Balance";
    secondaryKey = targetKcal <= 1550 ? "Slim" : "Active";
  } else if (targetKcal <= 2100) {
    primaryKey = "Active";
    secondaryKey = targetKcal <= 1900 ? "Balance" : "Sport";
  } else {
    primaryKey = "Sport";
    secondaryKey = "Active";
    if (targetKcal > 2400) {
      recommendedExtraKcal = Math.min(1000, Math.ceil((targetKcal - 2400) / 100) * 100);
    }
  }

  const sushkaSuggestion =
    targetKcal <= 1400
      ? FOODBALANCE_RATIONS["Sushka XS"]
      : ENABLE_SUSHKA_ACTIVE && targetKcal > 1700
        ? FOODBALANCE_RATIONS["Sushka Active"]
        : FOODBALANCE_RATIONS["Sushka S"];

  const spectrumPercent = clamp(((targetKcal - 1100) / (3200 - 1100)) * 100, 0, 100);

  return {
    bmr,
    tdee,
    targetKcal,
    goalDeltaKcal: targetKcal - tdee,
    macros,
    primaryRation: FOODBALANCE_RATIONS[primaryKey],
    secondaryRation: FOODBALANCE_RATIONS[secondaryKey],
    sushkaSuggestion,
    recommendedExtraKcal,
    spectrumPercent,
  };
}
