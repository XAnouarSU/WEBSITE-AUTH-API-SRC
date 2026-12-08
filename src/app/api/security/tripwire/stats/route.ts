import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const days = Math.min(Number(request.nextUrl.searchParams.get("days") ?? "7"), 90);
  const window = `${days} days`;

  try {
    const summary = await query(
      `SELECT
         COUNT(*) AS total_events,
         COUNT(*) FILTER (WHERE event_type = 'auth_attempt') AS auth_attempts,
         COUNT(*) FILTER (WHERE event_type = 'telegram_page') AS telegram_views,
         COUNT(*) FILTER (WHERE event_type = 'admin_access') AS admin_accesses,
         COUNT(*) FILTER (WHERE kind = 'probe') AS probes,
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
      period: window,
      summary: summary.rows[0],
      top_countries: topCountries.rows,
      top_browsers: topBrowsers.rows,
      banned_ips: bans.rows[0],
      exported_at: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Stats failed" }, { status: 500 });
  }
}
