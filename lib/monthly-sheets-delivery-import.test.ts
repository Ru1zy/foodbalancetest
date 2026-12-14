import assert from "node:assert/strict";
import test from "node:test";
import {
  extractDeliveryTimeAndNoteFromRow,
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
    {
      sheetRowIndex: 5,
      orderId: "ord-45",
      deliveryTime: "17:00-17:30",
      deliveryNote: "",
      matchedBy: "rowNumber",
    },
    {
      sheetRowIndex: 6,
      orderId: "ord-46",
      deliveryTime: "17:10-17:20",
      deliveryNote: "",
      matchedBy: "rowNumber",
    },
    {
      sheetRowIndex: 7,
      orderId: "ord-62",
      deliveryTime: "17:30-18:00",
      deliveryNote: "",
      matchedBy: "phone",
    },
  ]);
});

test("extractDeliveryTimeFromRow handles leading dates like '12.12 17:00' without reading date as clock", () => {
  assert.equal(
    extractDeliveryTimeFromRow(["4", "Усама Бен Ладен", "0661744571", "буд. 28-А", "12.12 12:00-18:00"]),
    "12:00-18:00",
  );
  assert.equal(
    extractDeliveryTimeFromRow(["4", "Олена", "0671112233", "буд. 5", "12.12 17:00"]),
    "17:00",
  );
  assert.equal(
    extractDeliveryTimeFromRow(["4", "Олена", "0671112233", "буд. 5", "07.12 16.30"]),
    "16:30",
  );
});

test("parseDeliveryScheduleRowsFromSheet propagates single courier time across same-day sibling orders by chatId or phone", () => {
  const mainOrders: SheetMainOrderRef[] = [
    {
      rowNumber: "1",
      orderId: "ord-wife",
      name: "Олена Коваленко",
      phone: "0671112233",
      chatId: "555111",
    },
    {
      rowNumber: "2",
      orderId: "ord-husband",
      name: "Сергій Коваленко",
      phone: "0998887766",
      chatId: "555111",
    },
    {
      rowNumber: "3",
      orderId: "ord-kids",
      name: "Олена Коваленко",
      phone: "0671112233",
      chatId: "555111",
    },
    {
      rowNumber: "4",
      orderId: "ord-guest-1",
      name: "Андрій",
      phone: "0501234567",
      chatId: "",
    },
    {
      rowNumber: "5",
      orderId: "ord-guest-2",
      name: "Андрій",
      phone: "0501234567",
      chatId: "",
    },
    {
      rowNumber: "6",
      orderId: "ord-vlad-1",
      name: "Влад",
      phone: "0687970500",
      chatId: "888222",
    },
    {
      rowNumber: "7",
      orderId: "ord-vlad-2",
      name: "Влад",
      phone: "0687970500",
      chatId: "888222",
    },
  ];

  const result = parseDeliveryScheduleRowsFromSheet(mainOrders, [
    // Only row 1 copied for family with 3 same-chatId orders (even with different phone numbers)
    {
      sheetRowNumber: 5,
      cells: ["1", "Олена Коваленко", "0671112233", "пр. Соборний 1", "17:00-17:30"],
    },
    // Only row 4 copied for phone-only client with 2 orders
    {
      sheetRowNumber: 6,
      cells: ["4", "Андрій", "0501234567", "вул. Перемоги 3", "16:30"],
    },
    // Both rows copied for Vlas with two intentionally different windows -> keep distinct times
    {
      sheetRowNumber: 7,
      cells: ["6", "Влад", "0687970500", "Аааууу 1488", "17:00"],
    },
    {
      sheetRowNumber: 8,
      cells: ["7", "Влад", "0687970500", "Аааууу 1488", "18:00"],
    },
  ]);

  assert.equal(result.rowsWithTime, 4);
  assert.deepEqual(result.unmatchedRows, []);
  assert.deepEqual(result.matches, [
    {
      sheetRowIndex: 5,
      orderId: "ord-wife",
      deliveryTime: "17:00-17:30",
      deliveryNote: "",
      matchedBy: "rowNumber",
    },
    {
      sheetRowIndex: 6,
      orderId: "ord-guest-1",
      deliveryTime: "16:30",
      deliveryNote: "",
      matchedBy: "rowNumber",
    },
    {
      sheetRowIndex: 7,
      orderId: "ord-vlad-1",
      deliveryTime: "17:00",
      deliveryNote: "",
      matchedBy: "rowNumber",
    },
    {
      sheetRowIndex: 8,
      orderId: "ord-vlad-2",
      deliveryTime: "18:00",
      deliveryNote: "",
      matchedBy: "rowNumber",
    },
    {
      sheetRowIndex: 5,
      orderId: "ord-husband",
      deliveryTime: "17:00-17:30",
      deliveryNote: "",
      matchedBy: "chatId",
    },
    {
      sheetRowIndex: 5,
      orderId: "ord-kids",
      deliveryTime: "17:00-17:30",
      deliveryNote: "",
      matchedBy: "chatId",
    },
    {
      sheetRowIndex: 6,
      orderId: "ord-guest-2",
      deliveryTime: "16:30",
      deliveryNote: "",
      matchedBy: "phone",
    },
  ]);
});

