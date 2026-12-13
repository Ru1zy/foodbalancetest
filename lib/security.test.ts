import test from "node:test";
import assert from "node:assert/strict";
import {
  safeRelativePath,
  escapeSheetCell,
  isValidIdempotencyKey,
  sanitizeTelegramPreviewHtml,
} from "./security-utils.ts";
import {
  timingSafeStringEqual,
  isTrustedReceiptUrl,
  getClientIpFromHeaders,
  signTelegramLoginToken,
  verifyTelegramLoginToken,
} from "./server-security.ts";

test("safeRelativePath blocks backslash, protocol-relative, and external redirect tricks", () => {
  assert.equal(safeRelativePath("/profile?tab=1#orders"), "/profile?tab=1#orders");
  assert.equal(safeRelativePath("/"), "/");
  assert.equal(safeRelativePath(""), "/");
  assert.equal(safeRelativePath(null), "/");
  assert.equal(safeRelativePath("//evil.com"), "/");
  assert.equal(safeRelativePath("/\\evil.com"), "/");
  assert.equal(safeRelativePath("/%5Cevil.com"), "/");
  assert.equal(safeRelativePath("https://evil.com"), "/");
  assert.equal(safeRelativePath("javascript:alert(1)"), "/");
  assert.equal(safeRelativePath("/profile\r\nSet-Cookie: a=b"), "/");
});

test("escapeSheetCell neutralizes formula injection triggers while preserving normal text", () => {
  assert.equal(escapeSheetCell('=IMPORTXML("https://evil.com","//a")'), '\'=IMPORTXML("https://evil.com","//a")');
  assert.equal(escapeSheetCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(escapeSheetCell("-1+1"), "'-1+1");
  assert.equal(escapeSheetCell("@SUM(1,2)"), "'@SUM(1,2)");
  assert.equal(escapeSheetCell("  =1+1"), "'  =1+1");
  assert.equal(escapeSheetCell("\t=1+1"), "'\t=1+1");
  assert.equal(escapeSheetCell("Олена Коваленко"), "Олена Коваленко");
  assert.equal(escapeSheetCell("пр. Соборний, 152"), "пр. Соборний, 152");
  assert.equal(escapeSheetCell(""), "");
});

test("sanitizeTelegramPreviewHtml preserves safe Telegram markup and strips XSS payloads", () => {
  const unsafe =
    '<b>Привіт</b> <script>alert(1)</script><img src=x onerror="alert(2)"> ' +
    '<a href="javascript:alert(3)" onclick="x()">click</a> ' +
    '<a href="https://foodbalance.com.ua/menu" onmouseover="x()">ok</a> ' +
    "<tg-spoiler>secret</tg-spoiler>\nNext line";
  const clean = sanitizeTelegramPreviewHtml(unsafe);

  assert.ok(clean.includes("<b>Привіт</b>"));
  assert.ok(!clean.includes("<script>"));
  assert.ok(!clean.includes("<img"));
  assert.ok(clean.includes("&lt;script&gt;"));
  assert.ok(clean.includes("&lt;img"));
  assert.ok(!clean.includes("javascript:"));
  assert.ok(!clean.includes("<a href=\"https://foodbalance.com.ua/menu\" onmouseover"));
  assert.ok(clean.includes('<a href="https://foodbalance.com.ua/menu" target="_blank" rel="noopener noreferrer">ok</a>'));
  assert.ok(clean.includes('<span class="telegram-spoiler">secret</span>'));
  assert.ok(clean.includes("<br/>Next line"));
});

test("isValidIdempotencyKey enforces safe alphanumeric format", () => {
  assert.equal(isValidIdempotencyKey("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isValidIdempotencyKey("admin_inv_abc12345_1700000000"), true);
  assert.equal(isValidIdempotencyKey("<script>alert(1)</script>"), false);
  assert.equal(isValidIdempotencyKey("short"), false);
  assert.equal(isValidIdempotencyKey(""), false);
});

test("timingSafeStringEqual performs exact constant-time matching", () => {
  assert.equal(timingSafeStringEqual("secret-123", "secret-123"), true);
  assert.equal(timingSafeStringEqual("secret-123", "secret-124"), false);
  assert.equal(timingSafeStringEqual("short", "longer-string"), false);
  assert.equal(timingSafeStringEqual(null, "secret"), false);
});

test("isTrustedReceiptUrl rejects non-HTTPS, traversal, and foreign hosts when S3_PUBLIC_BASE_URL is set", () => {
  const prev = process.env.S3_PUBLIC_BASE_URL;
  process.env.S3_PUBLIC_BASE_URL = "https://cdn.example.com/public";
  try {
    assert.equal(isTrustedReceiptUrl(""), true);
    assert.equal(isTrustedReceiptUrl(null), true);
    assert.equal(isTrustedReceiptUrl("https://cdn.example.com/public/receipts/abc.jpg"), true);
    assert.equal(isTrustedReceiptUrl("https://cdn.example.com/public/receipts/../admin/force-sync"), false);
    assert.equal(isTrustedReceiptUrl("/api/admin/force-sync?month=12.2099"), false);
    assert.equal(isTrustedReceiptUrl("https://evil.com/phish.jpg"), false);
    assert.equal(isTrustedReceiptUrl("javascript:alert(1)"), false);
  } finally {
    if (prev === undefined) delete process.env.S3_PUBLIC_BASE_URL;
    else process.env.S3_PUBLIC_BASE_URL = prev;
  }
});

test("getClientIpFromHeaders prefers rightmost XFF or x-real-ip and resists left spoofing", () => {
  const h = new Headers({ "x-forwarded-for": "1.2.3.4, 198.51.100.22" });
  assert.equal(getClientIpFromHeaders(h), "198.51.100.22");
  const hReal = new Headers({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "1.2.3.4" });
  assert.equal(getClientIpFromHeaders(hReal), "203.0.113.5");
});

test("Telegram deeplink HMAC binding verifies only matching token signatures", () => {
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "test-secret-for-unit-tests-only-123456";
  try {
    const token = "550e8400-e29b-41d4-a716-446655440000";
    const sig = signTelegramLoginToken(token);
    assert.equal(verifyTelegramLoginToken(token, sig), true);
    assert.equal(verifyTelegramLoginToken("550e8400-e29b-41d4-a716-446655440001", sig), false);
    assert.equal(verifyTelegramLoginToken(token, "bad-sig"), false);
  } finally {
    if (prev === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});
