import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { createSessionToken, setSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUTH_AGE_SECONDS = 300;

function verifyTelegramPayload(
  payload: Record<string, string>,
  botToken: string,
): { ok: true; userId: string } | { ok: false; error: string } {
  const receivedHash = (payload.hash ?? "").trim().toLowerCase();
  const authDateRaw = (payload.auth_date ?? "").trim();
  const userId = (payload.id ?? "").trim();

  if (!/^[0-9a-f]{64}$/.test(receivedHash)) return { ok: false, error: "Invalid Telegram signature format." };
  if (!/^\d+$/.test(authDateRaw) || !/^\d+$/.test(userId)) return { ok: false, error: "Missing or invalid Telegram identity fields." };

  const authDateSec = Number(authDateRaw);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDateSec) || nowSec - authDateSec > MAX_AUTH_AGE_SECONDS || authDateSec - nowSec > 60) {
    return { ok: false, error: "Telegram login payload has expired." };
  }

  const dataCheckString = Object.keys(payload)
    .filter((key) => key !== "hash" && payload[key] !== undefined && payload[key] !== "")
    .sort()
    .map((key) => `${key}=${payload[key]}`)
    .join("\n");

  const secretKey = crypto.createHash("sha256").update(botToken).digest();
  const computedHash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const a = Buffer.from(receivedHash, "hex");
  const b = Buffer.from(computedHash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "Telegram signature verification failed." };
  }
  return { ok: true, userId };
}

function normalizePhone(value: string): string {
  return value.replace(/[^\d+]/g, "").replace(/^\+?00/, "").replace(/^\+/, "");
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const source = q.get("source") ?? "web";
  const phone = q.get("phone") ?? "";

  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  const expectedPhone = (process.env.ADMIN_PHONE_NUMBER ?? "").trim();

  const fail = (msg: string) => {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", msg);
    if (source === "app") url.searchParams.set("source", "app");
    return NextResponse.redirect(url.toString());
  };

  if (!botToken || !adminTelegramId || !expectedPhone) return fail("Server not configured.");

  const payload: Record<string, string> = {};
  const fields = ["auth_date", "hash", "id", "first_name", "last_name", "username", "photo_url"];
  for (const f of fields) {
    const v = q.get(f);
    if (v !== null) payload[f] = v;
  }

  const verified = verifyTelegramPayload(payload, botToken);
  if (!verified.ok) return fail(verified.error);
  if (verified.userId !== adminTelegramId) return fail("Unauthorized Telegram account.");
  if (normalizePhone(phone) !== normalizePhone(expectedPhone)) return fail("Phone number does not match this account.");

  const { token } = createSessionToken();

  if (source === "app") {
    const res = NextResponse.redirect(
      `xanouarkeyauth://auth/callback?provider=telegram&token=${encodeURIComponent(token)}`,
    );
    setSessionCookie(res, token);
    return res;
  }
  const res = NextResponse.redirect(`${request.nextUrl.origin}/`);
  setSessionCookie(res, token);
  return res;
}
