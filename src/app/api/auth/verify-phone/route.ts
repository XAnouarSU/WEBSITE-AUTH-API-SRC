import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/auth";
import { getRequestIp } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normalizePhone(value: string): string {
  return value.replace(/[^\d+]/g, "").replace(/^\+?00/, "").replace(/^\+/, "");
}

async function notifyTelegram(text: string): Promise<void> {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const chatId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  if (!token || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    // notification is best-effort; never block auth on it
  }
}

export async function POST(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "Complete the GitHub and Telegram layers first." },
      { status: 401 },
    );
  }

  const expected = (process.env.ADMIN_PHONE_NUMBER ?? "").trim();
  if (!expected) {
    return NextResponse.json(
      { ok: false, error: "Phone verification is not configured on this server." },
      { status: 503 },
    );
  }

  try {
    const ip = getRequestIp(
      request.headers.get("x-forwarded-for"),
      request.headers.get("x-real-ip"),
    );
    const limit = await checkRateLimit("verify-phone", ip || "unknown", 5, 60);
    if (limit.limited) {
      return NextResponse.json(
        { ok: false, error: "Too many attempts. Try again shortly." },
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

  if (!phone) {
    return NextResponse.json({ ok: false, error: "Phone number is required." }, { status: 400 });
  }

  if (normalizePhone(phone) !== normalizePhone(expected)) {
    await notifyTelegram(` XANOUAR KEYAUTH: rejected phone attempt "${phone}".`);
    return NextResponse.json(
      { ok: false, error: "Phone number does not match this account." },
      { status: 403 },
    );
  }

  await notifyTelegram(
    ` XANOUAR KEYAUTH: login approved. Phone ${phone} verified via GitHub+Telegram layers.`,
  );
  return NextResponse.json(
    { ok: true, provider: "phone", verified: true },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
