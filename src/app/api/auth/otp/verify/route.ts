import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { query, getRequestIp } from "@/lib/db";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 5;

export async function POST(request: NextRequest) {
  const ip = getRequestIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  try {
    const limit = await checkRateLimit("otp-verify", ip || "unknown", 10, 60);
    if (limit.limited) {
      return NextResponse.json({ ok: false, error: "Too many attempts. Try again shortly." }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }

  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!phone || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ ok: false, error: "Phone and 6-digit code are required." }, { status: 400 });
  }

  let row: { id: string; code_hash: string; expires_at: string; attempts: number } | undefined;
  try {
    const r = await query<{ id: string; code_hash: string; expires_at: string; attempts: number }>(
      "SELECT id, code_hash, expires_at, attempts FROM phone_otp WHERE phone = $1 ORDER BY created_at DESC LIMIT 1",
      [phone],
    );
    row = r.rows[0];
  } catch {
    return NextResponse.json({ ok: false, error: "Database error." }, { status: 500 });
  }

  if (!row) return NextResponse.json({ ok: false, error: "Request a new code first." }, { status: 400 });
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await query("DELETE FROM phone_otp WHERE id = $1", [row.id]);
    return NextResponse.json({ ok: false, error: "Code expired. Request a new one." }, { status: 400 });
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    await query("DELETE FROM phone_otp WHERE id = $1", [row.id]);
    return NextResponse.json({ ok: false, error: "Too many wrong attempts. Request a new code." }, { status: 429 });
  }

  const computed = crypto.createHash("sha256").update(code).digest("hex");
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(row.code_hash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await query("UPDATE phone_otp SET attempts = attempts + 1 WHERE id = $1", [row.id]);
    return NextResponse.json({ ok: false, error: "Invalid code." }, { status: 401 });
  }

  await query("DELETE FROM phone_otp WHERE id = $1", [row.id]);

  const { token, expiresAt } = createSessionToken();
  const res = NextResponse.json({ ok: true, provider: "telegram-otp", expiresAt }, { headers: { "Cache-Control": "no-store" } });
  setSessionCookie(res, token);
  return res;
}
