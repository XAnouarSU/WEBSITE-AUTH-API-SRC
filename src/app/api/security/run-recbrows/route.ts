import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { query } from "@/lib/db";
import { sendTelegramDocument, buildLogDocument } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export async function POST(request: NextRequest) {
  const cronSecret = (process.env.CRON_SECRET ?? "").trim();
  const received = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";

  if (!cronSecret || !safeEqual(received, cronSecret)) {
    return new NextResponse("unauthorized", { status: 401 });
  }

  try {
    const [events, logins, bans, stats] = await Promise.all([
      query(
        `SELECT * FROM security_events WHERE created_at > NOW() - INTERVAL '24 hours' ORDER BY created_at DESC LIMIT 200`,
      ),
      query(
        `SELECT * FROM login_requests WHERE created_at > NOW() - INTERVAL '24 hours' ORDER BY created_at DESC LIMIT 100`,
      ),
      query(`SELECT * FROM ip_bans ORDER BY created_at DESC LIMIT 50`),
      query(
        `SELECT
           COUNT(*) AS total_events,
           COUNT(*) FILTER (WHERE event_type = 'auth_attempt') AS auth_attempts,
           COUNT(DISTINCT ip) AS unique_ips
         FROM security_events WHERE created_at > NOW() - INTERVAL '24 hours'`,
      ),
    ]);

    const payload = {
      period: "24h",
      generated_at: new Date().toISOString(),
      events: events.rows,
      login_requests: logins.rows,
      ip_bans: bans.rows,
      stats: stats.rows[0] ?? {},
    };

    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const fileName = `recbrows_${ts}.log.md`;
    const md = [
      `# recbrows — internal cron report`,
      ``,
      `- generated_at: ${new Date().toISOString()}`,
      `- source: vercel-cron (internal)`,
      `- format: json-in-markdown`,
      ``,
      `## payload`,
      ``,
      "```json",
      JSON.stringify(payload, null, 2),
      "```",
      ``,
    ].join("\n");

    const sent = await sendTelegramDocument(
      fileName,
      md,
      `Cron report ${new Date().toLocaleTimeString()}`,
    );

    return NextResponse.json({
      ok: sent,
      events: events.rows.length,
      logins: logins.rows.length,
      bans: bans.rows.length,
      file: fileName,
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 500 });
  }
      }
