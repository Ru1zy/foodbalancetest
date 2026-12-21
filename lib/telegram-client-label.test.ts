import assert from "node:assert/strict";
import test from "node:test";
import {
  formatAdminClientHtml,
  stripTelegramUserLinks,
} from "./telegram-client-label.ts";

test("formatAdminClientHtml wraps name in tg://user?id= link for valid numeric chatId", () => {
  assert.equal(
    formatAdminClientHtml({
      name: "Katya",
      phone: "0661234567",
      chatId: "528566295",
    }),
    '<a href="tg://user?id=528566295">Katya</a> (0661234567)',
  );

  assert.equal(
    formatAdminClientHtml({
      name: "  Katya  ",
      phone: "  0661234567  ",
      chatId: " 528566295 ",
    }),
    '<a href="tg://user?id=528566295">Katya</a> (0661234567)',
  );
});

test("formatAdminClientHtml omits link for missing, null, negative, or non-numeric chatId", () => {
  for (const chatId of [undefined, null, "", "   ", "-100123456", '52856" onclick="x', "abc123"]) {
    assert.equal(
      formatAdminClientHtml({
        name: "Katya",
        phone: "0661234567",
        chatId,
      }),
      "Katya (0661234567)",
      `Should not link chatId=${String(chatId)}`,
    );
  }
});

test("formatAdminClientHtml escapes HTML in name and phone and handles empty values", () => {
  assert.equal(
    formatAdminClientHtml({
      name: '<Katya & "Co">',
      phone: "066<123>",
      chatId: "528566295",
    }),
    '<a href="tg://user?id=528566295">&lt;Katya &amp; &quot;Co&quot;&gt;</a> (066&lt;123&gt;)',
  );

  assert.equal(
    formatAdminClientHtml({
      name: "",
      phone: "",
      chatId: "528566295",
    }),
    '<a href="tg://user?id=528566295">Клієнт</a>',
  );

  assert.equal(
    formatAdminClientHtml({
      name: null,
      phone: null,
      chatId: null,
    }),
    "Клієнт",
  );
});

test("stripTelegramUserLinks unwraps only tg://user?id= links and preserves other links", () => {
  const input =
    '👤 <a href="tg://user?id=528566295">Katya</a> (0661234567)\n🧾 <a href="https://example.com/receipt.pdf">Переглянути</a>';
  assert.equal(
    stripTelegramUserLinks(input),
    '👤 Katya (0661234567)\n🧾 <a href="https://example.com/receipt.pdf">Переглянути</a>',
  );

  const unchanged = '👤 Katya (0661234567)\n🧾 <a href="https://example.com/r.pdf">Чек</a>';
  assert.equal(stripTelegramUserLinks(unchanged), unchanged);
});
