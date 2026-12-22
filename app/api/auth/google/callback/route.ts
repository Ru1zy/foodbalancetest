import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import prisma from "@/lib/prisma";
import {
  AUTH_TOKEN_MAX_AGE,
  createAuthToken,
  verifyAuthToken,
} from "@/lib/auth-token";
import { 
  buildGooglePlaceholderPhone, 
  getGoogleUserFromCode, 
  getGoogleRedirectUri 
} from "@/lib/google-auth";
import { mergeUserAccountsInTx } from "@/lib/user-merge";
import { createPublicRedirectUrl } from "@/lib/site-config";
import { safeRelativePath } from "@/lib/security-utils";
import { timingSafeStringEqual } from "@/lib/server-security";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const returnedState = searchParams.get("state");

  const redirectUri = getGoogleRedirectUri(request);
  const redirectTo = (path: string) => createPublicRedirectUrl(path, request);

  const cookieStore = await cookies();
  const savedState = cookieStore.get("google_oauth_state")?.value;
  const oauthMode = cookieStore.get("google_oauth_mode")?.value;
  cookieStore.delete("google_oauth_state");
  cookieStore.delete("google_oauth_mode");

  if (!returnedState || !savedState || !timingSafeStringEqual(returnedState, savedState)) {
    return NextResponse.redirect(redirectTo("/auth/error?error=csrf_state_mismatch"));
  }

  if (error) {
    const errorUrl = redirectTo("/auth/error");
    errorUrl.searchParams.set("error", `google_oauth_${error}`);
    return NextResponse.redirect(errorUrl);
  }

  if (!code) {
    return NextResponse.redirect(redirectTo("/auth/error?error=missing_code"));
  }

  try {
    // Exchange code for user info
    const googleUser = await getGoogleUserFromCode(code, redirectUri);

    if (!googleUser.email || !googleUser.sub || !googleUser.email_verified) {
      return NextResponse.redirect(redirectTo("/auth/error?error=unverified_google_email"));
    }

    // Link mode: attach Google to the currently authenticated user instead of creating a duplicate
    if (oauthMode === "link") {
      const existingAuthCookie = cookieStore.get("auth_token")?.value;
      let currentUserId: string | null = null;
      if (existingAuthCookie) {
        try {
          currentUserId = await verifyAuthToken(existingAuthCookie);
        } catch {
          currentUserId = null;
        }
      }

      if (currentUserId) {
        const linkResult = await prisma.$transaction(async (tx) => {
          const currentUser = await tx.user.findUnique({ where: { id: currentUserId } });
          if (!currentUser) return { ok: false as const, reason: "no_session" };

          const existingGoogleUser = await tx.user.findFirst({
            where: {
              OR: [{ googleId: googleUser.sub }, { email: googleUser.email }],
            },
          });

          if (!existingGoogleUser || existingGoogleUser.id === currentUser.id) {
            await tx.user.update({
              where: { id: currentUser.id },
              data: {
                googleId: googleUser.sub,
                email: googleUser.email,
                avatarUrl: currentUser.avatarUrl || googleUser.picture,
              },
            });
            return { ok: true as const };
          }

          // Reject only if the Google account is already attached to a DIFFERENT Telegram account
          if (existingGoogleUser.chatId && existingGoogleUser.chatId !== currentUser.chatId) {
            return { ok: false as const, reason: "google_in_use" };
          }

          // Safe verified merge: user proved ownership of both current session and live Google OAuth
          await mergeUserAccountsInTx(tx, {
            keepUserId: currentUser.id,
            absorbUserId: existingGoogleUser.id,
          });

          await tx.user.update({
            where: { id: currentUser.id },
            data: {
              googleId: googleUser.sub,
              email: googleUser.email,
              avatarUrl: currentUser.avatarUrl || googleUser.picture,
            },
          });

          return { ok: true as const };
        });

        cookieStore.delete("google_oauth_return_to");
        if (linkResult.ok) {
          return NextResponse.redirect(redirectTo("/profile?linked=google"));
        }
        if (linkResult.reason === "google_in_use") {
          return NextResponse.redirect(redirectTo("/profile?link_error=google_in_use"));
        }
      }
    }

    // Standard login mode: find by googleId OR email
    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { googleId: googleUser.sub },
          { email: googleUser.email },
        ],
      },
    });

    if (user) {
      const hasCustomName =
        Boolean(user.name?.trim()) && user.name.trim() !== "Google User";
      // Update existing user without clobbering their saved full name
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: googleUser.sub,
          email: googleUser.email,
          name: hasCustomName ? user.name : (googleUser.name || user.name),
          avatarUrl: googleUser.picture || user.avatarUrl,
        },
      });
    } else {
      // Create new user with Google placeholder phone
      user = await prisma.user.create({
        data: {
          googleId: googleUser.sub,
          email: googleUser.email,
          name: googleUser.name || "Google User",
          phone: buildGooglePlaceholderPhone(googleUser.sub),
          avatarUrl: googleUser.picture,
        },
      });
    }

    // Generate session token using existing auth logic
    const token = await createAuthToken(user.id);

    cookieStore.set("auth_token", token, {
      httpOnly: true,
      maxAge: AUTH_TOKEN_MAX_AGE,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });

    // Check for saved returnTo path
    const savedReturnTo = cookieStore.get("google_oauth_return_to")?.value;
    cookieStore.delete("google_oauth_return_to");
    const safeReturn = savedReturnTo ? safeRelativePath(savedReturnTo) : "/profile";

    // Redirect based on phone status
    const redirectPath = user.phone.startsWith("google_") ? "/onboarding" : safeReturn;
    const redirectUrl = redirectTo(redirectPath);
    return NextResponse.redirect(redirectUrl);
  } catch (error) {
    console.error("Google OAuth callback failed:", error);
    return NextResponse.redirect(redirectTo("/auth/error?error=google_auth_failed"));
  }
}
