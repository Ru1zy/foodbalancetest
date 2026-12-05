import assert from "node:assert/strict";
import test from "node:test";
import {
  extractDeliveryTimeFromRow,
  parseDeliveryScheduleRowsFromSheet,
  type SheetMainOrderRef,
} from "./monthly-sheets-delivery-import.ts";

test("extractDeliveryTimeFromRow finds interval at end of copied courier row", () => {
  assert.equal(
    extractDeliveryTimeFromRow([
      "45",
      "Хохотова Марина",
      "0665108507",
      "Європейська, буд.14 кв.16",
      "17:00-17:30",
    ]),
    "17:00-17:30",
  );

  assert.equal(
    extractDeliveryTimeFromRow([
      "31",
      "Яна Запара",
      "0997951147",
      "вул. Європейська, 32",
      "17.10 - 17.40",
    ]),
    "17:10-17:40",
  );
});

test("parseDeliveryScheduleRowsFromSheet matches out-of-order courier rows by row number, phone (including 9-digit), or chatId", () => {
  const mainOrders: SheetMainOrderRef[] = [
    {
      rowNumber: "2",
      orderId: "ord-2",
      name: "Ника Рюмина",
      phone: "0665764331",
      chatId: "100002",
    },
    {
      rowNumber: "45",
      orderId: "ord-45",
      name: "Хохотова Марина",
      phone: "0665108507",
      chatId: "100045",
    },
    {
      rowNumber: "46",
      orderId: "ord-46",
      name: "Хохотова Марина",
      phone: "0665108507",
      chatId: "100045",
    },
    {
      rowNumber: "62",
      orderId: "ord-62",
      name: "Суліменко Марина",
      phone: "0969328230",
      chatId: "100062",
    },
  ];

  const result = parseDeliveryScheduleRowsFromSheet(mainOrders, [
    // Exact row number distinguishes 2 orders of the same person
    {
      sheetRowNumber: 5,
      cells: ["45", "Хохотова Марина", "0665108507", "Європейська, 14", "17:00-17:30"],
    },
    {
      sheetRowNumber: 6,
      cells: ["46", "Хохотова Марина", "0665108507", "Європейська, 14", "17:10-17:20"],
    },
    // Phone without leading zero + without row number still matches
    {
      sheetRowNumber: 7,
      cells: ["Суліменко Марина", "969328230", "Говорухи 22", "17:30-18:00"],
    },
    // Separator / header row without time is ignored cleanly
    {
      sheetRowNumber: 8,
      cells: ["Кур'єр 2", "", "", "", ""],
    },
    // Unmatched phone row is reported cleanly
    {
      sheetRowNumber: 9,
      cells: ["Невідомий", "0509999999", "Вулиця", "18:00-18:10"],
    },
  ]);

  assert.equal(result.rowsWithTime, 4);
  assert.deepEqual(result.unmatchedRows, [9]);
  assert.deepEqual(result.matches, [
    { sheetRowIndex: 5, orderId: "ord-45", deliveryTime: "17:00-17:30", matchedBy: "rowNumber" },
    { sheetRowIndex: 6, orderId: "ord-46", deliveryTime: "17:10-17:20", matchedBy: "rowNumber" },
    { sheetRowIndex: 7, orderId: "ord-62", deliveryTime: "17:30-18:00", matchedBy: "phone" },
  ]);
});
