import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_SEASONAL_THEME_CONFIG,
  SEASONAL_THEME_PRESETS,
  isPresetDefaultBannerTitle,
  parseSeasonalThemeConfig,
  sanitizeSeasonalBannerHref,
  sanitizeSeasonalThemeConfig,
} from "./seasonal-theme.ts";

test("parseSeasonalThemeConfig returns defaults for empty or corrupt JSON", () => {
  assert.deepEqual(parseSeasonalThemeConfig(null), DEFAULT_SEASONAL_THEME_CONFIG);
  assert.deepEqual(parseSeasonalThemeConfig(""), DEFAULT_SEASONAL_THEME_CONFIG);
  assert.deepEqual(parseSeasonalThemeConfig("{not-json"), DEFAULT_SEASONAL_THEME_CONFIG);
});

test("parseSeasonalThemeConfig round-trips valid Christmas config and clamps invalid fields", () => {
  const valid = parseSeasonalThemeConfig(
    JSON.stringify({
      theme: "christmas",
      particlesEnabled: true,
      particleIntensity: "festive",
      garlandEnabled: false,
      bannerEnabled: true,
      bannerPlacement: "hero_card",
      bannerTitle: "  🎄 Зі святами!  ",
      bannerSubtitle: "Святкове меню",
      bannerCtaLabel: "Меню",
      bannerCtaHref: "/#menu",
    }),
  );

  assert.deepEqual(valid, {
    theme: "christmas",
    particlesEnabled: true,
    particleIntensity: "festive",
    garlandEnabled: false,
    bannerEnabled: true,
    bannerPlacement: "hero_card",
    bannerTitle: "🎄 Зі святами!",
    bannerSubtitle: "Святкове меню",
    bannerCtaLabel: "Меню",
    bannerCtaHref: "/#menu",
  });

  const clamped = sanitizeSeasonalThemeConfig({
    theme: "unknown" as "default",
    particleIntensity: "extreme" as "light",
    bannerPlacement: "footer" as "top_bar",
    bannerTitle: "A".repeat(200),
    bannerCtaHref: "javascript:alert(1)",
  });

  assert.equal(clamped.theme, "default");
  assert.equal(clamped.particleIntensity, "medium");
  assert.equal(clamped.bannerPlacement, "top_bar");
  assert.equal(clamped.bannerTitle.length, 140);
  assert.equal(clamped.bannerCtaHref, "/#menu");
});

test("sanitizeSeasonalBannerHref allows safe relative paths and https URLs only", () => {
  assert.equal(sanitizeSeasonalBannerHref(""), "");
  assert.equal(sanitizeSeasonalBannerHref("/#menu"), "/#menu");
  assert.equal(sanitizeSeasonalBannerHref("/calculator"), "/calculator");
  assert.equal(sanitizeSeasonalBannerHref("https://foodbalance.com.ua/"), "https://foodbalance.com.ua/");
  assert.equal(sanitizeSeasonalBannerHref("//evil.example/phish"), "/#menu");
  assert.equal(sanitizeSeasonalBannerHref("javascript:alert(1)"), "/#menu");
  assert.equal(sanitizeSeasonalBannerHref("http://insecure.example"), "/#menu");
  assert.equal(sanitizeSeasonalBannerHref("data:text/html,<script>"), "/#menu");
});

test("isPresetDefaultBannerTitle detects empty and preset defaults", () => {
  assert.equal(isPresetDefaultBannerTitle(""), true);
  assert.equal(isPresetDefaultBannerTitle(SEASONAL_THEME_PRESETS.christmas.defaultBannerTitle), true);
  assert.equal(isPresetDefaultBannerTitle("Мій унікальний текст"), false);
});
