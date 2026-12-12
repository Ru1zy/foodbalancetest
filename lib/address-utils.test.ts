import assert from "node:assert/strict";
import test from "node:test";
import {
  formatCombinedAddresses,
  mergeCheckoutAddressIntoSaved,
  parseUserAddresses,
} from "./address-utils.ts";

test("parseUserAddresses splits on whitespace-bounded slash and preserves house numbers", () => {
  assert.deepEqual(
    parseUserAddresses("вул. Соборна, 14/2 / пр. Металургів, 5"),
    {
      primary: "вул. Соборна, 14/2",
      secondary: "пр. Металургів, 5",
    },
  );

  assert.deepEqual(parseUserAddresses("вул. Перемоги, 14/2"), {
    primary: "вул. Перемоги, 14/2",
    secondary: "",
  });

  assert.deepEqual(parseUserAddresses(null), {
    primary: "",
    secondary: "",
  });
});

test("formatCombinedAddresses handles single and dual addresses", () => {
  assert.equal(
    formatCombinedAddresses("вул. Соборна, 14", "пр. Металургів, 5"),
    "вул. Соборна, 14 / пр. Металургів, 5",
  );
  assert.equal(formatCombinedAddresses("вул. Соборна, 14", ""), "вул. Соборна, 14");
  assert.equal(formatCombinedAddresses("", "пр. Металургів, 5"), "пр. Металургів, 5");
  assert.equal(formatCombinedAddresses(" ", " "), "");
});

test("mergeCheckoutAddressIntoSaved keeps saved secondary address intact", () => {
  const saved = "вул. Соборна, 14 / пр. Металургів, 5";

  // Picking primary at checkout preserves both
  assert.equal(
    mergeCheckoutAddressIntoSaved(saved, "вул. Соборна, 14"),
    "вул. Соборна, 14 / пр. Металургів, 5",
  );

  // Picking secondary at checkout preserves both (does not lose primary!)
  assert.equal(
    mergeCheckoutAddressIntoSaved(saved, "пр. Металургів, 5"),
    "вул. Соборна, 14 / пр. Металургів, 5",
  );

  // Typing a new primary address updates primary while retaining secondary
  assert.equal(
    mergeCheckoutAddressIntoSaved(saved, "вул. Незалежної України, 21"),
    "вул. Незалежної України, 21 / пр. Металургів, 5",
  );

  // When no secondary exists, returns checkout address
  assert.equal(
    mergeCheckoutAddressIntoSaved("вул. Стара, 1", "вул. Нова, 2"),
    "вул. Нова, 2",
  );
});
