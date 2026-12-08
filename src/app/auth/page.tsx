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
    <main className="auth-page">
      <div className="auth-layout">
        <div className="auth-copy">
          <h1>Telegram sign-in</h1>
          <p>Confirm with your Telegram account to continue.</p>
        </div>
        <div className="login-card glass-panel">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+34 XXX XXX XXX"
            style={{ width: "100%", padding: 12, marginBottom: 12 }}
          />
          <button className="primary-button" onClick={submit} disabled={busy}>
            {busy && !message ? "Sending…" : "Send confirmation to Telegram"}
          </button>
          {message && <p style={{ marginTop: 14 }}><b>{message}</b></p>}
          {error && <p style={{ marginTop: 14, color: "#ff6b6b" }}>{error}</p>}
        </div>
      </div>
    </main>
  );
}
