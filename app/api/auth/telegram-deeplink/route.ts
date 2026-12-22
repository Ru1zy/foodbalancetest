export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import {
  AUTH_TOKEN_MAX_AGE,
  createAuthToken,
  verifyAuthToken,
} from "@/lib/auth-token";
import { upsertTelegramLoginUser } from "@/lib/telegram-deeplink-auth";
import { parseCutleryCount } from "@/lib/checkout";
import {
  isTelegramPlaceholderPhone,
  sanitizeTelegramPhone,
} from "@/lib/telegram-phone";
import { isGooglePlaceholderPhone } from "@/lib/google-auth";
import { mergeUserAccountsInTx } from "@/lib/user-merge";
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
const TG_LOGIN_MODE_COOKIE = "tg_login_mode";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ResolvedTelegramUser =
  | {
      ok: true;
      user: {
        id: string;
        chatId: string | null;
        name: string;
        phone: string;
        address: string | null;
        notes: string | null;
        defaultCutlery: string | null;
      };
      linked: boolean;
    }
  | {
      ok: false;
      message: string;
    };

async function getCurrentSessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const authToken = cookieStore.get("auth_token")?.value;
  if (!authToken) return null;
  try {
    return await verifyAuthToken(authToken);
  } catch {
    return null;
  }
}

/**
 * Resolves the target user for a confirmed Telegram auth token.
 * - Normal login mode: finds/creates user by chatId.
 * - Link mode (from an already authenticated Google/site session): attaches `chatId`
 *   to the current user, or safely merges a placeholder/same-phone TG shell into
 *   the current user without losing orders, balances, or the active session.
 */
async function resolveTelegramAuthUser(params: {
  chatId: string;
  userName: string;
  isLinkMode: boolean;
  currentUserId: string | null;
}): Promise<ResolvedTelegramUser> {
  const { chatId, userName, isLinkMode, currentUserId } = params;

  if (!isLinkMode || !currentUserId) {
    const user = await upsertTelegramLoginUser({ chatId, userName });
    return { ok: true, user, linked: false };
  }

  return prisma.$transaction(async (tx) => {
    const currentUser = await tx.user.findUnique({ where: { id: currentUserId } });
    if (!currentUser) {
      const user = await upsertTelegramLoginUser({ chatId, userName });
      return { ok: true, user, linked: false };
    }

    const existingTgUser = await tx.user.findUnique({ where: { chatId } });

    if (existingTgUser && existingTgUser.id === currentUser.id) {
      return { ok: true, user: currentUser, linked: true };
    }

    if (!existingTgUser) {
      const updated = await tx.user.update({
        where: { id: currentUser.id },
        data: { chatId },
      });
      return { ok: true, user: updated, linked: true };
    }

    // Another row owns this chatId. Since the user JUST proved live ownership of BOTH
    // the current session AND this Telegram chatId, merge it if it doesn't belong to
    // a conflicting real phone or conflicting Google account.
    const conflictingGoogle =
      Boolean(existingTgUser.googleId) &&
      Boolean(currentUser.googleId) &&
      existingTgUser.googleId !== currentUser.googleId;

    const compatiblePhone =
      isTelegramPlaceholderPhone(existingTgUser.phone) ||
      isGooglePlaceholderPhone(currentUser.phone) ||
      existingTgUser.phone === currentUser.phone;

    if (conflictingGoogle || !compatiblePhone) {
      return {
        ok: false,
        message:
          "Цей Telegram-акаунт уже прив'язаний до іншого профілю з іншим номером телефону. Вийдіть та увійдіть через Telegram або зверніться до підтримки для об'єднання.",
      };
    }

    const { user } = await mergeUserAccountsInTx(tx, {
      keepUserId: currentUser.id,
      absorbUserId: existingTgUser.id,
    });

    return { ok: true, user, linked: true };
  });
}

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
        const cookieStore = await cookies();
        const isLinkMode = cookieStore.get(TG_LOGIN_MODE_COOKIE)?.value === "link";
        const currentUserId = isLinkMode ? await getCurrentSessionUserId() : null;

        const resolved = await resolveTelegramAuthUser({
          chatId: authData.chatId,
          userName: authData.userName,
          isLinkMode,
          currentUserId,
        });

        await prisma.authToken.deleteMany({ where: { token: cleanToken } });
        cookieStore.delete(TG_LOGIN_MODE_COOKIE);

        if (!resolved.ok) {
          return NextResponse.redirect(
            createPublicRedirectUrl("/profile?link_error=telegram_in_use", request),
          );
        }

        const sessionToken = await createAuthToken(resolved.user.id);
        cookieStore.set("auth_token", sessionToken, {
          httpOnly: true,
          maxAge: AUTH_TOKEN_MAX_AGE,
          path: "/",
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
        });

        if (resolved.linked) {
          return NextResponse.redirect(
            createPublicRedirectUrl("/profile?linked=telegram", request),
          );
        }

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

  let payload: { action?: string; token?: string; mode?: "login" | "link" };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { action, token, mode } = payload;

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
    if (mode === "link") {
      cookieStore.set(TG_LOGIN_MODE_COOKIE, "link", {
        httpOnly: true,
        maxAge: 300,
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });
    } else {
      cookieStore.delete(TG_LOGIN_MODE_COOKIE);
    }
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
        cookieStore.delete(TG_LOGIN_MODE_COOKIE);
        return NextResponse.json({ status: "expired" }, { headers: responseHeaders });
      }

      const isLinkMode =
        mode === "link" || cookieStore.get(TG_LOGIN_MODE_COOKIE)?.value === "link";
      const currentUserId = isLinkMode ? await getCurrentSessionUserId() : null;

      const resolved = await resolveTelegramAuthUser({
        chatId: authData.chatId,
        userName: authData.userName,
        isLinkMode,
        currentUserId,
      });

      cookieStore.delete(TG_LOGIN_BIND_COOKIE);
      cookieStore.delete(TG_LOGIN_MODE_COOKIE);
      await prisma.authToken.deleteMany({ where: { token: cleanToken } });

      if (!resolved.ok) {
        return NextResponse.json(
          { status: "conflict", error: resolved.message },
          { headers: responseHeaders },
        );
      }

      const { user } = resolved;
      const sessionToken = await createAuthToken(user.id);
      cookieStore.set("auth_token", sessionToken, {
        httpOnly: true,
        maxAge: AUTH_TOKEN_MAX_AGE,
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });

      return NextResponse.json(
        {
          status: "confirmed",
          linked: resolved.linked,
          user: {
            chatId: user.chatId,
            name: user.name,
            phone: sanitizeTelegramPhone(user.phone),
            address: user.address || "",
            notes: user.notes || "",
            defaultCutlery: parseCutleryCount(user.defaultCutlery),
            userId: user.id,
          },
        },
        { headers: responseHeaders },
      );
    } catch (error) {
      console.error("Failed to check auth status:", error);
      return NextResponse.json({ status: "error" }, { status: 500, headers: responseHeaders });
    }
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400, headers: responseHeaders });
}
