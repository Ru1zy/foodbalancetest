import assert from "node:assert/strict";
import test from "node:test";
import { getNextSaturdayResetUtc, shouldAutoResetForceOpen } from "./ordering-mode.ts";

test("FORCE_OPEN activated on Friday resets at Saturday 23:59 Kyiv (not 12:00 or 23:58)", () => {
  // Dec 11, 2026 18:00 Kyiv (UTC+2 -> 16:00Z)
  const fridayActivated = new Date("2026-12-11T16:00:00Z");
  const expectedReset = new Date("2026-12-12T21:59:00Z"); // Sat Dec 12 23:59 Kyiv (UTC+2)

  assert.equal(getNextSaturdayResetUtc(fridayActivated).toISOString(), expectedReset.toISOString());

  // Saturday 12:00 Kyiv (10:00Z) -> still active
  assert.equal(shouldAutoResetForceOpen(fridayActivated, new Date("2026-12-12T10:00:00Z")), false);
  // Saturday 23:58:59 Kyiv (21:58:59Z) -> still active
  assert.equal(shouldAutoResetForceOpen(fridayActivated, new Date("2026-12-12T21:58:59Z")), false);
  // Saturday 23:59:00 Kyiv (21:59:00Z) -> resets to AUTO
  assert.equal(shouldAutoResetForceOpen(fridayActivated, new Date("2026-12-12T21:59:00Z")), true);
});

test("FORCE_OPEN activated Saturday morning resets same Saturday 23:59 Kyiv; past 23:59 rolls to next week", () => {
  // Saturday Dec 12, 2026 09:00 Kyiv (07:00Z)
  const satMorning = new Date("2026-12-12T07:00:00Z");
  assert.equal(shouldAutoResetForceOpen(satMorning, new Date("2026-12-12T21:58:00Z")), false);
  assert.equal(shouldAutoResetForceOpen(satMorning, new Date("2026-12-12T21:59:00Z")), true);

  // Saturday Dec 12, 2026 23:59:30 Kyiv -> targets Sat Dec 19 23:59 Kyiv
  const satLateNight = new Date("2026-12-12T21:59:30Z");
  assert.equal(
    getNextSaturdayResetUtc(satLateNight).toISOString(),
    "2026-12-19T21:59:00.000Z",
  );
  assert.equal(shouldAutoResetForceOpen(satLateNight, new Date("2026-12-13T10:00:00Z")), false);
});

test("Summer DST (UTC+3) Saturday 23:59 Kyiv maps cleanly to 20:59 UTC", () => {
  // Friday Jul 10, 2026 15:00 Kyiv (12:00Z, UTC+3) -> Sat Jul 11 23:59 Kyiv = 20:59Z
  const summerFri = new Date("2026-07-10T12:00:00Z");
  assert.equal(getNextSaturdayResetUtc(summerFri).toISOString(), "2026-07-11T20:59:00.000Z");
});
