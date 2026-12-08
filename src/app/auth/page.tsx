"use client";

import { useEffect, useState } from "react";

export default function AuthPage() {
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const e = params.get("error");
    if (e) setError(decodeURIComponent(e));
  }, []);

  async function startOIDC() {
    if (!phone.trim()) { setError("Enter your phone number first."); return; }
    setBusy(true);
    setError("");
    try {
      const source = new URLSearchParams(window.location.search).get("source") ?? "web";
      const res = await fetch("/api/auth/telegram/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, source }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Could not start Telegram login.");
        setBusy(false);
        return;
      }
      window.location.href = data.url;
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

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
        backdropFilter: "blur(20px)",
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

        <label style={{ display: "block", fontSize: 12, color: "#aaa", marginBottom: 6 }}>Phone number</label>
        <input
          type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
          placeholder="+XXX XXX XXX XXX"
          style={{
            width: "100%", padding: "12px 14px", marginBottom: 16,
            background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 10, color: "#fff", fontSize: 15, outline: "none", boxSizing: "border-box",
          }}
        />
        <button onClick={startOIDC} disabled={busy} style={{
          width: "100%", padding: "14px", background: busy ? "#333" : "linear-gradient(135deg, #0088cc, #005f8c)",
          border: "none", borderRadius: 10, color: "#fff", fontSize: 15, fontWeight: 600, cursor: busy ? "wait" : "pointer",
        }}>
          {busy ? "Redirecting…" : "Continue with Telegram"}
        </button>

        {error && (
          <div style={{
            marginTop: 16, padding: 12, background: "rgba(255,80,80,0.15)",
            border: "1px solid rgba(255,80,80,0.3)", borderRadius: 8,
            color: "#ff8080", fontSize: 13, textAlign: "center", wordBreak: "break-word",
          }}>{error}</div>
        )}
      </div>
    </main>
  );
}
