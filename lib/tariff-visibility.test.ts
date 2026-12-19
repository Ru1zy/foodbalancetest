import assert from "node:assert/strict";
import test from "node:test";
import {
  SUSHKA_TARIFF_NAMES,
  isTariffHidden,
  parseHiddenTariffNames,
  serializeHiddenTariffNames,
  toggleHiddenTariffGroup,
  toggleHiddenTariffName,
} from "./tariff-visibility.ts";

test("parseHiddenTariffNames handles malformed JSON, whitespace, and duplicates", () => {
  assert.deepEqual(parseHiddenTariffNames(null), []);
  assert.deepEqual(parseHiddenTariffNames("not-json"), []);
  assert.deepEqual(parseHiddenTariffNames('{"a":1}'), []);
  assert.deepEqual(
    parseHiddenTariffNames('["  Sushka S ", "", "sushka s", "Slim", 123]'),
    ["Sushka S", "Slim"],
  );
});

test("serializeHiddenTariffNames deduplicates and sorts consistently", () => {
  assert.equal(
    serializeHiddenTariffNames(["Sushka M", "  slim ", "SLIM", "Sushka XS"]),
    JSON.stringify(["slim", "Sushka M", "Sushka XS"]),
  );
});

test("isTariffHidden matches case-insensitively and trims whitespace", () => {
  const hidden = ["Sushka S", "Slim"];
  assert.equal(isTariffHidden("sushka s", hidden), true);
  assert.equal(isTariffHidden("  SLIM  ", hidden), true);
  assert.equal(isTariffHidden("Balance", hidden), false);
  assert.equal(isTariffHidden("", hidden), false);
  assert.equal(isTariffHidden("Sushka S", new Set(hidden)), true);
});

test("toggleHiddenTariffName adds and removes a single tariff cleanly", () => {
  const added = toggleHiddenTariffName(["Slim"], "Sushka M", true);
  assert.deepEqual(added, ["Slim", "Sushka M"]);

  const deduped = toggleHiddenTariffName(added, "sushka m", true);
  assert.deepEqual(deduped, ["Slim", "sushka m"]);

  const removed = toggleHiddenTariffName(deduped, "Sushka M", false);
  assert.deepEqual(removed, ["Slim"]);
});

test("toggleHiddenTariffGroup hides and restores all Sushka tariffs without touching others", () => {
  const hidden = toggleHiddenTariffGroup(["Slim"], SUSHKA_TARIFF_NAMES, true);
  assert.deepEqual(hidden, ["Slim", "Sushka M", "Sushka S", "Sushka XS"]);

  const restored = toggleHiddenTariffGroup(hidden, SUSHKA_TARIFF_NAMES, false);
  assert.deepEqual(restored, ["Slim"]);
});
