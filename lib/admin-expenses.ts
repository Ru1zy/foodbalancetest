export const ADMIN_EXPENSES_SETTING_KEY = "admin_expenses_config_v1";

/** Exact average weeks per calendar month (52 / 12 ≈ 4.3333). For 6 workdays/week this yields 26.0 days/month. */
export const WEEKS_PER_MONTH = 52 / 12;

export type ExpensePeriod = "day" | "week" | "month";

export type ExpenseCategoryId =
  | "food"
  | "packaging"
  | "salaries_kitchen"
  | "couriers_salary"
  | "couriers_fuel"
  | "rent_utilities"
  | "generator"
  | "marketing_services"
  | "unexpected";

export interface ExpenseCategoryMeta {
  id: ExpenseCategoryId;
  label: string;
  shortLabel: string;
  emoji: string;
  color: string;
  costGroup: "direct" | "logistics" | "overhead";
}

export const EXPENSE_CATEGORIES: readonly ExpenseCategoryMeta[] = [
  {
    id: "food",
    label: "Продукти (закупівля їжі)",
    shortLabel: "Продукти",
    emoji: "🥩",
    color: "#10b981", // emerald-500
    costGroup: "direct",
  },
  {
    id: "packaging",
    label: "Упаковка та розхідники",
    shortLabel: "Упаковка",
    emoji: "📦",
    color: "#14b8a6", // teal-500
    costGroup: "direct",
  },
  {
    id: "salaries_kitchen",
    label: "Зарплати (кухня та менеджери)",
    shortLabel: "ЗП кухня/менедж.",
    emoji: "👨‍🍳",
    color: "#6366f1", // indigo-500
    costGroup: "overhead",
  },
  {
    id: "couriers_salary",
    label: "Кур'єри — зарплата",
    shortLabel: "ЗП кур'єрів",
    emoji: "🚗",
    color: "#3b82f6", // blue-500
    costGroup: "logistics",
  },
  {
    id: "couriers_fuel",
    label: "Кур'єри — бензин / авто",
    shortLabel: "Бензин кур'єрів",
    emoji: "⛽",
    color: "#0ea5e9", // sky-500
    costGroup: "logistics",
  },
  {
    id: "rent_utilities",
    label: "Оренда та комуналка (КУ)",
    shortLabel: "Оренда та КУ",
    emoji: "🏢",
    color: "#f59e0b", // amber-500
    costGroup: "overhead",
  },
  {
    id: "generator",
    label: "Генератор / паливо / резерв",
    shortLabel: "Генератор",
    emoji: "⚡",
    color: "#f97316", // orange-500
    costGroup: "overhead",
  },
  {
    id: "marketing_services",
    label: "Маркетинг, зв'язок, сервіси",
    shortLabel: "Маркетинг/сервіси",
    emoji: "📣",
    color: "#a855f7", // purple-500
    costGroup: "overhead",
  },
  {
    id: "unexpected",
    label: "Непередбачені / дрібні витрати",
    shortLabel: "Непередбачені",
    emoji: "🛠️",
    color: "#ec4899", // pink-500
    costGroup: "overhead",
  },
] as const;

export const EXPENSE_CATEGORY_MAP: Record<ExpenseCategoryId, ExpenseCategoryMeta> =
  EXPENSE_CATEGORIES.reduce(
    (acc, cat) => {
      acc[cat.id] = cat;
      return acc;
    },
    {} as Record<ExpenseCategoryId, ExpenseCategoryMeta>,
  );

export const EXPENSE_PERIOD_LABELS: Record<
  ExpensePeriod,
  { full: string; short: string; perUnit: string }
> = {
  day: { full: "За день", short: "День", perUnit: "/ день" },
  week: { full: "За тиждень", short: "Тиж.", perUnit: "/ тиж." },
  month: { full: "За місяць", short: "Міс.", perUnit: "/ міс." },
};

