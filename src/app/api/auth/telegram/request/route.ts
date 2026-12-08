import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { query } from "@/lib/db";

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

  if (!phone || normalizePhone(phone) !== normalizePhone(expectedPhone)) {
    return NextResponse.json({ ok: false, error: "Phone number does not match this account." }, { status: 403 });
  }

  const requestId = crypto.randomUUID();

  try {
    await query("INSERT INTO login_requests (id, phone, status) VALUES ($1, $2, 'pending')", [requestId, phone]);
  } catch {
    return NextResponse.json({ ok: false, error: "Database error." }, { status: 500 });
  }

  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: adminTelegramId,
        text: `XANOUAR — Login Request\n\n📱 Phone: ${phone}\n🆔 Request: ${requestId.slice(0, 8)}\n\nApprove to finish sign-in.`,
        reply_markup: {
          inline_keyboard: [[{ text: "Confirm login", callback_data: `APPROVE:${requestId}` }]],
        },
      }),
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not send Telegram message." }, { status: 502 });
  }

  return NextResponse.json({ ok: true, requestId });
}
