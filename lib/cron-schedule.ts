export type InternalCronJob = {
  name: string;
  schedule: string;
};

export const INTERNAL_CRON_JOBS: readonly InternalCronJob[] = [
  { name: "archive-orders", schedule: "0 2 * * *" },
  { name: "check-next-month-sheet", schedule: "0 9 20 * *" },
  { name: "process-outbox", schedule: "*/5 * * * *" },
  { name: "reconcile-sheets", schedule: "*/30 * * * *" },
] as const;

function parseBoundedInt(raw: string, min: number, max: number, isDow: boolean): number | null {
  if (!/^\d+$/.test(raw)) return null;
  let num = Number(raw);
  if (!Number.isInteger(num)) return null;
  if (isDow && num === 7) num = 0;
  if (num < min || num > max) return null;
  return num;
}

/**
 * Matches a single standard 5-field cron field against a value.
 * Supports wildcards, step intervals (every N), integers, comma lists (a,b), ranges (a-b), and stepped ranges (a-b/step).
 */
export function matchesCronField(
  field: string,
  value: number,
  min: number,
  max: number,
  isDow = false,
): boolean {
  const trimmed = field.trim();
  if (!trimmed) return false;

  const normalizedValue = isDow && value === 7 ? 0 : value;
  const parts = trimmed.split(",");

  for (const partRaw of parts) {
    const part = partRaw.trim();
    if (!part) return false;

    const slashParts = part.split("/");
    if (slashParts.length > 2) return false;

    const rangeExpr = slashParts[0];
    const stepRaw = slashParts[1];
    let step = 1;

    if (stepRaw !== undefined) {
      if (!/^\d+$/.test(stepRaw)) return false;
      step = Number(stepRaw);
      if (!Number.isInteger(step) || step <= 0) return false;
    }

    if (rangeExpr === "*") {
      if ((normalizedValue - min) % step === 0) return true;
      continue;
    }

    const dashParts = rangeExpr.split("-");
    if (dashParts.length === 1) {
      const exact = parseBoundedInt(dashParts[0], min, max, isDow);
      if (exact === null) return false;
      if (stepRaw !== undefined) {
        if (normalizedValue >= exact && normalizedValue <= max && (normalizedValue - exact) % step === 0) {
          return true;
        }
      } else if (normalizedValue === exact) {
        return true;
      }
      continue;
    }

    if (dashParts.length === 2) {
      const start = parseBoundedInt(dashParts[0], min, max, isDow);
      const end = parseBoundedInt(dashParts[1], min, max, isDow);
      if (start === null || end === null || start > end) return false;
      if (
        normalizedValue >= start &&
        normalizedValue <= end &&
        (normalizedValue - start) % step === 0
      ) {
        return true;
      }
      continue;
    }

    return false;
  }

  return false;
}

/**
 * Evaluates a standard 5-field UTC cron expression (`minute hour dayOfMonth month dayOfWeek`).
 */
export function matchesUtcCron(expression: string, date: Date): boolean {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) return false;

  const [minuteExpr, hourExpr, domExpr, monthExpr, dowExpr] = fields;

  return (
    matchesCronField(minuteExpr, date.getUTCMinutes(), 0, 59) &&
    matchesCronField(hourExpr, date.getUTCHours(), 0, 23) &&
    matchesCronField(domExpr, date.getUTCDate(), 1, 31) &&
    matchesCronField(monthExpr, date.getUTCMonth() + 1, 1, 12) &&
    matchesCronField(dowExpr, date.getUTCDay(), 0, 6, true)
  );
}

/**
 * Returns a stable UTC minute key (`YYYY-MM-DDTHH:MM`) for once-per-minute deduplication.
 */
export function getUtcMinuteKey(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hour = String(date.getUTCHours()).padStart(2, "0");
  const minute = String(date.getUTCMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}:${minute}`;
}
