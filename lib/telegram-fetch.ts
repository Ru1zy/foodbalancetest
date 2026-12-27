import { stripTelegramUserLinks } from "./telegram-client-label.ts";

export type TelegramFetchOptions = {
  maxAttempts?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
};

export type TelegramDeliveryTracker = {
  deliveredKeys: Set<string>;
  transientFailures: string[];
};

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 400;
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_RETRY_AFTER_MS = 3_000;

export function isTransientTelegramStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function parseRetryAfterMs(response: Response): Promise<number | null> {
  try {
    const data = (await response.clone().json()) as {
      parameters?: { retry_after?: unknown };
    };
    const retryAfterSec = data?.parameters?.retry_after;
    if (typeof retryAfterSec === "number" && Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
      return Math.min(MAX_RETRY_AFTER_MS, Math.round(retryAfterSec * 1000));
    }
  } catch {
    // ignore non-JSON bodies
  }
  return null;
}

/**
 * Performs a Telegram Bot API request with automatic retries ONLY on transient
 * failures (network/timeout errors, HTTP 429, or HTTP 5xx).
 * Permanent 4xx errors (e.g. 400 bad request, 403 bot blocked) return at once.
 */
export async function telegramApiFetch(
  url: string,
  init?: RequestInit,
  options: TelegramFetchOptions = {},
): Promise<Response> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS);
  const timeoutMs = Math.max(100, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const fetchFn = options.fetchImpl ?? fetch;
  const sleepFn = options.sleepImpl ?? defaultSleep;

  let lastError: unknown;
  let lastResponse: Response | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchFn(url, {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(timeoutMs),
      });

      if (response.ok) {
        return response;
      }

      if (!isTransientTelegramStatus(response.status) || attempt >= maxAttempts) {
        return response;
      }

      lastResponse = response;
      let delayMs = baseDelayMs * attempt;
      if (response.status === 429) {
        const retryAfterMs = await parseRetryAfterMs(response);
        if (retryAfterMs !== null) {
          delayMs = retryAfterMs;
        }
      }
      if (delayMs > 0) {
        await sleepFn(delayMs);
      }
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || init?.signal?.aborted) {
        throw error;
      }
      const delayMs = baseDelayMs * attempt;
      if (delayMs > 0) {
        await sleepFn(delayMs);
      }
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export function createDeliveryTracker(
  initialDeliveredKeys?: Iterable<unknown>,
): TelegramDeliveryTracker {
  const deliveredKeys = new Set<string>();
  if (initialDeliveredKeys) {
    for (const item of initialDeliveredKeys) {
      if (typeof item === "string" && item.trim()) {
        deliveredKeys.add(item);
      }
    }
  }
  return {
    deliveredKeys,
    transientFailures: [],
  };
}

export type TrackedSendResult = {
  ok: boolean;
  transient: boolean;
  skipped?: boolean;
  messageId?: number;
};

async function parseTelegramMessageId(response: Response): Promise<number | undefined> {
  try {
    const data = (await response.clone().json()) as {
      result?: { message_id?: unknown };
    };
    const msgId = data?.result?.message_id;
    return typeof msgId === "number" && Number.isInteger(msgId) ? msgId : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Sends a single JSON payload to Telegram Bot API while consulting & updating
 * `tracker` so already-delivered recipients are never messaged twice on retry,
 * and transient network/5xx/429 failures are recorded for outbox retry.
 */
export async function sendTelegramJsonWithTracker(
  url: string,
  body: Record<string, unknown>,
  trackerKey: string,
  tracker?: TelegramDeliveryTracker,
  fetchOptions?: TelegramFetchOptions,
): Promise<TrackedSendResult> {
  if (tracker?.deliveredKeys.has(trackerKey)) {
    return { ok: true, transient: false, skipped: true };
  }

  try {
    const response = await telegramApiFetch(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      fetchOptions,
    );

    if (response.ok) {
      tracker?.deliveredKeys.add(trackerKey);
      const messageId = await parseTelegramMessageId(response);
      return { ok: true, transient: false, ...(messageId !== undefined ? { messageId } : {}) };
    }

    if (response.status === 400) {
      let modified = false;
      const fallbackBody: Record<string, unknown> = { ...body };
      if (typeof body.text === "string" && body.text.includes("tg://user?id=")) {
        const stripped = stripTelegramUserLinks(body.text);
        if (stripped !== body.text) {
          fallbackBody.text = stripped;
          modified = true;
        }
      }
      if (typeof body.caption === "string" && body.caption.includes("tg://user?id=")) {
        const stripped = stripTelegramUserLinks(body.caption);
        if (stripped !== body.caption) {
          fallbackBody.caption = stripped;
          modified = true;
        }
      }
      if (modified) {
        const retryResponse = await telegramApiFetch(
          url,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(fallbackBody),
          },
          fetchOptions,
        );
        if (retryResponse.ok) {
          tracker?.deliveredKeys.add(trackerKey);
          const messageId = await parseTelegramMessageId(retryResponse);
          return { ok: true, transient: false, ...(messageId !== undefined ? { messageId } : {}) };
        }
        const retryErrText = await retryResponse.text().catch(() => "");
        const retryTransient = isTransientTelegramStatus(retryResponse.status);
        console.error(
          `Telegram fallback request failed [${trackerKey}] (${retryResponse.status}): ${retryErrText}`,
        );
        if (retryTransient) {
          tracker?.transientFailures.push(trackerKey);
        }
        return { ok: false, transient: retryTransient };
      }
    }

    const errText = await response.text().catch(() => "");
    const transient = isTransientTelegramStatus(response.status);
    console.error(
      `Telegram request failed [${trackerKey}] (${response.status}): ${errText}`,
    );
    if (transient) {
      tracker?.transientFailures.push(trackerKey);
    }
    return { ok: false, transient };
  } catch (error) {
    console.error(`Telegram request error [${trackerKey}]:`, error);
    tracker?.transientFailures.push(trackerKey);
    return { ok: false, transient: true };
  }
}
