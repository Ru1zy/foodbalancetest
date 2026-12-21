import assert from "node:assert/strict";
import test from "node:test";
import { resolveSubscriptionContact } from "./subscription-contact.ts";

test("rejects telegram/google placeholder and empty phones when not submitted", () => {
  for (const existingPhone of ["telegram-user:528566295", "tg_12345", "google_abc", "", null]) {
    const res = resolveSubscriptionContact({
      existingName: "Katya",
      existingPhone,
    });
    assert.equal(res.ok, false, `Expected failure for existingPhone=${String(existingPhone)}`);
    if (!res.ok) {
      assert.equal(res.field, "phone");
    }
  }
});

test("rejects submitted empty phone even if existingPhone is valid", () => {
  const res = resolveSubscriptionContact({
    submittedName: "Katya",
    submittedPhone: "",
    existingName: "Katya",
    existingPhone: "0661234567",
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.field, "phone");
  }
});

test("rejects invalid or dummy phones even if existingPhone is valid", () => {
  for (const badPhone of ["123", "0500000000", "0111234567", "telegram-user:528566295"]) {
    const res = resolveSubscriptionContact({
      submittedName: "Олена Коваленко",
      submittedPhone: badPhone,
      existingName: "Олена Коваленко",
      existingPhone: "0661234567",
    });
    assert.equal(res.ok, false, `Expected failure for badPhone=${badPhone}`);
    if (!res.ok) {
      assert.equal(res.field, "phone");
    }
  }
});

test("normalizes Ukrainian phone and tracks nameChanged/phoneChanged accurately", () => {
  const res = resolveSubscriptionContact({
    submittedName: "  Катерина Іваненко  ",
    submittedPhone: "+380 (66) 123-45-67",
    existingName: "Katya",
    existingPhone: "telegram-user:528566295",
  });
  assert.deepEqual(res, {
    ok: true,
    name: "Катерина Іваненко",
    phone: "0661234567",
    nameChanged: true,
    phoneChanged: true,
  });

  const unchanged = resolveSubscriptionContact({
    submittedName: "Катерина Іваненко",
    submittedPhone: "+380 66 123 45 67",
    existingName: "Катерина Іваненко",
    existingPhone: "0661234567",
  });
  assert.deepEqual(unchanged, {
    ok: true,
    name: "Катерина Іваненко",
    phone: "0661234567",
    nameChanged: false,
    phoneChanged: false,
  });
});

test("rejects nicknames and empty names and accepts real names", () => {
  for (const badName of ["241.", "user_123", "", "   ", "qwrtypsdf"]) {
    const res = resolveSubscriptionContact({
      submittedName: badName,
      submittedPhone: "0661234567",
      existingName: "Катерина",
      existingPhone: "0661234567",
    });
    assert.equal(res.ok, false, `Expected failure for badName="${badName}"`);
    if (!res.ok) {
      assert.equal(res.field, "name");
    }
  }

  for (const goodName of ["Катерина Іваненко", "Katya"]) {
    const res = resolveSubscriptionContact({
      submittedName: goodName,
      submittedPhone: "0661234567",
    });
    assert.equal(res.ok, true, `Expected success for goodName="${goodName}"`);
  }
});

test("falls back to existing profile name and phone when submitted fields are undefined", () => {
  const res = resolveSubscriptionContact({
    existingName: "Катерина Іваненко",
    existingPhone: "380671234567",
  });
  assert.deepEqual(res, {
    ok: true,
    name: "Катерина Іваненко",
    phone: "0671234567",
    nameChanged: false,
    phoneChanged: false,
  });
});
