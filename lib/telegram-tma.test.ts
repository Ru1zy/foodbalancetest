import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  buildTelegramDataCheckString,
  isValidTelegramInitData,
  parseTelegramWebAppUser,
} from "./telegram-tma.ts";

function signInitData(fields: Record<string, string>, botToken: string): string {
  const params = new URLSearchParams(fields);
  const dataCheckString = buildTelegramDataCheckString(params);
  const secret = createHmac("sha256", "WebAppData").update(botToken.trim()).digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

test("isValidTelegramInitData validates signed payload even with trailing whitespace in botToken", () => {
  const botToken = "123456789:AAH_sample_bot_token_secret";
  const nowSec = 1765540000;
  const userJson = JSON.stringify({ id: 777123456, first_name: "Artem", username: "artem_zp" });

  const initData = signInitData(
    {
      auth_date: String(nowSec - 30),
      chat_instance: "987654321",
      chat_type: "private",
      signature: "telegram_ed25519_sig",
      user: userJson,
    },
    botToken,
  );

  assert.equal(isValidTelegramInitData(initData, ` ${botToken}\n`, nowSec), true);

  const parsedUser = parseTelegramWebAppUser(initData);
  assert.deepEqual(parsedUser, {
    id: 777123456,
    first_name: "Artem",
    username: "artem_zp",
  });
});

test("isValidTelegramInitData rejects tampered hash and expired auth_date", () => {
  const botToken = "123456789:AAH_sample_bot_token_secret";
  const nowSec = 1765540000;
  const validInitData = signInitData(
    {
      auth_date: String(nowSec - 30),
      user: JSON.stringify({ id: 555 }),
    },
    botToken,
  );

  const tampered = validInitData.replace(/hash=[0-9a-f]+/i, `hash=${"0".repeat(64)}`);
  assert.equal(isValidTelegramInitData(tampered, botToken, nowSec), false);
  assert.equal(isValidTelegramInitData(`${validInitData.slice(0, -4)}zzzz`, botToken, nowSec), false);

  const expiredInitData = signInitData(
    {
      auth_date: String(nowSec - 90000),
      user: JSON.stringify({ id: 555 }),
    },
    botToken,
  );
  assert.equal(isValidTelegramInitData(expiredInitData, botToken, nowSec), false);
});

test("parseTelegramWebAppUser returns null on malformed payloads", () => {
  assert.equal(parseTelegramWebAppUser("auth_date=123456"), null);
  assert.equal(parseTelegramWebAppUser("user=not-json"), null);
  assert.equal(parseTelegramWebAppUser(`user=${encodeURIComponent(JSON.stringify({ username: "no_id" }))}`), null);
});
