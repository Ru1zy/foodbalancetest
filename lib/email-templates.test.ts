import test from "node:test";
import assert from "node:assert/strict";
import { generateOrderReceiptHtml } from "./email-templates.ts";

test("generateOrderReceiptHtml escapes customer input and styles bullet-prefixed day headers", () => {
  const html = generateOrderReceiptHtml({
    orderId: "ord-12345678",
    name: '<script>alert("x")</script>',
    phone: "+380501112233",
    packageType: "Sport",
    price: 850,
    daysText: "• <b>Понеділок (07.12)</b> — 5 страв\n&nbsp;&nbsp;• <b>Обід:</b> Суп (1,5)",
    address: 'вул. "Центральна" <10>',
    cutlery: 1,
    notes: "Без <цибулі>",
  });

  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("&lt;script&gt;"), true);
  assert.equal(html.includes("📅 Понеділок (07.12) — 5 страв"), true);
});
