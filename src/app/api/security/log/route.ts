import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (request.headers.get("x-internal-log") !== "true") {
    return new NextResponse("unauthorized", { status: 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    await query(
      `INSERT INTO security_events
       (event_type, path, method, ip, country, region, city, ua, browser, os, device_type, referrer, query_params, dossier)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        body.eventType ?? "unknown",
        body.path ?? "/",
        body.method ?? "GET",
        body.ip ?? "unknown",
        body.country ?? "",
        body.region ?? "",
        body.city ?? "",
        body.ua ?? "",
        body.browser ?? "Unknown",
        body.os ?? "Unknown",
        body.deviceType ?? "unknown",
        body.referrer ?? "",
        JSON.stringify(body.queryParams ?? {}),
        JSON.stringify(body),
      ],
    );
  } catch {
    // logging must never break the visitor response
  }

  return NextResponse.json({ ok: true });
}
