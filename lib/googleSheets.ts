import prisma from "./prisma";
import { parseIndivDishId } from "./order-selection";
import { Menu, Order, User } from "@prisma/client";
import { OrderCartData } from "@/app/actions/order-impl";
import { createGoogleSheetsClient } from "@/lib/google-sheets-auth";
import { escapeSheetCell } from "./security-utils";
import { getWeeklyOrderDayStats } from "./order-day-counts";
import { formatOrderPackageWithDays } from "./order-day-counts-format";

/**
 * Normalizes a phone number to the strict legacy format: 0XXXXXXXXX
 * - Strips non-digits
 * - Handles 9-digit (adds 0), 10-digit (keeps), and 12-digit (strips 38)
 */
export function normalizePhoneForLegacy(phone: string): string {
  const digits = phone.replace(/\D/g, "");

  if (digits.length === 9) {
    return "0" + digits;
  }

  if (digits.length === 12 && digits.startsWith("380")) {
    return digits.slice(2);
  }

  if (digits.length === 10 && digits.startsWith("0")) {
    return digits;
  }

  return digits;
}

export type ClientProfileSyncData = {
  name: string;
  phone: string;
  address: string;
  chatId?: string | null;
  packageType: string;
  cutlery: number;
  notes: string;
};

/**
 * Synchronizes client profile to the "Info" tab of the CRM Google Sheet.
 */
export async function syncClientToSheet(
  profileData: ClientProfileSyncData,
  options?: { throwOnError?: boolean },
): Promise<void> {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID;
  const sheets = createGoogleSheetsClient();

  if (!sheets || !spreadsheetId) {
    console.error("syncClientToSheet: Missing Google API environment variables.");
    return;
  }

  const normalizedPhone = normalizePhoneForLegacy(profileData.phone);

  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "Info!A:H",
    });

    const rows = response.data.values || [];
    let foundRowIndex = -1;

    for (let i = 0; i < rows.length; i++) {
      const rowPhone = normalizePhoneForLegacy(String(rows[i][2] || ""));
      if (rowPhone === normalizedPhone) {
        foundRowIndex = i + 1;
        break;
      }
    }

    const rowData = [
      "", // A: Номер зам
      escapeSheetCell(profileData.name), // B: ПІБ
      normalizedPhone, // C: Телефон
      escapeSheetCell(profileData.address), // D: Адреса
      profileData.chatId || "", // E: Chat id
      profileData.packageType, // F: Пакет
      profileData.cutlery.toString(), // G: Прибори
      escapeSheetCell(profileData.notes), // H: Особливості
    ];

    if (foundRowIndex !== -1) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `Info!A${foundRowIndex}:H${foundRowIndex}`,
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [rowData],
        },
      });
    } else {
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: "Info!A:H",
        valueInputOption: "USER_ENTERED",
        requestBody: {
          values: [rowData],
        },
      });
    }
  } catch (error) {
    console.error("syncClientToSheet failed:", error);
    if (options?.throwOnError) {
      throw error;
    }
  }
}

const UKRAINIAN_DAYS = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

type Ymd = { year: number; month: number; day: number };

function kyivYmd(date: Date): Ymd {
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}

