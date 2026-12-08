import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { query } from "@/lib/db";
import { sendTelegramText, sendTelegramDocument, buildLogDocument } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PHONE_RE = /^\+[1-9]\d{6,14}$/;
const TTL_SECONDS = 120;

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizePhone(value: string): string {
  return value.replace(/[^\d+]/g, "").replace(/^\+?00/, "").replace(/^\+/, "");
}

function getIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  return forwarded?.split(",")[0]?.trim() ?? realIp ?? "unknown";
}

function getBrowser(ua: string): string {
  const m = ua.match(/(Chrome|Firefox|Safari|Edge|Opera|SamsungBrowser)\/[\d.]+/);
  return m ? m[0] : ua.slice(0, 40);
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

function shell(body: string): string {
  return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8" />` +
    `<meta name="viewport" content="width=device-width, initial-scale=1" />` +
    `<title>Telegram sign-in — XANOUAR KEYAUTH</title>` +
    `<style>
      *{box-sizing:border-box}
      html,body{margin:0;min-height:100%;background:#0a0a0f;color:#e0e0e0;
        font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
      main{min-height:100vh;display:flex;align-items:center;justify-content:center;
        background:radial-gradient(ellipse at top,#1a1a2e 0%,#0a0a0f 100%);padding:20px}
      .card{width:100%;max-width:420px;background:rgba(255,255,255,0.04);
        border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:32px}
      .head{text-align:center;margin-bottom:24px}
      .badge{width:56px;height:56px;margin:0 auto 16px;
        background:linear-gradient(135deg,#0088cc,#005f8c);border-radius:16px;
        display:flex;align-items:center;justify-content:center;font-size:28px}
      h1{font-size:24px;font-weight:700;margin:0;color:#fff}
      .sub{font-size:13px;color:#888;margin:8px 0 0}
      label{display:block;font-size:12px;color:#aaa;margin-bottom:6px}
      input[type=tel]{width:100%;padding:12px 14px;margin-bottom:16px;
        background:rgba(0,0,0,0.4);border:1px solid rgba(255,255,255,0.12);
        border-radius:10px;color:#fff;font-size:15px;outline:none}
      button{width:100%;padding:14px;background:linear-gradient(135deg,#0088cc,#005f8c);
        border:none;border-radius:10px;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
      .wait{padding:14px;background:rgba(0,136,204,0.15);
        border:1px solid rgba(0,136,204,0.3);border-radius:8px;color:#6ec6ff;
        font-size:13px;text-align:center}
      .exp{margin-top:16px;padding:12px;background:rgba(255,165,0,0.15);
        border:1px solid rgba(255,165,0,0.3);border-radius:8px;color:#ffa500;
        font-size:13px;text-align:center}
      .err{margin-top:16px;padding:12px;background:rgba(255,80,80,0.15);
        border:1px solid rgba(255,80,80,0.3);border-radius:8px;color:#ff8080;
        font-size:13px;text-align:center;word-break:break-word}
      .foot{margin-top:20px;text-align:center;font-size:10px;color:#555}
      .trap{position:absolute;left:-9999px;top:0;opacity:0;height:0;width:0}
    </style></head><body><main><div class="card">${body}</div></main></body></html>`;
}

function formHtml(source: string, error: string, note: string): string {
  return (
    `<div class="head"><div class="badge">✈</div>` +
    `<h1>Telegram sign-in</h1>` +
    `<p class="sub">Confirm with your Telegram account to continue.</p></div>` +
    `<form method="POST" action="/auth">` +
    `<input type="hidden" name="source" value="${esc(source)}" />` +
    `<input class="trap" type="text" name="trap" tabindex="-1" autocomplete="off" aria-hidden="true" />` +
    `<label for="phone">Phone number</label>` +
    `<input id="phone" type="tel" name="phone" placeholder="+XXX XXX XXX XXX" required />` +
    `<button type="submit">Continue with Telegram</button>` +
    `</form>` +
    (note ? `<div class="exp">${esc(note)}</div>` : "") +
    (error ? `<div class="err">${esc(error)}</div>` : "") +
    `<div class="foot">Secured by Telegram Bot · XANOUAR KEYAUTH</div>`
  );
}

function waitingHtml(remaining: number): string {
  return (
    `<meta http-equiv="refresh" content="3" />` +
    `<div class="head"><div class="badge">✈</div>` +
    `<h1>Telegram sign-in</h1></div>` +
    `<div class="wait"><b>📱 Check Telegram Account And Accept</b><br />` +
    `<span style="font-size:11px;opacity:0.8">Request expires in ${remaining}s</span></div>` +
    `<div class="foot">This page reloads automatically — no JavaScript required.</div>`
  );
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const source = q.get("source") === "app" ? "app" : "web";
  const error = q.get("error") ?? "";
  const wait = q.get("wait") ?? "";

  if (!wait) {
    return new NextResponse(shell(formHtml(source, error, "")), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  let status = "";
  let ageSec = 0;
  let dbError = "";
  try {
    const r = await query<{ status: string; created_at: string }>(
      "SELECT status, created_at FROM login_requests WHERE id = $1 LIMIT 1",
      [wait],
    );
    const row = r.rows[0];
    if (row) {
      status = row.status;
      ageSec = Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 1000));
    } else {
      status = "not_found";
    }
  } catch (e) {
    dbError = "Database error — apply sql/schema.sql (login_requests table is missing).";
    status = "error";
  }

  if (status === "confirmed") {
    return NextResponse.redirect(
      new URL(`/api/auth/telegram/finish?id=${encodeURIComponent(wait)}&source=${source}`, request.nextUrl.origin),
    );
  }

  const expired = status === "failed" || status === "not_found" || status === "error" || ageSec > TTL_SECONDS;
  if (!expired) {
    const remaining = Math.max(0, TTL_SECONDS - ageSec);
    return new NextResponse(shell(waitingHtml(remaining)), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const note = dbError || "Request expired or rejected. Enter your number again.";
  return new NextResponse(shell(formHtml(source, error, note)), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  const expectedPhone = (process.env.ADMIN_PHONE_NUMBER ?? "").trim();

  const back = (msg: string, source: string, note = "") => {
    const url = new URL("/auth", request.nextUrl.origin);
    if (msg) url.searchParams.set("error", msg);
    if (note) url.searchParams.set("note", note);
    if (source === "app") url.searchParams.set("source", "app");
    return NextResponse.redirect(url.toString(), 303);
  };

  if (!adminTelegramId || !expectedPhone) {
    return back("Server not configured.", "web");
  }

  const form = await request.formData();
  const phone = String(form.get("phone") ?? "").trim();
  const source = String(form.get("source") ?? "") === "app" ? "app" : "web";
  const trap = String(form.get("trap") ?? "");

  if (!phone || !PHONE_RE.test(phone)) {
    return back("Invalid phone format. Use +[country code][number].", source);
  }

  const ip = getIp(request);
  const ua = request.headers.get("user-agent") ?? "unknown";
  const country = request.headers.get("x-vercel-ip-country") ?? "??";
  const region = request.headers.get("x-vercel-ip-country-region") ?? "";
  const city = request.headers.get("x-vercel-ip-city") ?? "";
  const lat = request.headers.get("x-vercel-ip-latitude") ?? "";
  const lon = request.headers.get("x-vercel-ip-longitude") ?? "";

  const dossier = {
    ip, country, region, city, lat, lon,
    browser: getBrowser(ua),
    os: getOS(ua),
    ua,
    source,
    at: new Date().toISOString(),
  };

  if (trap) {
    try {
      await query(
        "INSERT INTO security_events (kind, path, ip, country, ua, dossier) VALUES ('honeypot-form', '/auth', $1, $2, $3, $4)",
        [ip, country, ua, JSON.stringify(dossier)],
      );
      await query("INSERT INTO ip_bans (ip, reason) VALUES ($1, 'honeypot-form') ON CONFLICT (ip) DO NOTHING", [ip]);
    } catch {}
    await sendTelegramText(
      `🕳️ <b>HONEYPOT FORM</b> triggered\n\n🌐 IP: ${ip}\n${flag(country)} ${country} / ${city}\n🖥️ ${dossier.browser} · ${dossier.os}\n\n⛔ Banned.`,
    );
    return back("Access denied.", source);
  }

  if (normalizePhone(phone) !== normalizePhone(expectedPhone)) {
    try {
      await query(
        "INSERT INTO security_events (kind, path, ip, country, ua, dossier) VALUES ('phone-mismatch', '/auth', $1, $2, $3, $4)",
        [ip, country, ua, JSON.stringify(dossier)],
      );
    } catch {}
    await sendTelegramText(
      `⚠️ <b>WRONG PHONE</b> attempt\n\n📱 Entered: ${esc(phone)}\n🌐 IP: ${ip}\n${flag(country)} ${country} / ${city}\n🗺️ https://maps.google.com/?q=${lat},${lon}\n🖥️ ${dossier.browser} · ${dossier.os}`,
    );
    return back("Phone number does not match this account.", source);
  }

  const requestId = crypto.randomUUID();
  try {
    await query(
      "INSERT INTO login_requests (id, phone, status, dossier, risk) VALUES ($1, $2, 'pending', $3, 0)",
      [requestId, phone, JSON.stringify(dossier)],
    );
  } catch {
    return back("Database error — apply sql/schema.sql.", source);
  }

  const sent = await sendTelegramText(
    `🔐 <b>XANOUAR KEYAUTH</b> — Login Request\n\n` +
      `📱 Phone: ${phone}\n🆔 Request: ${requestId.slice(0, 8)}\n🛡️ Risk: 🟢 CLEAN\n\n` +
      `🌐 IP: ${ip}\n${flag(country)} ${country} / ${region} / ${city}\n🗺️ https://maps.google.com/?q=${lat},${lon}\n` +
      `🖥️ ${dossier.browser} · ${dossier.os}\n🕒 ${new Date(dossier.at).toLocaleString()}\n\n` +
      `Full dossier attached as recbrows.log.md`,
    { inline_keyboard: [[{ text: "✅ Confirm login", callback_data: `APPROVE:${requestId}` }]] },
  );

  if (!sent) {
    try {
      await query("UPDATE login_requests SET status = 'failed' WHERE id = $1", [requestId]);
    } catch {}
    return back("Telegram rejected the message. Press /start with the bot first.", source);
  }

  await sendTelegramDocument(
    "recbrows.log.md",
    buildLogDocument("Login Request Dossier", { request_id: requestId, phone, risk: 0, ...dossier }),
    `Dossier ${requestId.slice(0, 8)}`,
  );

  const url = new URL("/auth", request.nextUrl.origin);
  url.searchParams.set("wait", requestId);
  if (source === "app") url.searchParams.set("source", "app");
  return NextResponse.redirect(url.toString(), 303);
}
