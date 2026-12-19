import { NextResponse } from "next/server";
import {
  ensureMonthlySpreadsheet,
  getUpcomingMonthKey,
} from "@/lib/google-drive";
import { sendAdminAlert } from "@/lib/telegram";
import { withCronLock } from "@/lib/cron-lock";
import { timingSafeStringEqual } from "@/lib/server-security";

export const runtime = "nodejs";

/**
 * Ensure that the upcoming month's delivery workbook exists. Drive OAuth owns
 * the folder/template and creates the workbook automatically. Checkout stays
 * operational if this fails; the admin receives a manual-recovery alert.
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization")?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (!cronSecret) {
    console.error("CRON_SECRET is not configured");
    return NextResponse.json(
      { error: "Cron endpoint is not configured" },
      { status: 503 },
    );
  }

  const expectedToken = `Bearer ${cronSecret}`;
  if (!timingSafeStringEqual(authHeader, expectedToken)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const monthKey = getUpcomingMonthKey();
  try {
    const lockResult = await withCronLock(
      "check-next-month-sheet",
      async () => {
        const result = await ensureMonthlySpreadsheet(monthKey);
        if (result.ok) {
          return NextResponse.json({
            ok: true,
            monthKey,
            configured: true,
            created: result.created,
            recovered: result.recovered,
            timestamp: new Date().toISOString(),
          });
        }

        const adminUrl = process.env.APP_BASE_URL
          ? `${process.env.APP_BASE_URL.replace(/\/$/, "")}/admin/settings/sheets`
          : null;
        const message = [
          "🔴🔴🔴 <b>УВАГА: НЕ ВДАЛОСЯ ПІДГОТУВАТИ ТАБЛИЦЮ!</b>",
          "",
          `Місяць: <b>${monthKey}</b>`,
          `Причина: ${result.error}`,
          "",
          "Поки проблему не виправлено, нові замовлення будуть позначені для ручного внесення.",
          adminUrl
            ? `➡️ Налаштування: ${adminUrl}`
            : "➡️ Відкрийте налаштування таблиць в адмін-панелі.",
        ].join("\n");
        const alertsDelivered = await sendAdminAlert(message);

        return NextResponse.json(
          {
            ok: false,
            monthKey,
            configured: false,
            code: result.code,
            alertsDelivered,
            timestamp: new Date().toISOString(),
          },
          { status: 503 },
        );
      },
      180_000,
    );

    if (!lockResult.acquired) {
      return NextResponse.json({ ok: true, skipped: true, reason: "already_running" });
    }
    return lockResult.result;
  } catch (error) {
    console.error(
      "Cron job check-next-month-sheet failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json(
      { ok: false, error: "Monthly sheet check failed" },
      { status: 500 },
    );
  }
}
