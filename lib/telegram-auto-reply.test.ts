import test from "node:test";
import assert from "node:assert/strict";
import { buildTelegramAutoReplyPayload, extractSocialHandle } from "./telegram-auto-reply.ts";

test("extractSocialHandle parses Instagram, Telegram, and TikTok handles cleanly", () => {
  assert.equal(extractSocialHandle("https://t.me/balancefoodzp"), "@balancefoodzp");
  assert.equal(extractSocialHandle("https://www.instagram.com/food.balance.zp/"), "@food.balance.zp");
  assert.equal(extractSocialHandle("https://instagram.com/food.balance.zp"), "@food.balance.zp");
  assert.equal(extractSocialHandle("https://www.tiktok.com/@food.balance.zp"), "@food.balance.zp");
  assert.equal(extractSocialHandle("not-a-url"), null);
});

test("buildTelegramAutoReplyPayload includes safe links, phone, and inline buttons", () => {
  const payload = buildTelegramAutoReplyPayload({
    contactPhone: "+380 93 015 05 07",
    telegramUrl: "https://t.me/foodbalancezp",
    instagramUrl: "https://instagram.com/food.balance.zp",
    publicUrl: "https://foodbalance.zp.ua",
  });

  assert.equal(payload.parse_mode, "HTML");
  assert.match(payload.text, /@foodbalancezp/);
  assert.match(payload.text, /@food\.balance\.zp/);
  assert.match(payload.text, /\+380 93 015 05 07/);
  assert.ok(payload.reply_markup);
  assert.equal(payload.reply_markup.inline_keyboard[0][0].url, "https://t.me/foodbalancezp");
  assert.equal(payload.reply_markup.inline_keyboard[0][1].url, "https://instagram.com/food.balance.zp");
  assert.equal(payload.reply_markup.inline_keyboard[1][0].url, "https://foodbalance.zp.ua");
});
