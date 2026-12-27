export type KyivWeekWindow = {
  mondayYmd: string;
  sundayYmd: string;
  startUtc: Date;
  endUtc: Date;
};

/**
 * Ukrainian pluralization for day counts: "1 день", "2 дні", "5 днів", "21 день".
 */
export function formatUkrainianDaysPhrase(count: number): string {
  const n = Math.max(0, Math.floor(count));
  const abs = Math.abs(n);
  const mod100 = abs % 100;
  const mod10 = abs % 10;

  let word = "днів";
  if (mod100 < 11 || mod100 > 14) {
    if (mod10 === 1) word = "день";
    else if (mod10 >= 2 && mod10 <= 4) word = "дні";
  }

  return `${n} ${word}`;
}

export function extractOrderDaysCountFromItems(items: unknown): number {
  if (!items || typeof items !== "object") return 0;
  const obj = items as { days?: unknown; totalDays?: unknown };
  if (Array.isArray(obj.days) && obj.days.length > 0) {
    return obj.days.length;
  }
  if (typeof obj.totalDays === "number" && Number.isFinite(obj.totalDays) && obj.totalDays > 0) {
    return Math.floor(obj.totalDays);
  }
  return 0;
}

/**
 * Formats package label with order day count and optional weekly total when the
 * client placed multiple orders (e.g. an add-on order) in the same Mon-Sun week.
 *
 * Telegram examples:
 *   - Single order: "2 страви (6 днів)"
 *   - Add-on order: "Slim (3 дні • всього на тижні: 6 днів)"
 *   - Sport +kcal:  "Sport (2600 ккал, +200 ккал/день) · 5 днів"
 *
 * Sheet examples (column G in monthly tabs, column F in CRM Orders):
 *   - Single order: "2 страви (6 дн.)"
 *   - Add-on order: "Slim (3 дн., тижд.: 6)"
 *   - Sport +kcal:  "Sport (2600 ккал) · 3 дн., тижд.: 6"
 */
export function formatOrderPackageWithDays(params: {
  packageType: string;
  extraKcal?: number | null;
  orderDays: number;
  weekTotalDays?: number | null;
  style: "telegram" | "sheet";
}): string {
  const extraKcal =
    typeof params.extraKcal === "number" && params.extraKcal > 0
      ? params.extraKcal
      : 0;
  const orderDays = Math.max(0, Math.floor(params.orderDays || 0));
  const rawWeekTotal =
    typeof params.weekTotalDays === "number" && params.weekTotalDays > 0
      ? Math.floor(params.weekTotalDays)
      : orderDays;
  const weekTotalDays = Math.max(orderDays, rawWeekTotal);
  const hasAdditionalWeekDays = orderDays > 0 && weekTotalDays > orderDays;

  if (params.style === "telegram") {
    const base =
      extraKcal > 0
        ? `${params.packageType} (${2400 + extraKcal} ккал, +${extraKcal} ккал/день)`
        : params.packageType;

    if (orderDays <= 0) return base;

    const daysSummary = hasAdditionalWeekDays
      ? `${formatUkrainianDaysPhrase(orderDays)} • всього на тижні: ${formatUkrainianDaysPhrase(weekTotalDays)}`
      : formatUkrainianDaysPhrase(orderDays);

    return extraKcal > 0 ? `${base} · ${daysSummary}` : `${base} (${daysSummary})`;
  }

  // Sheet style (compact for column G / column F)
  const base =
    extraKcal > 0
      ? `${params.packageType} (${2400 + extraKcal} ккал)`
      : params.packageType;

  if (orderDays <= 0) return base;

  const compactDays = hasAdditionalWeekDays
    ? `${orderDays} дн., тижд.: ${weekTotalDays}`
    : `${orderDays} дн.`;

  return extraKcal > 0 ? `${base} · ${compactDays}` : `${base} (${compactDays})`;
}

export function getKyivYmdString(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value || "1970";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";
  return `${year}-${month}-${day}`;
}

/**
 * Computes the Mon–Sun Kyiv week window containing `referenceDate`, with wide UTC
 * padding (Monday 00:00 UTC-3 .. Sunday 23:59 UTC+3) so DB range queries capture
 * every OrderDay stored at midnight/noon UTC or Kyiv time, followed by exact Kyiv YMD filtering.
 */
export function getKyivIsoWeekWindow(referenceDate: Date): KyivWeekWindow {
  const ymdStr = getKyivYmdString(referenceDate);
  const [y, m, d] = ymdStr.split("-").map(Number);
  const anchor = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = anchor.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;

  const mon = new Date(anchor.getTime() + offsetToMonday * 86_400_000);
  const sun = new Date(mon.getTime() + 6 * 86_400_000);

  const pad = (n: number) => String(n).padStart(2, "0");
  const mondayYmd = `${mon.getUTCFullYear()}-${pad(mon.getUTCMonth() + 1)}-${pad(mon.getUTCDate())}`;
  const sundayYmd = `${sun.getUTCFullYear()}-${pad(sun.getUTCMonth() + 1)}-${pad(sun.getUTCDate())}`;

  // Padded UTC bounds for Prisma query (exact filtering is done on Kyiv YMD string)
  const startUtc = new Date(
    Date.UTC(mon.getUTCFullYear(), mon.getUTCMonth(), mon.getUTCDate(), 0, 0, 0) -
      6 * 3_600_000,
  );
  const endUtc = new Date(
    Date.UTC(sun.getUTCFullYear(), sun.getUTCMonth(), sun.getUTCDate(), 23, 59, 59, 999) +
      6 * 3_600_000,
  );

  return { mondayYmd, sundayYmd, startUtc, endUtc };
}

export function isYmdInWeekWindow(ymd: string, window: KyivWeekWindow): boolean {
  return ymd >= window.mondayYmd && ymd <= window.sundayYmd;
}
