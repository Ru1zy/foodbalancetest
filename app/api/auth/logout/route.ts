import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { assertSameOriginRequest } from "@/lib/server-security";

export async function POST(request: Request) {
  if (!assertSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const cookieStore = await cookies();
  const isProduction = process.env.NODE_ENV === "production";

  // Clear with matching attributes so SameSite=None cookies in Telegram WebView also expire cleanly.
  cookieStore.set("auth_token", "", {
    httpOnly: true,
    maxAge: 0,
    path: "/",
    sameSite: isProduction ? "none" : "lax",
    secure: isProduction,
  });

  return NextResponse.json({ success: true });
}
