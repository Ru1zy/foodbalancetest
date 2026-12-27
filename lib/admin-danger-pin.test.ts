import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { verifyAdminDangerZonePin } from "./admin-danger-pin.ts";

describe("verifyAdminDangerZonePin", () => {
  it("accepts the default PIN and rejects empty or wrong values", () => {
    assert.equal(verifyAdminDangerZonePin("8420", ""), true);
    assert.equal(verifyAdminDangerZonePin(" 8420 ", ""), true);
    assert.equal(verifyAdminDangerZonePin("0000", ""), false);
    assert.equal(verifyAdminDangerZonePin("", ""), false);
    assert.equal(verifyAdminDangerZonePin(null, ""), false);
    assert.equal(verifyAdminDangerZonePin(undefined, ""), false);
  });

  it("honors ADMIN_DANGER_ZONE_PIN override when provided", () => {
    assert.equal(verifyAdminDangerZonePin("9911", "9911"), true);
    assert.equal(verifyAdminDangerZonePin("8420", "9911"), false);
  });
});
