import { sheets_v4 } from "googleapis";
import prisma from "./prisma";
import { isIndivPackage } from "./order-selection";
import { normalizePhoneForLegacy } from "./googleSheets";
import { createGoogleSheetsClient } from "./google-sheets-auth";
import {
  accumulateDishesFromCell,
  formatMonthlyOrderDayDishes,
  formatMonthlyPaymentCell,
  formatMonthlyPriceCell,
  isUnpaidPlataOrder,
  sortDishSummaryRows,
  type MonthlyPaymentOutcome,
} from "./monthly-sheets-format";
import {
  parseDeliveryScheduleRowsFromSheet,
  type ParsedDeliveryTimeMatch,
  type SheetMainOrderRef,
} from "./monthly-sheets-delivery-import";
import type { Menu, Order, User } from "@prisma/client";
import type { OrderCartData, OrderCartDay } from "@/app/actions/order-impl";
import { escapeSheetCell } from "./security-utils";
import {
  getYmdFromCustomDayId,
  parseCustomSelectableDateDayId,
} from "./custom-tariffs";
import {
  getWeeklyOrderDayStats,
  getWeeklyOrderDayStatsBatch,
} from "./order-day-counts";
import {
  extractOrderDaysCountFromItems,
  formatOrderPackageWithDays,
} from "./order-day-counts-format";

/**
 * Real-time, month-keyed Google Sheets export.
 *
 * Each calendar month has its OWN spreadsheet, identified by a `MM.YYYY` key
 * stored in the `SheetConfig` table (e.g. `03.2026 -> 1A2B3C...`). Inside that
 * spreadsheet every delivery DAY gets its own tab named `DD.MM` (e.g. `14.02`),
 * cloned on demand from a `_Template` tab. One row per order/day is appended
 * starting at row 5, columns B–K.
 *
 * This module is the autonomous replacement for the manual batch process and
import type { Menu, Order, User } from "@prisma/client";
import type { OrderCartData, OrderCartDay } from "@/app/actions/order-impl";
import { escapeSheetCell } from "./security-utils";
import {
  getYmdFromCustomDayId,
  parseCustomSelectableDateDayId,
} from "./custom-tariffs";
import {
  getWeeklyOrderDayStats,
  getWeeklyOrderDayStatsBatch,
} from "./order-day-counts";
import {
  extractOrderDaysCountFromItems,
  formatOrderPackageWithDays,
} from "./order-day-counts-format";

/**
 * Real-time, month-keyed Google Sheets export.
 *
 * Each calendar month has its OWN spreadsheet, identified by a `MM.YYYY` key
 * stored in the `SheetConfig` table (e.g. `03.2026 -> 1A2B3C...`). Inside that
 * spreadsheet every delivery DAY gets its own tab named `DD.MM` (e.g. `14.02`),
 * cloned on demand from a `_Template` tab. One row per order/day is appended
 * starting at row 5, columns B–K.
 *
 * This module is the autonomous replacement for the manual batch process and
 * runs as a post-commit side-effect AFTER an order has been persisted — a
 * missing month config (admin forgot to add next month) never
 * fails the customer checkout; it is surfaced via the Telegram warning prefix
 * and the proactive cron alert instead.
 */

const TEMPLATE_TAB = "_Template";
const DATA_START_ROW = 5;
const FIRST_COL = "B";
const SUMMARY_START_COL_IDX = 15; // Column P
const SUMMARY_END_COL_IDX = 17; // Column Q + 1
const SUMMARY_MAX_ROWS = 250;

const UA_MONTHS_GENITIVE = [
  "січня",
  "лютого",
  "березня",
  "квітня",
  "травня",
  "червня",
  "липня",
  "серпня",
  "вересня",
  "жовтня",
  "листопада",
  "грудня",
];

const UA_WEEKDAYS = [
  "Неділя",
  "Понеділок",
  "Вівторок",
  "Середа",
  "Четвер",
  "Пʼятниця",
  "Субота",
];

type Ymd = { year: number; month: number; day: number };

/** One delivery day resolved from an order's cart. */
type OrderDay = {
  ymd: Ymd;
  /** `MM.YYYY` lookup key for the month spreadsheet. */
  monthKey: string;
  /** `DD.MM` tab name inside the month spreadsheet. */
  tabName: string;
  /** Human, Ukrainian-localized date string written into B2. */
  localizedDate: string;
  /** Formatted dishes string for this day, e.g. "Омлет (x1) + Тост (x1)". */
  dishes: string;
  /** Whether this day was assembled individually / custom. */
  isCustom: boolean;
};

// ---------------------------------------------------------------------------
// Pure date helpers (calendar arithmetic — no timezone roll risk)
// ---------------------------------------------------------------------------

/** Europe/Kyiv calendar Y/M/D for an instant (DST-aware). */
function kyivYmd(date: Date): Ymd {
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const [year, month, day] = key.split("-").map((part: string) => Number(part));
  return { year, month, day };
}

