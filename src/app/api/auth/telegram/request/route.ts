import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normalizePhone(value: string): string {
  return value.replace(/[^\d+]/g, "").replace(/^\+?00/, "").replace(/^\+/, "");
}

function getIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  return forwarded?.split(",")[0]?.trim() ?? realIp ?? "unknown";
}

function getCountry(request: NextRequest): string {
  return request.headers.get("x-vercel-ip-country")?.toUpperCase() ?? "??";
}

function getBrowser(ua: string): string {
  const match = ua.match(/(Chrome|Firefox|Safari|Edge|Opera|SamsungBrowser)\/[\d.]+/);
  return match ? match[0] : ua.slice(0, 40);
}

function getOS(ua: string): string {
  if (/Windows/.test(ua)) return "Windows";
  if (/Android/.test(ua)) return "Android";
  if (/iPhone|iPad/.test(ua)) return "iOS";
  if (/Mac OS/.test(ua)) return "macOS";
  if (/Linux/.test(ua)) return "Linux";
  return "Unknown";
}

function flag(code: string): string {
  if (code.length !== 2) return "🌍";
  const points = code.toUpperCase().split("").map((c) => 127397 + c.charCodeAt(0));
  return String.fromCodePoint(...points);
}

export async function POST(request: NextRequest) {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  const expectedPhone = (process.env.ADMIN_PHONE_NUMBER ?? "").trim();

  if (!botToken || !adminTelegramId || !expectedPhone) {
    return NextResponse.json({ ok: false, error: "Telegram login is not configured." }, { status: 503 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }

  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const source = body?.source === "app" ? "app" : "web";
  const clientInfo = body?.client ?? {};

  if (!phone || normalizePhone(phone) !== normalizePhone(expectedPhone)) {
    return NextResponse.json({ ok: false, error: "Phone number does not match this account." }, { status: 403 });
  }

  const requestId = crypto.randomUUID();

  try {
    await query("INSERT INTO login_requests (id, phone, status) VALUES ($1, $2, 'pending')", [requestId, phone]);
  } catch {
    return NextResponse.json({ ok: false, error: "Database error." }, { status: 500 });
  }

  const ip = getIp(request);
  const country = getCountry(request);
  const ua = String(clientInfo.userAgent ?? request.headers.get("user-agent") ?? "unknown");
  const browser = getBrowser(ua);
  const os = getOS(ua);
  const screen = String(clientInfo.screen ?? "unknown");
  const timezone = String(clientInfo.timezone ?? "unknown");
  const language = String(clientInfo.language ?? "unknown");

  const message =
    `<b>XANOUAR ADMIN SERVER BOT</b> — Login Request\n\n` +
    `Phone: ${phone}\n` +
    `Request: ${requestId.slice(0, 8)}\n\n` +
    `IP: ${ip}\n` +
    `${flag(country)} Country: ${country}\n` +
    `Browser: ${browser}\n` +
    `OS: ${os}\n` +
    `Screen: ${screen}\n` +
    `Timezone: ${timezone}\n` +
    `Language: ${language}\n\n` +
    `Approve to finish sign-in.`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: adminTelegramId,
        text: message,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[{ text: "Confirm login", callback_data: `APPROVE:${requestId}` }]],
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    if (!data.ok) {
      await query("UPDATE login_requests SET status = 'failed' WHERE id = $1", [requestId]);
      return NextResponse.json({ ok: false, error: "Telegram rejected the message. Press /start with the bot first." }, { status: 502 });
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Could not reach Telegram." }, { status: 502 });
  }

  return NextResponse.json({ ok: true, requestId });
}
