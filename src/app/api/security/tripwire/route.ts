import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const alertCooldown = new Map<string, number>();

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export async function POST(request: NextRequest) {
  const secret = process.env.TRIPWIRE_SECRET ?? "";
  const received = request.headers.get("x-tripwire-internal") ?? "";
  if (!secret || !safeEqual(received, secret)) {
    return new NextResponse("unauthorized", { status: 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: true });
  }

  const path = String(body?.path ?? "/");
  const ip = String(body?.ip ?? "unknown");
  const country = String(body?.country ?? "??");
  const ua = String(body?.ua ?? "unknown");

  try {
    await query(
      "INSERT INTO security_events (kind, path, ip, country, ua) VALUES ('probe', $1, $2, $3, $4)",
      [path, ip, country, ua],
    );
    await query(
      "INSERT INTO ip_bans (ip, reason) VALUES ($1, $2) ON CONFLICT (ip) DO NOTHING",
      [ip, `probe:${path}`],
    );
  } catch {
    // logging must never break the response
  }

  const last = alertCooldown.get(ip) ?? 0;
  const now = Date.now();
  if (now - last > 5 * 60 * 1000) {
    alertCooldown.set(ip, now);
    const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
    const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
    if (botToken && adminTelegramId) {
      const text =
        `🕳️ <b>TRIPWIRE</b> — scanner detected\n\n` +
        `Path: ${path}\n` +
        `IP: ${ip}\n` +
        `Country: ${country}\n` +
        `UA: ${ua.slice(0, 80)}\n\n` +
        `IP auto-banned from auth endpoints.`;
      fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: adminTelegramId, text, parse_mode: "HTML" }),
      }).catch(() => undefined);
    }
  }

  return NextResponse.json({ ok: true });
}
