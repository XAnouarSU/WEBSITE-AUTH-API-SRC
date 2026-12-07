import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, isSameOriginMutation, isServerConfigured, keyauthLicenseMatches, setSessionCookie } from "@/lib/auth";
import { getRequestIp, serverErrorResponse } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: "Same-origin request required." }, { status: 403 });
  }
  if (!isServerConfigured()) {
    return NextResponse.json({ ok: false, error: "keyauth credentials, session secret, and database URL must be configured on the server." }, { status: 503 });
  }
  try {
    const ip = getRequestIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
    const limit = await checkRateLimit("admin-login", ip || "unknown", 5, 30 * 60);
    if (limit.limited) {
      return NextResponse.json(
        { ok: false, error: "Too many sign-in attempts. Please wait before trying again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds), "Cache-Control": "no-store" } },
      );
    }
  } catch (error) {
    const failure = serverErrorResponse(error);
    return NextResponse.json({ ok: false, error: failure.error }, { status: failure.status, headers: { "Cache-Control": "no-store" } });
  }
  let body: unknown;
  try { body = await request.json(); } catch { body = {}; }
  const password = typeof body === "object" && body !== null && "password" in body
    ? (body as { password?: unknown }).password : undefined;
  if (typeof password !== "string" || password.length === 0 || password.length > 512) {
    return NextResponse.json({ ok: false, error: "Enter the keyauth license key." }, { status: 400 });
  }
  if (!(await keyauthLicenseMatches(password, request))) {
    return NextResponse.json({ ok: false, error: "The license key was rejected by keyauth." }, { status: 401 });
  }
  try {
    const { token, expiresAt } = createSessionToken();
    const response = NextResponse.json({ ok: true, expiresAt });
    setSessionCookie(response, token);
    response.headers.set("Cache-Control", "no-store, max-age=0");
    return response;
  } catch (error) {
    console.error("XANOUAR session signing failed:", error);
    return NextResponse.json({ ok: false, error: "Server session configuration is invalid." }, { status: 503 });
  }
}
