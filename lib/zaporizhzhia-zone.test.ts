import assert from "node:assert/strict";
import test from "node:test";
import {
  getZaporizhzhiaDeliverySector,
  isWithinZaporizhzhiaZone,
  ZAPORIZHZHIA_DELIVERY_SECTORS,
  ZAPORIZHZHIA_ZONE_OUTLINES,
} from "./zaporizhzhia-zone.ts";

test("Zaporizhzhia delivery sectors cover all city districts, Doslidna, Krynychky, Baburka, Borodok, Soniachne, and Volodymyrivske", () => {
  assert.equal(ZAPORIZHZHIA_DELIVERY_SECTORS.length, 28);
  assert.equal(ZAPORIZHZHIA_ZONE_OUTLINES.length, 4);

  const inZonePoints: [string, number, number][] = [
    ["Center (Sobornyi Ave)", 47.8388, 35.1396],
    ["Epicentr K / Zaporizka 1V", 47.8180, 35.1500],
    ["Voznesenivskyi Uzviz (filled seam)", 47.8340, 35.1500],
    ["Osypenkivskyi", 47.8755, 35.0365],
    ["Roboche Selyshche (Zhytnia, filled seam)", 47.8710, 35.0160],
    ["Borodynskyi (Borodok / Progressyvna)", 47.8890, 35.0550],
    ["Borodynskyi (Tovaryska / Borodynska)", 47.8840, 35.0720],
    ["Pivkolo (Tyrazhna, filled seam)", 47.8905, 35.0470],
    ["Soniachne 1 (near Dnipro)", 47.9010, 35.0800],
    ["Soniachne 2-3 (Budivelnykiv)", 47.8940, 35.0150],
    ["Volodymyrivske (center)", 47.9269, 35.0719],
    ["Volodymyrivske (vul. Shkilna 18)", 47.9260, 35.0820],
    ["Volodymyrivske (vul. Vasylia Stusa south)", 47.9135, 35.0700],
    ["Volodymyrivske (vul. Vyshneva west)", 47.9250, 35.0620],
    ["Velykyi Luh", 47.9250, 35.0950],
    ["Pavlo-Kichkas", 47.8850, 35.1400],
    ["Baburka 17 mkr (Rubana)", 47.8215, 35.0250],
    ["Baburka 16 mkr", 47.8085, 35.0330],
    ["Baburka 15 mkr", 47.8050, 35.0390],
    ["Baburka Khortytsia residential", 47.8325, 35.0250],
    ["Baburka Svitla / Preobrazhenskoho", 47.8070, 35.0525],
    ["Verkhnia Khortytsia", 47.8520, 35.0200],
    ["Shevchenkivskyi", 47.8300, 35.2400],
    ["Teplychne", 47.8726, 35.2692],
    ["Levanevskoho (H-15 approach)", 47.8725, 35.2925],
    ["Krynychky (vul. Pikhotna)", 47.8805, 35.2980],
    ["Donetske Shose at Krynychky", 47.8785, 35.3025],
    ["Kosmichnyi (north)", 47.7850, 35.2150],
    ["Kosmichnyi (Evropeiska)", 47.7755, 35.2145],
    ["Kosmichnyi (south near M-18)", 47.7775, 35.2260],
    ["Mykolaivka (Kulturna)", 47.7750, 35.2030],
    ["Vynogradna Balka", 47.7718, 35.2220],
    ["Doslidna Stantsiya (center)", 47.7685, 35.2065],
    ["Doslidna Stantsiya (WOG / Barykadna)", 47.7625, 35.2065],
    ["Doslidna Stantsiya (vul. Barykadna south)", 47.7575, 35.2055],
    ["Doslidna Stantsiya (east street)", 47.7715, 35.2360],
    ["Pivdennyi (Pisky)", 47.7720, 35.1820],
    ["4th Pivdennyi (vul. Steshenka)", 47.7655, 35.1930],
    ["2nd Pivdennyi (filled seam)", 47.7830, 35.1850],
  ];

  for (const [label, lat, lng] of inZonePoints) {
    assert.equal(isWithinZaporizhzhiaZone(lat, lng), true, `${label} should be inside delivery zone`);
    const sector = getZaporizhzhiaDeliverySector(lat, lng);
    assert.ok(sector, `${label} should return a sector name`);
    if (!label.startsWith("Soniachne")) {
      assert.equal(sector.includes("Сонячне"), false, `${label} should not be tagged as Soniachne`);
    }
    if (!label.startsWith("Volodymyrivske")) {
      assert.equal(sector.includes("Володимирівське"), false, `${label} should not be tagged as Volodymyrivske`);
    }
  }
});

test("Zaporizhzhia delivery sectors exclude selo Baburka, Airport runways, Matviivka, Balabyne, Kushuhum, and other cities", () => {
  const outOfZonePoints: [string, number, number][] = [
    ["Selo Baburka (village)", 47.7845, 35.0600],
    ["Novoslobidka", 47.7980, 35.0120],
    ["Balabyne airfield", 47.7720, 35.2520],
    ["Balabyne north edge (Zaporizka 83)", 47.7540, 35.2100],
    ["Balabyne Vodokanal (Myru 238)", 47.7568, 35.2140],
    ["Balabyne village", 47.7450, 35.2200],
    ["Kushuhum", 47.7100, 35.2150],
    ["International Airport Terminal", 47.8685, 35.3080],
    ["International Airport Runway", 47.8665, 35.3150],
    ["Matviivka", 47.8950, 35.2750],
    ["Stepne", 47.7980, 35.3100],
    ["Natalivka", 47.8380, 35.3450],
    ["Shyrokivske (north of Volodymyrivske)", 47.9430, 35.0600],
    ["Fields west of Volodymyrivske", 47.9260, 35.0400],
    ["Kyiv", 50.4501, 30.5234],
  ];

  for (const [label, lat, lng] of outOfZonePoints) {
    assert.equal(isWithinZaporizhzhiaZone(lat, lng), false, `${label} should be outside delivery zone`);
  }
});
