import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import prisma from "./prisma";
import { createGoogleSheetsClient } from "./google-sheets-auth";
import { getCachedMenus } from "./cache";
import { getPublicSettings } from "@/app/actions/settings";
import {
  getAdminTargetWeekMondayYmd,
  getDeliveryYmdForDayOfWeek,
  getMenuWeekMondayYmd,
} from "./order-logic";
import {
  buildLegacyMenuSheetRows,
  formatLegacyWeekStateCell,
  LEGACY_PHOTO_CACHE_SETTING_KEY,
  LEGACY_WEEK_STATUS_RANGE,
} from "./legacy-bot-bridge";
import type { MenuItem } from "./menu-types";

export type LegacyMenuSyncResult = {
  ok: boolean;
  error?: string;
  templateDaysSynced: number;
  sushkaDaysSynced: number;
  photosUploaded: number;
  photosReused: number;
  warnings: string[];
};

function parsePhotoFileIdCache(raw?: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === "string" && typeof v === "string" && v.trim()) {
        out[k] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

async function resolvePhotoBytes(
  photoUrl: string,
): Promise<{ bytes: Uint8Array; filename: string; contentType: string } | null> {
  const clean = photoUrl.trim();
  if (!clean) return null;

  // Local public/ file (e.g. /images/... or /uploads/...)
  if (clean.startsWith("/")) {
    const safeRelative = clean.replace(/^\/+/, "");
    if (safeRelative.includes("..")) return null;
    const absPath = path.join(process.cwd(), "public", safeRelative);
    try {
      const buf = await readFile(absPath);
      const ext = path.extname(absPath).toLowerCase();
      const contentType =
        ext === ".png"
          ? "image/png"
          : ext === ".webp"
            ? "image/webp"
            : "image/jpeg";
      return {
        bytes: new Uint8Array(buf),
        filename: path.basename(absPath) || "menu.jpg",
        contentType,
      };
    } catch {
      return null;
    }
  }

  // Remote URL (R2 / S3 / CDN)
  if (/^https?:\/\//i.test(clean)) {
    const res = await fetch(clean, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    const contentType = res.headers.get("content-type") || "image/jpeg";
    const filename = clean.split("/").pop()?.split("?")[0] || "menu.jpg";
    return { bytes: new Uint8Array(arrayBuf), filename, contentType };
  }

  return null;
}

/**
 * Uploads an image via the LEGACY bot token to a technical/admin chat with
 * `disable_notification: true`, extracts the permanent Telegram `file_id`
 * bound to that bot, and immediately deletes the temporary message.
 */
async function uploadPhotoToLegacyTelegramBot(
  photoUrl: string,
  botToken: string,
  storageChatId: string,
): Promise<{ fileId?: string; error?: string }> {
  const endpoint = `https://api.telegram.org/bot${botToken}/sendPhoto`;

  try {
    let response: Response;
    const resolved = await resolvePhotoBytes(photoUrl);

    if (resolved) {
      const form = new FormData();
      form.append("chat_id", storageChatId);
      form.append("disable_notification", "true");
      const blob = new Blob([resolved.bytes as unknown as BlobPart], {
        type: resolved.contentType,
      });
      form.append("photo", blob, resolved.filename);
      response = await fetch(endpoint, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(20000),
      });
    } else if (/^https?:\/\//i.test(photoUrl)) {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: storageChatId,
          photo: photoUrl,
          disable_notification: true,
        }),
        signal: AbortSignal.timeout(20000),
      });
    } else {
      return { error: `Не вдалося прочитати файл фото: ${photoUrl}` };
    }

    const data = (await response.json()) as {
      ok?: boolean;
      description?: string;
      result?: {
        message_id?: number;
        photo?: Array<{ file_id?: string }>;
      };
    };

    if (!data.ok || !data.result?.photo?.length) {
      return { error: data.description || `HTTP ${response.status}` };
    }

    const fileId = data.result.photo[data.result.photo.length - 1]?.file_id;
    const messageId = data.result.message_id;

    // Best-effort cleanup so the storage/admin chat stays tidy
    if (messageId) {
      fetch(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: storageChatId,
          message_id: messageId,
        }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => {
        // Ignore cleanup failures
      });
    }

    if (!fileId) {
      return { error: "Telegram не повернув file_id" };
    }
    return { fileId };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Помилка завантаження фото в Telegram" };
  }
}

/**
 * Syncs current Postgres `Menu` (Template + Sushka) into the legacy Google Apps Script
 * bot's spreadsheet (`Menu!A2:J8` and `Menu!A13:F19`), including automatic Telegram
 * `file_id` generation and caching for updated menu photos.
 */
