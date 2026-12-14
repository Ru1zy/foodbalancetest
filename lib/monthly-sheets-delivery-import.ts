import { normalizePhone } from "./phone-utils.ts";

export type SheetMainOrderRef = {
  rowNumber: string;
  orderId: string;
  name: string;
  phone: string;
  extraPhones?: string[];
  chatId: string;
};

export type ParsedDeliveryTimeMatch = {
  sheetRowIndex: number; // 1-based row number in the spreadsheet
  orderId: string;
  deliveryTime: string;
  deliveryNote: string;
  matchedBy: "rowNumber" | "phone" | "chatId";
};

export type ParsedDeliveryScheduleResult = {
  matches: ParsedDeliveryTimeMatch[];
  unmatchedRows: number[]; // 1-based sheet row numbers in S:Z that had a time but no matching order
  rowsWithTime: number;
};

const PURE_TIME_INTERVAL_RE = /^(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})$/;
const PURE_COLON_TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const PURE_DOT_TIME_RE = /^([01]?\d|2[0-3])\.([0-5]\d)$/;
const TIME_INTERVAL_RE = /\b(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})\b/;
const SINGLE_COLON_TIME_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const SINGLE_DOT_TIME_RE = /\b([01]?\d|2[0-3])\.([0-5]\d)\b/;
const LEADING_DATE_RE = /^\d{1,2}\.\d{1,2}(?:\.\d{2,4})?\s+/;
const PURE_DATE_RE = /^\d{1,2}\.\d{1,2}(\.\d{2,4})?$/;

