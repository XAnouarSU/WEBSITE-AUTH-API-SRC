import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!id) {
    return NextResponse.json({ ok: false, status: "missing" }, { status: 400 });
  }

  let row: { status: string } | undefined;
  try {
    const result = await query<{ status: string }>(
      "SELECT status FROM login_requests WHERE id = $1 LIMIT 1",
      [id],
    );
    row = result.rows[0];
  } catch {
    return NextResponse.json({ ok: false, status: "error" }, { status: 500 });
  }

  if (!row) {
    return NextResponse.json({ ok: false, status: "not_found" });
  }
  if (row.status !== "confirmed") {
    return NextResponse.json({ ok: false, status: row.status });
  }

  const { token, expiresAt } = createSessionToken();
  const response = NextResponse.json({ ok: true, status: "confirmed", token, expiresAt });
  setSessionCookie(response, token);
  response.headers.set("Cache-Control", "no-store, max-age=0");
  return response;
}
