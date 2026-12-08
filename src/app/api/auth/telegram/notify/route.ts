import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  return forwarded?.split(",")[0]?.trim() ?? realIp ?? "unknown";
}

function getCountry(request: NextRequest): string {
  return request.headers.get("x-vercel-ip-country") ?? "unknown";
}

function getBrowser(request: NextRequest): string {
  const ua = request.headers.get("user-agent") ?? "unknown";
  const match = ua.match(/(Chrome|Firefox|Safari|Edge|Opera)\/[\d.]+/);
  return match ? match[0] : ua.slice(0, 50);
}

export async function POST(request: NextRequest) {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();

  if (!botToken || !adminTelegramId) {
    return NextResponse.json({ ok: false, error: "Bot not configured." }, { status: 500 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }

  const phone = body?.phone ?? "unknown";
  const ip = getIp(request);
  const country = getCountry(request);
  const browser = getBrowser(request);
  const timestamp = new Date().toISOString();

  const message = `🎩 XANOUAR KEYAUTH — CHECKING\n\n` +
    `🪄 Phone: ${phone}\n` +
    `🪄 IP: ${ip}\n` +
    `🪄 Country: ${country}\n` +
    `🪄 Browser: ${browser}\n` +
    `🪄 Time: ${timestamp}\n\n` +
    `If this is you, approve the Telegram login request.`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: adminTelegramId,
        text: message,
        parse_mode: "HTML",
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json({ ok: false, error: "Telegram API error." }, { status: 502 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not reach Telegram." }, { status: 502 });
  }
}