/** Add `n` calendar days to a Y/M/D (noon-UTC anchor avoids DST day-rolls). */
function addDays(base: Ymd, n: number): Ymd {
  const dt = new Date(Date.UTC(base.year, base.month - 1, base.day, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + n);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function monthKeyFromYmd({ month, year }: Ymd): string {
  return `${String(month).padStart(2, "0")}.${year}`;
}

function tabNameFromYmd({ day, month }: Ymd): string {
  return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}`;
}

function localizedDateFromYmd({ day, month, year }: Ymd): string {
  const weekdayIndex = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
  return `${day} ${UA_MONTHS_GENITIVE[month - 1]} ${year} р. (${UA_WEEKDAYS[weekdayIndex]})`;
}

// ---------------------------------------------------------------------------
// Cart / dish resolution
// ---------------------------------------------------------------------------

/** Build compact "тортик+суп(1.5)+суп(1.5)+кіш" dishes string with 1.5x Active/Sport suffixes. */
function formatDayDishes(
  day: OrderCartDay,
  menuDishes: unknown,
  packageType: string,
): string {
  if (!menuDishes) return "";
  return formatMonthlyOrderDayDishes(day, menuDishes, packageType);
}

/**
 * Resolve every delivery day of an order into the data needed to write its row.
 * `deliveryDate` is the earliest selected weekday. Use each menu row's real
 * weekday offset so non-consecutive picks (for example Monday + Thursday) do
 * not accidentally land in Monday + Tuesday tabs.
 */
async function resolveOrderDays(order: Order): Promise<OrderDay[]> {
  const cartData = order.items as unknown as OrderCartData;
  if (!cartData || !Array.isArray(cartData.days) || cartData.days.length === 0) {
    return [];
  }

  const dayIds = [
    ...new Set(
      cartData.days.flatMap((d: OrderCartDay) => {
        if (typeof d.dayId !== "string" || d.dayId.length === 0) return [];
        const parsedSel = parseCustomSelectableDateDayId(d.dayId);
        return parsedSel ? [d.dayId, parsedSel.templateMenuId] : [d.dayId];
      }),
    ),
  ];

  const [menus, persistedOrderDays] = await Promise.all([
    prisma.menu.findMany({ where: { id: { in: dayIds } } }),
    prisma.orderDay.findMany({
      where: { orderId: order.id },
      select: { menuId: true, deliveryDate: true, weekday: true, menuSnapshot: true },
    }),
  ]);
  const menuById = new Map(menus.map((m: Menu) => [m.id, m]));
  const orderDayByMenuId = new Map(
    persistedOrderDays
      .filter((od): od is typeof od & { menuId: string } => typeof od.menuId === "string" && od.menuId.length > 0)
      .map((od) => [od.menuId, od]),
  );

  // `findDeliveryOrdersForRange` mutates `order.deliveryDate` to that single day's date
  // while preserving Day-1's anchor in `originalDeliveryDate`. Always anchor multi-day
  // offsets on `originalDeliveryDate` when present so Wednesday rows never shift to Friday.
  const anchorDate =
    (order as Order & { originalDeliveryDate?: Date | null }).originalDeliveryDate ??
    order.deliveryDate;
  const baseYmd = kyivYmd(new Date(anchorDate));
  const selectedDaysOfWeek = cartData.days
    .map((day: OrderCartDay) => menuById.get(day.dayId)?.dayOfWeek)
    .filter((dayOfWeek: number | undefined): dayOfWeek is number =>
      typeof dayOfWeek === "number",
    );
  const minDayOfWeek =
    selectedDaysOfWeek.length > 0 ? Math.min(...selectedDaysOfWeek) : null;

  return cartData.days.map((day: OrderCartDay, index: number) => {
    const parsedSel = parseCustomSelectableDateDayId(day.dayId);
    const menu =
      menuById.get(day.dayId) ??
      (parsedSel ? menuById.get(parsedSel.templateMenuId) : undefined);
    const persisted = orderDayByMenuId.get(day.dayId);

    let ymd: Ymd;
    if (persisted?.deliveryDate) {
      ymd = kyivYmd(new Date(persisted.deliveryDate));
    } else {
      const customYmd = getYmdFromCustomDayId(day.dayId);
      if (customYmd) {
        const [y, m, d] = customYmd.split("-").map(Number);
        ymd = { year: y, month: m, day: d };
      } else {
        const dateOffset =
          menu && minDayOfWeek !== null ? menu.dayOfWeek - minDayOfWeek : index;
        ymd = addDays(baseYmd, dateOffset);
      }
    }

    const dishesSource = menu?.dishes ?? persisted?.menuSnapshot ?? null;
    const isCustom =
      isIndivPackage(order.packageType) || (Array.isArray(day.items) && day.items.length > 0);
    return {
      ymd,
      monthKey: monthKeyFromYmd(ymd),
      tabName: tabNameFromYmd(ymd),
      localizedDate: localizedDateFromYmd(ymd),
      dishes: formatDayDishes(day, dishesSource, order.packageType),
      isCustom,
    };
  });
}

/**
 * Price cell (column K):
 *   - "Абонемент"     when the order drew from a subscription balance
 *   - "Індивідуально" when the package / day is a custom (individual) selection
 *   - otherwise the actual numeric total price
 */
function priceCell(order: Order, isCustom: boolean): string {
  return formatMonthlyPriceCell(order, isCustom, isIndivPackage);
}

function singleLineCell(value: string | null | undefined): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/** Build columns B–N for one order/day. Column B derives its number from the appended row. */
function buildRow(
  order: Order,
  user: User,
  orderDay: OrderDay,
  deliveryTime?: string | null,
  dayStats?: { orderDays: number; weekTotalDays?: number },
): string[] {
  const normalizedPhone = normalizePhoneForLegacy(user.phone || "");
  const extraKcal = (order.items as { extraKcal?: number } | null)?.extraKcal;
  const orderDays =
    dayStats && dayStats.orderDays > 0
      ? dayStats.orderDays
      : extractOrderDaysCountFromItems(order.items);
  const packageLabel = formatOrderPackageWithDays({
    packageType: order.packageType,
    extraKcal,
    orderDays,
    weekTotalDays: dayStats?.weekTotalDays,
    style: "sheet",
  });

  return [
    "=ROW()-4", // B: Race-safe sequential number for data rows starting at row 5
    escapeSheetCell(singleLineCell(user.name)), // C: User Name
    `'${normalizedPhone}`, // D: Phone (apostrophe keeps the leading zero)
    escapeSheetCell(singleLineCell(order.deliveryAddress || user.address)), // E: Address
    escapeSheetCell(singleLineCell(user.chatId)), // F: Telegram Chat ID
    singleLineCell(packageLabel), // G: Package Name
    orderDay.dishes, // H: Dishes
    order.cutlery > 0 ? `${order.cutlery} шт` : "", // I: Cutlery count
    escapeSheetCell((order.notes || user.notes || "").trim()), // J: Comments / Notes
    priceCell(order, orderDay.isCustom), // K: Price
    order.id, // L: OrderId (Idempotency Key)
    formatMonthlyPaymentCell(order), // M: Payment method & status
    escapeSheetCell(singleLineCell(deliveryTime ?? order.deliveryTime)), // N: Delivery time window
  ];
}

// ---------------------------------------------------------------------------
// Config lookup
// ---------------------------------------------------------------------------

/** Spreadsheet ID for a `MM.YYYY` month, or null when not configured. */
export async function getSheetIdForMonth(monthKey: string): Promise<string | null> {
  try {
    const cfg = await prisma.sheetConfig.findUnique({ where: { monthKey } });
    return cfg?.spreadsheetId?.trim() || null;
  } catch (error) {
    console.error(`getSheetIdForMonth(${monthKey}) failed:`, error);
    return null;
  }
}

/**
 * True when ANY delivery day of the order falls in a month that has no
 * configured spreadsheet. Drives the reactive Telegram warning prefix.
 */
export async function orderHasMissingSheetConfig(order: Order): Promise<boolean> {
  try {
    const days = await resolveOrderDays(order);
    const monthKeys = Array.from(new Set(days.map((d) => d.monthKey)));
    if (monthKeys.length === 0) return false;
    for (const monthKey of monthKeys) {
      const id = await getSheetIdForMonth(monthKey);
      if (!id) return true;
    }
    return false;
  } catch (error) {
    console.error("orderHasMissingSheetConfig failed:", error);
    // Never block / mislabel checkout because of a lookup error.
    return false;
  }
}

// ---------------------------------------------------------------------------
// Google Sheets writes
// ---------------------------------------------------------------------------

function getSheetsClient(): sheets_v4.Sheets | null {
  return createGoogleSheetsClient();
}

/**
 * Ensure a `DD.MM` tab exists in the spreadsheet. If missing, duplicate the
 * `_Template` tab, rename it and stamp the localized date into B2. Returns the
 * resolved sheetId, or null if the template is missing.
 */
