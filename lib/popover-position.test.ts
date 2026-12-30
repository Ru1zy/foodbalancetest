import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clampPopoverCoords } from "./popover-position.ts";

describe("clampPopoverCoords", () => {
  it("aligns right-anchored desktop popover cleanly below button", () => {
    const coords = clampPopoverCoords({
      anchorRect: { top: 20, bottom: 56, left: 1100, right: 1180 },
      menuWidth: 288,
      menuHeight: 340,
      viewportWidth: 1440,
      viewportHeight: 900,
      placement: "down",
      align: "right",
    });

    assert.equal(coords.left, 1180 - 288);
    assert.equal(coords.top, 64);
    assert.equal(coords.maxHeight, 900 - 64 - 12);
  });

  it("clamps left edge inside viewport on mobile when A++ enlarges menu width", () => {
    // 390px phone with moon button ending at x=290 and menu scaled to 360px (18rem * 1.25)
    const coords = clampPopoverCoords({
      anchorRect: { top: 16, bottom: 48, left: 258, right: 290 },
      menuWidth: 360,
      menuHeight: 420,
      viewportWidth: 390,
      viewportHeight: 844,
      placement: "down",
      align: "right",
    });

    assert.equal(coords.left, 12);
    assert.equal(coords.top, 56);
    assert.equal(coords.maxHeight, 844 - 56 - 12);
  });

  it("positions left-aligned 'up' popover above trigger and clamps inside viewport", () => {
    const coords = clampPopoverCoords({
      anchorRect: { top: 720, bottom: 756, left: 8, right: 44 },
      menuWidth: 256,
      menuHeight: 300,
      viewportWidth: 1280,
      viewportHeight: 800,
      placement: "up",
      align: "left",
    });

    assert.equal(coords.left, 12);
    assert.equal(coords.top, 720 - 8 - 300);
    assert.equal(coords.maxHeight, 720 - 8 - 12);
  });

  it("clamps effective width and right edge on very narrow viewports", () => {
    const coords = clampPopoverCoords({
      anchorRect: { top: 12, bottom: 44, left: 280, right: 312 },
      menuWidth: 360,
      menuHeight: 280,
      viewportWidth: 320,
      viewportHeight: 600,
      placement: "down",
      align: "right",
    });

    // effectiveWidth = 320 - 24 = 296, maxLeft = 12
    assert.equal(coords.left, 12);
    assert.equal(coords.top, 52);
    assert.equal(coords.maxHeight, 600 - 52 - 12);
  });

  it("falls back below trigger when 'up' placement has tiny space above", () => {
    const coords = clampPopoverCoords({
      anchorRect: { top: 40, bottom: 76, left: 16, right: 52 },
      menuWidth: 240,
      menuHeight: 260,
      viewportWidth: 390,
      viewportHeight: 700,
      placement: "up",
      align: "left",
    });

    assert.equal(coords.top, 84);
    assert.equal(coords.left, 16);
    assert.equal(coords.maxHeight, 700 - 84 - 12);
  });
});
