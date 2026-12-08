"use client";

import { useEffect, useState } from "react";

export default function AuthPage() {
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [status, setStatus] = useState<"idle" | "waiting" | "approved" | "rejected">("idle");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const e = params.get("error");
    if (e) setError(decodeURIComponent(e));
  }, []);

  useEffect(() => {
    if (countdown <= 0 || status !== "waiting") return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown, status]);

  async function submit() {
    if (!phone.trim()) {
      setError("Enter your phone number first.");
      return;
    }
    if (!/^\+[1-9]\d{6,14}$/.test(phone.trim())) {
      setError("Invalid phone format. Use +[country code][number].");
      return;
    }
    setError("");
    setBusy(true);
    setCountdown(120);
    setStatus("waiting");

    try {
      const source = new URLSearchParams(window.location.search).get("source") ?? "web";
      const res = await fetch("/api/auth/telegram/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, source }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Request failed.");
        setBusy(false);
        setStatus("idle");
        return;
      }

      // Poll for approval
      const pollInterval = setInterval(async () => {
        try {
          const poll = await fetch(`/api/auth/telegram/poll?id=${encodeURIComponent(data.requestId)}`);
          const state = await poll.json();
          if (state.ok && state.token) {
            clearInterval(pollInterval);
            setStatus("approved");
            if (source === "app") {
              window.location.href = `xanouarkeyauth://auth/callback?provider=telegram&token=${encodeURIComponent(state.token)}`;
            } else {
              window.location.href = "/";
            }
          } else if (state.status === "failed" || state.status === "not_found") {
            clearInterval(pollInterval);
            setError("Login request expired. Try again.");
            setBusy(false);
            setStatus("idle");
          }
        } catch {
          clearInterval(pollInterval);
          setError("Polling failed.");
          setBusy(false);
          setStatus("idle");
        }
      }, 2000);
    } catch (e) {
      setError(String(e));
      setBusy(false);
      setStatus("idle");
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
        <button onClick={submit} disabled={busy} style={{
          width: "100%", padding: "14px", background: busy ? "#333" : "linear-gradient(135deg, #0088cc, #005f8c)",
          border: "none", borderRadius: 10, color: "#fff", fontSize: 15, fontWeight: 600, cursor: busy ? "wait" : "pointer",
        }}>
          {busy ? "Sending…" : "Continue with Telegram"}
        </button>

        {status === "waiting" && (
          <div style={{
            marginTop: 16, padding: 14,
            background: countdown > 10 ? "rgba(0,136,204,0.15)" : "rgba(255,165,0,0.15)",
            border: `1px solid ${countdown > 10 ? "rgba(0,136,204,0.3)" : "rgba(255,165,0,0.3)"}`,
            borderRadius: 8,
            color: countdown > 10 ? "#6ec6ff" : "#ffa500",
            fontSize: 13, textAlign: "center",
          }}>
            <b>📱 Check Telegram Account And Accept</b>
            <br />
            <span style={{ fontSize: 11, opacity: 0.8 }}>
              {countdown > 0 ? `Request expires in ${countdown}s` : "Request expired. Refresh the page."}
            </span>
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
