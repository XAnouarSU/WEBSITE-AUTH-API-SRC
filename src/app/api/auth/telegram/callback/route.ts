import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { createSessionToken, setSessionCookie } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sign(value: string): string {
  const secret = process.env.ADMIN_SESSION_SECRET ?? "";
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

function readCookie(raw: string | undefined): { state: string; codeVerifier: string; phone: string; source: string } | null {
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(sign(payload), "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function normalizePhone(value: string): string {
  return value.replace(/[^\d+]/g, "").replace(/^\+?00/, "").replace(/^\+/, "");
}

export async function GET(request: NextRequest) {
  const fail = (msg: string) => {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", msg);
    const res = NextResponse.redirect(url.toString());
    res.cookies.delete("tg_oidc");
    return res;
  };

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const oauthError = request.nextUrl.searchParams.get("error");

  if (oauthError) return fail(`Telegram: ${oauthError}`);
  if (!code || !state) return fail("Missing code or state.");

  const stored = readCookie(request.cookies.get("tg_oidc")?.value);
  if (!stored || stored.state !== state) return fail("Invalid OIDC state. Restart the sign-in.");

  const botId = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_ID ?? "").trim();
  const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const adminTelegramId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  const expectedPhone = (process.env.ADMIN_PHONE_NUMBER ?? "").trim();

  if (!botId || !botToken || !adminTelegramId || !expectedPhone) {
    return fail("Server not configured for Telegram OIDC.");
  }

  const redirectUri = `${request.nextUrl.protocol}//${request.nextUrl.host}/api/auth/telegram/callback`;

  let idToken: string | null = null;
  try {
    const tokenRes = await fetch("https://oauth.telegram.org/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Authorization": "Basic " + Buffer.from(`${botId}:${botToken}`).toString("base64"),
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: stored.codeVerifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenRes.ok) {
      const text = await tokenRes.text();
      return fail(`Token exchange failed (${tokenRes.status}): ${text.slice(0, 140)}`);
    }
    const tokenData = await tokenRes.json();
    idToken = tokenData.id_token ?? null;
  } catch (e) {
    return fail(`Token exchange error: ${e}`);
  }

  if (!idToken) return fail("No id_token returned.");

  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"));
  } catch {
    return fail("Could not decode id_token.");
  }

  if (String(claims.sub ?? "") !== adminTelegramId) return fail("Unauthorized Telegram account.");

  if (normalizePhone(stored.phone) !== normalizePhone(expectedPhone)) {
    return fail("Phone number does not match this account.");
  }

  const { token } = createSessionToken();
  const res = stored.source === "app"
    ? NextResponse.redirect(`xanouarkeyauth://auth/callback?provider=telegram&token=${encodeURIComponent(token)}`)
    : NextResponse.redirect(`${request.nextUrl.origin}/`);
  setSessionCookie(res, token);
  res.cookies.delete("tg_oidc");
  return res;
}