function addCalendarDays(base: Ymd, days: number): Ymd {
  const date = new Date(Date.UTC(base.year, base.month - 1, base.day, 12));
  date.setUTCDate(date.getUTCDate() + days);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function formatCrmYmd({ year, month, day }: Ymd): string {
  const weekday = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
  return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")} (${UKRAINIAN_DAYS[weekday]})`;
}

function formatCrmDate(date: Date): string {
  return formatCrmYmd(kyivYmd(date));
}

function getMondayYmd(date: Date): Ymd {
  const ymd = kyivYmd(date);
  const weekday = new Date(
    Date.UTC(ymd.year, ymd.month - 1, ymd.day, 12),
  ).getUTCDay();
  return addCalendarDays(ymd, weekday === 0 ? -6 : 1 - weekday);
}

const CATEGORY_LABELS: Record<string, string> = {
  breakfast: "Сніданок",
  lunch: "Обід",
  dinner: "Вечеря",
  snack: "Перекус",
};

type Dish = {
  short?: string;
  full?: string;
  name?: string;
};

/**
 * Appends order to the "Orders" tab of the CRM Google Sheet.
 * Bypasses legacy scripts and appends one row per delivery day.
 */
export async function appendOrderToSheet(
  order: Order,
  user: User,
  options?: { throwOnError?: boolean },
): Promise<void> {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID;
  const sheets = createGoogleSheetsClient();

  if (!sheets || !spreadsheetId) {
    console.error("appendOrderToSheet: Missing Google API environment variables.");
    return;
  }

  try {
    const cartData = order.items as unknown as OrderCartData;
    if (!cartData || !Array.isArray(cartData.days)) return;

    // 1. Resolve menu items
    const dayIds = cartData.days.map((d) => d.dayId);
    const menus = await prisma.menu.findMany({
      where: { id: { in: dayIds } },
    });
    const menuById = new Map(menus.map((m: Menu) => [m.id, m]));

    const dayStats = await getWeeklyOrderDayStats({
      userId: order.userId,
      orderId: order.id,
      referenceDate: new Date(order.deliveryDate),
      items: order.items,
      fallbackOrderDaysCount: cartData.days.length,
    });
    const extraKcal = (order.items as { extraKcal?: number } | null)?.extraKcal;
    const crmPackageLabel = formatOrderPackageWithDays({
      packageType: order.packageType,
      extraKcal,
      orderDays: dayStats.orderDays,
      weekTotalDays: dayStats.weekTotalDays,
      style: "sheet",
    });

    // 2. Prepare rows
    const rows: string[][] = [];
    const createdAt = new Date(order.createdAt);
    const creationDateStr = formatCrmDate(createdAt);
    const creationTimeStr = createdAt.toLocaleTimeString("uk-UA", {
      hour12: false,
      timeZone: "Europe/Kyiv",
    });
    const baseDeliveryYmd = kyivYmd(new Date(order.deliveryDate));
    const weekStartStr = formatCrmYmd(
      getMondayYmd(new Date(order.deliveryDate)),
    );
    const normalizedPhone = normalizePhoneForLegacy(user.phone || "");
    const phoneCell = `'${normalizedPhone}`; // Prepend apostrophe
    const selectedDaysOfWeek = cartData.days
      .map((day) => menuById.get(day.dayId)?.dayOfWeek)
      .filter(
        (dayOfWeek): dayOfWeek is number => typeof dayOfWeek === "number",
      );
    const minDayOfWeek =
      selectedDaysOfWeek.length > 0 ? Math.min(...selectedDaysOfWeek) : null;

    for (let i = 0; i < cartData.days.length; i++) {
      const day = cartData.days[i];

      const dayDishes: string[] = [];
      const menu = menuById.get(day.dayId);
      const deliveryOffset =
        menu && minDayOfWeek !== null ? menu.dayOfWeek - minDayOfWeek : i;
      const deliveryYmd = addCalendarDays(baseDeliveryYmd, deliveryOffset);

      if (menu) {
        const dishesJson = (typeof menu.dishes === "string" ? JSON.parse(menu.dishes) : menu.dishes) as Record<string, (string | Dish)[]>;
        
        // Custom/Indiv mode
        if (Array.isArray(day.items)) {
          for (const item of day.items) {
            const parsed = parseIndivDishId(item.dishId);
            if (parsed) {
              const catDishes = dishesJson[parsed.category];
              const dish = Array.isArray(catDishes) ? catDishes[parsed.index] : null;
              const dishName = typeof dish === "object" && dish !== null ? dish.short || dish.full || dish.name : dish;
              const qty = Math.max(1, Math.min(20, Math.floor(Number(item.quantity) || 1)));
              const entry = `${CATEGORY_LABELS[parsed.category] || parsed.category}: ${dishName}`;
              for (let q = 0; q < qty; q++) {
                dayDishes.push(entry);
              }
            }
          }
        } 
        // Standard mode
        else if (day.selections) {
          Object.entries(day.selections).forEach(([category, index]) => {
            const catDishes = dishesJson[category];
            const dish = Array.isArray(catDishes) ? catDishes[index] : null;
            const dishName = typeof dish === "object" && dish !== null ? dish.short || dish.full || dish.name : dish;
            if (dishName) {
              dayDishes.push(`${CATEGORY_LABELS[category] || category}: ${dishName}`);
            }
          });
        }
      }

      rows.push([
        phoneCell, // A: Phone
        user.chatId || "", // B: Telegram Chat ID (Legacy: Chat id)
        creationDateStr, // C: CreationDate
        weekStartStr, // D: WeekStart
        formatCrmYmd(deliveryYmd), // E: DeliveryDate
        crmPackageLabel, // F: PackageType (+ order/week day count)
        dayDishes.join("\n"), // G: OrderSummary
        "1", // H: Count
        creationTimeStr, // I: Time
        "Новий", // J: Status
        order.isPaid ? "TRUE" : "FALSE", // K: IsPaid
        order.cutlery > 0 ? `${order.cutlery} шт` : "—", // L: Cutlery
        escapeSheetCell(order.notes || "—"), // M: Notes
        escapeSheetCell(user.name), // N: ClientName
        order.id, // O: OrderId (Idempotency Key)
      ]);
    }

    // Check idempotency
    const existingIdsResp = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "Orders!O:O",
    });
    const existingIds = (existingIdsResp.data.values || []).map(r => r[0]);
    if (existingIds.includes(order.id)) {
      console.log(`appendOrderToSheet: Order ${order.id} already exists, skipping.`);
      return;
    }

    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: "Orders!A:O",
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: rows,
      },
    });

    console.log(`appendOrderToSheet: Appended ${rows.length} rows for order ${order.id}`);
  } catch (error) {
    console.error("appendOrderToSheet failed:", error);
    if (options?.throwOnError) {
      throw error;
    }
  }
}

