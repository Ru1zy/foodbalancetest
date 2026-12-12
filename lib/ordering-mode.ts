/**
 * Computes when an admin-enabled `FORCE_OPEN` ordering override should
 * automatically revert to `AUTO`: the next Saturday at 23:59 Kyiv time.
 */

const KYIV_TIMEZONE = "Europe/Kyiv";

type KyivParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sun ... 6 = Sat
};

function getKyivParts(date: Date): KyivParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: KYIV_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "long",
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }

  const weekdayMap: Record<string, number> = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
  };

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second),
    weekday: weekdayMap[map.weekday],
  };
}

/**
 * Converts a Kyiv wall-clock date/time to its exact UTC Date (handles UTC+2 / UTC+3 DST).
 */
function kyivWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): Date {
  let guess = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  for (let i = 0; i < 3; i += 1) {
    const actual = getKyivParts(new Date(guess));
    const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
      0,
    );
    const diff = desiredAsUtc - actualAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

/**
 * Returns the UTC timestamp of the next Saturday 23:59:00 (`Europe/Kyiv`)
 * strictly after `activatedAt`.
 */
export function getNextSaturdayResetUtc(activatedAt: Date): Date {
  const parts = getKyivParts(activatedAt);
  let daysUntilSaturday = (6 - parts.weekday + 7) % 7;

  // If already Saturday at or past 23:59 Kyiv, roll forward to next week's Saturday
  if (daysUntilSaturday === 0 && (parts.hour > 23 || (parts.hour === 23 && parts.minute >= 59))) {
    daysUntilSaturday = 7;
  }

  // Anchor to noon UTC to safely add calendar days without DST glitches
  const targetDayAnchor = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + daysUntilSaturday, 12, 0, 0));
  return kyivWallClockToUtc(
    targetDayAnchor.getUTCFullYear(),
    targetDayAnchor.getUTCMonth() + 1,
    targetDayAnchor.getUTCDate(),
    23,
    59,
    0,
  );
}

/**
 * Returns `true` when `FORCE_OPEN` (last saved at `activatedAt`) has reached or passed
 * its upcoming Saturday 23:59 Kyiv reset threshold.
 */
export function shouldAutoResetForceOpen(
  activatedAt: Date,
  now: Date = new Date(),
): boolean {
  return now.getTime() >= getNextSaturdayResetUtc(activatedAt).getTime();
}
