import assert from "node:assert/strict";
import test from "node:test";
import {
  getZaporizhzhiaDeliverySector,
  isWithinZaporizhzhiaZone,
  ZAPORIZHZHIA_DELIVERY_SECTORS,
} from "./zaporizhzhia-zone.ts";

test("Zaporizhzhia delivery sectors cover all city districts including full Baburka, Borodok, and Soniachne", () => {
  assert.equal(ZAPORIZHZHIA_DELIVERY_SECTORS.length, 24);

  const inZonePoints: [string, number, number][] = [
    ["Center (Sobornyi Ave)", 47.8388, 35.1396],
    ["Osypenkivskyi", 47.8755, 35.0365],
    ["Borodynskyi (Borodok / Progressyvna)", 47.8890, 35.0550],
    ["Borodynskyi (Tovaryska / Borodynska)", 47.8840, 35.0720],
    ["Soniachne 1 (near Dnipro)", 47.9010, 35.0800],
    ["Soniachne 2-3 (Budivelnykiv)", 47.8940, 35.0150],
    ["Velykyi Luh", 47.9250, 35.0950],
    ["Pavlo-Kichkas", 47.8850, 35.1400],
    ["Baburka 17 mkr (Rubana)", 47.8215, 35.0250],
    ["Baburka 16 mkr", 47.8085, 35.0330],
    ["Baburka 15 mkr", 47.8050, 35.0390],
    ["Baburka Khortytsia residential", 47.8325, 35.0250],
    ["Baburka Svitla / Preobrazhenskoho", 47.8070, 35.0525],
    ["Verkhnia Khortytsia", 47.8520, 35.0200],
    ["Shevchenkivskyi", 47.8300, 35.2400],
    ["Kosmichnyi", 47.7850, 35.2150],
    ["Pivdennyi (Pisky)", 47.7720, 35.1820],
  ];

  for (const [label, lat, lng] of inZonePoints) {
    assert.equal(isWithinZaporizhzhiaZone(lat, lng), true, `${label} should be inside delivery zone`);
    assert.ok(getZaporizhzhiaDeliverySector(lat, lng), `${label} should return a sector name`);
  }
});

test("Zaporizhzhia delivery sectors exclude selo Baburka, airfields, Balabyne, Kushuhum, and other cities", () => {
  const outOfZonePoints: [string, number, number][] = [
    ["Selo Baburka (village)", 47.7845, 35.0600],
    ["Novoslobidka", 47.7980, 35.0120],
    ["Balabyne airfield", 47.7720, 35.2520],
    ["Balabyne village", 47.7450, 35.2200],
    ["Kushuhum", 47.7100, 35.2150],
    ["International Airport", 47.8665, 35.3150],
    ["Stepne", 47.7980, 35.3100],
    ["Natalivka", 47.8380, 35.3450],
    ["Kyiv", 50.4501, 30.5234],
  ];

  for (const [label, lat, lng] of outOfZonePoints) {
    assert.equal(isWithinZaporizhzhiaZone(lat, lng), false, `${label} should be outside delivery zone`);
  }
});
