import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

export default async function AuthPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const source = sp.source === "app" ? "app" : "web";
  const error = typeof sp.error === "string" ? sp.error : "";
  const wait = typeof sp.wait === "string" ? sp.wait : "";

  let status = "";
  let ageSec = 0;
  if (wait) {
    try {
      const r = await query<{ status: string; created_at: string }>(
        "SELECT status, created_at FROM login_requests WHERE id = $1 LIMIT 1",
        [wait],
      );
      const row = r.rows[0];
      if (row) {
        status = row.status;
        ageSec = Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 1000));
      } else {
        status = "not_found";
      }
    } catch {
      status = "error";
    }
    if (status === "confirmed") {
      const { redirect } = await import("next/navigation");
      redirect(`/api/auth/telegram/finish?id=${wait}&source=${source}`);
    }
  }

  const expired = Boolean(wait) && (status === "failed" || status === "not_found" || status === "error" || ageSec > 120);
  const remaining = Math.max(0, 120 - ageSec);
  const waiting = Boolean(wait) && !expired;

  return (
    <main style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "radial-gradient(ellipse at top, #1a1a2e 0%, #0a0a0f 100%)",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      color: "#e0e0e0", padding: 20,
    }}>
      <div style={{
        width: "100%", maxWidth: 420, background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.1)", borderRadius: 16, padding: 32,
      }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{
            width: 56, height: 56, margin: "0 auto 16px",
            background: "linear-gradient(135deg, #0088cc, #005f8c)", borderRadius: 16,
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28,
          }}>✈</div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: "#fff" }}>Telegram sign-in</h1>
          <p style={{ fontSize: 13, color: "#888", margin: "8px 0 0" }}>
            Confirm with your Telegram account to continue.
          </p>
        </div>

        {waiting ? (
          <div style={{
            padding: 14, background: "rgba(0,136,204,0.15)",
            border: "1px solid rgba(0,136,204,0.3)", borderRadius: 8,
            color: "#6ec6ff", fontSize: 13, textAlign: "center",
          }}>
            <meta httpEquiv="refresh" content="3" />
            <b>📱 Check Telegram Account And Accept</b>
            <br />
            <span style={{ fontSize: 11, opacity: 0.8 }}>Request expires in {remaining}s</span>
          </div>
        ) : (
          <form action="/api/auth/telegram/web-start" method="POST">
            <input type="hidden" name="source" value={source} />
            <label style={{ display: "block", fontSize: 12, color: "#aaa", marginBottom: 6 }}>Phone number</label>
            <input
              type="tel" name="phone" placeholder="+XXX XXX XXX XXX" required
              style={{
                width: "100%", padding: "12px 14px", marginBottom: 16,
                background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 10, color: "#fff", fontSize: 15, outline: "none", boxSizing: "border-box",
              }}
            />
            <button type="submit" style={{
              width: "100%", padding: "14px",
              background: "linear-gradient(135deg, #0088cc, #005f8c)",
              border: "none", borderRadius: 10, color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer",
            }}>
              Continue with Telegram
            </button>
          </form>
        )}

        {expired && (
          <div style={{
            marginTop: 16, padding: 12, background: "rgba(255,165,0,0.15)",
            border: "1px solid rgba(255,165,0,0.3)", borderRadius: 8,
            color: "#ffa500", fontSize: 13, textAlign: "center",
          }}>
            Request expired or rejected. Enter your number again.
          </div>
        )}

        {error && (
          <div style={{
            marginTop: 16, padding: 12, background: "rgba(255,80,80,0.15)",
            border: "1px solid rgba(255,80,80,0.3)", borderRadius: 8,
            color: "#ff8080", fontSize: 13, textAlign: "center", wordBreak: "break-word",
          }}>{error}</div>
        )}

        <div style={{ marginTop: 20, textAlign: "center", fontSize: 10, color: "#555" }}>
          Secured by Telegram Bot · XANOUAR KEYAUTH
        </div>
      </div>
    </main>
  );
}
