import { NextResponse, NextRequest } from "next/server";
import { getAuthenticatedAdminUser } from "@/lib/admin-auth";
import { ensureMonthlySpreadsheet } from "@/lib/google-drive";
import { assertSameOriginRequest } from "@/lib/server-security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!assertSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const adminUser = await getAuthenticatedAdminUser();
  if (!adminUser) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const monthKey = request.nextUrl.searchParams.get("month") || "08.2026";
  try {
    const result = await ensureMonthlySpreadsheet(monthKey);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Force sync failed:", error);
    return NextResponse.json({ error: "Force sync failed" }, { status: 500 });
  }
}
