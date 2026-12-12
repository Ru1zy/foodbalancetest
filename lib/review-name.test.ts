import assert from "node:assert/strict";
import test from "node:test";
import {
  extractReviewFirstName,
  normalizeReviewDisplayName,
  resolveReviewPublicName,
} from "./review-name.ts";

test("extractReviewFirstName extracts only first word and falls back safely", () => {
  assert.equal(extractReviewFirstName("Юнія Ренан"), "Юнія");
  assert.equal(extractReviewFirstName("  Коваленко,   Олена  "), "Коваленко");
  assert.equal(extractReviewFirstName("Влад"), "Влад");
  assert.equal(extractReviewFirstName("   "), "Клієнт");
  assert.equal(extractReviewFirstName(null), "Клієнт");
});

test("resolveReviewPublicName prioritizes custom displayName over extracted first name", () => {
  assert.equal(resolveReviewPublicName("Юнія С.", "Юнія Ренан"), "Юнія С.");
  assert.equal(resolveReviewPublicName(null, "Юнія Ренан"), "Юнія");
  assert.equal(resolveReviewPublicName("   ", "Марія Федоренко"), "Марія");
  assert.equal(normalizeReviewDisplayName("  Олена   К. "), "Олена К.");
  assert.equal(normalizeReviewDisplayName("   "), null);
});