export async function syncMenuToLegacyBotSheet(): Promise<LegacyMenuSyncResult> {
  const spreadsheetId = process.env.LEGACY_BOT_SHEET_ID?.trim();
  if (!spreadsheetId) {
    return {
      ok: false,
      error: "Не налаштовано змінну середовища LEGACY_BOT_SHEET_ID.",
      templateDaysSynced: 0,
      sushkaDaysSynced: 0,
      photosUploaded: 0,
      photosReused: 0,
      warnings: [],
    };
  }

  const sheets = createGoogleSheetsClient();
  if (!sheets) {
    return {
      ok: false,
      error: "Google Sheets сервісний акаунт не налаштовано (GOOGLE_CLIENT_EMAIL / GOOGLE_PRIVATE_KEY).",
      templateDaysSynced: 0,
      sushkaDaysSynced: 0,
      photosUploaded: 0,
      photosReused: 0,
      warnings: [],
    };
  }

  const warnings: string[] = [];
  const legacyBotToken = process.env.LEGACY_BOT_TOKEN?.trim() || "";
  const storageChatId = process.env.LEGACY_BOT_STORAGE_CHAT_ID?.trim() || "";

  const [rawMenus, publicSettings, photoCacheSetting] = await Promise.all([
    getCachedMenus(),
    getPublicSettings(),
    prisma.systemSetting.findUnique({
      where: { key: LEGACY_PHOTO_CACHE_SETTING_KEY },
      select: { value: true },
    }),
  ]);

  const menuItems: MenuItem[] = rawMenus.map((m) => ({
    id: m.id,
    dayOfWeek: m.dayOfWeek || 0,
    packageType: m.packageType,
    photoUrl: m.photoUrl || null,
    dishes: (m.dishes as unknown as MenuItem["dishes"]) || {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
    },
  }));

  // Map closed delivery dates for the active menu week -> closed weekdays (1..7)
  const closedWeekdays = new Set<number>();
  if (publicSettings.closedDeliveryDates.length > 0) {
    const weekMondayYmd = getAdminTargetWeekMondayYmd(publicSettings.orderingMode);
    for (let dow = 1; dow <= 7; dow++) {
      const ymd = getDeliveryYmdForDayOfWeek(dow, weekMondayYmd);
      if (ymd && publicSettings.closedDeliveryDates.includes(ymd)) {
        closedWeekdays.add(dow);
      }
    }
  }

  // Read existing photo file_ids from legacy sheet so we never wipe them if bot token is missing
  const existingTemplatePhotoIds: Record<number, string> = {};
  const existingSushkaPhotoIds: Record<number, string> = {};
  try {
    const existingRes = await sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: ["Menu!B2:B8", "Menu!B13:B19"],
    });
    const ranges = existingRes.data.valueRanges || [];
    const tplVals = ranges[0]?.values || [];
    const sushkaVals = ranges[1]?.values || [];
    for (let i = 0; i < 7; i++) {
      const tv = String(tplVals[i]?.[0] || "").trim();
      if (tv) existingTemplatePhotoIds[i + 1] = tv;
      const sv = String(sushkaVals[i]?.[0] || "").trim();
      if (sv) existingSushkaPhotoIds[i + 1] = sv;
    }
  } catch (err) {
    console.error("Failed to read existing Menu photo IDs from legacy sheet:", err);
    return {
      ok: false,
      error:
        "Не вдалося прочитати лист Menu в легасі-таблиці. Перевірте LEGACY_BOT_SHEET_ID та права доступу Редактора для сервісного акаунта Google.",
      templateDaysSynced: 0,
      sushkaDaysSynced: 0,
      photosUploaded: 0,
      photosReused: 0,
      warnings,
    };
  }

  const photoCache = parsePhotoFileIdCache(photoCacheSetting?.value);
  let cacheDirty = false;
  let photosUploaded = 0;
  let photosReused = 0;

  const uniquePhotoUrls = [
    ...new Set(
      menuItems
        .filter((m) => m.packageType === "Template" || m.packageType === "Sushka")
        .map((m) => (m.photoUrl || "").trim())
        .filter(Boolean),
    ),
  ];

  if (uniquePhotoUrls.length > 0 && (!legacyBotToken || !storageChatId)) {
    warnings.push(
      "LEGACY_BOT_TOKEN або LEGACY_BOT_STORAGE_CHAT_ID не задані — тексти меню оновлено, а старі file_id фото залишено без змін.",
    );
  } else {
    for (const url of uniquePhotoUrls) {
      if (photoCache[url]) {
        photosReused += 1;
        continue;
      }
      const upload = await uploadPhotoToLegacyTelegramBot(
        url,
        legacyBotToken,
        storageChatId,
      );
      if (upload.fileId) {
        photoCache[url] = upload.fileId;
        cacheDirty = true;
        photosUploaded += 1;
      } else {
        warnings.push(`Фото ${url}: ${upload.error || "помилка завантаження"}`);
      }
    }
  }

  if (cacheDirty) {
    await prisma.systemSetting.upsert({
      where: { key: LEGACY_PHOTO_CACHE_SETTING_KEY },
      create: {
        key: LEGACY_PHOTO_CACHE_SETTING_KEY,
        value: JSON.stringify(photoCache),
      },
      update: {
        value: JSON.stringify(photoCache),
      },
    });
  }

  const { templateRows, sushkaRows } = buildLegacyMenuSheetRows(menuItems, {
    photoFileIdByUrl: photoCache,
    existingTemplatePhotoIds,
    existingSushkaPhotoIds,
    closedWeekdays,
  });

  const weekMondayYmd = getMenuWeekMondayYmd(new Date(), publicSettings.orderingMode);
  const weekStateCell = formatLegacyWeekStateCell(
    publicSettings.orderingMode,
    weekMondayYmd,
  );

  try {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data: [
          { range: "Menu!A2:J8", values: templateRows },
          { range: "Menu!A13:F19", values: sushkaRows },
          {
            range: LEGACY_WEEK_STATUS_RANGE,
            values: [["Статус тижня (Сайт)"], [weekStateCell]],
          },
        ],
      },
    });
  } catch (err) {
    console.error("Failed to write legacy Menu sheet:", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Помилка запису в легасі-таблицю: ${err.message}`
          : "Помилка запису в легасі-таблицю.",
      templateDaysSynced: 0,
      sushkaDaysSynced: 0,
      photosUploaded,
      photosReused,
      warnings,
    };
  }

  const templateDaysSynced = templateRows.filter((r) => r.slice(2).some(Boolean)).length;
  const sushkaDaysSynced = sushkaRows.filter((r) => r.slice(2).some(Boolean)).length;

  return {
    ok: true,
    templateDaysSynced,
    sushkaDaysSynced,
    photosUploaded,
    photosReused,
    warnings,
  };
}

/**
 * Writes the site's current `orderingMode` (`OPEN:YYYY-MM-DD`, `CLOSED`, or `AUTO`)
 * to `Menu!N1:N2` in the legacy GAS spreadsheet so opening/closing a week in the admin
 * panel automatically switches the legacy Telegram bot's ordering week too.
 */
export async function syncOrderingModeToLegacySheet(
  orderingMode: string,
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const spreadsheetId = process.env.LEGACY_BOT_SHEET_ID?.trim();
  if (!spreadsheetId) return { ok: true, skipped: true };

  const sheets = createGoogleSheetsClient();
  if (!sheets) return { ok: false, error: "Google Sheets client not configured" };

  try {
    const mondayYmd = getMenuWeekMondayYmd(new Date(), orderingMode);
    const cellValue = formatLegacyWeekStateCell(orderingMode, mondayYmd);
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: LEGACY_WEEK_STATUS_RANGE,
      valueInputOption: "RAW",
      requestBody: {
        values: [["Статус тижня (Сайт)"], [cellValue]],
      },
    });
    return { ok: true };
  } catch (err) {
    console.error("Failed to sync orderingMode to legacy sheet:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update legacy week status",
    };
  }
}

export type LegacySheetTelegramClient = {
  chatId: string;
  name: string;
};

/**
 * Reads client Telegram chatIds from the legacy GAS spreadsheet (`Info!B2:E`),
 * so smart dual-bot broadcasts can also reach legacy-only clients who have never
 * pressed `/start` in the new bot.
 */
export async function getLegacySheetTelegramClients(): Promise<LegacySheetTelegramClient[]> {
  const spreadsheetId = process.env.LEGACY_BOT_SHEET_ID?.trim();
  if (!spreadsheetId) return [];

  const sheets = createGoogleSheetsClient();
  if (!sheets) return [];

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "Info!B2:E",
    });
    const rows = res.data.values || [];
    const byChatId = new Map<string, string>();
    for (const row of rows) {
      const name = String(row?.[0] || "").trim();
      const rawChat = String(row?.[3] || "").trim();
      const cleanChat = rawChat.replace(/[^\d-]/g, "");
      if (!cleanChat || cleanChat.length < 5) continue;
      if (!byChatId.has(cleanChat)) {
        byChatId.set(cleanChat, name || "Клієнт (Старий бот)");
      }
    }
    return Array.from(byChatId.entries()).map(([chatId, name]) => ({
      chatId,
      name,
    }));
  } catch (err) {
    console.error("Failed to read Info!B2:E from legacy sheet:", err);
    return [];
  }
}
