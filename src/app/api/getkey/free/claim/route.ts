// language: TypeScript, file: src/app/api/getkey/free/claim/route.ts
// Final redirect target of the short link. Verifies the sid signature,
// optionally proves completion via the provider (webhook) or via the
// visited_at flag set by /api/getkey/free/mark-visited (wall), then mints
// ONE key (single-use). Sends a Telegram notification with bypass-risk
// assessment on every successful claim.
import { NextRequest, NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import {
  requireEnv, hmacHex, safeEqualHex, newKeyCode,
  type GameRow,
} from "@/lib/freekey";
import { verifyCompletion } from "@/lib/shortener";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Session = {
  sid: string; game_id: string; status: string; shortlink_id: string | null;
  expires_at: string; claimed_key_id: string | null; created_at: string;
};

function page(title: string, body: string, status = 200) {
  const html =
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${title}</title>` +
    `<style>body{background:#0a0a0c;color:#e2e8f0;font:14px/1.6 ui-monospace,monospace;` +
    `display:grid;place-items:center;min-height:100vh;margin:0}` +
    `.c{max-width:420px;padding:24px;border:1px solid #22d3ee33;border-radius:14px;` +
    `background:#0d0d10;text-align:center}h1{font-size:18px;margin:0 0 8px}` +
    `.k{width:100%;margin:14px 0;padding:12px;border:1px solid #22d3ee55;border-radius:8px;` +
    `background:#06131a;color:#67e8f9;font:16px ui-monospace,monospace;text-align:center}` +
    `button{padding:10px 18px;border:0;border-radius:8px;background:#06b6d4;color:#fff;` +
    `font-weight:700;cursor:pointer}.muted{color:#64748b;font-size:12px}</style></head>` +
    `<body><div class="c">${body}</div></body></html>`;
  return new NextResponse(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function loadSession(sid: string): Promise<Session | null> {
  const r = await query<Session>(
    `SELECT sid, game_id, status, shortlink_id, expires_at, claimed_key_id, created_at
     FROM free_key_sessions WHERE sid = $1 LIMIT 1`,
    [sid],
  );
  return r.rows[0] ?? null;
}

async function loadGame(id: string): Promise<GameRow | null> {
  const r = await query<GameRow>("SELECT * FROM free_games WHERE id = $1 LIMIT 1", [id]);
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
    // best-effort notification; never block the claim on it
  }
}

export async function GET(request: NextRequest) {
  let sidSecret: string;
  try { sidSecret = requireEnv("FREEKEY_SID_SIGN_SECRET"); }
  catch { return page("Error", "<h1>Not configured</h1>", 503); }

  const q = request.nextUrl.searchParams;
  const sid = (q.get("sid") ?? "").trim();
  const sig = (q.get("sig") ?? "").trim();
  if (!/^[0-9a-f]{32}$/.test(sid) || !safeEqualHex(hmacHex(sidSecret, sid), sig)) {
    return page("Invalid link", "<h1>Invalid or expired link</h1><p class='muted'>This request was rejected.</p>", 403);
  }

  const session = await loadSession(sid);
  if (!session) return page("Not found", "<h1>Session not found</h1>", 404);
  if (session.status === "claimed") return page("Already used", "<h1>This link was already used</h1><p class='muted'>Each link unlocks exactly one key.</p>", 410);
  if (session.status === "expired" || new Date(session.expires_at).getTime() < Date.now()) {
    return page("Expired", "<h1>Session expired</h1><p class='muted'>Start again from the app.</p>", 410);
  }

  const game = await loadGame(session.game_id);
  if (!game) return page("Error", "<h1>Game unavailable</h1>", 404);

  // Verification gate: webhook mode asks the provider; wall mode requires
  // that the user actually returned from the shortlink (visited_at set by
  // /api/getkey/free/mark-visited).
  if (game.verify_mode === "webhook") {
    let ok = false;
    try { ok = await verifyCompletion(game.provider, session.shortlink_id); }
    catch { ok = false; }
    if (!ok) {
      return page("Verifying",
        "<h1>Confirming your completion…</h1>" +
        "<p class='muted'>Return here in a few seconds.</p>" +
        "<script>setTimeout(()=>location.reload(),4000)</script>", 202);
    }
  } else if (game.verify_mode === "wall") {
    const visited = await query<{ visited_at: string | null }>(
      "SELECT visited_at FROM free_key_sessions WHERE sid = $1",
      [sid],
    );
    if (!visited.rows[0]?.visited_at) {
      return page("Not verified",
        "<h1>Complete the steps first</h1>" +
        "<p class='muted'>Return here after finishing the shortlink.</p>", 403);
    }
  }

  const prefix = (process.env.DEFAULT_KEY_PREFIX ?? "XKS").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 12) || "XKS";
  const keyCode = newKeyCode(prefix);
  const expiry = new Date(Date.now() + game.key_duration_hours * 3_600_000).toISOString();

  const minted = await withTransaction(async (client) => {
    // Re-lock and re-check status inside the transaction to prevent races.
    const lock = await client.query<{ status: string }>(
      "SELECT status FROM free_key_sessions WHERE sid = $1 FOR UPDATE", [sid],
    );
    if (lock.rows[0]?.status !== "pending") return null;

    const ins = await client.query<{ id: string }>(
      `INSERT INTO license_keys (key_code, project_id, status, expires_at, note)
       VALUES ($1,$2,'active',$3,$4) RETURNING id`,
      [keyCode, game.project_id, expiry, `Free key via ${game.slug}`],
    );
    await client.query(
      `UPDATE free_key_sessions SET status='claimed', claimed_key_id=$1 WHERE sid=$2`,
      [ins.rows[0].id, sid],
    );
    return { key: keyCode, expiry };
  });

  if (!minted) return page("Already used", "<h1>This link was already used</h1>", 410);

  // Bypass-risk assessment based on elapsed time between session creation
  // and claim. Short elapsed time = likely bypass; long = genuine completion.
  const elapsedSec = Math.round((Date.now() - new Date(session.created_at).getTime()) / 1000);
  const bypassRisk = elapsedSec < 30 ? "HIGH" : elapsedSec < 120 ? "MEDIUM" : "LOW";

  await notifyTelegram(
    `<b>[FREEKEY]</b> KEY CLAIMED\n` +
    `────────────────────────────\n` +
    `  key     : ${minted.key}\n` +
    `  game    : ${game.slug}\n` +
    `  elapsed : ${elapsedSec}s\n` +
    `  risk    : ${bypassRisk}\n` +
    `  ts      : ${new Date().toISOString()}`,
  );

  return page("Your key",
    "<h1>Key unlocked</h1>" +
    `<input class='k' readonly value='${minted.key}' id='k'>` +
    `<button onclick="navigator.clipboard.writeText(document.getElementById('k').value)">COPY KEY</button>` +
    `<p class='muted'>Expires: ${new Date(minted.expiry).toLocaleString()}</p>` +
    `<p class='muted'>Paste it into your Mod Menu.</p>`);
}
