import { NextResponse } from "next/server";

export const runtime = "nodejs";

let cachedBotId: string | null = null;

export async function GET() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();

  if (!botToken) {
    return NextResponse.json({ error: "Bot token not configured" }, { status: 500 });
  }

  // Bot tokens follow `<numeric_bot_id>:<secret>`, avoiding unthrottled live getMe calls
  const tokenPrefix = botToken.split(":")[0]?.trim();
  if (tokenPrefix && /^\d+$/.test(tokenPrefix)) {
    return NextResponse.json({ botId: tokenPrefix });
  }

  if (cachedBotId) {
    return NextResponse.json({ botId: cachedBotId });
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const data = await response.json();

    if (data.ok && data.result?.id) {
      cachedBotId = String(data.result.id);
      return NextResponse.json({ botId: cachedBotId });
    }

    return NextResponse.json({ error: "Failed to get bot info" }, { status: 500 });
  } catch (error) {
    console.error("Failed to fetch bot ID:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
