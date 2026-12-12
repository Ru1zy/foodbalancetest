import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AUTH_TOKEN_MAX_AGE,
  createAuthToken,
  verifyAuthToken,
} from "@/lib/auth-token";
import { upsertTelegramLoginUser } from "@/lib/telegram-deeplink-auth";
import { parseCutleryCount } from "@/lib/checkout";
import { sanitizeTelegramPhone } from "@/lib/telegram-phone";
import {
  isValidTelegramInitData,
  parseTelegramWebAppUser,
} from "@/lib/telegram-tma";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();

  if (!botToken) {
    return NextResponse.json({ message: "Telegram bot token is not configured.", ok: false }, { status: 500 });
  }

  let payload: { initData?: string };

  try {
    payload = (await request.json()) as { initData?: string };
  } catch {
    return NextResponse.json({ message: "Invalid request payload.", ok: false }, { status: 400 });
  }

  if (!payload.initData || typeof payload.initData !== "string") {
    return NextResponse.json({ message: "initData is required.", ok: false }, { status: 400 });
  }

  if (!isValidTelegramInitData(payload.initData, botToken)) {
    return NextResponse.json({ message: "Invalid Telegram initData.", ok: false }, { status: 401 });
  }

  const telegramUser = parseTelegramWebAppUser(payload.initData);

  if (!telegramUser) {
    return NextResponse.json({ message: "Telegram user payload is invalid.", ok: false }, { status: 400 });
  }

  const chatId = String(telegramUser.id);
  const fullName = [telegramUser.first_name?.trim(), telegramUser.last_name?.trim()]
    .filter(Boolean)
    .join(" ");
  const nextName = fullName || telegramUser.username?.trim() || "Telegram User";

  try {
    const user = await upsertTelegramLoginUser({
      chatId,
      userName: nextName,
    });

    const cookieStore = await cookies();
    const existingToken = cookieStore.get("auth_token")?.value;
    let existingUserId: string | null = null;
    if (existingToken) {
      try {
        existingUserId = await verifyAuthToken(existingToken);
      } catch {
        existingUserId = null;
      }
    }
    const needsRefresh = existingUserId !== user.id;

    const token = await createAuthToken(user.id);
    const isProduction = process.env.NODE_ENV === "production";

    cookieStore.set("auth_token", token, {
      httpOnly: true,
      maxAge: AUTH_TOKEN_MAX_AGE,
      path: "/",
      // SameSite=None is required inside cross-site Telegram Web / Mini App iframes over HTTPS.
      sameSite: isProduction ? "none" : "lax",
      secure: isProduction,
    });

    return NextResponse.json({
      ok: true,
      needsRefresh,
      user: {
        address: user.address ?? "",
        chatId,
        cutlery: parseCutleryCount(user.defaultCutlery),
        name: user.name,
        notes: user.notes ?? "",
        phone: sanitizeTelegramPhone(user.phone),
        userId: user.id,
        username: telegramUser.username ?? "",
      },
    });
  } catch (error) {
    console.error("TMA auth failed", error);

    return NextResponse.json({ message: "Authentication failed.", ok: false }, { status: 500 });
  }
}
