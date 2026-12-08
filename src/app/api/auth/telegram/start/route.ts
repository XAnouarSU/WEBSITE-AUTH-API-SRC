import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sign(value: string): string {
  const secret = process.env.ADMIN_SESSION_SECRET ?? "";
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

export async function POST(request: NextRequest) {
  let phone = "", source = "web";
  try {
    const body = await request.json();
    phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    source = body?.source === "app" ? "app" : "web";
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }

  const botId = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_ID ?? "").trim();
  if (!botId) {
    return NextResponse.json({ ok: false, error: "NEXT_PUBLIC_TELEGRAM_BOT_ID is not set." }, { status: 500 });
  }
  if (!phone) {
    return NextResponse.json({ ok: false, error: "Phone number is required." }, { status: 400 });
  }

  const state = crypto.randomBytes(16).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");

  const payload = Buffer.from(JSON.stringify({ state, codeVerifier, phone, source })).toString("base64url");
  const cookieValue = `${payload}.${sign(payload)}`;

  const origin = request.nextUrl.host;
  const redirectUri = `${request.nextUrl.protocol}//${origin}/api/auth/telegram/callback`;

  const params = new URLSearchParams({
    client_id: botId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid profile phone",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    origin,
  });

  const response = NextResponse.json({ ok: true, url: `https://oauth.telegram.org/auth?${params.toString()}` });
  response.cookies.set("tg_oidc", cookieValue, {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE !== "false",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return response;
}