async function ensureDayTab(
  sheets: sheets_v4.Sheets,
  spreadsheetId: string,
  tabName: string,
  localizedDate: string,
): Promise<number | null> {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title)",
  });

  const allSheets: sheets_v4.Schema$Sheet[] = meta.data.sheets || [];
  const existing = allSheets.find(
    (s: sheets_v4.Schema$Sheet) => s.properties?.title === tabName,
  );
  if (existing && existing.properties?.sheetId != null) {
    return existing.properties.sheetId;
  }

  const template = allSheets.find(
    (s: sheets_v4.Schema$Sheet) => s.properties?.title === TEMPLATE_TAB,
  );
  if (!template || template.properties?.sheetId == null) {
    console.error(
      `monthlySheets: "${TEMPLATE_TAB}" tab not found in spreadsheet ${spreadsheetId}; cannot create "${tabName}".`,
    );
    return null;
  }

  let batchResponse: sheets_v4.Schema$BatchUpdateSpreadsheetResponse;
  try {
    batchResponse = (
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              duplicateSheet: {
                sourceSheetId: template.properties.sheetId,
                newSheetName: tabName,
              },
            },
          ],
        },
      })
    ).data;
  } catch (error) {
    // Two checkouts can discover a missing day tab at the same time. If the
    // other request created it first, recover that tab instead of dropping this
    // order's export because Google rejected the duplicate title.
    const refreshed = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: "sheets.properties(sheetId,title)",
    });
    const createdByPeer = refreshed.data.sheets?.find(
      (sheet) => sheet.properties?.title === tabName,
    )?.properties?.sheetId;
    if (createdByPeer != null) return createdByPeer;
    throw error;
  }

  const newSheetId =
    batchResponse.replies?.[0]?.duplicateSheet?.properties?.sheetId ?? null;

  // Stamp the localized date into B2 of the freshly created tab.
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${tabName}!B2`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[localizedDate]] },
  });

  // Automatically keep all tabs sorted chronologically by date (01.MM ... 31.MM, _Template)
  try {
    await sortMonthlySheetTabs(spreadsheetId);
  } catch (sortErr) {
    console.warn("ensureDayTab: background sort failed", sortErr);
  }

  if (newSheetId != null) {
    await ensureProtectedMainZone(sheets, spreadsheetId, newSheetId).catch((err) =>
      console.warn("ensureProtectedMainZone failed in ensureDayTab:", err),
    );
  }

  return newSheetId;
}

const PROTECTED_ZONE_DESC =
  "FoodBalance DB sync zone (B:Q) — скасування/видалення робіть в /admin";

async function ensureProtectedMainZone(
  sheets: sheets_v4.Sheets,
  spreadsheetId: string,
  sheetId: number,
): Promise<void> {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets(properties.sheetId,protectedRanges(range,description))",
  });

  const targetSheet = meta.data.sheets?.find((s) => s.properties?.sheetId === sheetId);
  const alreadyProtected = targetSheet?.protectedRanges?.some(
    (pr) =>
      pr.description === PROTECTED_ZONE_DESC ||
      (pr.range?.startColumnIndex === 1 && (pr.range?.endColumnIndex ?? 0) >= 17),
  );
  if (alreadyProtected) return;

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          addProtectedRange: {
            protectedRange: {
              range: {
                sheetId,
                startRowIndex: 3,
                endRowIndex: 1000,
                startColumnIndex: 1, // B
                endColumnIndex: 17, // up to Q (leaves R..W courier zone completely free!)
              },
              description: PROTECTED_ZONE_DESC,
              warningOnly: true,
            },
          },
        },
      ],
    },
  });
}

function appendedRowNumber(updatedRange: string | null | undefined): number | null {
  const match = updatedRange?.match(/![A-Z]+(\d+):[A-Z]+\d+$/);
  if (!match) return null;
  const row = Number(match[1]);
  return Number.isInteger(row) && row >= DATA_START_ROW ? row : null;
}

function appendedRowSpan(
  updatedRange: string | null | undefined,
): { startRow: number; endRow: number } | null {
  const match = updatedRange?.match(/![A-Z]+(\d+):[A-Z]+(\d+)$/);
  if (!match) return null;
  const startRow = Number(match[1]);
  const endRow = Number(match[2]);
  if (
    !Number.isInteger(startRow) ||
    !Number.isInteger(endRow) ||
    startRow < DATA_START_ROW ||
    endRow < startRow
  ) {
    return null;
  }
  return { startRow, endRow };
}

/**
 * Recompute and format the daily kitchen dish totals ("📊 ПІДСУМОК ДНЯ") in P:Q
 * from all active (non-strikethrough) dish cells in `H5:H`.
 */
export async function syncDailyDishSummary(
  sheets: sheets_v4.Sheets,
  spreadsheetId: string,
  sheetId: number,
  tabName: string,
): Promise<void> {
  const gridResp = await sheets.spreadsheets.get({
    spreadsheetId,
    ranges: [`'${tabName}'!H${DATA_START_ROW}:H1000`],
    fields: "sheets.data.rowData.values(formattedValue,effectiveFormat.textFormat.strikethrough)",
  });

  const rowData = gridResp.data.sheets?.[0]?.data?.[0]?.rowData || [];
  const totals = new Map<string, number>();

  for (const row of rowData) {
    const cell = row.values?.[0];
    if (!cell?.formattedValue) continue;
    if (cell.effectiveFormat?.textFormat?.strikethrough) continue;
    accumulateDishesFromCell(cell.formattedValue, totals);
  }

  const summaryRows = sortDishSummaryRows(totals);

  await sheets.spreadsheets.values.clear({
    spreadsheetId,
    range: `'${tabName}'!P${DATA_START_ROW}:Q${SUMMARY_MAX_ROWS}`,
  });

  const valueUpdates: sheets_v4.Schema$ValueRange[] = [
    { range: `'${tabName}'!P2`, values: [["📊 ПІДСУМОК ДНЯ"]] },
    { range: `'${tabName}'!P4:Q4`, values: [["Страва", "К-сть"]] },
  ];

  const dataEndRow = DATA_START_ROW + summaryRows.length - 1;
  const totalRow = DATA_START_ROW + summaryRows.length;

  if (summaryRows.length > 0) {
    valueUpdates.push({
      range: `'${tabName}'!P${DATA_START_ROW}:Q${dataEndRow}`,
      values: summaryRows.map((entry) => [entry.dish, entry.count]),
    });
    valueUpdates.push({
      range: `'${tabName}'!P${totalRow}:Q${totalRow}`,
      values: [["РАЗОМ СТРАВ", `=SUM(Q${DATA_START_ROW}:Q${dataEndRow})`]],
    });
  }

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: "USER_ENTERED",
      data: valueUpdates,
    },
  });

  const thinBorder = {
    style: "SOLID",
    color: { red: 0.85, green: 0.88, blue: 0.92 },
  };
  const headerNavy = { red: 0.06, green: 0.09, blue: 0.16 };
  const requests: sheets_v4.Schema$Request[] = [
    {
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: "COLUMNS",
          startIndex: 14, // Column O spacer
          endIndex: 15,
        },
        properties: { pixelSize: 24 },
        fields: "pixelSize",
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: "COLUMNS",
          startIndex: SUMMARY_START_COL_IDX,
          endIndex: SUMMARY_START_COL_IDX + 1,
        },
        properties: { pixelSize: 240 },
        fields: "pixelSize",
      },
    },
    {
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: "COLUMNS",
          startIndex: SUMMARY_START_COL_IDX + 1,
          endIndex: SUMMARY_END_COL_IDX,
        },
        properties: { pixelSize: 85 },
        fields: "pixelSize",
      },
    },
    // Reset previous summary body formatting in P5:Q250
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: DATA_START_ROW - 1,
          endRowIndex: SUMMARY_MAX_ROWS,
          startColumnIndex: SUMMARY_START_COL_IDX,
          endColumnIndex: SUMMARY_END_COL_IDX,
        },
        cell: {
          userEnteredFormat: {},
        },
        fields: "userEnteredFormat",
      },
    },
    // Merge & style title P2:Q2
    {
      mergeCells: {
        range: {
          sheetId,
          startRowIndex: 1,
          endRowIndex: 2,
          startColumnIndex: SUMMARY_START_COL_IDX,
          endColumnIndex: SUMMARY_END_COL_IDX,
        },
        mergeType: "MERGE_ALL",
      },
    },
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 1,
          endRowIndex: 2,
          startColumnIndex: SUMMARY_START_COL_IDX,
          endColumnIndex: SUMMARY_END_COL_IDX,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.93, green: 0.99, blue: 0.96 },
            horizontalAlignment: "CENTER",
            verticalAlignment: "MIDDLE",
            textFormat: {
              bold: true,
              fontSize: 12,
              foregroundColor: { red: 0.02, green: 0.37, blue: 0.27 },
            },
          },
        },
        fields: "userEnteredFormat",
      },
    },
    // Style table header P4:Q4 matching main table header
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 3,
          endRowIndex: 4,
          startColumnIndex: SUMMARY_START_COL_IDX,
          endColumnIndex: SUMMARY_END_COL_IDX,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: headerNavy,
            horizontalAlignment: "CENTER",
            verticalAlignment: "MIDDLE",
            textFormat: {
              bold: true,
              foregroundColor: { red: 1, green: 1, blue: 1 },
            },
          },
        },
        fields: "userEnteredFormat",
      },
    },
  ];

  if (summaryRows.length > 0) {
    // Alternating row styling + borders for dishes
    for (let i = 0; i < summaryRows.length; i++) {
      const rowIdx = DATA_START_ROW - 1 + i;
      const bg =
        i % 2 === 1
          ? { red: 0.97, green: 0.98, blue: 0.99 }
          : { red: 1, green: 1, blue: 1 };
      requests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: rowIdx,
            endRowIndex: rowIdx + 1,
            startColumnIndex: SUMMARY_START_COL_IDX,
            endColumnIndex: SUMMARY_START_COL_IDX + 1,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: bg,
              horizontalAlignment: "LEFT",
              verticalAlignment: "MIDDLE",
              wrapStrategy: "WRAP",
              borders: {
                top: thinBorder,
                bottom: thinBorder,
                left: thinBorder,
                right: thinBorder,
              },
            },
          },
          fields: "userEnteredFormat",
        },
      });
      requests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: rowIdx,
            endRowIndex: rowIdx + 1,
            startColumnIndex: SUMMARY_START_COL_IDX + 1,
            endColumnIndex: SUMMARY_END_COL_IDX,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: bg,
              horizontalAlignment: "CENTER",
              verticalAlignment: "MIDDLE",
              textFormat: { bold: true },
              borders: {
                top: thinBorder,
                bottom: thinBorder,
                left: thinBorder,
                right: thinBorder,
              },
            },
          },
          fields: "userEnteredFormat",
        },
      });
    }

    // Total footer row P{totalRow}:Q{totalRow}
    const totalIdx = totalRow - 1;
    const totalBorder = {
      style: "SOLID",
      color: { red: 0.06, green: 0.72, blue: 0.51 },
    };
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: totalIdx,
          endRowIndex: totalIdx + 1,
          startColumnIndex: SUMMARY_START_COL_IDX,
          endColumnIndex: SUMMARY_END_COL_IDX,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.93, green: 0.99, blue: 0.96 },
            horizontalAlignment: "CENTER",
            verticalAlignment: "MIDDLE",
            textFormat: {
              bold: true,
              foregroundColor: { red: 0.02, green: 0.37, blue: 0.27 },
            },
            borders: {
              top: totalBorder,
              bottom: totalBorder,
              left: totalBorder,
              right: totalBorder,
            },
          },
        },
        fields: "userEnteredFormat",
      },
    });
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests },
  });
}

/**
 * Main side-effect: export every delivery day of an order into the correct
 * month spreadsheet / `DD.MM` tab. Months without a configured spreadsheet are
 * skipped silently (the Telegram warning + cron alert cover that case). Never
 * throws — failures are logged so they cannot roll back a persisted order.
 */
export async function syncOrderToMonthlySheets(
  order: Order,
  user: User,
  options?: { throwOnError?: boolean },
): Promise<void> {
  try {
    if (isUnpaidPlataOrder(order)) {
      console.log(`syncOrderToMonthlySheets: skipped unpaid Monobank order ${order.id}.`);
      return;
    }

    const sheets = getSheetsClient();
    if (!sheets) return;

    const days = await resolveOrderDays(order);
    if (days.length === 0) return;

    const [dbDays, dayStats] = await Promise.all([
      prisma.orderDay.findMany({
        where: { orderId: order.id },
        select: { deliveryDate: true, deliveryTime: true },
      }),
      getWeeklyOrderDayStats({
        userId: order.userId,
        orderId: order.id,
        referenceDate: new Date(order.deliveryDate),
        items: order.items,
        fallbackOrderDaysCount: days.length,
      }),
    ]);
    const timeByTab = new Map<string, string | null>();
    for (const d of dbDays) {
      timeByTab.set(tabNameFromYmd(kyivYmd(d.deliveryDate)), d.deliveryTime);
    }

    // Group days by month so each spreadsheet is touched once.
    const byMonth = new Map<string, OrderDay[]>();
    for (const day of days) {
      const list = byMonth.get(day.monthKey) || [];
      list.push(day);
      byMonth.set(day.monthKey, list);
    }

    for (const [monthKey, monthDays] of byMonth) {
      const spreadsheetId = await getSheetIdForMonth(monthKey);
      if (!spreadsheetId) {
        console.warn(
          `syncOrderToMonthlySheets: no spreadsheet configured for ${monthKey} (order ${order.id}) — skipped.`,
        );
        continue;
      }

      for (const day of monthDays) {
        try {
          const sheetId = await ensureDayTab(
            sheets,
            spreadsheetId,
            day.tabName,
            day.localizedDate,
          );
          if (sheetId == null) {
            if (options?.throwOnError) {
              throw new Error(`Could not ensure day tab ${monthKey}/${day.tabName}`);
            }
            continue;
          }

          // Check for idempotency
          const existingResp = await sheets.spreadsheets.values.get({
            spreadsheetId,
            range: `${day.tabName}!L:L`,
          });
          const existingIds = (existingResp.data.values || []).map((r) => r[0]);
          if (existingIds.includes(order.id)) {
            console.log(`syncOrderToMonthlySheets: order ${order.id} already exists in ${day.tabName}, skipping.`);
            continue;
          }

          const row = buildRow(
            order,
            user,
            day,
            timeByTab.get(day.tabName) ?? order.deliveryTime,
            dayStats,
          );

          // Anchor table lookup strictly on contiguous B4:K so empty cells or right-hand blocks
          // can never shift Google Sheets `append` onto column M+.
          const appendResponse = await sheets.spreadsheets.values.append({
            spreadsheetId,
            range: `${day.tabName}!${FIRST_COL}4:K`,
            valueInputOption: "USER_ENTERED",
            insertDataOption: "OVERWRITE",
            requestBody: { values: [row] },
          });
          const targetRow = appendedRowNumber(
            appendResponse.data.updates?.updatedRange,
          );

          if (targetRow != null) {
            await sheets.spreadsheets.batchUpdate({
              spreadsheetId,
              requestBody: {
                requests: [
                  {
                    autoResizeDimensions: {
                      dimensions: {
                        sheetId,
                        dimension: "ROWS",
                        startIndex: targetRow - 1,
                        endIndex: targetRow,
                      },
                    },
                  },
                ],
              },
            });
          }

          await syncDailyDishSummary(sheets, spreadsheetId, sheetId, day.tabName);

          console.log(
            `syncOrderToMonthlySheets: order ${order.id} → ${monthKey}/${day.tabName} row ${targetRow ?? "appended"}.`,
          );
        } catch (dayError) {
          console.error(
            `syncOrderToMonthlySheets: failed for ${monthKey}/${day.tabName} (order ${order.id}):`,
            dayError,
          );
          if (options?.throwOnError) {
            throw dayError;
          }
        }
      }
    }

    // Best-effort refresh of column G on earlier orders by this client in the same week
    // when an add-on order increased their weekly total (e.g. 3 days -> 6 days total).
    if (dayStats.siblingRowsToRefresh.length > 0) {
      const sheetIdCache = new Map<string, string | null>();
      for (const sibling of dayStats.siblingRowsToRefresh) {
        try {
          let sibSpreadsheetId = sheetIdCache.get(sibling.monthKey);
          if (sibSpreadsheetId === undefined) {
            sibSpreadsheetId = await getSheetIdForMonth(sibling.monthKey);
            sheetIdCache.set(sibling.monthKey, sibSpreadsheetId);
          }
          if (!sibSpreadsheetId) continue;

          const refreshedLabel = singleLineCell(
            formatOrderPackageWithDays({
              packageType: sibling.packageType,
              extraKcal: sibling.extraKcal,
              orderDays: sibling.orderDays,
              weekTotalDays: dayStats.weekTotalDays,
              style: "sheet",
            }),
          );
          await updateOrderColumnCellsInTab(
            sheets,
            sibSpreadsheetId,
            sibling.tabName,
            sibling.orderId,
            "G",
            refreshedLabel,
          );
        } catch (refreshErr) {
          console.warn(
            `syncOrderToMonthlySheets: best-effort week label refresh failed for ${sibling.orderId} (${sibling.monthKey}/${sibling.tabName}):`,
            refreshErr,
          );
        }
      }
    }
  } catch (error) {
    console.error("syncOrderToMonthlySheets failed:", error);
    if (options?.throwOnError) {
      throw error;
    }
  }
}

async function updateOrderColumnCellsInTab(
  sheets: sheets_v4.Sheets,
  spreadsheetId: string,
  tabName: string,
  orderId: string,
  columnLetter: string,
  value: string,
): Promise<boolean> {
  const resp = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${tabName}!L:L`,
  });
  const values = resp.data.values || [];
  const rowNumbers: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (values[i]?.[0] === orderId) {
      rowNumbers.push(i + 1);
    }
  }
  if (rowNumbers.length === 0) return false;

  await Promise.all(
    rowNumbers.map((rowNum) =>
      sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${tabName}!${columnLetter}${rowNum}`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [[value]] },
      }),
    ),
  );
  return true;
}

/**
 * Updates the delivery time cell (column N) for `orderId` on `deliveryDate`
 * inside the matching monthly spreadsheet.
 */
export async function updateOrderDeliveryTimeInMonthlySheets(
  orderId: string,
  deliveryDate: Date,
  deliveryTime: string | null,
): Promise<void> {
  try {
    const sheets = getSheetsClient();
    if (!sheets) return;

    const ymd = kyivYmd(new Date(deliveryDate));
    const monthKey = monthKeyFromYmd(ymd);
    const tabName = tabNameFromYmd(ymd);
    const spreadsheetId = await getSheetIdForMonth(monthKey);
    if (!spreadsheetId) return;

    await updateOrderColumnCellsInTab(
      sheets,
      spreadsheetId,
      tabName,
      orderId,
      "N",
      singleLineCell(deliveryTime),
    );
  } catch (error) {
    console.warn(`updateOrderDeliveryTimeInMonthlySheets failed for ${orderId}:`, error);
  }
}

/**
 * Updates the payment cell (column M) for all existing rows of `order`
 * across monthly spreadsheets when payment succeeds or fails later.
 */
export async function updateOrderPaymentInMonthlySheets(
  order: Order,
  outcome?: MonthlyPaymentOutcome,
): Promise<void> {
  try {
    const sheets = getSheetsClient();
    if (!sheets) return;

    const days = await resolveOrderDays(order);
    if (days.length === 0) return;

    const paymentValue = formatMonthlyPaymentCell(order, outcome);
    const byMonth = new Map<string, Set<string>>();
    for (const day of days) {
      let tabs = byMonth.get(day.monthKey);
      if (!tabs) {
        tabs = new Set<string>();
        byMonth.set(day.monthKey, tabs);
      }
      tabs.add(day.tabName);
    }

    for (const [monthKey, tabs] of byMonth) {
      const spreadsheetId = await getSheetIdForMonth(monthKey);
      if (!spreadsheetId) continue;

      for (const tabName of tabs) {
        try {
          const updated = await updateOrderColumnCellsInTab(
            sheets,
            spreadsheetId,
            tabName,
            order.id,
            "M",
            paymentValue,
          );
          if (updated) {
            console.log(
              `updateOrderPaymentInMonthlySheets: order ${order.id} → ${monthKey}/${tabName} (${paymentValue}).`,
            );
          }
        } catch (tabError) {
          console.warn(
            `updateOrderPaymentInMonthlySheets failed for ${monthKey}/${tabName} (order ${order.id}):`,
            tabError,
          );
        }
      }
    }
  } catch (error) {
    console.error("updateOrderPaymentInMonthlySheets failed:", error);
  }
}

export type MonthlyDeliveryScheduleReadResult = {
  ok: boolean;
  message?: string;
  monthKey: string;
  tabName: string;
  rowsWithTime: number;
  matches: ParsedDeliveryTimeMatch[];
  unmatchedRows: number[];
};

/**
 * Reads the courier delivery schedule block (`S5:Z`) on a `DD.MM` tab,
 * matches rows against that day's orders (`B5:L`) by row number, phone, or chatId,
 * and mirrors matched times back into column `N` (`Час доставки`).
 */
export async function syncDeliveryScheduleFromMonthlySheet(
  targetDate: Date,
): Promise<MonthlyDeliveryScheduleReadResult> {
  const ymd = kyivYmd(targetDate);
  const monthKey = monthKeyFromYmd(ymd);
  const tabName = tabNameFromYmd(ymd);

  const sheets = getSheetsClient();
  if (!sheets) {
    return {
      ok: false,
      message: "Google Sheets API не налаштовано на сервері.",
      monthKey,
      tabName,
      rowsWithTime: 0,
      matches: [],
      unmatchedRows: [],
    };
  }

  const spreadsheetId = await getSheetIdForMonth(monthKey);
  if (!spreadsheetId) {
    return {
      ok: false,
      message: `Не налаштовано таблицю для місяця ${monthKey} (/admin/settings/sheets).`,
      monthKey,
      tabName,
      rowsWithTime: 0,
      matches: [],
      unmatchedRows: [],
    };
  }

  const grid = await sheets.spreadsheets.get({
    spreadsheetId,
    ranges: [`'${tabName}'!B${DATA_START_ROW}:L1000`, `'${tabName}'!S${DATA_START_ROW}:Z1000`],
    fields:
      "sheets.data.rowData.values(formattedValue,effectiveFormat.textFormat.strikethrough)",
  });

  const sheetData = grid.data.sheets?.[0]?.data;
  if (!sheetData || sheetData.length < 2) {
    return {
      ok: false,
      message: `Вкладку ${tabName} не знайдено у таблиці ${monthKey}.`,
      monthKey,
      tabName,
      rowsWithTime: 0,
      matches: [],
      unmatchedRows: [],
    };
  }

  const leftRows = sheetData[0]?.rowData || [];
  const rightRows = sheetData[1]?.rowData || [];

  const mainOrders: SheetMainOrderRef[] = [];
  const rowIndexByOrderId = new Map<string, number>();

  for (let i = 0; i < leftRows.length; i++) {
    const vals = leftRows[i]?.values || [];
    const orderId = String(vals[10]?.formattedValue ?? "").trim(); // Col L (offset 10 from B)
    if (!orderId) continue;
    const sheetRowNumber = DATA_START_ROW + i;
    rowIndexByOrderId.set(orderId, sheetRowNumber);
    if (vals[0]?.effectiveFormat?.textFormat?.strikethrough) continue;

    mainOrders.push({
      rowNumber: String(vals[0]?.formattedValue ?? "").trim(),
      name: String(vals[1]?.formattedValue ?? "").trim(),
      phone: String(vals[2]?.formattedValue ?? "").trim(),
      chatId: String(vals[4]?.formattedValue ?? "").trim(), // Col F (offset 4 from B)
      orderId,
    });
  }

  const rightBlockRows: Array<{ sheetRowNumber: number; cells: string[] }> = [];
  for (let i = 0; i < rightRows.length; i++) {
    const vals = rightRows[i]?.values || [];
    const anyText = vals.some((v) => String(v?.formattedValue ?? "").trim().length > 0);
    if (!anyText) continue;
    const isStrikethrough =
      vals[0]?.effectiveFormat?.textFormat?.strikethrough ||
      vals[vals.length - 1]?.effectiveFormat?.textFormat?.strikethrough;
    if (isStrikethrough) continue;

    rightBlockRows.push({
      sheetRowNumber: DATA_START_ROW + i,
      cells: vals.map((v) => String(v?.formattedValue ?? "").trim()),
    });
  }

  if (mainOrders.length > 0) {
    const dbOrders = await prisma.order.findMany({
      where: { id: { in: mainOrders.map((m) => m.orderId) } },
      select: { id: true, user: { select: { phone: true, chatId: true } } },
    });
    const dbByOrderId = new Map(dbOrders.map((o) => [o.id, o.user]));
    for (const ref of mainOrders) {
      const dbUser = dbByOrderId.get(ref.orderId);
      if (!dbUser) continue;
      if (dbUser.phone && dbUser.phone !== ref.phone) {
        ref.extraPhones = [dbUser.phone];
      }
      if (!ref.chatId && dbUser.chatId) {
        ref.chatId = dbUser.chatId;
      }
    }
  }

  const parsed = parseDeliveryScheduleRowsFromSheet(mainOrders, rightBlockRows);

  // Mirror matched delivery times back into column N of the main table
  const nUpdates: sheets_v4.Schema$ValueRange[] = [];
  for (const m of parsed.matches) {
    if (!m.deliveryTime) continue;
    const targetRow = rowIndexByOrderId.get(m.orderId);
    if (targetRow != null) {
      nUpdates.push({
        range: `'${tabName}'!N${targetRow}`,
        values: [[m.deliveryTime]],
      });
    }
  }

  if (nUpdates.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "USER_ENTERED",
        data: nUpdates,
      },
    });
  }

  return {
    ok: true,
    monthKey,
    tabName,
    rowsWithTime: parsed.rowsWithTime,
    matches: parsed.matches,
    unmatchedRows: parsed.unmatchedRows,
  };
}

/**
 * Permanently deletes rows for `order` (matched by column L OrderId)
 * from its monthly day tabs and refreshes "📊 ПІДСУМОК ДНЯ".
 */
export async function deleteOrderRowsFromMonthlySheets(order: Order): Promise<void> {
  try {
    const sheets = getSheetsClient();
    if (!sheets) return;

    const days = await resolveOrderDays(order);
    if (days.length === 0) return;

    const byMonth = new Map<string, Set<string>>();
    for (const day of days) {
      let tabs = byMonth.get(day.monthKey);
      if (!tabs) {
        tabs = new Set<string>();
        byMonth.set(day.monthKey, tabs);
      }
      tabs.add(day.tabName);
    }

    for (const [monthKey, tabs] of byMonth) {
      const spreadsheetId = await getSheetIdForMonth(monthKey);
      if (!spreadsheetId) continue;

      const meta = await sheets.spreadsheets.get({
        spreadsheetId,
        fields: "sheets.properties(sheetId,title)",
      });

      for (const tabName of tabs) {
        try {
          const sheetId = meta.data.sheets?.find(
            (s) => s.properties?.title === tabName,
          )?.properties?.sheetId;
          if (sheetId == null) continue;

          const resp = await sheets.spreadsheets.values.get({
            spreadsheetId,
            range: `${tabName}!L:L`,
          });
          const values = resp.data.values || [];
          const rowIndices: number[] = [];
          for (let i = DATA_START_ROW - 1; i < values.length; i++) {
            if (values[i]?.[0] === order.id) {
              rowIndices.push(i);
            }
          }
          if (rowIndices.length === 0) continue;

          rowIndices.sort((a, b) => b - a);
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: {
              requests: rowIndices.map((rowIndex) => ({
                deleteDimension: {
                  range: {
                    sheetId,
                    dimension: "ROWS",
                    startIndex: rowIndex,
                    endIndex: rowIndex + 1,
                  },
                },
              })),
            },
          });

          await syncDailyDishSummary(sheets, spreadsheetId, sheetId, tabName);
        } catch (tabError) {
          console.warn(
            `deleteOrderRowsFromMonthlySheets failed for ${monthKey}/${tabName}:`,
            tabError,
          );
        }
      }
    }
  } catch (error) {
    console.warn(`deleteOrderRowsFromMonthlySheets failed for ${order.id}:`, error);
  }
}

export type ReconcileMonthlyTabResult = {
  ok: boolean;
  message?: string;
  monthKey: string;
  tabName: string;
  dbCount: number;
  sheetActiveCount: number;
  missingInSheet: number;
  extraInSheet: number;
  rebuilt?: boolean;
  appendedCount?: number;
};

/**
 * Compares active DB orders for `targetDate` against columns B:N of the `DD.MM` tab,
 * and either reports diffs (`check`), appends only missing DB orders without touching
 * manual rows or courier block S:W (`sync-missing`), or rebuilds B5:N + P:Q (`rebuild`).
 */
export async function reconcileOrRebuildMonthlyTabFromDb(params: {
  targetDate: Date;
  orders: Array<{ order: Order; user: User; deliveryTime: string | null }>;
  mode: "check" | "sync-missing" | "rebuild";
}): Promise<ReconcileMonthlyTabResult> {
  const { targetDate, orders, mode } = params;
  const ymd = kyivYmd(targetDate);
  const monthKey = monthKeyFromYmd(ymd);
  const tabName = tabNameFromYmd(ymd);
  const localizedDate = localizedDateFromYmd(ymd);

  const sheets = getSheetsClient();
  if (!sheets) {
    return {
      ok: false,
      message: "Google Sheets API не налаштовано на сервері.",
      monthKey,
      tabName,
      dbCount: orders.length,
      sheetActiveCount: 0,
      missingInSheet: 0,
      extraInSheet: 0,
    };
  }

  const spreadsheetId = await getSheetIdForMonth(monthKey);
  if (!spreadsheetId) {
    return {
      ok: false,
      message: `Не налаштовано таблицю для місяця ${monthKey} (/admin/settings/sheets).`,
      monthKey,
      tabName,
      dbCount: orders.length,
      sheetActiveCount: 0,
      missingInSheet: 0,
      extraInSheet: 0,
    };
  }

  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties(sheetId,title)",
  });
  let sheetId =
    meta.data.sheets?.find((s) => s.properties?.title === tabName)?.properties?.sheetId ?? null;

  if (
    sheetId == null &&
    (mode === "rebuild" || (mode === "sync-missing" && orders.length > 0))
  ) {
    sheetId = await ensureDayTab(sheets, spreadsheetId, tabName, localizedDate);
  }

  if (sheetId == null) {
    return {
      ok: true,
      monthKey,
      tabName,
      dbCount: orders.length,
      sheetActiveCount: 0,
      missingInSheet: orders.length,
      extraInSheet: 0,
      appendedCount: 0,
    };
  }

  const grid = await sheets.spreadsheets.get({
    spreadsheetId,
    ranges: [`'${tabName}'!B${DATA_START_ROW}:N1000`],
    fields:
      "sheets.data.rowData.values(formattedValue,effectiveFormat.textFormat.strikethrough)",
  });

  const leftRows = grid.data.sheets?.[0]?.data?.[0]?.rowData || [];
  const sheetActiveOrderIds = new Set<string>();
  let nonEmptySheetRows = 0;

  for (const row of leftRows) {
    const vals = row.values || [];
    const hasAnyValue = vals.some((v) => String(v?.formattedValue ?? "").trim().length > 0);
    if (!hasAnyValue) continue;
    if (vals[0]?.effectiveFormat?.textFormat?.strikethrough) continue;
    nonEmptySheetRows++;
    const orderId = String(vals[10]?.formattedValue ?? "").trim(); // L
    if (orderId) {
      sheetActiveOrderIds.add(orderId);
    }
  }

  const dbOrderIds = new Set(orders.map((o) => o.order.id));
  const missingInSheet = orders.filter((o) => !sheetActiveOrderIds.has(o.order.id)).length;
  const extraFromIds = Array.from(sheetActiveOrderIds).filter((id) => !dbOrderIds.has(id)).length;
  const extraRowsWithoutId = Math.max(0, nonEmptySheetRows - sheetActiveOrderIds.size);
  const extraInSheet = extraFromIds + extraRowsWithoutId;

  if (mode === "check") {
    return {
      ok: true,
      monthKey,
      tabName,
      dbCount: orders.length,
      sheetActiveCount: nonEmptySheetRows,
      missingInSheet,
      extraInSheet,
      rebuilt: false,
    };
  }

  if (mode === "sync-missing") {
    const missingOrders = orders.filter((o) => !sheetActiveOrderIds.has(o.order.id));
    if (missingOrders.length === 0) {
      return {
        ok: true,
        monthKey,
        tabName,
        dbCount: orders.length,
        sheetActiveCount: nonEmptySheetRows,
        missingInSheet: 0,
        extraInSheet,
        rebuilt: false,
        appendedCount: 0,
      };
    }

    const batchStats = await getWeeklyOrderDayStatsBatch({
      tabReferenceDate: targetDate,
      orders: missingOrders.map((item) => ({
        id: item.order.id,
        userId: item.order.userId,
        items: item.order.items,
      })),
    });

    const rowsToAppend: string[][] = [];
    for (const item of missingOrders) {
      const days = await resolveOrderDays(item.order);
      const matchingDay = days.find((d) => d.tabName === tabName);
      if (!matchingDay) continue;
      rowsToAppend.push(
        buildRow(
          item.order,
          item.user,
          matchingDay,
          item.deliveryTime,
          batchStats.get(item.order.id),
        ),
      );
    }

    if (rowsToAppend.length > 0) {
      const appendResponse = await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `'${tabName}'!${FIRST_COL}4:K`,
        valueInputOption: "USER_ENTERED",
        insertDataOption: "OVERWRITE",
        requestBody: { values: rowsToAppend },
      });

      const span = appendedRowSpan(appendResponse.data.updates?.updatedRange);
      if (span) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [
              {
                autoResizeDimensions: {
                  dimensions: {
                    sheetId,
                    dimension: "ROWS",
                    startIndex: span.startRow - 1,
                    endIndex: span.endRow,
                  },
                },
              },
            ],
          },
        });
      }

      await ensureProtectedMainZone(sheets, spreadsheetId, sheetId);
      await syncDailyDishSummary(sheets, spreadsheetId, sheetId, tabName);
    }

    return {
      ok: true,
      monthKey,
      tabName,
      dbCount: orders.length,
      sheetActiveCount: nonEmptySheetRows + rowsToAppend.length,
      missingInSheet,
      extraInSheet,
      rebuilt: false,
      appendedCount: rowsToAppend.length,
    };
  }

  const rebuildBatchStats = await getWeeklyOrderDayStatsBatch({
    tabReferenceDate: targetDate,
    orders: orders.map((item) => ({
      id: item.order.id,
      userId: item.order.userId,
      items: item.order.items,
    })),
  });

  // Build fresh rows ONLY for days actually matching `tabName` (never fall back to days[0])
  const rebuiltRows: string[][] = [];
  for (const item of orders) {
    const days = await resolveOrderDays(item.order);
    const matchingDay = days.find((d) => d.tabName === tabName);
    if (!matchingDay) continue;
    rebuiltRows.push(
      buildRow(
        item.order,
        item.user,
        matchingDay,
        item.deliveryTime,
        rebuildBatchStats.get(item.order.id),
      ),
    );
  }

  await sheets.spreadsheets.values.clear({
    spreadsheetId,
    range: `'${tabName}'!B${DATA_START_ROW}:N1000`,
  });

  // Reset leftover row formatting in B5:N1000 (clears old strikethrough/red fills)
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: DATA_START_ROW - 1,
              endRowIndex: 1000,
              startColumnIndex: 1, // B
              endColumnIndex: 14, // N + 1
            },
            cell: {
              userEnteredFormat: {
                verticalAlignment: "MIDDLE",
                wrapStrategy: "WRAP",
              },
            },
            fields: "userEnteredFormat",
          },
        },
      ],
    },
  });

  if (rebuiltRows.length > 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${tabName}'!B${DATA_START_ROW}:N${DATA_START_ROW - 1 + rebuiltRows.length}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: rebuiltRows },
    });

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            autoResizeDimensions: {
              dimensions: {
                sheetId,
                dimension: "ROWS",
                startIndex: DATA_START_ROW - 1,
                endIndex: DATA_START_ROW - 1 + rebuiltRows.length,
              },
            },
          },
        ],
      },
    });
  }

  await ensureProtectedMainZone(sheets, spreadsheetId, sheetId);
  await syncDailyDishSummary(sheets, spreadsheetId, sheetId, tabName);

  return {
    ok: true,
    monthKey,
    tabName,
    dbCount: orders.length,
    sheetActiveCount: nonEmptySheetRows,
    missingInSheet,
    extraInSheet,
    rebuilt: true,
  };
}

/**
 * Strikes through and highlights an order's row in red to mark it as cancelled.
 * It searches the 'L' column (OrderId) on the specified tab.
 */
export async function markOrderCancelledInSheet(
  orderId: string,
  monthKey: string,
  tabName: string,
  options?: { throwOnError?: boolean },
): Promise<void> {
  try {
    const sheets = getSheetsClient();
    if (!sheets) return;

    const spreadsheetId = await getSheetIdForMonth(monthKey);
    if (!spreadsheetId) {
      console.warn(`markOrderCancelledInSheet: no sheet for ${monthKey}.`);
      return;
    }

    // Resolve sheetId for formatting
    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: "sheets.properties(sheetId,title)",
    });
    const sheetId = meta.data.sheets?.find(
      (s: sheets_v4.Schema$Sheet) => s.properties?.title === tabName
    )?.properties?.sheetId;

    if (sheetId == null) {
      console.warn(`markOrderCancelledInSheet: tab ${tabName} not found.`);
      return;
    }

    // Find ALL rows matching OrderId in column L (handles legacy duplicates cleanly)
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${tabName}!L:L`,
    });

    const rows = response.data.values || [];
    const matchingRowIndices: number[] = [];
    for (let i = 0; i < rows.length; i++) {
      if (rows[i][0] === orderId) {
        matchingRowIndices.push(i);
      }
    }

    if (matchingRowIndices.length === 0) {
      console.warn(`markOrderCancelledInSheet: order ${orderId} not found in ${tabName}.`);
      return;
    }

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: matchingRowIndices.map((rowIndex) => ({
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: rowIndex,
              endRowIndex: rowIndex + 1,
              startColumnIndex: 1, // Column B
              endColumnIndex: 14, // Column N + 1
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 1.0, green: 0.9, blue: 0.9 },
                textFormat: { strikethrough: true },
              },
            },
            fields: "userEnteredFormat(backgroundColor,textFormat)",
          },
        })),
      },
    });

    await syncDailyDishSummary(sheets, spreadsheetId, sheetId, tabName);

    console.log(
      `markOrderCancelledInSheet: marked order ${orderId} in ${tabName} rows ${matchingRowIndices.map((i) => i + 1).join(", ")}.`,
    );
  } catch (error) {
    console.error("markOrderCancelledInSheet failed:", error);
    if (options?.throwOnError) {
      throw error;
    }
  }
}

