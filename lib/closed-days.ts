import {
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMondayYmd,
} from "./order-logic.ts";

export const CLOSED_DATES_SETTING_KEY = "closedDeliveryDates";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDateString(value: string): boolean {
  if (!YMD_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function normalizeClosedDeliveryDates(
  dates: Iterable<string> | null | undefined,
): string[] {
  if (!dates) return [];
  const seen = new Set<string>();
  for (const raw of dates) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!isValidIsoDateString(trimmed)) continue;
    seen.add(trimmed);
  }
  return [...seen].sort();
}

export function parseClosedDeliveryDates(raw?: string | null): string[] {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return normalizeClosedDeliveryDates(parsed);
  } catch {
    return [];
  }
}

export function serializeClosedDeliveryDates(dates: readonly string[]): string {
  return JSON.stringify(normalizeClosedDeliveryDates(dates));
}

export function toggleClosedDeliveryDate(
  current: readonly string[],
  ymd: string,
  closed: boolean,
): string[] {
  const clean = ymd.trim();
  if (!isValidIsoDateString(clean)) {
    return normalizeClosedDeliveryDates(current);
  }
  const set = new Set(normalizeClosedDeliveryDates(current));
  if (closed) {
    set.add(clean);
  } else {
    set.delete(clean);
  }
  return [...set].sort();
}

export function isDateClosed(
  ymd: string | null | undefined,
  closedDates?: readonly string[] | null,
): boolean {
  if (!ymd || !closedDates || closedDates.length === 0) return false;
  const clean = ymd.trim();
  return closedDates.includes(clean);
}

export function isMenuDayClosed(
  dayOfWeek: number,
  orderingMode?: string,
  closedDates?: readonly string[] | null,
  reference: Date = new Date(),
): boolean {
  if (!closedDates || closedDates.length === 0) return false;
  const weekMondayYmd = getMenuWeekMondayYmd(reference, orderingMode);
  const ymd = getDeliveryYmdForDayOfWeek(dayOfWeek, weekMondayYmd);
  return isDateClosed(ymd, closedDates);
}

/**
 * Checks whether a menu row's `dishes` JSON contains at least one non-empty dish
 * across breakfast/lunch/dinner/snack/extra. Prevents empty days (e.g. an unfilled
 * holiday Saturday) from trapping customers on Step 3 with 0/4 dishes selectable.
 */
export function hasAnyDishesInMenu(rawDishes: unknown): boolean {
  if (!rawDishes) return false;
  let parsed: unknown = rawDishes;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return false;
    }
  }
  if (!parsed || typeof parsed !== "object") return false;
  const record = parsed as Record<string, unknown>;
  const categories = ["breakfast", "lunch", "dinner", "snack", "extra", "dish"];

  for (const cat of categories) {
    const list = record[cat];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (typeof entry === "string" && entry.trim().length > 0) {
        return true;
      }
      if (entry && typeof entry === "object") {
        const obj = entry as { full?: unknown; short?: unknown; name?: unknown };
        const text =
          (typeof obj.full === "string" ? obj.full : "") ||
          (typeof obj.short === "string" ? obj.short : "") ||
          (typeof obj.name === "string" ? obj.name : "");
        if (text.trim().length > 0) {
          return true;
        }
      }
    }
  }
  return false;
}
