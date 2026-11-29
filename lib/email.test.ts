import assert from "node:assert/strict";
import test from "node:test";
import { EMAIL_SENDER_NAME, encodeMimeHeaderUtf8 } from "./email.ts";

function decodeMimeWords(encoded: string): string {
  return encoded
    .split(" ")
    .map((word) => {
      const match = word.match(/^=\?utf-8\?B\?([A-Za-z0-9+/=]+)\?=$/);
      assert.ok(match, `Invalid RFC 2047 token: ${word}`);
      assert.ok(word.length <= 75, `RFC 2047 token exceeds 75 chars: ${word.length}`);
      return Buffer.from(match[1], "base64").toString("utf8");
    })
    .join("");
}

test("encodeMimeHeaderUtf8 preserves Ukrainian text and emoji within 75-char RFC 2047 tokens", () => {
  const encodedSender = encodeMimeHeaderUtf8(EMAIL_SENDER_NAME);
  assert.equal(EMAIL_SENDER_NAME, "Food Balance 🍏 Доставка здорового харчування");
  assert.equal(decodeMimeWords(encodedSender), EMAIL_SENDER_NAME);

  const subject = "Ваше замовлення прийнято! | Food Balance";
  assert.equal(decodeMimeWords(encodeMimeHeaderUtf8(subject)), subject);
});
