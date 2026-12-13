export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { AUTH_TOKEN_MAX_AGE, createAuthToken } from "@/lib/auth-token";
import { upsertTelegramLoginUser } from "@/lib/telegram-deeplink-auth";
import { parseCutleryCount } from "@/lib/checkout";
import { sanitizeTelegramPhone } from "@/lib/telegram-phone";
import { createPublicRedirectUrl } from "@/lib/site-config";
import { safeRelativePath } from "@/lib/security-utils";
import {
  getClientIpFromHeaders,
  signTelegramLoginToken,
  verifyTelegramLoginToken,
} from "@/lib/server-security";
import { telegramAuthLimiter } from "@/lib/rate-limit";

const responseHeaders = {
  "Cache-Control": "no-store, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
  "X-FoodBalance-Telegram-Auth": "2",
};

const TG_LOGIN_BIND_COOKIE = "tg_login_bind";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Handle direct return links from Telegram (e.g., button in the bot).
 * Automatically sets the session cookie and redirects user to their profile/site.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");

  const safeRedirect = safeRelativePath(searchParams.get("redirect"));

  // Deeplink one-time token passed from bot button
  if (token) {
    try {
      const cleanToken = String(token).trim();
      const authData = await prisma.authToken.findUnique({ where: { token: cleanToken } });
      if (authData && authData.expiresAt >= new Date()) {
        const user = await upsertTelegramLoginUser({
          chatId: authData.chatId,
          userName: authData.userName,
        });
        const sessionToken = await createAuthToken(user.id);
        const cookieStore = await cookies();
        cookieStore.set("auth_token", sessionToken, {
          httpOnly: true,
          maxAge: AUTH_TOKEN_MAX_AGE,
          path: "/",
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
        });
        await prisma.authToken.deleteMany({ where: { token: cleanToken } });
        return NextResponse.redirect(createPublicRedirectUrl(safeRedirect, request));
      }
    } catch (error) {
      console.error("GET token verify error:", error);
    }
  }

  return NextResponse.redirect(createPublicRedirectUrl(safeRedirect, request));
}

export async function POST(request: Request) {
  const clientIp = getClientIpFromHeaders(request.headers);
  if (!telegramAuthLimiter.check(`tg-deeplink:${clientIp}`)) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: responseHeaders },
    );
  }

  let payload: { action?: string; token?: string };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { action, token } = payload;

  if (action === "generate") {
    const newToken = randomUUID();
    const signature = signTelegramLoginToken(newToken);
    const cookieStore = await cookies();
    cookieStore.set(TG_LOGIN_BIND_COOKIE, signature, {
      httpOnly: true,
      maxAge: 300, // 5 minutes
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
    return NextResponse.json({ token: newToken }, { headers: responseHeaders });
  }

  if (action === "check" && token) {
    const cleanToken = String(token).trim();
    if (!UUID_RE.test(cleanToken)) {
      return NextResponse.json(
        { status: "error", error: "Invalid token" },
        { status: 400, headers: responseHeaders },
      );
    }

    const cookieStore = await cookies();
    const bindSignature = cookieStore.get(TG_LOGIN_BIND_COOKIE)?.value;
    if (!verifyTelegramLoginToken(cleanToken, bindSignature)) {
      return NextResponse.json(
        { status: "error", error: "Invalid session binding" },
        { status: 403, headers: responseHeaders },
      );
    }

    try {
      const authData = await prisma.authToken.findUnique({ where: { token: cleanToken } });
      if (!authData) return NextResponse.json({ status: "pending" }, { headers: responseHeaders });
      if (authData.expiresAt < new Date()) {
        await prisma.authToken.delete({ where: { token: cleanToken } });
        cookieStore.delete(TG_LOGIN_BIND_COOKIE);
        return NextResponse.json({ status: "expired" }, { headers: responseHeaders });
      }
      const user = await upsertTelegramLoginUser({
        chatId: authData.chatId,
        userName: authData.userName,
      });
      const sessionToken = await createAuthToken(user.id);
      cookieStore.set("auth_token", sessionToken, {
        httpOnly: true,
        maxAge: AUTH_TOKEN_MAX_AGE,
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });
      cookieStore.delete(TG_LOGIN_BIND_COOKIE);
      await prisma.authToken.deleteMany({ where: { token: cleanToken } });
      return NextResponse.json({
        status: "confirmed",
        user: {
          chatId: user.chatId,
          name: user.name,
          phone: sanitizeTelegramPhone(user.phone),
          address: user.address || "",
          notes: user.notes || "",
          defaultCutlery: parseCutleryCount(user.defaultCutlery),
          userId: user.id,
        },
      }, { headers: responseHeaders });
    } catch (error) {
      console.error("Failed to check auth status:", error);
      return NextResponse.json({ status: "error" }, { status: 500, headers: responseHeaders });
    }
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400, headers: responseHeaders });
}
