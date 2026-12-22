import test from "node:test";
import assert from "node:assert/strict";
import {
  computeMergedUserProfile,
  isGenericDisplayName,
  isPlaceholderPhone,
  type MergeableUserFields,
} from "./user-merge-logic.ts";

function makeUser(overrides: Partial<MergeableUserFields>): MergeableUserFields {
  return {
    id: "u1",
    phone: "0933529358",
    name: "Журавльова Катерина",
    chatId: null,
    email: null,
    googleId: null,
    avatarUrl: null,
    address: null,
    defaultPackage: null,
    defaultCutlery: null,
    notes: null,
    trialUsed: false,
    ...overrides,
  };
}

test("isPlaceholderPhone detects telegram, legacy tg_, and google placeholders", () => {
  assert.equal(isPlaceholderPhone("telegram-user:528566295"), true);
  assert.equal(isPlaceholderPhone("tg_12345"), true);
  assert.equal(isPlaceholderPhone("google_108467906379373531991"), true);
  assert.equal(isPlaceholderPhone(""), true);
  assert.equal(isPlaceholderPhone("0933529358"), false);
});

test("isGenericDisplayName detects fallback names", () => {
  assert.equal(isGenericDisplayName("Telegram User"), true);
  assert.equal(isGenericDisplayName("Google User"), true);
  assert.equal(isGenericDisplayName("   "), true);
  assert.equal(isGenericDisplayName("Журавльова Катерина"), false);
});

test("computeMergedUserProfile merges guest phone/address/notes into TG shell preserving full name", () => {
  const tgShell = makeUser({
    id: "tg-1",
    phone: "telegram-user:528566295",
    name: "Katya",
    chatId: "528566295",
    trialUsed: false,
  });
  const guest = makeUser({
    id: "guest-1",
    phone: "0933529358",
    name: "Журавльова Катерина",
    chatId: null,
    address: "вул. Патріотична, буд. 64б",
    defaultPackage: "Balance",
    defaultCutlery: "0",
    notes: "Домофон не працює",
    trialUsed: true,
  });

  const merged = computeMergedUserProfile(tgShell, guest, {
    preferSourceNameIfTargetHasPlaceholderPhone: true,
  });

  assert.equal(merged.phone, "0933529358");
  assert.equal(merged.name, "Журавльова Катерина");
  assert.equal(merged.chatId, "528566295");
  assert.equal(merged.address, "вул. Патріотична, буд. 64б");
  assert.equal(merged.defaultPackage, "Balance");
  assert.equal(merged.defaultCutlery, "0");
  assert.equal(merged.notes, "Домофон не працює");
  assert.equal(merged.trialUsed, true);
});

test("computeMergedUserProfile keeps primary fields and combines distinct notes in admin merge", () => {
  const primary = makeUser({
    id: "main",
    phone: "0671112233",
    name: "Олена Коваленко",
    chatId: "111111",
    email: null,
    googleId: null,
    address: "пр. Соборний, 10",
    notes: "Без цибулі",
    trialUsed: false,
  });
  const duplicate = makeUser({
    id: "dup",
    phone: "google_999",
    name: "Olena K",
    chatId: null,
    email: "olena@gmail.com",
    googleId: "999",
    avatarUrl: "https://example.com/a.jpg",
    address: "вул. Перемоги, 5",
    notes: "Передзвонити за 10 хв",
    trialUsed: true,
  });

  const merged = computeMergedUserProfile(primary, duplicate);

  assert.equal(merged.phone, "0671112233");
  assert.equal(merged.name, "Олена Коваленко");
  assert.equal(merged.chatId, "111111");
  assert.equal(merged.email, "olena@gmail.com");
  assert.equal(merged.googleId, "999");
  assert.equal(merged.avatarUrl, "https://example.com/a.jpg");
  assert.equal(merged.address, "пр. Соборний, 10");
  assert.equal(merged.notes, "Без цибулі\nПередзвонити за 10 хв");
  assert.equal(merged.trialUsed, true);
});

test("computeMergedUserProfile keeps email and googleId pair coherent when primary already has Google", () => {
  const primary = makeUser({
    id: "main",
    email: "primary@gmail.com",
    googleId: "g-primary",
  });
  const duplicate = makeUser({
    id: "dup",
    email: "dup@gmail.com",
    googleId: "g-dup",
  });

  const merged = computeMergedUserProfile(primary, duplicate);
  assert.equal(merged.email, "primary@gmail.com");
  assert.equal(merged.googleId, "g-primary");
});
