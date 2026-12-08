"use client";

import { useEffect, useRef, useState } from "react";

export default function AuthPage() {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const pollRef = useRef<number | null>(null);

  useEffect(() => () => { if (pollRef.current) window.clearInterval(pollRef.current); }, []);

  async function submit() {
    if (!phone.trim() || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/auth/telegram/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Request failed.");
        setBusy(false);
        return;
      }
      setMessage("Check Telegram Account And Accept");
      pollRef.current = window.setInterval(async () => {
        const poll = await fetch(`/api/auth/telegram/poll?id=${encodeURIComponent(data.requestId)}`);
        const state = await poll.json();
        if (state.ok && state.token) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          const source = new URLSearchParams(window.location.search).get("source");
          if (source === "app") {
            window.location.href = `xanouarkeyauth://auth/callback?provider=telegram&token=${encodeURIComponent(state.token)}`;
          } else {
            window.location.href = "/";
          }
        } else if (state.status === "failed" || state.status === "not_found") {
          if (pollRef.current) window.clearInterval(pollRef.current);
          setError("Login request expired. Try again.");
          setBusy(false);
        }
      }, 2000);
    } catch {
      setError("Network error.");
      setBusy(false);
    }
  }

  return (
    <main style={{
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "radial-gradient(ellipse at top, #1a1a2e 0%, #0a0a0f 100%)",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      color: "#e0e0e0",
      padding: 20,
    }}>
      <div style={{
        width: "100%",
        maxWidth: 420,
        background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 16,
        padding: 32,
        backdropFilter: "blur(20px)",
      }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{
            width: 56, height: 56, margin: "0 auto 16px",
            background: "linear-gradient(135deg, #0088cc, #005f8c)",
            borderRadius: 16,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 28,
          }}>✈</div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0, color: "#fff" }}>Telegram sign-in</h1>
          <p style={{ fontSize: 13, color: "#888", margin: "8px 0 0" }}>
            Confirm with your Telegram account to continue.
          </p>
        </div>

        <label style={{ display: "block", fontSize: 12, color: "#aaa", marginBottom: 6 }}>
          Phone number
        </label>
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+212 6XX XXX XXX"
          style={{
            width: "100%", padding: "12px 14px", marginBottom: 16,
            background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 10, color: "#fff", fontSize: 15, outline: "none",
            boxSizing: "border-box",
          }}
        />

        <button
          onClick={submit}
          disabled={busy}
          style={{
            width: "100%", padding: "14px",
            background: busy ? "#333" : "linear-gradient(135deg, #0088cc, #005f8c)",
            border: "none", borderRadius: 10, color: "#fff",
            fontSize: 15, fontWeight: 600, cursor: busy ? "wait" : "pointer",
          }}
        >
          {busy && !message ? "Sending…" : "Send confirmation to Telegram"}
        </button>

        {message && (
          <div style={{
            marginTop: 16, padding: 12, background: "rgba(0,136,204,0.15)",
            border: "1px solid rgba(0,136,204,0.3)", borderRadius: 8,
            color: "#6ec6ff", fontSize: 13, textAlign: "center",
          }}>
            <b>{message}</b>
          </div>
        )}
        {error && (
          <div style={{
            marginTop: 16, padding: 12, background: "rgba(255,80,80,0.15)",
            border: "1px solid rgba(255,80,80,0.3)", borderRadius: 8,
            color: "#ff8080", fontSize: 13, textAlign: "center",
          }}>
            {error}
          </div>
        )}
      </div>
    </main>
  );
}
