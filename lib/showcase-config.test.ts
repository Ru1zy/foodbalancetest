import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DELIVERY_SHOWCASE, parseDeliveryShowcaseConfig } from "./showcase-config.ts";

test("parseDeliveryShowcaseConfig falls back to defaults on empty or invalid JSON", () => {
  assert.deepEqual(parseDeliveryShowcaseConfig(null), DEFAULT_DELIVERY_SHOWCASE);
  assert.deepEqual(parseDeliveryShowcaseConfig("{broken"), DEFAULT_DELIVERY_SHOWCASE);
});

test("parseDeliveryShowcaseConfig merges custom card overrides cleanly", () => {
  const raw = JSON.stringify({
    heading: "Наші бокси щодня",
    items: [
      {
        id: "sealed-boxes",
        image: "/uploads/custom-box.jpg",
        tag: "🔥 Нове пакування",
        title: "Крафт-набір",
        description: "Новий опис боксу",
      },
    ],
  });

  const parsed = parseDeliveryShowcaseConfig(raw);
  assert.equal(parsed.heading, "Наші бокси щодня");
  assert.equal(parsed.badge, DEFAULT_DELIVERY_SHOWCASE.badge);
  assert.equal(parsed.items.length, 4);
  assert.equal(parsed.items[0].image, "/uploads/custom-box.jpg");
  assert.equal(parsed.items[0].title, "Крафт-набір");
  assert.equal(parsed.items[1].title, DEFAULT_DELIVERY_SHOWCASE.items[1].title);
});