export interface ExpenseItem {
  id: string;
  name: string;
  category: ExpenseCategoryId;
  amount: number;
  period: ExpensePeriod;
  enabled: boolean;
  note?: string;
}

export interface AdminExpensesConfig {
  version: 1;
  workingDaysPerWeek: number;
  estimatedRationsPerDay: number;
  items: ExpenseItem[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface NormalizedExpenseAmounts {
  day: number;
  week: number;
  month: number;
}

export interface CategoryExpenseBreakdown {
  id: ExpenseCategoryId;
  label: string;
  shortLabel: string;
  emoji: string;
  color: string;
  costGroup: ExpenseCategoryMeta["costGroup"];
  day: number;
  week: number;
  month: number;
  /** Exact share 0..100 for SVG arc precision */
  exactSharePct: number;
  /** Display share rounded to 1 decimal */
  sharePct: number;
  itemCount: number;
}

export interface UnitCostBreakdown {
  rationsPerDay: number;
  rationsPerWeek: number;
  rationsPerMonth: number;
  totalPerRation: number;
  directPerRation: number;
  logisticsPerRation: number;
  overheadPerRation: number;
}

export interface ExpensesSummary {
  workingDaysPerWeek: number;
  workingDaysPerMonth: number;
  totalDay: number;
  totalWeek: number;
  totalMonth: number;
  enabledCount: number;
  disabledCount: number;
  totalCount: number;
  categories: CategoryExpenseBreakdown[];
  perRation: UnitCostBreakdown | null;
}

const VALID_PERIODS = new Set<ExpensePeriod>(["day", "week", "month"]);
const VALID_CATEGORIES = new Set<ExpenseCategoryId>(
  EXPENSE_CATEGORIES.map((c) => c.id),
);

export function createDefaultAdminExpensesConfig(): AdminExpensesConfig {
  return {
    version: 1,
    workingDaysPerWeek: 6,
    estimatedRationsPerDay: 0,
    items: [
      {
        id: "preset-food-daily",
        name: "Закупівля продуктів",
        category: "food",
        amount: 0,
        period: "day",
        enabled: true,
        note: "М'ясо, овочі, молочка, бакалія",
      },
      {
        id: "preset-packaging",
        name: "Упаковка (контейнери, пакети, прибори)",
        category: "packaging",
        amount: 0,
        period: "week",
        enabled: true,
      },
      {
        id: "preset-kitchen-salaries",
        name: "Зарплати кухні та менеджерів",
        category: "salaries_kitchen",
        amount: 0,
        period: "month",
        enabled: true,
      },
      {
        id: "preset-couriers-salary",
        name: "Зарплата кур'єрів",
        category: "couriers_salary",
        amount: 0,
        period: "day",
        enabled: true,
        note: "Наприклад, ставка на всіх кур'єрів за зміну",
      },
      {
        id: "preset-couriers-fuel",
        name: "Бензин / амортизація кур'єрам",
        category: "couriers_fuel",
        amount: 0,
        period: "month",
        enabled: true,
      },
      {
        id: "preset-rent",
        name: "Оренда кухні / приміщення",
        category: "rent_utilities",
        amount: 0,
        period: "month",
        enabled: true,
      },
      {
        id: "preset-utilities",
        name: "Комунальні послуги (світло, вода, газ)",
        category: "rent_utilities",
        amount: 0,
        period: "month",
        enabled: true,
      },
      {
        id: "preset-generator",
        name: "Генератор (паливо / обслуговування)",
        category: "generator",
        amount: 0,
        period: "week",
        enabled: true,
      },
      {
        id: "preset-marketing",
        name: "Реклама, таргет, сервіси (хостинг, зв'язок)",
        category: "marketing_services",
        amount: 0,
        period: "month",
        enabled: true,
      },
      {
        id: "preset-unexpected",
        name: "Непередбачені та дрібні витрати",
        category: "unexpected",
        amount: 0,
        period: "month",
        enabled: true,
      },
    ],
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sanitizeExpenseItem(raw: unknown, fallbackIndex: number): ExpenseItem | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const rawId = typeof obj.id === "string" ? obj.id.trim() : "";
  const id = rawId.slice(0, 64) || `item-${fallbackIndex + 1}`;

  const rawName = typeof obj.name === "string" ? obj.name.trim() : "";
  const name = rawName.slice(0, 120) || "Нова стаття витрат";

  const rawCategory =
    typeof obj.category === "string" ? (obj.category.trim() as ExpenseCategoryId) : "unexpected";
  const category: ExpenseCategoryId = VALID_CATEGORIES.has(rawCategory)
    ? rawCategory
    : "unexpected";

  const rawPeriod =
    typeof obj.period === "string" ? (obj.period.trim() as ExpensePeriod) : "month";
  const period: ExpensePeriod = VALID_PERIODS.has(rawPeriod) ? rawPeriod : "month";

  const amount = roundMoney(clampNumber(obj.amount, 0, 100_000_000, 0));
  const enabled = typeof obj.enabled === "boolean" ? obj.enabled : true;

  const rawNote = typeof obj.note === "string" ? obj.note.trim().slice(0, 200) : "";

  return {
    id,
    name,
    category,
    amount,
    period,
    enabled,
    ...(rawNote ? { note: rawNote } : {}),
  };
}

export function sanitizeAdminExpensesConfig(raw: unknown): AdminExpensesConfig {
  const defaults = createDefaultAdminExpensesConfig();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const workingDaysPerWeek = Math.round(
    clampNumber(obj.workingDaysPerWeek, 1, 7, defaults.workingDaysPerWeek),
  );
  const estimatedRationsPerDay = Math.round(
    clampNumber(obj.estimatedRationsPerDay, 0, 10_000, 0),
  );

  const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, 100) : defaults.items;
  const seenIds = new Set<string>();
  const items: ExpenseItem[] = [];

  for (let i = 0; i < rawItems.length; i++) {
    const item = sanitizeExpenseItem(rawItems[i], i);
    if (!item) continue;
    let uniqueId = item.id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${item.id}-${suffix++}`;
    }
    seenIds.add(uniqueId);
    items.push({ ...item, id: uniqueId });
  }

  const updatedAt =
    typeof obj.updatedAt === "string" && obj.updatedAt.trim()
      ? obj.updatedAt.trim().slice(0, 64)
      : undefined;
  const updatedBy =
    typeof obj.updatedBy === "string" && obj.updatedBy.trim()
      ? obj.updatedBy.trim().slice(0, 100)
      : undefined;

  return {
    version: 1,
    workingDaysPerWeek,
    estimatedRationsPerDay,
    items,
    ...(updatedAt ? { updatedAt } : {}),
    ...(updatedBy ? { updatedBy } : {}),
  };
}

export function parseAdminExpensesConfig(
  rawJson: string | null | undefined,
): { config: AdminExpensesConfig; hasSavedData: boolean } {
  if (!rawJson || !rawJson.trim()) {
    return { config: createDefaultAdminExpensesConfig(), hasSavedData: false };
  }

  try {
    const parsed = JSON.parse(rawJson);
    return {
      config: sanitizeAdminExpensesConfig(parsed),
      hasSavedData: true,
    };
  } catch {
    return { config: createDefaultAdminExpensesConfig(), hasSavedData: false };
  }
}

export function normalizeItemAmounts(
  amount: number,
  period: ExpensePeriod,
  workingDaysPerWeek: number,
): NormalizedExpenseAmounts {
  const safeDays = Math.min(7, Math.max(1, Math.round(workingDaysPerWeek || 6)));
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const workingDaysPerMonth = safeDays * WEEKS_PER_MONTH;

  if (safeAmount === 0) {
    return { day: 0, week: 0, month: 0 };
  }

  switch (period) {
    case "day":
      return {
        day: safeAmount,
        week: safeAmount * safeDays,
        month: safeAmount * workingDaysPerMonth,
      };
    case "week":
      return {
        day: safeAmount / safeDays,
        week: safeAmount,
        month: safeAmount * WEEKS_PER_MONTH,
      };
    case "month":
      return {
        day: safeAmount / workingDaysPerMonth,
        week: safeAmount / WEEKS_PER_MONTH,
        month: safeAmount,
      };
  }
}

export function calculateExpensesSummary(config: AdminExpensesConfig): ExpensesSummary {
  const workingDaysPerWeek = Math.min(7, Math.max(1, Math.round(config.workingDaysPerWeek || 6)));
  const workingDaysPerMonth = workingDaysPerWeek * WEEKS_PER_MONTH;

  let totalDay = 0;
  let totalWeek = 0;
  let totalMonth = 0;
  let enabledCount = 0;
  let disabledCount = 0;

  let directDay = 0;
  let logisticsDay = 0;
  let overheadDay = 0;

  const bucketMap = new Map<
    ExpenseCategoryId,
    { day: number; week: number; month: number; itemCount: number }
  >();

  for (const item of config.items) {
    if (!item.enabled) {
      disabledCount += 1;
      continue;
    }
    enabledCount += 1;

    const normalized = normalizeItemAmounts(item.amount, item.period, workingDaysPerWeek);
    totalDay += normalized.day;
    totalWeek += normalized.week;
    totalMonth += normalized.month;

    const meta = EXPENSE_CATEGORY_MAP[item.category] ?? EXPENSE_CATEGORY_MAP.unexpected;
    if (meta.costGroup === "direct") directDay += normalized.day;
    else if (meta.costGroup === "logistics") logisticsDay += normalized.day;
    else overheadDay += normalized.day;

    if (normalized.month > 0) {
      const existing = bucketMap.get(meta.id) ?? {
        day: 0,
        week: 0,
        month: 0,
        itemCount: 0,
      };
      existing.day += normalized.day;
      existing.week += normalized.week;
      existing.month += normalized.month;
      existing.itemCount += 1;
      bucketMap.set(meta.id, existing);
    }
  }

  const categories: CategoryExpenseBreakdown[] = [];
  for (const cat of EXPENSE_CATEGORIES) {
    const bucket = bucketMap.get(cat.id);
    if (!bucket || bucket.month <= 0) continue;
    const exactSharePct = totalMonth > 0 ? (bucket.month / totalMonth) * 100 : 0;
    categories.push({
      id: cat.id,
      label: cat.label,
      shortLabel: cat.shortLabel,
      emoji: cat.emoji,
      color: cat.color,
      costGroup: cat.costGroup,
      day: bucket.day,
      week: bucket.week,
      month: bucket.month,
      exactSharePct,
      sharePct: Math.round(exactSharePct * 10) / 10,
      itemCount: bucket.itemCount,
    });
  }

  categories.sort((a, b) => b.month - a.month);

  const rationsPerDay =
    Number.isFinite(config.estimatedRationsPerDay) && config.estimatedRationsPerDay > 0
      ? Math.round(config.estimatedRationsPerDay)
      : 0;

  const perRation: UnitCostBreakdown | null =
    rationsPerDay > 0
      ? {
          rationsPerDay,
          rationsPerWeek: rationsPerDay * workingDaysPerWeek,
          rationsPerMonth: Math.round(rationsPerDay * workingDaysPerMonth),
          totalPerRation: totalDay / rationsPerDay,
          directPerRation: directDay / rationsPerDay,
          logisticsPerRation: logisticsDay / rationsPerDay,
          overheadPerRation: overheadDay / rationsPerDay,
        }
      : null;

  return {
    workingDaysPerWeek,
    workingDaysPerMonth,
    totalDay,
    totalWeek,
    totalMonth,
    enabledCount,
    disabledCount,
    totalCount: config.items.length,
    categories,
    perRation,
  };
}

export function formatUah(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " ₴";
}
