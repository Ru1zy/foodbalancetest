import { NextResponse } from "next/server";
import { getGoogleRedirectUri } from "@/lib/google-auth";
import { safeRelativePath } from "@/lib/security-utils";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = getGoogleRedirectUri(request);

  if (!clientId) {
    return NextResponse.json(
      { message: "Google OAuth is not configured: GOOGLE_CLIENT_ID is missing", ok: false },
      { status: 500 }
    );
  }

  const state = crypto.randomUUID();

  const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");

  googleAuthUrl.searchParams.set("client_id", clientId);
  googleAuthUrl.searchParams.set("redirect_uri", redirectUri);
  googleAuthUrl.searchParams.set("response_type", "code");
  googleAuthUrl.searchParams.set("scope", "openid email profile");
  googleAuthUrl.searchParams.set("access_type", "online");
  googleAuthUrl.searchParams.set("prompt", "select_account");
  googleAuthUrl.searchParams.set("state", state);

  const { searchParams } = new URL(request.url);
  const rawReturnTo = searchParams.get("returnTo");
  const returnTo = rawReturnTo ? safeRelativePath(rawReturnTo) : null;
  const mode = searchParams.get("mode") === "link" ? "link" : "login";

  const response = NextResponse.redirect(googleAuthUrl.toString());
  response.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 10 * 60, // 10 minutes
    path: "/",
  });

  if (mode === "link") {
    response.cookies.set("google_oauth_mode", "link", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 10 * 60,
      path: "/",
    });
  } else {
    response.cookies.delete("google_oauth_mode");
  }

  if (rawReturnTo && returnTo) {
    response.cookies.set("google_oauth_return_to", returnTo, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 10 * 60, // 10 minutes
      path: "/",
    });
  }

  return response;
}
