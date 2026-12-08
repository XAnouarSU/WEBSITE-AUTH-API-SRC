import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: NextRequest): boolean {
  const secret = (process.env.EXPORT_SECRET ?? "").trim();
  const received = request.headers.get("x-export-secret") ?? "";
  if (!secret) return false;
  const ha = crypto.createHash("sha256").update(received).digest();
  const hb = crypto.createHash("sha256").update(secret).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const days = Math.min(Number(request.nextUrl.searchParams.get("days") ?? "7"), 90);

  try {
    const summary = await query(
      `SELECT
         COUNT(*) AS total_events,
         COUNT(*) FILTER (WHERE event_type = 'auth_attempt') AS auth_attempts,
         COUNT(*) FILTER (WHERE event_type = 'telegram_page') AS telegram_views,
         COUNT(*) FILTER (WHERE event_type = 'admin_access') AS admin_accesses,
         COUNT(DISTINCT ip) AS unique_ips
       FROM security_events
       WHERE created_at > NOW() - ($1 || ' days')::INTERVAL`,
      [String(days)],
    );

    const topCountries = await query(
      `SELECT country, COUNT(*) AS count
       FROM security_events
       WHERE created_at > NOW() - ($1 || ' days')::INTERVAL AND country <> ''
       GROUP BY country ORDER BY count DESC LIMIT 10`,
      [String(days)],
    );

    const topBrowsers = await query(
      `SELECT browser, COUNT(*) AS count
       FROM security_events
       WHERE created_at > NOW() - ($1 || ' days')::INTERVAL
       GROUP BY browser ORDER BY count DESC LIMIT 5`,
      [String(days)],
    );

    const bans = await query("SELECT COUNT(*) AS count FROM ip_bans");

    return NextResponse.json({
      ok: true,
      period: `${days} days`,
      summary: summary.rows[0],
      top_countries: topCountries.rows,
      top_browsers: topBrowsers.rows,
      banned_ips: bans.rows[0],
      exported_at: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: "Stats failed" }, { status: 500 });
  }
}
