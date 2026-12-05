import { normalizePhone } from "./phone-utils.ts";

export type SheetMainOrderRef = {
  rowNumber: string;
  orderId: string;
  name: string;
  phone: string;
  chatId: string;
};

export type ParsedDeliveryTimeMatch = {
  sheetRowIndex: number; // 1-based row number in the spreadsheet
  orderId: string;
  deliveryTime: string;
  matchedBy: "rowNumber" | "phone" | "chatId";
};

export type ParsedDeliveryScheduleResult = {
  matches: ParsedDeliveryTimeMatch[];
  unmatchedRows: number[]; // 1-based sheet row numbers in S:Z that had a time but no matching order
  rowsWithTime: number;
};

const TIME_INTERVAL_RE = /\b(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})\b/;
const SINGLE_TIME_RE = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/;

function normalizeClock(hoursRaw: string, minsRaw: string): string | null {
  const h = parseInt(hoursRaw, 10);
  const m = parseInt(minsRaw, 10);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function extractDeliveryTimeFromRow(cells: string[]): string | null {
  // Scan right-to-left because couriers put the time window at the end of the copied block
  for (let i = cells.length - 1; i >= 0; i--) {
    const raw = String(cells[i] ?? "").trim();
    if (!raw) continue;

    const intervalMatch = raw.match(TIME_INTERVAL_RE);
    if (intervalMatch) {
      const start = normalizeClock(intervalMatch[1], intervalMatch[2]);
      const end = normalizeClock(intervalMatch[3], intervalMatch[4]);
      if (start && end) return `${start}-${end}`;
    }
  }

  for (let i = cells.length - 1; i >= 0; i--) {
    const raw = String(cells[i] ?? "").trim();
    if (!raw) continue;
    // Skip cells that look like dates (e.g. 07.12) or pure phone/ID integers
    if (/^\d{1,2}\.\d{1,2}(\.\d{2,4})?$/.test(raw)) continue;
    const singleMatch = raw.match(SINGLE_TIME_RE);
    if (singleMatch) {
      return normalizeClock(singleMatch[1], singleMatch[2]);
    }
  }

  return null;
}

function extractValidPhone(rawCell: string): string | null {
  const trimmed = String(rawCell ?? "").trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 12) return null;
  const normalized = normalizePhone(trimmed);
  return /^0\d{9}$/.test(normalized) ? normalized : null;
}

/**
 * Matches courier delivery rows pasted into columns S:Z (in arbitrary order)
 * against the day's main order rows (`B:L`).
 */
export function parseDeliveryScheduleRowsFromSheet(
  mainOrders: SheetMainOrderRef[],
  rightBlockRows: Array<{ sheetRowNumber: number; cells: string[] }>,
): ParsedDeliveryScheduleResult {
  const byRowNumber = new Map<string, SheetMainOrderRef>();
  const byPhone = new Map<string, SheetMainOrderRef[]>();
  const byChatId = new Map<string, SheetMainOrderRef[]>();

  for (const order of mainOrders) {
    const rowNo = String(order.rowNumber || "").trim();
    if (rowNo) {
      byRowNumber.set(rowNo, order);
    }
    const phone = extractValidPhone(order.phone);
    if (phone) {
      const list = byPhone.get(phone) || [];
      list.push(order);
      byPhone.set(phone, list);
    }
    const chatId = String(order.chatId || "").trim();
    if (/^\d{5,20}$/.test(chatId)) {
      const list = byChatId.get(chatId) || [];
      list.push(order);
      byChatId.set(chatId, list);
    }
  }

  const matches: ParsedDeliveryTimeMatch[] = [];
  const unmatchedRows: number[] = [];
  let rowsWithTime = 0;

  for (const row of rightBlockRows) {
    const deliveryTime = extractDeliveryTimeFromRow(row.cells);
    if (!deliveryTime) continue;
    rowsWithTime++;

    const cleanedCells = row.cells.map((c) => String(c ?? "").trim());

    // 1. Exact match by leading row number `№` (when copied from B..E into S..V)
    const firstCell = cleanedCells[0] || "";
    const rowCandidate = /^\d{1,4}$/.test(firstCell) ? byRowNumber.get(firstCell) : undefined;
    if (rowCandidate) {
      // Confirm either via phone or name when present so arbitrary small integers don't mis-match
      const rowPhone = cleanedCells.map(extractValidPhone).find(Boolean);
      const candPhone = extractValidPhone(rowCandidate.phone);
      const rowTextLower = cleanedCells.join(" ").toLowerCase();
      const candFirstWord = rowCandidate.name.trim().toLowerCase().split(/\s+/)[0] || "";
      const phoneMatches = Boolean(rowPhone && candPhone && rowPhone === candPhone);
      const nameMatches = Boolean(candFirstWord && rowTextLower.includes(candFirstWord));

      if (phoneMatches || nameMatches) {
        matches.push({
          sheetRowIndex: row.sheetRowNumber,
          orderId: rowCandidate.orderId,
          deliveryTime,
          matchedBy: "rowNumber",
        });
        continue;
      }
    }

    // 2. Match by normalized Ukrainian phone number anywhere in the row
    let matchedOrders: SheetMainOrderRef[] | undefined;
    let matchedBy: "phone" | "chatId" = "phone";

    for (const cell of cleanedCells) {
      const phone = extractValidPhone(cell);
      if (phone && byPhone.has(phone)) {
        matchedOrders = byPhone.get(phone);
        matchedBy = "phone";
        break;
      }
    }

    // 3. Fallback match by Telegram Chat ID if present in S:Z
    if (!matchedOrders) {
      for (const cell of cleanedCells) {
        if (/^\d{5,20}$/.test(cell) && byChatId.has(cell)) {
          matchedOrders = byChatId.get(cell);
          matchedBy = "chatId";
          break;
        }
      }
    }

    if (matchedOrders && matchedOrders.length > 0) {
      for (const target of matchedOrders) {
        matches.push({
          sheetRowIndex: row.sheetRowNumber,
          orderId: target.orderId,
          deliveryTime,
          matchedBy,
        });
      }
    } else {
      unmatchedRows.push(row.sheetRowNumber);
    }
  }

  return { matches, unmatchedRows, rowsWithTime };
}
