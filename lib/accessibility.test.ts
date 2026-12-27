import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ACCESSIBILITY_PREFS,
  isDefaultAccessibilityPrefs,
  parseAccessibilityPrefs,
  sanitizeAccessibilityPrefs,
} from "./accessibility.ts";

describe("accessibility preferences", () => {
  it("falls back to defaults on null, empty, or corrupt JSON", () => {
    assert.deepEqual(parseAccessibilityPrefs(null), DEFAULT_ACCESSIBILITY_PREFS);
    assert.deepEqual(parseAccessibilityPrefs(""), DEFAULT_ACCESSIBILITY_PREFS);
    assert.deepEqual(parseAccessibilityPrefs("{broken"), DEFAULT_ACCESSIBILITY_PREFS);
  });

  it("sanitizes valid and invalid values accurately", () => {
    const valid = parseAccessibilityPrefs(
      JSON.stringify({ fontScale: "xlarge", highContrast: true, reduceMotion: true }),
    );
    assert.deepEqual(valid, {
      fontScale: "xlarge",
      highContrast: true,
      reduceMotion: true,
    });
    assert.equal(isDefaultAccessibilityPrefs(valid), false);

    const invalidScale = sanitizeAccessibilityPrefs({
      fontScale: "huge",
      highContrast: 0,
      reduceMotion: "",
    });
    assert.deepEqual(invalidScale, DEFAULT_ACCESSIBILITY_PREFS);
    assert.equal(isDefaultAccessibilityPrefs(invalidScale), true);
  });
});
