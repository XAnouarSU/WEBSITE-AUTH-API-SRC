import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { query } from "@/lib/db";
import { getRequestIp, serverErrorResponse } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normalizePhone(value: string): string {
  return value.replace(/[^\d+]/g, "").replace(/^\+?00/, "").replace(/^\+/, "");
}

export async function POST(request: NextRequest) {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  const expectedPhone = (process.env.ADMIN_PHONE_NUMBER ?? "").trim();

  if (!botToken || !adminTelegramId || !expectedPhone) {
    return NextResponse.json(
      { ok: false, error: "Telegram login is not configured on this server." },
      { status: 503 },
    );
  }

  try {
    const ip = getRequestIp(
      request.headers.get("x-forwarded-for"),
      request.headers.get("x-real-ip"),
    );
    const limit = await checkRateLimit("telegram-request", ip || "unknown", 3, 60);
    if (limit.limited) {
      return NextResponse.json(
        { ok: false, error: "Too many requests. Wait a minute." },
        { status: 429 },
      );
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }

  let phone = "";
  try {
    const body = await request.json();
    phone = typeof body?.phone === "string" ? body.phone : "";
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!phone || normalizePhone(phone) !== normalizePhone(expectedPhone)) {
    return NextResponse.json(
      { ok: false, error: "Phone number does not match this account." },
      { status: 403 },
    );
  }

  const requestId = crypto.randomUUID();

  try {
    await query(
      "INSERT INTO login_requests (id, phone, status) VALUES ($1, $2, 'pending')",
      [requestId, phone],
    );
  } catch (error) {
    const failure = serverErrorResponse(error);
    return NextResponse.json({ ok: false, error: failure.error }, { status: failure.status });
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: adminTelegramId,
        text: `XANOUAR KEYAUTH — login request\nPhone: ${phone}\nRequest: ${requestId.slice(0, 8)}\n\nApprove to finish sign-in.`,
        reply_markup: {
          inline_keyboard: [[{ text: "Confirm login", callback_data: `APPROVE:${requestId}` }]],
        },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    const data = await res.json();
    if (!data.ok) {
      await query("UPDATE login_requests SET status = 'failed' WHERE id = $1", [requestId]);
      return NextResponse.json(
        { ok: false, error: "Telegram rejected the message. Press /start with the bot first." },
        { status: 502 },
      );
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Could not reach Telegram." }, { status: 502 });
  }

  return NextResponse.json({ ok: true, requestId });
}
