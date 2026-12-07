import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const SESSION_COOKIE = "xanouar_admin_session";
const SESSION_SECONDS = 60 * 60 * 24;
const MIN_HWID_LENGTH = 20;

type SessionPayload = { role: "admin"; exp: number };
type KeyauthResponse = { success?: boolean; message?: string; sessionid?: string; info?: { username?: string; expiry?: string; ip?: string; hwid?: string; createdate?: string; lastlogin?: string } };

export function isServerConfigured(): boolean {
  return Boolean(
    process.env.KEYAUTH_NAME &&
    process.env.KEYAUTH_OWNERID &&
    process.env.ADMIN_SESSION_SECRET &&
    process.env.DATABASE_URL,
  );
}

async function keyauthGet(params: URLSearchParams): Promise<KeyauthResponse> {
  const base = (process.env.KEYAUTH_BASE_URL ?? "https://keyauth.win/api/1.3/").replace(/\/+$/, "") + "/";
  const response = await fetch(`${base}?${params.toString()}`, {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    headers: { "User-Agent": "XanouarKeyAuthPanel/1.0" },
  });
  if (!response.ok) throw new Error(`keyauth http ${response.status}`);
  const text = await response.text();
  try {
    return JSON.parse(text) as KeyauthResponse;
  } catch {
    return { success: text.trimStart().startsWith("Success"), message: text.trim().split(/\r?\n/)[0] };
  }
}

function resolveAdminHwid(request?: NextRequest): string {
  const staticOverride = (process.env.KEYAUTH_ADMIN_HWID ?? "").trim();
  if (staticOverride) {
    return staticOverride.length >= MIN_HWID_LENGTH ? staticOverride : staticOverride.padEnd(MIN_HWID_LENGTH, "-");
  }

  const ip = request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request?.headers.get("x-real-ip")
    || "unknown";
  const ua = request?.headers.get("user-agent") || "unknown";
  const secret = process.env.ADMIN_SESSION_SECRET || "fallback-secret";

  const hash = createHash("sha256")
    .update(`${ip}|${ua}|${secret}`)
    .digest("hex")
    .toUpperCase();

  const hwid = `XANOUAR-${hash.slice(0, 28)}`;
  return hwid.length >= MIN_HWID_LENGTH ? hwid : hwid.padEnd(MIN_HWID_LENGTH, "-");
}

export async function keyauthLicenseMatches(candidate: string, request?: NextRequest): Promise<boolean> {
  const name = process.env.KEYAUTH_NAME ?? "";
  const ownerid = process.env.KEYAUTH_OWNERID ?? "";
  const ver = process.env.KEYAUTH_APP_VERSION ?? "1.0";
  const hwid = resolveAdminHwid(request);
  const key = candidate.trim();
  if (!name || !ownerid || !key) return false;

  try {
    const init = await keyauthGet(new URLSearchParams({ type: "init", ver, name, ownerid }));
    const sessionid = init.sessionid ?? "";
    if (init.success !== true || !sessionid) {
      console.error("XANOUAR keyauth init rejected:", init.message ?? "no sessionid");
      return false;
    }

    const info = await keyauthGet(
      new URLSearchParams({ type: "info", key, sessionid, name, ownerid }),
    );
    if (info.success !== true) {
      console.error("XANOUAR keyauth info check failed:", info.message ?? "unknown");
      return false;
    }

    const login = await keyauthGet(
      new URLSearchParams({ type: "license", key, sessionid, name, ownerid, hwid }),
    );
    if (login.success !== true) {
      console.error("XANOUAR keyauth license rejected:", login.message ?? "unknown");
      return false;
    }
    return true;
  } catch (error) {
    console.error("XANOUAR keyauth verification failed:", error);
    return false;
  }
}

function signature(payload: string): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("ADMIN_SESSION_SECRET must contain at least 32 bytes.");
  }
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function createSessionToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_SECONDS * 1000;
  const payload = Buffer.from(JSON.stringify({ role: "admin", exp: expiresAt } satisfies SessionPayload))
    .toString("base64url");
  return { token: `${payload}.${signature(payload)}`, expiresAt };
}

export function verifySessionToken(token: string | undefined | null): boolean {
  if (!token || token.length > 2048) return false;
  const [payload, supplied, extra] = token.split(".");
  if (!payload || !supplied || extra !== undefined) return false;
  let expected: string;
  try {
    expected = signature(payload);
  } catch {
    return false;
  }
  const a = Buffer.from(supplied, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<SessionPayload>;
    return data.role === "admin" && typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

export function isAdminRequest(request: NextRequest): boolean {
  return verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
}

export function isSameOriginMutation(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = (forwardedHost || request.headers.get("host") || "").toLowerCase();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto ? `${forwardedProto.replace(/:$/, "")}:` : request.nextUrl.protocol;
  if (!origin || !host || !["https:", "http:"].includes(protocol)) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === host && parsed.protocol === protocol;
  } catch {
    return false;
  }
}

export function isAdminMutationRequest(request: NextRequest): boolean {
  return isAdminRequest(request) && isSameOriginMutation(request);
}

export function setSessionCookie(response: NextResponse, token: string): void {
  const secure = process.env.COOKIE_SECURE !== "false";
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  const secure = process.env.COOKIE_SECURE !== "false";
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}
