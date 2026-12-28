import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
  parseAnnouncementTickerConfig,
  sanitizeAnnouncementTickerConfig,
  sanitizeTickerHref,
  shouldRenderAnnouncementTicker,
} from "./announcement-ticker.ts";

describe("announcement-ticker", () => {
  it("returns default config for empty or invalid JSON", () => {
    assert.deepEqual(
      parseAnnouncementTickerConfig(null),
      DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
    );
    assert.deepEqual(
      parseAnnouncementTickerConfig(""),
      DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
    );
    assert.deepEqual(
      parseAnnouncementTickerConfig("{broken-json"),
      DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
    );
    assert.deepEqual(
      parseAnnouncementTickerConfig("[]"),
      DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
    );
    assert.deepEqual(
      parseAnnouncementTickerConfig('"hello"'),
      DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
    );
  });

  it("collapses newlines and extra whitespace and caps lengths", () => {
    const longText = "А".repeat(450);
    const longLabel = "Б".repeat(60);

    const cfg = sanitizeAnnouncementTickerConfig({
      enabled: true,
      text: `  Увага!\n\nНе працюємо   31.12  \r\n  та 01.01  `,
      tone: "red",
      speed: "fast",
      linkLabel: `  Деталі \n тут  `,
      linkHref: "/#menu",
    });

    assert.equal(cfg.enabled, true);
    assert.equal(cfg.text, "Увага! Не працюємо 31.12 та 01.01");
    assert.equal(cfg.tone, "red");
    assert.equal(cfg.speed, "fast");
    assert.equal(cfg.linkLabel, "Деталі тут");
    assert.equal(cfg.linkHref, "/#menu");

    const capped = sanitizeAnnouncementTickerConfig({
      text: longText,
      linkLabel: longLabel,
    });
    assert.equal(capped.text.length, 400);
    assert.equal(capped.linkLabel.length, 40);
  });

  it("falls back to safe defaults for unknown tone and speed", () => {
    const cfg = sanitizeAnnouncementTickerConfig({
      enabled: true,
      text: "Тест",
      tone: "neon" as never,
      speed: "warp" as never,
    });
    assert.equal(cfg.tone, "amber");
    assert.equal(cfg.speed, "normal");
  });

  it("validates hrefs and rejects unsafe schemes", () => {
    assert.equal(sanitizeTickerHref("/menu"), "/menu");
    assert.equal(sanitizeTickerHref("/#tariffs"), "/#tariffs");
    assert.equal(sanitizeTickerHref("#menu"), "#menu");
    assert.equal(
      sanitizeTickerHref("https://foodbalance.com.ua/promo"),
      "https://foodbalance.com.ua/promo",
    );

    assert.equal(sanitizeTickerHref("javascript:alert(1)"), "");
    assert.equal(sanitizeTickerHref("//evil.com/phish"), "");
    assert.equal(sanitizeTickerHref("data:text/html,<script>"), "");
    assert.equal(sanitizeTickerHref("http://insecure.example.com"), "");
    assert.equal(sanitizeTickerHref("ftp://example.com"), "");
    assert.equal(sanitizeTickerHref("https://not a url"), "");
    assert.equal(sanitizeTickerHref("   "), "");
    assert.equal(sanitizeTickerHref(null), "");
  });

  it("evaluates shouldRenderAnnouncementTicker properly", () => {
    assert.equal(shouldRenderAnnouncementTicker(null), false);
    assert.equal(
      shouldRenderAnnouncementTicker({
        ...DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
        enabled: false,
        text: "Ми не працюємо 1 січня",
      }),
      false,
    );
    assert.equal(
      shouldRenderAnnouncementTicker({
        ...DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
        enabled: true,
        text: "   ",
      }),
      false,
    );
    assert.equal(
      shouldRenderAnnouncementTicker({
        ...DEFAULT_ANNOUNCEMENT_TICKER_CONFIG,
        enabled: true,
        text: "Ми не працюємо 1 січня",
      }),
      true,
    );
  });

  it("round-trips valid JSON via parseAnnouncementTickerConfig", () => {
    const raw = JSON.stringify({
      enabled: true,
      text: "Святковий графік: 01.01 — вихідний",
      tone: "emerald",
      speed: "slow",
      linkLabel: "До меню",
      linkHref: "/#menu",
    });
    const parsed = parseAnnouncementTickerConfig(raw);
    assert.deepEqual(parsed, {
      enabled: true,
      text: "Святковий графік: 01.01 — вихідний",
      tone: "emerald",
      speed: "slow",
      linkLabel: "До меню",
      linkHref: "/#menu",
    });
  });
});