/**
 * Moves rows corresponding to the given orderIds from the "Orders" tab to the "Archive" tab.
 */
export async function archiveOrdersInSheet(orderIds?: string[]): Promise<{ movedCount: number }> {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID;
  const sheets = createGoogleSheetsClient();

  if (!sheets || !spreadsheetId) {
    console.error("archiveOrdersInSheet: Missing Google API environment variables.");
    return { movedCount: 0 };
  }

  try {
    const meta = await sheets.spreadsheets.get({ spreadsheetId });
    const ordersSheet = meta.data.sheets?.find((s) => s.properties?.title === "Orders");
    const ordersSheetId = ordersSheet?.properties?.sheetId;

    if (ordersSheetId == null) {
      console.warn("archiveOrdersInSheet: 'Orders' tab not found in spreadsheet.");
      return { movedCount: 0 };
    }

    // Ensure "Archive" tab exists
    const archiveSheet = meta.data.sheets?.find((s) => s.properties?.title === "Archive");
    if (!archiveSheet) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: { title: "Archive" },
              },
            },
          ],
        },
      });
    }

    const resp = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "Orders!A:O",
    });

    const rows = resp.data.values || [];
    if (rows.length <= 1) {
      return { movedCount: 0 };
    }

    const targetIds = orderIds && orderIds.length > 0 ? new Set(orderIds) : null;
    const rowsToArchive: string[][] = [];
    const rowIndicesToDelete: number[] = [];

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const rowOrderId = String(row[14] || "").trim();

      // If specific IDs provided, match them. If no IDs provided, match rows whose status is "archived" or delivery is past
      let shouldArchive = false;
      if (targetIds) {
        if (targetIds.has(rowOrderId)) {
          shouldArchive = true;
        }
      }

      if (shouldArchive) {
        const archivedRow = [...row];
        if (archivedRow[9] === "Новий") {
          archivedRow[9] = "Архів";
        }
        rowsToArchive.push(archivedRow);
        rowIndicesToDelete.push(i);
      }
    }

    if (rowsToArchive.length === 0) {
      return { movedCount: 0 };
    }

    // Append to Archive
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: "Archive!A:O",
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: rowsToArchive,
      },
    });

    // Delete from Orders tab in reverse order to preserve indices
    rowIndicesToDelete.sort((a, b) => b - a);
    const deleteRequests = rowIndicesToDelete.map((rowIndex) => ({
      deleteDimension: {
        range: {
          sheetId: ordersSheetId,
          dimension: "ROWS",
          startIndex: rowIndex,
          endIndex: rowIndex + 1,
        },
      },
    }));

    if (deleteRequests.length > 0) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: deleteRequests,
        },
      });
    }

    console.log(`archiveOrdersInSheet: Successfully moved ${rowsToArchive.length} rows to Archive tab.`);
    return { movedCount: rowsToArchive.length };
  } catch (error) {
    console.error("archiveOrdersInSheet failed:", error);
    return { movedCount: 0 };
  }
}

