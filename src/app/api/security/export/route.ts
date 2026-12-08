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

  const type = request.nextUrl.searchParams.get("type") ?? "events";
  const limit = Math.min(Number(request.nextUrl.searchParams.get("limit") ?? "1000"), 5000);
  const days = Math.min(Number(request.nextUrl.searchParams.get("days") ?? "7"), 90);

  try {
    let rows: unknown[];

    if (type === "events") {
      const r = await query(
        `SELECT * FROM security_events 
         WHERE created_at > NOW() - ($1 || ' days')::INTERVAL
         ORDER BY created_at DESC LIMIT $2`,
        [String(days), limit],
      );
      rows = r.rows;
    } else if (type === "logins") {
      const r = await query(
        `SELECT * FROM login_requests 
         WHERE created_at > NOW() - ($1 || ' days')::INTERVAL
         ORDER BY created_at DESC LIMIT $2`,
        [String(days), limit],
      );
      rows = r.rows;
    } else if (type === "bans") {
      const r = await query(
        "SELECT * FROM ip_bans ORDER BY created_at DESC LIMIT $1", 
        [limit]
      );
      rows = r.rows;
    } else {
      return NextResponse.json({ ok: false, error: "Invalid type" }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      type,
      days,
      count: rows.length,
      exported_at: new Date().toISOString(),
      data: rows,
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: "Export failed" }, { status: 500 });
  }
}
