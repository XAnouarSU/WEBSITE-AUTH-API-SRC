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

function headerOr(request: NextRequest, name: string, fallback = "??"): string {
  return request.headers.get(name) ?? fallback;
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

  const ip = getIp(request);

  try {
    const banned = await query<{ ip: string }>("SELECT ip FROM ip_bans WHERE ip = $1 LIMIT 1", [ip]);
    if (banned.rows[0]) {
      return NextResponse.json({ ok: false, error: "Access denied." }, { status: 403 });
    }
  } catch {
    // ban table missing → continue open
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }

  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const source = body?.source === "app" ? "app" : "web";
  const trap = typeof body?.trap === "string" ? body.trap : "";
  const client: Record<string, any> = body?.client ?? {};

  const country = headerOr(request, "x-vercel-ip-country");
  const region = headerOr(request, "x-vercel-ip-country-region", "");
  const city = headerOr(request, "x-vercel-ip-city", "");
  const lat = headerOr(request, "x-vercel-ip-latitude", "");
  const lon = headerOr(request, "x-vercel-ip-longitude", "");
  const ua = String(client.userAgent ?? request.headers.get("user-agent") ?? "unknown");
  const browser = getBrowser(ua);
  const os = getOS(ua);
  const headless: Record<string, boolean> = client.headless ?? {};
  const isBotish = Boolean(headless.webdriver) || Boolean(headless.noChrome) || Boolean(headless.noPlugins);

  const dossier = {
    ip, country, region, city, lat, lon,
    browser, os,
    ua,
    screen: client.screen ?? "?",
    colorDepth: client.colorDepth ?? "?",
    timezone: client.timezone ?? "?",
    language: client.language ?? "?",
    languages: client.languages ?? "?",
    platform: client.platform ?? "?",
    cores: client.cores ?? "?",
    memory: client.memory ?? "?",
    touchPoints: client.touchPoints ?? "?",
    canvas: client.canvas ?? "?",
    webgl: client.webgl ?? "?",
    cookiesEnabled: client.cookiesEnabled ?? "?",
    localStorageEnabled: client.localStorageEnabled ?? "?",
    ownStorageKeys: client.ownStorageKeys ?? "?",
    ownCookieNames: client.ownCookieNames ?? "?",
    referrer: client.referrer ?? "?",
    headless,
    source,
    at: new Date().toISOString(),
  };

  let risk = 0;
  if (isBotish) risk += 40;
  if (trap) risk += 30;
  if (!client.canvas) risk += 10;
  if (normalizePhone(phone) !== normalizePhone(expectedPhone) && phone) risk += 20;

  // مصيدة النموذج: بوت ملأ الحقل المخفي → نبه وسجّل وأعد نجاحاً زائفاً
  if (trap) {
    try {
      await query(
        "INSERT INTO security_events (kind, path, ip, country, ua, dossier) VALUES ('honeypot-form', '/auth', $1, $2, $3, $4)",
        [ip, country, ua, JSON.stringify(dossier)],
      );
      await query(
        "INSERT INTO ip_bans (ip, reason) VALUES ($1, 'honeypot-form') ON CONFLICT (ip) DO NOTHING",
        [ip],
      );
    } catch {}
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: adminTelegramId,
        text:
          `🕳️ <b>HONEYPOT FORM</b> triggered\n\n🌐 IP: ${ip}\n${flag(country)} ${country} / ${city}\n🖥️ ${browser} · ${os}\n🧬 canvas: ${dossier.canvas}\n\n⛔ Banned. Full dossier stored in security_events.`,
        parse_mode: "HTML",
      }),
    }).catch(() => undefined);
    return NextResponse.json({ ok: true, requestId: "00000000-0000-0000-0000-000000000000" });
  }

  if (!phone || normalizePhone(phone) !== normalizePhone(expectedPhone)) {
    try {
      await query(
        "INSERT INTO security_events (kind, path, ip, country, ua, dossier) VALUES ('phone-mismatch', '/auth', $1, $2, $3, $4)",
        [ip, country, ua, JSON.stringify(dossier)],
      );
    } catch {}
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: adminTelegramId,
        text:
          `⚠️ <b>WRONG PHONE</b> attempt\n\n📱 Entered: ${phone}\n🌐 IP: ${ip}\n${flag(country)} ${country} / ${city}\n🗺️ ${lat !== "??" && lon !== "??" ? `https://maps.google.com/?q=${lat},${lon}` : "no geo"}\n🖥️ ${browser} · ${os}\n🧬 canvas: ${dossier.canvas}\n🕒 ${dossier.timezone} · ${dossier.language}`,
        parse_mode: "HTML",
      }),
    }).catch(() => undefined);
    return NextResponse.json({ ok: false, error: "Phone number does not match this account." }, { status: 403 });
  }

  const requestId = crypto.randomUUID();

  try {
    await query(
      "INSERT INTO login_requests (id, phone, status, dossier, risk) VALUES ($1, $2, 'pending', $3, $4)",
      [requestId, phone, JSON.stringify(dossier), risk],
    );
  } catch {
    return NextResponse.json({ ok: false, error: "Database error." }, { status: 500 });
  }

  const mapLink = lat !== "??" && lon !== "??" ? `https://maps.google.com/?q=${lat},${lon}` : "no geo";
  const riskBadge = risk >= 40 ? "🔴 HIGH" : risk >= 20 ? "🟠 MEDIUM" : "🟢 CLEAN";

  const message =
    ` <b>XANOUAR KEYAUTH</b> — Login Request\n\n` +
    ` Phone: ${phone}\n Request: ${requestId.slice(0, 8)}\n Risk: ${riskBadge}\n\n` +
    ` IP: ${ip}\n${flag(country)} ${country} / ${region} / ${city}\n <a href="${mapLink}">Map</a>\n` +
    ` ${browser} · ${os}\n ${dossier.screen} · depth ${dossier.colorDepth}\n` +
    ` ${dossier.timezone} ·  ${dossier.language} (${dossier.languages})\n` +
    ` canvas: ${dossier.canvas}\n webgl: ${String(dossier.webgl).slice(0, 40)}\n` +
    ` cookies: ${dossier.cookiesEnabled} · storage: ${dossier.localStorageEnabled}\n` +
    ` own cookies: ${dossier.ownCookieNames} · own keys: ${dossier.ownStorageKeys}\n` +
    ` webdriver: ${headless.webdriver ?? false} · headless: ${headless.noChrome ?? false}\n` +
    ` ref: ${String(dossier.referrer).slice(0, 60)}\n\n` +
    `Approve to finish sign-in.`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: adminTelegramId,
        text: message,
        parse_mode: "HTML",
        disable_web_page_preview: true,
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