test("extractDeliveryTimeAndNoteFromRow extracts personal note in column X even when note mentions a time", () => {
  assert.deepEqual(
    extractDeliveryTimeAndNoteFromRow([
      "45",
      "Хохотова Марина",
      "0665108507",
      "Європейська, 14",
      "17:00-17:30",
      "Через міст затримка, будемо о 19:00",
    ]),
    {
      deliveryTime: "17:00-17:30",
      deliveryNote: "Через міст затримка, будемо о 19:00",
    },
  );

  // Shifted row without leading № where time is at col index 3 and note at index 4
  assert.deepEqual(
    extractDeliveryTimeAndNoteFromRow([
      "Олена",
      "0671112233",
      "Соборний 1",
      "18:10-18:40",
      "Залишити на охороні",
    ]),
    {
      deliveryTime: "18:10-18:40",
      deliveryNote: "Залишити на охороні",
    },
  );
});

test("parseDeliveryScheduleRowsFromSheet propagates column X note to siblings and matches updated DB extraPhones", () => {
  const mainOrders: SheetMainOrderRef[] = [
    {
      rowNumber: "1",
      orderId: "ord-fixed-phone",
      name: "Юлія Жеронкіна",
      phone: "0999461946", // typo remaining in Sheet column D
      extraPhones: ["0999461943"], // fixed phone in DB
      chatId: "455601367",
    },
    {
      rowNumber: "2",
      orderId: "ord-fam-1",
      name: "Ірина",
      phone: "0501112233",
      chatId: "777000",
    },
    {
      rowNumber: "3",
      orderId: "ord-fam-2",
      name: "Максим",
      phone: "0504445566",
      chatId: "777000",
    },
  ];

  const result = parseDeliveryScheduleRowsFromSheet(mainOrders, [
    // Courier fixed phone in S:X without leading №
    {
      sheetRowNumber: 5,
      cells: ["Zheronkina Yuliya", "0999461943", "Ювілейний 26", "17:40-18:10", "Правий берег, дзвоніть"],
    },
    // Family with empty col X on row 2
    {
      sheetRowNumber: 6,
      cells: ["2", "Ірина", "0501112233", "Перемоги 10", "18:00-18:30", "Залишити консьєржу"],
    },
  ]);

  assert.equal(result.rowsWithTime, 2);
  assert.deepEqual(result.unmatchedRows, []);
  assert.deepEqual(result.matches, [
    {
      sheetRowIndex: 5,
      orderId: "ord-fixed-phone",
      deliveryTime: "17:40-18:10",
      deliveryNote: "Правий берег, дзвоніть",
      matchedBy: "phone",
    },
    {
      sheetRowIndex: 6,
      orderId: "ord-fam-1",
      deliveryTime: "18:00-18:30",
      deliveryNote: "Залишити консьєржу",
      matchedBy: "rowNumber",
    },
    {
      sheetRowIndex: 6,
      orderId: "ord-fam-2",
      deliveryTime: "18:00-18:30",
      deliveryNote: "Залишити консьєржу",
      matchedBy: "chatId",
    },
  ]);
});

test("parseDeliveryScheduleRowsFromSheet supports note-only rows in column X without delivery time", () => {
  assert.deepEqual(
    extractDeliveryTimeAndNoteFromRow(["4", "Олена", "0671112233", "Соборний 1", "", "Можлива затримка на мосту"]),
    { deliveryTime: "", deliveryNote: "Можлива затримка на мосту" },
  );
  assert.equal(
    extractDeliveryTimeFromRow(["4", "Олена", "0671112233", "Соборний 1", "", "Можлива затримка на мосту"]),
    null,
  );
  assert.equal(
    extractDeliveryTimeAndNoteFromRow(["4", "Олена", "0671112233", "Соборний 1", ""]),
    null,
  );

  const mainOrders: SheetMainOrderRef[] = [
    { rowNumber: "1", orderId: "ord-1", name: "Олена", phone: "0671112233", chatId: "111222" },
    { rowNumber: "2", orderId: "ord-2", name: "Сергій", phone: "0509998877", chatId: "111222" },
  ];

  const res = parseDeliveryScheduleRowsFromSheet(mainOrders, [
    { sheetRowNumber: 5, cells: ["1", "Олена", "0671112233", "Соборний 1", "", "Лише особиста нотатка"] },
    { sheetRowNumber: 6, cells: ["Кур'єр", "", "", "", ""] },
  ]);

  assert.equal(res.rowsWithTime, 1);
  assert.deepEqual(res.unmatchedRows, []);
  assert.deepEqual(res.matches, [
    {
      sheetRowIndex: 5,
      orderId: "ord-1",
      deliveryTime: "",
      deliveryNote: "Лише особиста нотатка",
      matchedBy: "rowNumber",
    },
    {
      sheetRowIndex: 5,
      orderId: "ord-2",
      deliveryTime: "",
      deliveryNote: "Лише особиста нотатка",
      matchedBy: "chatId",
    },
  ]);
});
