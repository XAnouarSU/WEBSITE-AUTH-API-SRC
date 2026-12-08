import { NextRequest, NextResponse } from "next/server";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function handoffHtml(token: string): string {
  const qs = `provider=telegram&token=${encodeURIComponent(token)}`;
  const scheme = `xanouarkeyauth://auth/callback?${qs}`;
  const intent = `intent://auth/callback?${qs}#Intent;scheme=xanouarkeyauth;end`;
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8" />` +
    `<meta name="viewport" content="width=device-width, initial-scale=1" />` +
    `<title>Approved — opening app</title><style>` +
    `*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#0a0a0f;` +
    `color:#e0e0e0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}` +
    `main{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}` +
    `.card{width:100%;max-width:420px;background:rgba(255,255,255,0.04);` +
    `border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:32px;text-align:center}` +
    `.badge{width:56px;height:56px;margin:0 auto 16px;background:linear-gradient(135deg,#0088cc,#005f8c);` +
    `border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:28px}` +
    `h1{font-size:22px;margin:0 0 8px;color:#fff}p{font-size:13px;color:#888;margin:0 0 20px}` +
    `a.btn{display:block;padding:14px;background:linear-gradient(135deg,#0088cc,#005f8c);` +
    `border-radius:10px;color:#fff;font-size:15px;font-weight:600;text-decoration:none}` +
    `</style></head><body><main><div class="card">` +
    `<div class="badge">✅</div><h1>Telegram approved</h1>` +
    `<p>Returning to XANOUAR KEYAUTH…</p>` +
    `<a class="btn" href="${esc(scheme)}">OPEN XANOUAR KEYAUTH APP</a>` +
    `</div></main><script>` +
    `setTimeout(function(){location.href="${intent}";},300);` +
    `setTimeout(function(){location.href="${scheme}";},1800);` +
    `</script></body></html>`
  );
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const id = q.get("id") ?? "";
  const source = q.get("source") === "app" ? "app" : "web";

  const fail = (msg: string) => {
    const url = new URL("/auth", request.nextUrl.origin);
    url.searchParams.set("error", msg);
    if (source === "app") url.searchParams.set("source", "app");
    return NextResponse.redirect(url.toString());
  };

  if (!id) return fail("Missing request id.");

  let row: { status: string } | undefined;
  try {
    const r = await query<{ status: string }>(
      "SELECT status FROM login_requests WHERE id = $1 LIMIT 1",
      [id],
    );
    row = r.rows[0];
  } catch {
    return fail("Database error.");
  }

  if (!row || row.status !== "confirmed") return fail("Request not confirmed.");

  const { token } = createSessionToken();

  if (source === "app") {
    const res = new NextResponse(handoffHtml(token), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
    setSessionCookie(res, token);
    return res;
  }

  const res = NextResponse.redirect(`${request.nextUrl.origin}/`);
  setSessionCookie(res, token);
  return res;
}
