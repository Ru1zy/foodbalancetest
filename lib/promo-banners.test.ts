import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getActivePromoBannerSlides,
  parsePromoBannersConfig,
  sanitizePromoBannerHref,
  sanitizePromoBannerImageUrl,
  sanitizePromoBannersConfig,
} from "./promo-banners.ts";

describe("promo-banners helpers", () => {
  it("sanitizes hrefs and image URLs safely", () => {
    assert.equal(sanitizePromoBannerHref("/#tariffs"), "/#tariffs");
    assert.equal(sanitizePromoBannerHref("/?pkg=Test"), "/?pkg=Test");
    assert.equal(sanitizePromoBannerHref("https://instagram.com/foodbalance"), "https://instagram.com/foodbalance");
    assert.equal(sanitizePromoBannerHref("javascript:alert(1)"), "");
    assert.equal(sanitizePromoBannerHref("//evil.com/x"), "");

    assert.equal(sanitizePromoBannerImageUrl("https://cdn.example.com/a.jpg"), "https://cdn.example.com/a.jpg");
    assert.equal(sanitizePromoBannerImageUrl("/uploads/a.jpg"), "/uploads/a.jpg");
    assert.equal(sanitizePromoBannerImageUrl("data:text/html,<script>"), null);
    assert.equal(sanitizePromoBannerImageUrl("//evil.com/a.jpg"), null);
  });

  it("parses and sanitizes config with defaults and bounds", () => {
    const empty = parsePromoBannersConfig(null);
    assert.equal(empty.enabled, false);
    assert.deepEqual(empty.slides, []);

    const sanitized = sanitizePromoBannersConfig({
      enabled: true,
      autoplaySeconds: 99,
      slides: [
        {
          id: "dup",
          enabled: true,
          badge: "  🎄 Новий рік ",
          title: "Новорічні бокси",
          subtitle: "S та M",
          imageUrl: "https://cdn.example.com/box.jpg",
          imageFit: "cover",
          ctaLabel: "Замовити",
          ctaHref: "/#tariffs",
          theme: "rose",
        },
        {
          id: "dup",
          enabled: true,
          title: "",
          subtitle: "",
          imageUrl: null,
          theme: "unknown-theme",
        },
        {
          id: "disabled-1",
          enabled: false,
          title: "Прихований",
        },
      ],
    });

    assert.equal(sanitized.enabled, true);
    assert.equal(sanitized.autoplaySeconds, 20);
    assert.equal(sanitized.slides.length, 3);
    assert.equal(sanitized.slides[0].badge, "🎄 Новий рік");
    assert.equal(sanitized.slides[1].id, "dup-2");
    assert.equal(sanitized.slides[1].theme, "emerald");

    const active = getActivePromoBannerSlides(sanitized);
    assert.equal(active.length, 1);
    assert.equal(active[0].id, "dup");

    assert.deepEqual(getActivePromoBannerSlides({ ...sanitized, enabled: false }), []);
  });
});