/**
 * Updates status and/or payment confirmation for an order row in the "Orders" tab.
 */
export async function syncOrderStatusInSheet(
  orderId: string,
  status: string,
  isPaid?: boolean,
): Promise<void> {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID;
  const sheets = createGoogleSheetsClient();

  if (!sheets || !spreadsheetId) return;

  try {
    const resp = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "Orders!O:O",
    });

    const values = resp.data.values || [];
    const targetRowNumbers: number[] = [];
    for (let i = 0; i < values.length; i++) {
      if (values[i][0] === orderId) {
        targetRowNumbers.push(i + 1); // 1-indexed row number
      }
    }

    if (targetRowNumbers.length === 0) return;

    if (isPaid !== undefined) {
      await Promise.all(
        targetRowNumbers.map((rowNum) =>
          sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `Orders!J${rowNum}:K${rowNum}`,
            valueInputOption: "USER_ENTERED",
            requestBody: {
              values: [[status, isPaid ? "TRUE" : "FALSE"]],
            },
          })
        )
      );
    } else {
      await Promise.all(
        targetRowNumbers.map((rowNum) =>
          sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `Orders!J${rowNum}`,
            valueInputOption: "USER_ENTERED",
            requestBody: {
              values: [[status]],
            },
          })
        )
      );
    }
  } catch (error) {
    console.error(`syncOrderStatusInSheet failed for ${orderId}:`, error);
  }
}

/**
 * Removes rows matching `orderId` (column O) from the CRM "Orders" tab
 * when an admin permanently deletes a test/invalid order.
 */
export async function deleteOrderRowsFromCrmSheet(orderId: string): Promise<void> {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID;
  const sheets = createGoogleSheetsClient();

  if (!sheets || !spreadsheetId) return;

  try {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: "sheets.properties(sheetId,title)",
    });
    const ordersSheetId = meta.data.sheets?.find(
      (s) => s.properties?.title === "Orders",
    )?.properties?.sheetId;
    if (ordersSheetId == null) return;

    const resp = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "Orders!O:O",
    });

    const values = resp.data.values || [];
    const rowIndices: number[] = [];
    for (let i = 1; i < values.length; i++) {
      if (values[i]?.[0] === orderId) {
        rowIndices.push(i);
      }
    }

    if (rowIndices.length === 0) return;

    rowIndices.sort((a, b) => b - a);
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: rowIndices.map((rowIndex) => ({
          deleteDimension: {
            range: {
              sheetId: ordersSheetId,
              dimension: "ROWS",
              startIndex: rowIndex,
              endIndex: rowIndex + 1,
            },
          },
        })),
      },
    });
  } catch (error) {
    console.warn(`deleteOrderRowsFromCrmSheet failed for ${orderId}:`, error);
  }
}

