const KYIV_TIMEZONE = "Europe/Kyiv";

const kyivDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: KYIV_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const ukMediumDateFormatter = new Intl.DateTimeFormat("uk-UA", {
  dateStyle: "medium",
  timeZone: KYIV_TIMEZONE,
});

function toKyivDateKey(date: Date): string {
  return kyivDateKeyFormatter.format(date);
}

function keyToNoonUtc(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

function isContiguousRange(sortedKeys: string[]): boolean {
  if (sortedKeys.length < 2) return true;
  for (let i = 1; i < sortedKeys.length; i += 1) {
    const [py, pm, pd] = sortedKeys[i - 1].split("-").map(Number);
    const [ny, nm, nd] = sortedKeys[i].split("-").map(Number);
    const diffMs = Date.UTC(ny, nm - 1, nd) - Date.UTC(py, pm - 1, pd);
    if (diffMs !== 86_400_000) {
      return false;
    }
  }
  return true;
}

/**
 * Formats 1 or more cancelled delivery dates into a compact Ukrainian label.
 * Contiguous same-month ranges collapse to `14–20 груд. 2026 р. (7 дн.)`.
 */
export function formatCancelledDatesLabel(dates: Date[]): {
  label: string;
  isMultiple: boolean;
  count: number;
} {
  const validDates = dates.filter((d) => d instanceof Date && !Number.isNaN(d.getTime()));
  const uniqueKeys = [...new Set(validDates.map(toKyivDateKey))].sort();

  if (uniqueKeys.length === 0) {
    return { label: "—", isMultiple: false, count: 0 };
  }

  if (uniqueKeys.length === 1) {
    return {
      label: ukMediumDateFormatter.format(keyToNoonUtc(uniqueKeys[0])),
      isMultiple: false,
      count: 1,
    };
  }

  const count = uniqueKeys.length;
  if (isContiguousRange(uniqueKeys)) {
    const firstKey = uniqueKeys[0];
    const lastKey = uniqueKeys[uniqueKeys.length - 1];
    const [fy, fm, fd] = firstKey.split("-").map(Number);
    const [ly, lm] = lastKey.split("-").map(Number);

    const lastFormatted = ukMediumDateFormatter.format(keyToNoonUtc(lastKey));
    if (fy === ly && fm === lm) {
      return {
        label: `${fd}–${lastFormatted} (${count} дн.)`,
        isMultiple: true,
        count,
      };
    }

    const firstFormatted = ukMediumDateFormatter.format(keyToNoonUtc(firstKey));
    return {
      label: `${firstFormatted} – ${lastFormatted} (${count} дн.)`,
      isMultiple: true,
      count,
    };
  }

  const list = uniqueKeys.map((key) => `${key.slice(8, 10)}.${key.slice(5, 7)}`);
  return {
    label: `${list.join(", ")} (${count} дн.)`,
    isMultiple: true,
    count,
  };
}

/**
 * Ukrainian plural form for "день / дні / днів".
 */
export function formatUkrainianDaysWord(count: number): string {
  const abs = Math.abs(count);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) {
    return `${count} днів`;
  }
  if (mod10 === 1) {
    return `${count} день`;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return `${count} дні`;
  }
  return `${count} днів`;
}

/**
 * Formats the refunded-subscription-days status line for admin or client Telegram notices.
 */
export function formatRefundedDaysNotice(
  count: number,
  audience: "admin" | "client",
  cancelledByAdmin: boolean,
): string {
  const daysPhrase = formatUkrainianDaysWord(count);
  if (audience === "admin") {
    return `✓ <b>${daysPhrase} автоматично повернуто</b> на баланс абонемента клієнта.`;
  }
  if (cancelledByAdmin) {
    return `✓ <b>${daysPhrase} автоматично повернуто</b> на ваш баланс абонемента.`;
  }
  return `✓ <b>${daysPhrase} повернено</b> на ваш баланс абонемента.`;
}
