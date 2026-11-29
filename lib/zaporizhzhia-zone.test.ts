import assert from "node:assert/strict";
import test from "node:test";
import { isWithinZaporizhzhiaZone, ZAPORIZHZHIA_DELIVERY_POLYGON } from "./zaporizhzhia-zone.ts";

test("Zaporizhzhia boundary polygon includes all main city districts", () => {
  assert.ok(ZAPORIZHZHIA_DELIVERY_POLYGON.length >= 200);

  const inCityPoints: [string, number, number][] = [
    ["Center (Sobornyi Ave)", 47.8388, 35.1396],
    ["Osypenkivskyi (Zvenyhorodska)", 47.8840, 35.0080],
    ["Borodynskyi", 47.8820, 35.0750],
    ["Pavlo-Kichkas", 47.8850, 35.1400],
    ["Khortytskyi microdistrict (Entuziastiv)", 47.8100, 35.0400],
    ["Verkhnia Khortytsia", 47.8520, 35.0250],
    ["Shevchenkivskyi", 47.8300, 35.2400],
    ["Kosmichnyi", 47.7950, 35.2100],
    ["Pivdennyi (Pisky)", 47.7720, 35.1820],
  ];

  for (const [label, lat, lng] of inCityPoints) {
    assert.equal(isWithinZaporizhzhiaZone(lat, lng), true, `${label} should be inside delivery zone`);
  }
});

test("Zaporizhzhia boundary polygon excludes surrounding villages and suburbs", () => {
  const outOfCityPoints: [string, number, number][] = [
    ["Selo Baburka (village)", 47.7845, 35.0600],
    ["Novoslobidka", 47.7980, 35.0120],
    ["Soniachne village", 47.8930, 34.9960],
    ["Balabyne", 47.7450, 35.2200],
    ["Kushuhum", 47.7100, 35.2150],
    ["Stepne", 47.7980, 35.3100],
    ["Natalivka", 47.8380, 35.3450],
    ["Kyiv", 50.4501, 30.5234],
  ];

  for (const [label, lat, lng] of outOfCityPoints) {
    assert.equal(isWithinZaporizhzhiaZone(lat, lng), false, `${label} should be outside delivery zone`);
  }
});