function normalizeClock(hoursRaw: string, minsRaw: string): string | null {
  const h = parseInt(hoursRaw, 10);
  const m = parseInt(minsRaw, 10);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function matchPureTimeCell(rawCell: string): string | null {
  const raw = rawCell.trim();
  if (!raw || PURE_DATE_RE.test(raw)) return null;

  const stripped = raw.replace(LEADING_DATE_RE, "").trim();
  const intervalMatch = stripped.match(PURE_TIME_INTERVAL_RE);
  if (intervalMatch) {
    const start = normalizeClock(intervalMatch[1], intervalMatch[2]);
    const end = normalizeClock(intervalMatch[3], intervalMatch[4]);
    if (start && end) return `${start}-${end}`;
  }

  const colonMatch = stripped.match(PURE_COLON_TIME_RE);
  if (colonMatch) {
    return normalizeClock(colonMatch[1], colonMatch[2]);
  }

  const dotMatch = stripped.match(PURE_DOT_TIME_RE);
  if (dotMatch) {
    return normalizeClock(dotMatch[1], dotMatch[2]);
  }

  return null;
}

function matchEmbeddedTimeCell(rawCell: string): string | null {
  const raw = rawCell.trim();
  if (!raw || PURE_DATE_RE.test(raw)) return null;

  const intervalMatch = raw.match(TIME_INTERVAL_RE);
  if (intervalMatch) {
    const start = normalizeClock(intervalMatch[1], intervalMatch[2]);
    const end = normalizeClock(intervalMatch[3], intervalMatch[4]);
    if (start && end) return `${start}-${end}`;
  }

  const colonMatch = raw.match(SINGLE_COLON_TIME_RE);
  if (colonMatch) {
    return normalizeClock(colonMatch[1], colonMatch[2]);
  }

  const withoutDatePrefix = raw.replace(LEADING_DATE_RE, "");
  const dotMatch = withoutDatePrefix.match(SINGLE_DOT_TIME_RE);
  if (dotMatch) {
    return normalizeClock(dotMatch[1], dotMatch[2]);
  }

  return null;
}

/**
 * Extracts the courier delivery time (usually column W) and any personal
 * delivery note written in the cell(s) to its right (usually column X).
 * Scans left-to-right prioritizing pure time cells so notes containing a clock
 * mention (e.g. "через міст затримка до 19:00") are not mistaken for the slot.
 */
export function extractDeliveryTimeAndNoteFromRow(
  cells: string[],
): { deliveryTime: string; deliveryNote: string } | null {
  let timeIdx = -1;
  let deliveryTime: string | null = null;

  for (let i = 0; i < cells.length; i++) {
    const raw = String(cells[i] ?? "").trim();
    if (!raw) continue;
    const matched = matchPureTimeCell(raw);
    if (matched) {
      timeIdx = i;
      deliveryTime = matched;
      break;
    }
  }

  if (timeIdx === -1) {
    for (let i = 0; i < cells.length; i++) {
      const raw = String(cells[i] ?? "").trim();
      if (!raw) continue;
      const matched = matchEmbeddedTimeCell(raw);
      if (matched) {
        timeIdx = i;
        deliveryTime = matched;
        break;
      }
    }
  }

  if (!deliveryTime || timeIdx === -1) {
    // Support note-only rows when Column X (index 5 from S) contains a personal note without time in W.
    const colXNote = cells
      .slice(5)
      .map((c) => String(c ?? "").trim())
      .filter(Boolean)
      .join(" ");
    if (colXNote) {
      return { deliveryTime: "", deliveryNote: colXNote };
    }
    return null;
  }

  const deliveryNote = cells
    .slice(timeIdx + 1)
    .map((c) => String(c ?? "").trim())
    .filter(Boolean)
    .join(" ");

  return { deliveryTime, deliveryNote };
}

export function extractDeliveryTimeFromRow(cells: string[]): string | null {
  return extractDeliveryTimeAndNoteFromRow(cells)?.deliveryTime || null;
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
    const phonesToIndex = [order.phone, ...(order.extraPhones ?? [])];
    const seenPhonesForOrder = new Set<string>();
    for (const rawPhone of phonesToIndex) {
      const phone = extractValidPhone(rawPhone);
      if (phone && !seenPhonesForOrder.has(phone)) {
        seenPhonesForOrder.add(phone);
        const list = byPhone.get(phone) || [];
        list.push(order);
        byPhone.set(phone, list);
      }
    }
    const chatId = String(order.chatId || "").trim();
    if (/^\d{5,20}$/.test(chatId)) {
      const list = byChatId.get(chatId) || [];
      list.push(order);
      byChatId.set(chatId, list);
    }
  }

  const matches: ParsedDeliveryTimeMatch[] = [];
  const matchByOrderId = new Map<string, ParsedDeliveryTimeMatch>();
  const unmatchedRows: number[] = [];
  let rowsWithTime = 0;

  const recordMatch = (match: ParsedDeliveryTimeMatch) => {
    const existingIdx = matches.findIndex((m) => m.orderId === match.orderId);
    if (existingIdx >= 0) {
      matches[existingIdx] = match;
    } else {
      matches.push(match);
    }
    matchByOrderId.set(match.orderId, match);
  };

  for (const row of rightBlockRows) {
    const parsedTimeAndNote = extractDeliveryTimeAndNoteFromRow(row.cells);
    if (!parsedTimeAndNote) continue;
    const { deliveryTime, deliveryNote } = parsedTimeAndNote;
    rowsWithTime++;

    const cleanedCells = row.cells.map((c) => String(c ?? "").trim());

    // 1. Exact match by leading row number `№` (when copied from B..E into S..V)
    const firstCell = cleanedCells[0] || "";
    const rowCandidate = /^\d{1,4}$/.test(firstCell) ? byRowNumber.get(firstCell) : undefined;
    if (rowCandidate) {
      // Confirm either via phone or name when present so arbitrary small integers don't mis-match
      const rowPhone = cleanedCells.map(extractValidPhone).find(Boolean);
      const candPhones = [rowCandidate.phone, ...(rowCandidate.extraPhones ?? [])]
        .map(extractValidPhone)
        .filter((p): p is string => Boolean(p));
      const rowTextLower = cleanedCells.join(" ").toLowerCase();
      const candFirstWord = rowCandidate.name.trim().toLowerCase().split(/\s+/)[0] || "";
      const phoneMatches = Boolean(rowPhone && candPhones.includes(rowPhone));
      const nameMatches = Boolean(candFirstWord && rowTextLower.includes(candFirstWord));

      if (phoneMatches || nameMatches) {
        recordMatch({
          sheetRowIndex: row.sheetRowNumber,
          orderId: rowCandidate.orderId,
          deliveryTime,
          deliveryNote,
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
        recordMatch({
          sheetRowIndex: row.sheetRowNumber,
          orderId: target.orderId,
          deliveryTime,
          deliveryNote,
          matchedBy,
        });
      }
    } else {
      unmatchedRows.push(row.sheetRowNumber);
    }
  }

  // 4. If a client has multiple same-day orders (shared chatId or phone) and the courier
  // only copied a subset with one unambiguous time, propagate it to their remaining orders.
  propagateUniqueTimeToSiblings(byChatId, "chatId", matches, matchByOrderId);
  propagateUniqueTimeToSiblings(byPhone, "phone", matches, matchByOrderId);

  return { matches, unmatchedRows, rowsWithTime };
}

function propagateUniqueTimeToSiblings(
  groups: Map<string, SheetMainOrderRef[]>,
  matchedBy: "chatId" | "phone",
  matches: ParsedDeliveryTimeMatch[],
  matchByOrderId: Map<string, ParsedDeliveryTimeMatch>,
): void {
  for (const group of groups.values()) {
    if (group.length < 2) continue;

    const matchedInGroup: ParsedDeliveryTimeMatch[] = [];
    for (const order of group) {
      const existing = matchByOrderId.get(order.orderId);
      if (existing) matchedInGroup.push(existing);
    }
    if (matchedInGroup.length === 0) continue;

    const distinctTimes = new Set(matchedInGroup.map((m) => m.deliveryTime));
    if (distinctTimes.size !== 1) continue;

    const anchor = matchedInGroup[0];
    for (const order of group) {
      if (matchByOrderId.has(order.orderId)) continue;
      const propagated: ParsedDeliveryTimeMatch = {
        sheetRowIndex: anchor.sheetRowIndex,
        orderId: order.orderId,
        deliveryTime: anchor.deliveryTime,
        deliveryNote: anchor.deliveryNote,
        matchedBy,
      };
      matches.push(propagated);
      matchByOrderId.set(order.orderId, propagated);
    }
  }
}
