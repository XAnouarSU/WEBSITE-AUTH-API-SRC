// language: TypeScript, file: src/app/api/getkey/free/start/route.ts
// Creates a single-use, HWID-bound free-key session and returns its short link.
// Sends a Telegram notification to the admin on every new session.
// When FREEKEY_ALLOW_WEB_DEMO=true, a browser-only demo HWID is accepted (TEST ONLY).
import { NextRequest, NextResponse } from "next/server";
import { query, getRequestIp } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  requireEnv, sha256Hex, hmacHex, safeEqualHex, normalizeHwid, newSid,
  type GameRow,
} from "@/lib/freekey";
import { createShortLink } from "@/lib/shortener";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SESSION_TTL_MIN = 30;
const DEMO_HWID = "web-demo-hwid";

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function loadGame(slug: string): Promise<GameRow | null> {
  const r = await query<GameRow>(
    "SELECT * FROM free_games WHERE slug = $1 LIMIT 1",
    [slug],
  );
  return r.rows[0] ?? null;
}

async function notifyTelegram(text: string): Promise<void> {
  const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const chatId = (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
  if (!token || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    // notification is best-effort; never block the flow on it
  }
}

export async function POST(request: NextRequest) {
  let signSecret: string;
  let sidSecret: string;
  try {
    signSecret = requireEnv("FREEKEY_CLIENT_SIGN_SECRET");
    sidSecret = requireEnv("FREEKEY_SID_SIGN_SECRET");
  } catch {
    return json({ error: "NOT_CONFIGURED" }, 503);
  }

  const ip = getRequestIp(
    request.headers.get("x-forwarded-for"),
    request.headers.get("x-real-ip"),
  );
  try {
    const limit = await checkRateLimit("getkey-start", ip || "unknown", 5, 60);
    if (limit.limited) return json({ error: "RATE_LIMITED" }, 429);
  } catch {
    return json({ error: "SERVER_ERROR" }, 500);
  }

  let body: any;
  try { body = await request.json(); } catch { return json({ error: "INVALID_JSON" }, 400); }

  const hwid = normalizeHwid(body?.hwid);
  const hwidSig = typeof body?.hwid_sig === "string" ? body.hwid_sig.trim() : "";
  const slug = typeof body?.game === "string" ? body.game.trim().toLowerCase() : "";
  if (!hwid || !hwidSig || !slug) return json({ error: "MISSING_FIELDS" }, 400);

  // Signature check, with an explicit demo bypass for browser testing only.
  const allowDemo = (process.env.FREEKEY_ALLOW_WEB_DEMO ?? "").trim() === "true";
  const demoOk = allowDemo && hwid === DEMO_HWID;
  if (!demoOk && !safeEqualHex(hmacHex(signSecret, hwid), hwidSig)) {
    return json({ error: "BAD_SIGNATURE" }, 403);
  }

  const game = await loadGame(slug);
  if (!game || !game.enabled || game.coming_soon) return json({ error: "GAME_UNAVAILABLE" }, 404);

  const hwidHash = sha256Hex(hwid);

  try {
    const banned = await query<{ ip: string }>(
      "SELECT ip FROM ip_bans WHERE ip = $1 LIMIT 1", [ip || ""],
    );
    if (banned.rows[0]) return json({ error: "ACCESS_DENIED" }, 403);
  } catch {
    return json({ error: "SERVER_ERROR" }, 500);
  }

  const lastClaimed = await query<{ created_at: string }>(
    `SELECT created_at FROM free_key_sessions
     WHERE hwid_hash = $1 AND game_id = $2 AND status = 'claimed'
     ORDER BY created_at DESC LIMIT 1`,
    [hwidHash, game.id],
  );
  if (lastClaimed.rows[0]) {
    const elapsedH = (Date.now() - new Date(lastClaimed.rows[0].created_at).getTime()) / 3_600_000;
    if (elapsedH < game.cooldown_hours) {
      return json({ error: "COOLDOWN", retry_hours: Math.ceil(game.cooldown_hours - elapsedH) }, 429);
    }
  }

  const today = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM free_key_sessions
     WHERE game_id = $1 AND status = 'claimed' AND created_at > date_trunc('day', NOW())`,
    [game.id],
  );
  if (Number(today.rows[0]?.count ?? 0) >= game.daily_cap) {
    return json({ error: "DAILY_CAP_REACHED" }, 429);
  }

  const existing = await query<{ sid: string; shortlink_url: string | null }>(
    `SELECT sid, shortlink_url FROM free_key_sessions
     WHERE hwid_hash = $1 AND game_id = $2 AND status = 'pending' AND expires_at > NOW()
     LIMIT 1`,
    [hwidHash, game.id],
  );
  if (existing.rows[0]) {
    return json({
      sid: existing.rows[0].sid,
      sig: hmacHex(sidSecret, existing.rows[0].sid),
      shortUrl: existing.rows[0].shortlink_url,
      expires_in_min: SESSION_TTL_MIN,
    });
  }

  await query(
    `UPDATE free_key_sessions SET status = 'expired'
     WHERE hwid_hash = $1 AND game_id = $2 AND status = 'pending'`,
    [hwidHash, game.id],
  );

  const sid = newSid();
  const appUrl = requireEnv("FREEKEY_APP_URL").replace(/\/+$/, "");
  const claimUrl = `${appUrl}/get-key?sid=${sid}&sig=${hmacHex(sidSecret, sid)}`;

  let shortUrl: string | null = null;
  let linkId: string | null = null;
  try {
    const r = await createShortLink(game.provider, claimUrl);
    shortUrl = r.shortUrl;
    linkId = r.linkId;
  } catch {
    return json({ error: "SHORTENER_UNAVAILABLE" }, 502);
  }

  await query(
    `INSERT INTO free_key_sessions
       (sid, hwid_hash, game_id, status, shortlink_id, shortlink_url, ip, country_code, expires_at)
     VALUES ($1,$2,$3,'pending',$4,$5,$6,$7, NOW() + INTERVAL '1 minutes' * $8)`,
    [sid, hwidHash, game.id, linkId, shortUrl, ip, request.headers.get("x-vercel-ip-country"), SESSION_TTL_MIN],
  );

  await notifyTelegram(
    `<b>[FREEKEY]</b> NEW SESSION\n` +
    `────────────────────────────\n` +
    `  game    : ${game.slug}\n` +
    `  hwid    : ${hwidHash.substring(0, 16)}...\n` +
    `  ip      : ${ip || "unknown"}\n` +
    `  country : ${request.headers.get("x-vercel-ip-country") || "???"}\n` +
    `  sid     : ${sid.substring(0, 8)}...\n` +
    `  ts      : ${new Date().toISOString()}`,
  );

  return json({ sid, sig: hmacHex(sidSecret, sid), shortUrl, expires_in_min: SESSION_TTL_MIN });
}
