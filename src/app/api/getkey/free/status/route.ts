// language: TypeScript, file: src/app/api/getkey/free/status/route.ts
// Polled by the Mod Menu (C++) to auto-fetch the latest claimed key for its HWID.
import { NextRequest, NextResponse } from "next/server";
import { query, getRequestIp } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { requireEnv, hmacHex, safeEqualHex, normalizeHwid, sha256Hex } from "@/lib/freekey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest) {
  let signSecret: string;
  try { signSecret = requireEnv("FREEKEY_CLIENT_SIGN_SECRET"); }
  catch { return json({ error: "NOT_CONFIGURED" }, 503); }

  const ip = getRequestIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  try {
    const limit = await checkRateLimit("getkey-status", ip || "unknown", 30, 60);
    if (limit.limited) return json({ error: "RATE_LIMITED" }, 429);
  } catch {
    return json({ error: "SERVER_ERROR" }, 500);
  }

  const q = request.nextUrl.searchParams;
  const hwid = normalizeHwid(q.get("hwid"));
  const hwidSig = (q.get("hwid_sig") ?? "").trim();
  const slug = (q.get("game") ?? "").trim().toLowerCase();
  if (!hwid || !hwidSig || !slug) return json({ error: "MISSING_FIELDS" }, 400);
  if (!safeEqualHex(hmacHex(signSecret, hwid), hwidSig)) return json({ error: "BAD_SIGNATURE" }, 403);

  const hwidHash = sha256Hex(hwid);
  const r = await query<{ key_code: string; expires_at: string; status: string }>(
    `SELECT lk.key_code, lk.expires_at, s.status
     FROM free_key_sessions s
     JOIN free_games g ON g.id = s.game_id
     LEFT JOIN license_keys lk ON lk.id = s.claimed_key_id
     WHERE s.hwid_hash = $1 AND g.slug = $2 AND s.status = 'claimed'
     ORDER BY s.created_at DESC LIMIT 1`,
    [hwidHash, slug],
  );
  if (!r.rows[0]) return json({ status: "none" });
  return json({
    status: "claimed",
    key: r.rows[0].key_code,
    expiry: r.rows[0].expires_at,
  });
}
