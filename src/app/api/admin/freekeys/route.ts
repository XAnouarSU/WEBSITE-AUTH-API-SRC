// language: TypeScript, file: src/app/api/admin/freekeys/route.ts
// Admin dashboard data for the free-key system (v2).
// GET   -> { settings, tokens (legacy alias), games, sessions, stats }
// PATCH -> updates global settings and/or per-game rows.
import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/auth";
import { query, serverErrorResponse } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GAME_FIELDS = [
  "enabled", "coming_soon", "key_duration_hours", "cooldown_hours",
  "daily_cap", "provider", "verify_mode", "sort_order",
] as const;

const SETTINGS_FIELDS = [
  "enabled", "shortlink_template", "key_duration_hours",
  "cooldown_hours", "daily_cap", "vpn_check_enabled",
] as const;

function startOfDayUtc(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

async function loadGames() {
  const r = await query(
    "SELECT * FROM free_games ORDER BY sort_order, id",
  );
  return r.rows;
}

async function loadSessions() {
  const r = await query(`
    SELECT s.sid, s.status, s.hwid_hash, s.ip, s.country_code,
           s.created_at, s.expires_at, s.visited_at,
           g.slug AS game, lk.key_code AS claimed_key_code
    FROM free_key_sessions s
    JOIN free_games g ON g.id = s.game_id
    LEFT JOIN license_keys lk ON lk.id = s.claimed_key_id
    ORDER BY s.created_at DESC
    LIMIT 300
  `);
  return r.rows;
}

async function loadSettings() {
  const r = await query(
    "SELECT * FROM free_key_settings WHERE project_id IS NULL LIMIT 1",
  );
  return r.rows[0] ?? {
    enabled: false, shortlink_template: "", key_duration_hours: 24,
    cooldown_hours: 24, daily_cap: 100, vpn_check_enabled: false,
  };
}

export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const [settings, games, sessions] = await Promise.all([
      loadSettings(), loadGames(), loadSessions(),
    ]);
    const dayStart = startOfDayUtc();
    const claimedToday = sessions.filter(
      (s: any) => s.status === "claimed" && new Date(s.created_at) >= dayStart,
    ).length;
    const cap = Number(games[0]?.daily_cap ?? settings.daily_cap ?? 100);

    // Legacy alias so the existing web panel keeps rendering without changes.
    const tokens = sessions.map((s: any) => ({
      token: s.sid,
      status: s.status,
      fingerprint_hash: s.hwid_hash,
      ip: s.ip,
      created_at: s.created_at,
      expires_at: s.expires_at,
      claimed_key_code: s.claimed_key_code,
    }));

    return NextResponse.json({
      settings,
      tokens,
      games,
      sessions,
      stats: {
        today_claimed: claimedToday,
        daily_cap: cap,
        pending: sessions.filter((s: any) => s.status === "pending").length,
        claimed: sessions.filter((s: any) => s.status === "claimed").length,
        expired: sessions.filter((s: any) => s.status === "expired").length,
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = serverErrorResponse(error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

export async function PATCH(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: any;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  try {
    // Per-game update: { gameId, ...fields }
    if (body.gameId !== undefined) {
      const id = Number(body.gameId);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ error: "Invalid gameId." }, { status: 400 });
      }
      const sets: string[] = [];
      const values: unknown[] = [];
      for (const f of GAME_FIELDS) {
        if (body[f] === undefined) continue;
        values.push(body[f]);
        sets.push(`${f} = $${values.length}`);
      }
      if (sets.length === 0) {
        return NextResponse.json({ error: "No fields to update." }, { status: 400 });
      }
      values.push(id);
      await query(
        `UPDATE free_games SET ${sets.join(", ")} WHERE id = $${values.length}`,
        values,
      );
      return NextResponse.json({ ok: true, message: "Game settings saved." });
    }

    // Global settings update (legacy shape from the web panel).
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const f of SETTINGS_FIELDS) {
      if (body[f] === undefined) continue;
      values.push(body[f]);
      sets.push(`${f} = $${values.length}`);
    }
    if (sets.length === 0) {
      return NextResponse.json({ error: "No fields to update." }, { status: 400 });
    }
    await query(
      `INSERT INTO free_key_settings (project_id, ${SETTINGS_FIELDS.filter((f) => body[f] !== undefined).join(", ")})
       VALUES (NULL, ${SETTINGS_FIELDS.filter((f) => body[f] !== undefined).map((_, i) => `$${i + 1}`).join(", ")})
       ON CONFLICT (project_id) DO UPDATE SET ${sets.map((s) => s.replace(/(\w+) = \$\d+/, "$1 = EXCLUDED.$1")).join(", ")}`,
      SETTINGS_FIELDS.filter((f) => body[f] !== undefined).map((f) => body[f]),
    );
    return NextResponse.json({ ok: true, message: "Free key settings saved." });
  } catch (error) {
    const failure = serverErrorResponse(error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}
