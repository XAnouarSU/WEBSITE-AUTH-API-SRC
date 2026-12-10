// language: TypeScript, file: src/app/api/getkey/free/mark-visited/route.ts
// Marks a pending session as visited (user returned from shortlink).
// Required before claim in wall mode.
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireEnv, hmacHex, safeEqualHex } from "@/lib/freekey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let sidSecret: string;
  try { sidSecret = requireEnv("FREEKEY_SID_SIGN_SECRET"); }
  catch { return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 }); }

  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 }); }

  const sid = typeof body?.sid === "string" ? body.sid.trim() : "";
  const sig = typeof body?.sig === "string" ? body.sig.trim() : "";
  if (!/^[0-9a-f]{32}$/.test(sid) || !safeEqualHex(hmacHex(sidSecret, sid), sig)) {
    return NextResponse.json({ error: "BAD_SIGNATURE" }, { status: 403 });
  }

  const r = await query<{ status: string }>(
    "SELECT status FROM free_key_sessions WHERE sid = $1 LIMIT 1",
    [sid],
  );
  if (!r.rows[0]) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (r.rows[0].status !== "pending") return NextResponse.json({ error: "NOT_PENDING" }, { status: 409 });

  await query(
    "UPDATE free_key_sessions SET visited_at = NOW() WHERE sid = $1 AND visited_at IS NULL",
    [sid],
  );

  return NextResponse.json({ ok: true });
}
