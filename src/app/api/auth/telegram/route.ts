import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, isSameOriginMutation, setSessionCookie } from "@/lib/auth";
import { getRequestIp, serverErrorResponse } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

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

  if (!/^[0-9a-f]{64}$/.test(receivedHash)) {
    return { ok: false, error: "Invalid Telegram signature format." };
  }
  if (!/^\d+$/.test(authDateRaw) || !/^\d+$/.test(userId)) {
    return { ok: false, error: "Missing or invalid Telegram identity fields." };
  }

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

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: "Same-origin request required." }, { status: 403 });
  }

  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  const sessionSecret = (process.env.ADMIN_SESSION_SECRET ?? "").trim();

  if (!botToken || !adminTelegramId || !sessionSecret) {
    return NextResponse.json(
      { ok: false, error: "Telegram authentication environment variables are not configured." },
      { status: 503 },
    );
  }

  try {
    const ip = getRequestIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
    const limit = await checkRateLimit("telegram-auth", ip || "unknown", 10, 60);
    if (limit.limited) {
      return NextResponse.json(
        { ok: false, error: "Too many Telegram sign-in attempts. Try again shortly." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds), "Cache-Control": "no-store" } },
      );
    }
  } catch (error) {
    const failure = serverErrorResponse(error);
    return NextResponse.json({ ok: false, error: failure.error }, { status: failure.status, headers: { "Cache-Control": "no-store" } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ ok: false, error: "Invalid Telegram login body." }, { status: 400 });
  }

  const rawRecord = body as Record<string, unknown>;
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawRecord)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      normalized[k] = String(v);
    }
  }

  const verified = verifyTelegramPayload(normalized, botToken);
  if (!verified.ok) {
    return NextResponse.json({ ok: false, error: verified.error }, { status: 401 });
  }

  if (verified.userId !== adminTelegramId) {
    return NextResponse.json({ ok: false, error: "Unauthorized Telegram account." }, { status: 403 });
  }

  try {
    const { token, expiresAt } = createSessionToken();
    const response = NextResponse.json({ ok: true, provider: "telegram", expiresAt, token });
    setSessionCookie(response, token);
    response.headers.set("Cache-Control", "no-store, max-age=0");
    return response;
  } catch (error) {
    console.error("XANOUAR Telegram session creation failed:", error);
    return NextResponse.json({ ok: false, error: "Server session configuration is invalid." }, { status: 503 });
  }
}