/**
 * Sorts all tabs in a monthly spreadsheet:
 * 1. Date tabs matching `DD.MM` sorted ascending chronologically (e.g. 01.09, 02.09, ... 30.09).
 * 2. Non-date tabs (like `_Template`) placed at the end.
 */
export async function sortMonthlySheetTabs(spreadsheetId: string): Promise<boolean> {
  try {
    const sheets = getSheetsClient();
    if (!sheets) {
      console.warn("sortMonthlySheetTabs: Google Sheets client not available.");
      return false;
    }

    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: "sheets.properties(sheetId,title,index)",
    });

    const allSheets = meta.data.sheets || [];
    if (allSheets.length <= 1) return true;

    const parseDayMonth = (title: string): { day: number; month: number } | null => {
      const match = title.trim().match(/^(\d{1,2})\.(\d{1,2})$/);
      if (!match) return null;
      return {
        day: parseInt(match[1], 10),
        month: parseInt(match[2], 10),
      };
    };

    const dateSheets: { sheet: sheets_v4.Schema$Sheet; day: number; month: number }[] = [];
    const otherSheets: sheets_v4.Schema$Sheet[] = [];

    for (const sheet of allSheets) {
      const title = sheet.properties?.title || "";
      const parsed = parseDayMonth(title);
      if (parsed) {
        dateSheets.push({ sheet, day: parsed.day, month: parsed.month });
      } else {
        otherSheets.push(sheet);
      }
    }

    // Sort date sheets ascending chronologically (month, then day)
    dateSheets.sort((a, b) => {
      if (a.month !== b.month) return a.month - b.month;
      return a.day - b.day;
    });

    // Desired order: sorted date sheets first, then other sheets (e.g. _Template)
    const sortedSheets = [...dateSheets.map((d) => d.sheet), ...otherSheets];

    // Check if reordering is needed
    let needsReorder = false;
    for (let i = 0; i < sortedSheets.length; i++) {
      if (allSheets[i]?.properties?.sheetId !== sortedSheets[i]?.properties?.sheetId) {
        needsReorder = true;
        break;
      }
    }

    if (!needsReorder) {
      return true;
    }

    // Generate updateSheetProperties requests setting index sequentially
    const requests: sheets_v4.Schema$Request[] = sortedSheets.map((sheet, targetIndex) => ({
      updateSheetProperties: {
        properties: {
          sheetId: sheet.properties?.sheetId,
          index: targetIndex,
        },
        fields: "index",
      },
    }));

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: { requests },
    });

    console.log(
      `sortMonthlySheetTabs: Successfully sorted ${sortedSheets.length} tabs in ${spreadsheetId}`,
    );
    return true;
  } catch (error) {
    console.error(`sortMonthlySheetTabs failed for ${spreadsheetId}:`, error);
    return false;
  }
}
