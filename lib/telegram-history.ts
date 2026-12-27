export const TELEGRAM_RECALL_WINDOW_HOURS = 48;
export const TELEGRAM_RECALL_WINDOW_MS =
  TELEGRAM_RECALL_WINDOW_HOURS * 60 * 60 * 1000;

export type TelegramHistoryScope =
  | "all"
  | "broadcast"
  | "promo"
  | "delivery"
  | "payment"
  | "order";

export type TelegramHistoryMode =
  | "all"
  | "single"
  | "delivery"
  | "promo"
  | "payment"
  | "order";

export interface TelegramHistoryItem {
  id: string;
  content: string;
  mode: string;
  targetName: string | null;
  sentCount: number;
  recalledCount: number;
  status: string;
  createdAt: string;
  canRecall: boolean;
}

export interface TelegramHistoryCounts {
  all: number;
  broadcast: number;
  promo: number;
  delivery: number;
  payment: number;
  order: number;
}

export interface TelegramHistoryResponse {
  items: TelegramHistoryItem[];
  counts: TelegramHistoryCounts;
}

export const EMPTY_TELEGRAM_HISTORY_COUNTS: TelegramHistoryCounts = {
  all: 0,
  broadcast: 0,
  promo: 0,
  delivery: 0,
  payment: 0,
  order: 0,
};

export function getRecallCutoffDate(nowMs: number = Date.now()): Date {
  return new Date(nowMs - TELEGRAM_RECALL_WINDOW_MS);
}

export function getModesForHistoryScope(
  scope: TelegramHistoryScope,
): string[] | null {
  switch (scope) {
    case "broadcast":
      return ["all", "single"];
    case "promo":
      return ["promo"];
    case "delivery":
      return ["delivery"];
    case "payment":
      return ["payment"];
    case "order":
      return ["order"];
    case "all":
    default:
      return null;
  }
}

export function mapModeToScope(mode: string): Exclude<TelegramHistoryScope, "all"> {
  switch (mode) {
    case "promo":
      return "promo";
    case "delivery":
      return "delivery";
    case "payment":
      return "payment";
    case "order":
      return "order";
    case "all":
    case "single":
    default:
      return "broadcast";
  }
}

export function aggregateHistoryModeCounts(
  rows: Array<{ mode: string; count: number }>,
): TelegramHistoryCounts {
  const counts: TelegramHistoryCounts = { ...EMPTY_TELEGRAM_HISTORY_COUNTS };

  for (const row of rows) {
    const safeCount = Number.isFinite(row.count) && row.count > 0 ? row.count : 0;
    if (safeCount === 0) continue;
    counts.all += safeCount;
    const bucket = mapModeToScope(row.mode);
    counts[bucket] += safeCount;
  }

  return counts;
}

export function formatRemainingRecallLabel(
  createdAtIso: string,
  nowMs: number = Date.now(),
): string {
  const createdMs = new Date(createdAtIso).getTime();
  if (!Number.isFinite(createdMs)) return "";

  const remainingMs = createdMs + TELEGRAM_RECALL_WINDOW_MS - nowMs;
  if (remainingMs <= 0) {
    return "Минуло 48 год";
  }

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0) {
    return `Залиш. ${minutes} хв`;
  }
  if (minutes === 0) {
    return `Залиш. ${hours} год`;
  }
  return `Залиш. ${hours} год ${minutes} хв`;
}
