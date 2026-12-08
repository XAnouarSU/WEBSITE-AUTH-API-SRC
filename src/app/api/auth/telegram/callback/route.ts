import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, setSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normalizePhone(value: string): string {
  return value.replace(/[^\d+]/g, "").replace(/^\+?00/, "").replace(/^\+/, "");
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const error = request.nextUrl.searchParams.get("error");

  const storedState = typeof window !== "undefined" ? sessionStorage.getItem("oidc_state") : null;
  const codeVerifier = typeof window !== "undefined" ? sessionStorage.getItem("oidc_code_verifier") : null;
  const phone = typeof window !== "undefined" ? sessionStorage.getItem("oidc_phone") : null;

  if (error) {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", error);
    return NextResponse.redirect(url.toString());
  }

  if (!code || !state || state !== storedState || !codeVerifier || !phone) {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", "Invalid OIDC state");
    return NextResponse.redirect(url.toString());
  }

  const botId = process.env.NEXT_PUBLIC_TELEGRAM_BOT_ID ?? "";
  const botSecret = process.env.TELEGRAM_BOT_SECRET ?? "";
  const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  const expectedPhone = (process.env.ADMIN_PHONE_NUMBER ?? "").trim();

  if (!botId || !botSecret || !adminTelegramId || !expectedPhone) {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", "Server not configured");
    return NextResponse.redirect(url.toString());
  }

  // Exchange code for tokens
  const tokenRes = await fetch("https://oauth.telegram.org/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Authorization": "Basic " + Buffer.from(`${botId}:${botSecret}`).toString("base64"),
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: `${request.nextUrl.origin}/api/auth/telegram/callback`,
      code_verifier: codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", "Token exchange failed");
    return NextResponse.redirect(url.toString());
  }

  const tokenData = await tokenRes.json();
  const idToken = tokenData.id_token;

  // Decode ID token (JWT) to get user info
  const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString());
  const userId = payload.sub;

  if (userId !== adminTelegramId) {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", "Unauthorized Telegram account");
    return NextResponse.redirect(url.toString());
  }

  if (normalizePhone(phone) !== normalizePhone(expectedPhone)) {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", "Phone number does not match");
    return NextResponse.redirect(url.toString());
  }

  const { token } = createSessionToken();
  const source = new URLSearchParams(request.nextUrl.search).get("source") ?? "web";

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
