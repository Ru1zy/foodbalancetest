import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DNIPRO_CENTER,
  getDniproDeliverySector,
  isWithinDniproZone,
} from "./dnipro-zone.ts";
import { searchLocalDniproStreets } from "./dnipro-streets.ts";
import {
  createCheckoutSchema,
  isUnsupportedDeliveryCity,
} from "./validations.ts";
import {
  DNIPRO_ORDER_TAG,
  extractOrderCityId,
  prependCityOrderTag,
} from "./cities.ts";

describe("Dnipro delivery zone, streets, and city-aware validation", () => {
  it("accepts core Dnipro Right Bank, Left Bank, and Samarskyi districts", () => {
    // Center (Most-City / Yavornytskoho)
    assert.equal(isWithinDniproZone(DNIPRO_CENTER[0], DNIPRO_CENTER[1]), true);
    assert.ok(getDniproDeliverySector(48.4647, 35.0462));
    // Peremoha microdistrict
    assert.equal(isWithinDniproZone(48.423, 35.064), true);
    // Topolia microdistrict
    assert.equal(isWithinDniproZone(48.404, 35.022), true);
    // Parus / Pokrovskyi
    assert.equal(isWithinDniproZone(48.478, 34.918), true);
    // Slobozhanskyi / Kalynova (Left Bank)
    assert.equal(isWithinDniproZone(48.512, 35.075), true);
    // Livoberezhnyi-3
    assert.equal(isWithinDniproZone(48.532, 35.028), true);
    // Prydniprovsk (Samarskyi)
    assert.equal(isWithinDniproZone(48.402, 35.134), true);
    // Naberezhna Zavodska / Old Bridge (previously split by hand-drawn seam)
    assert.equal(isWithinDniproZone(48.4815, 35.002), true);
    // Pivdenna / Daleka / Lotsmanska (south-east Right Bank)
    assert.equal(isWithinDniproZone(48.395, 35.091), true);
    // Diivka / Taromske (far west Right Bank)
    assert.equal(isWithinDniproZone(48.472, 34.815), true);
  });

  it("excludes Zaporizhzhia, Kamianske, Samar (Novomoskovsk), and Pidhorodne", () => {
    // Zaporizhzhia center
    assert.equal(isWithinDniproZone(47.8388, 35.1396), false);
    // Kamianske
    assert.equal(isWithinDniproZone(48.511, 34.612), false);
    // Samar (Novomoskovsk)
    assert.equal(isWithinDniproZone(48.634, 35.252), false);
    // Pidhorodne (north of Dnipro)
    assert.equal(isWithinDniproZone(48.582, 35.106), false);
  });

  it("matches modern Dnipro streets and historical aliases with house numbers", () => {
    const byAlias = searchLocalDniproStreets("Карла Маркса 50");
    assert.equal(byAlias[0]?.road, "просп. Дмитра Яворницького");
    assert.equal(byAlias[0]?.houseNumber, "50");
    assert.equal(byAlias[0]?.name, "просп. Дмитра Яворницького, 50");

    const byModern = searchLocalDniproStreets("Слобожанський 12");
    assert.equal(byModern[0]?.road, "просп. Слобожанський");
    assert.equal(byModern[0]?.houseNumber, "12");

    const byGagarina = searchLocalDniproStreets("Гагаріна");
    assert.equal(byGagarina[0]?.road, "просп. Науки");
  });

  it("validates addresses per active city without false positives on local streets", () => {
    // Zaporizhzhia mode rejects Dnipro, accepts Zaporizhzhia
    assert.equal(isUnsupportedDeliveryCity("м. Дніпро, просп. Яворницького 50", "zaporizhzhia"), true);
    assert.equal(isUnsupportedDeliveryCity("м. Запоріжжя, пр. Соборний 142", "zaporizhzhia"), false);

    // Dnipro mode accepts Dnipro & local street "вул. Запорізьке шосе", rejects Zaporizhzhia & Kyiv
    assert.equal(isUnsupportedDeliveryCity("м. Дніпро, просп. Дмитра Яворницького 50", "dnipro"), false);
    assert.equal(isUnsupportedDeliveryCity("вул. Запорізьке шосе, 40", "dnipro"), false);
    assert.equal(isUnsupportedDeliveryCity("м. Запоріжжя, пр. Соборний 142", "dnipro"), true);
    assert.equal(isUnsupportedDeliveryCity("м. Кам'янське, пр. Свободи 10", "dnipro"), true);

    const dniproSchema = createCheckoutSchema("dnipro");
    const ok = dniproSchema.safeParse({
      name: "Олександр Коваленко",
      phone: "0671234567",
      address: "м. Дніпро, просп. Дмитра Яворницького, 50",
      comment: "",
      cutlery: 1,
      paymentMethod: "cash",
    });
    assert.equal(ok.success, true);
  });

  it("tags Dnipro orders cleanly without modifying Zaporizhzhia orders", () => {
    assert.equal(prependCityOrderTag("без цибулі", "zaporizhzhia"), "без цибулі");
    assert.equal(prependCityOrderTag("", "zaporizhzhia"), null);
    assert.equal(prependCityOrderTag("без цибулі", "dnipro"), `${DNIPRO_ORDER_TAG} без цибулі`);
    assert.equal(prependCityOrderTag("", "dnipro"), DNIPRO_ORDER_TAG);
    assert.equal(extractOrderCityId(`${DNIPRO_ORDER_TAG} тест`, {}), "dnipro");
    assert.equal(extractOrderCityId("", { city: "dnipro" }), "dnipro");
    assert.equal(extractOrderCityId("звичайне замовлення", {}), "zaporizhzhia");
  });
});
