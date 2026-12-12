import assert from "node:assert/strict";
import test from "node:test";
import {
  createDeliveryTracker,
  isTransientTelegramStatus,
  sendTelegramJsonWithTracker,
  telegramApiFetch,
} from "./telegram-fetch.ts";

const noopSleep = async () => {};

test("isTransientTelegramStatus classifies 429 and 5xx as transient and 400/403 as permanent", () => {
  assert.equal(isTransientTelegramStatus(429), true);
  assert.equal(isTransientTelegramStatus(500), true);
  assert.equal(isTransientTelegramStatus(502), true);
  assert.equal(isTransientTelegramStatus(503), true);
  assert.equal(isTransientTelegramStatus(400), false);
  assert.equal(isTransientTelegramStatus(401), false);
  assert.equal(isTransientTelegramStatus(403), false);
  assert.equal(isTransientTelegramStatus(404), false);
});

test("telegramApiFetch retries on network ConnectTimeoutError and succeeds on attempt 2", async () => {
  let calls = 0;
  const delays: number[] = [];

  const response = await telegramApiFetch(
    "https://api.telegram.org/botTEST/sendMessage",
    { method: "POST", body: "{}" },
    {
      baseDelayMs: 100,
      sleepImpl: async (ms) => {
        delays.push(ms);
      },
      fetchImpl: (async () => {
        calls++;
        if (calls === 1) {
          throw new TypeError("fetch failed (ConnectTimeoutError)");
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch,
    },
  );

  assert.equal(response.ok, true);
  assert.equal(calls, 2);
  assert.deepEqual(delays, [100]);
});

test("telegramApiFetch retries on 429 respecting retry_after and on 503", async () => {
  let calls = 0;
  const delays: number[] = [];

  const response = await telegramApiFetch(
    "https://api.telegram.org/botTEST/sendMessage",
    { method: "POST", body: "{}" },
    {
      maxAttempts: 3,
      baseDelayMs: 50,
      sleepImpl: async (ms) => {
        delays.push(ms);
      },
      fetchImpl: (async () => {
        calls++;
        if (calls === 1) {
          return new Response(
            JSON.stringify({ ok: false, parameters: { retry_after: 1 } }),
            { status: 429 },
          );
        }
        if (calls === 2) {
          return new Response("Service Unavailable", { status: 503 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch,
    },
  );

  assert.equal(response.ok, true);
  assert.equal(calls, 3);
  assert.deepEqual(delays, [1000, 100]);
});

test("telegramApiFetch does NOT retry permanent 403 or 400 errors", async () => {
  for (const status of [400, 403]) {
    let calls = 0;
    const response = await telegramApiFetch(
      "https://api.telegram.org/botTEST/sendMessage",
      { method: "POST", body: "{}" },
      {
        sleepImpl: noopSleep,
        fetchImpl: (async () => {
          calls++;
          return new Response("Forbidden: bot was blocked", { status });
        }) as typeof fetch,
      },
    );

    assert.equal(response.status, status);
    assert.equal(calls, 1);
  }
});

test("TelegramDeliveryTracker deduplicates delivered recipients across outbox retries", async () => {
  const sentToChats: string[] = [];
  let fail300333050 = true;

  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || "{}")) as { chat_id: string };
    sentToChats.push(body.chat_id);
    if (body.chat_id === "300333050" && fail300333050) {
      throw new TypeError("ConnectTimeoutError");
    }
    if (body.chat_id === "blocked_user") {
      return new Response("Forbidden: bot was blocked by the user", { status: 403 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  // Pass 1: 111 & 222 succeed, 300333050 exhausts retries transiently, blocked_user is permanent 403
  const tracker1 = createDeliveryTracker();
  const recipients = ["111", "222", "300333050", "blocked_user"];
  for (const chatId of recipients) {
    await sendTelegramJsonWithTracker(
      "https://api.telegram.org/botTEST/sendMessage",
      { chat_id: chatId, text: "hi" },
      `admin:${chatId}`,
      tracker1,
      { maxAttempts: 2, baseDelayMs: 0, sleepImpl: noopSleep, fetchImpl: mockFetch },
    );
  }

  assert.equal(tracker1.deliveredKeys.has("admin:111"), true);
  assert.equal(tracker1.deliveredKeys.has("admin:222"), true);
  assert.equal(tracker1.deliveredKeys.has("admin:300333050"), false);
  assert.equal(tracker1.deliveredKeys.has("admin:blocked_user"), false);
  // Only 300333050 is queued for retry — permanent 403 must not block completion forever
  assert.deepEqual(tracker1.transientFailures, ["admin:300333050"]);

  // Pass 2 (outbox retry using persisted deliveredKeys): network recovers
  sentToChats.length = 0;
  fail300333050 = false;
  const tracker2 = createDeliveryTracker(Array.from(tracker1.deliveredKeys));
  for (const chatId of ["111", "222", "300333050"]) {
    await sendTelegramJsonWithTracker(
      "https://api.telegram.org/botTEST/sendMessage",
      { chat_id: chatId, text: "hi" },
      `admin:${chatId}`,
      tracker2,
      { maxAttempts: 2, baseDelayMs: 0, sleepImpl: noopSleep, fetchImpl: mockFetch },
    );
  }

  // Only 300333050 was contacted — 111 and 222 did NOT get duplicates!
  assert.deepEqual(sentToChats, ["300333050"]);
  assert.deepEqual(tracker2.transientFailures, []);
  assert.equal(tracker2.deliveredKeys.has("admin:300333050"), true);
});
