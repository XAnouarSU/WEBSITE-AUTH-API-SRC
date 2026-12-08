"use client";

import { useEffect, useState } from "react";

function canvasHash(): string {
  try {
    const c = document.createElement("canvas");
    c.width = 200;
    c.height = 50;
    const ctx = c.getContext("2d");
    if (!ctx) return "none";
    ctx.textBaseline = "top";
    ctx.font = "14px 'Arial'";
    ctx.fillStyle = "#f60";
    ctx.fillRect(0, 0, 200, 50);
    ctx.fillStyle = "#069";
    ctx.fillText("XANOUAR", 2, 15);
    const data = c.toDataURL();
    let h = 0;
    for (let i = 0; i < data.length; i++) h = (Math.imul(31, h) + data.charCodeAt(i)) | 0;
    return (h >>> 0).toString(16);
  } catch {
    return "err";
  }
}

function webglRenderer(): string {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl") as WebGLRenderingContext | null;
    if (!gl) return "none";
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    if (!dbg) return "nodebug";
    return String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
  } catch {
    return "err";
  }
}

function headlessFlags(): Record<string, boolean> {
  const nav = navigator as Navigator & { webdriver?: boolean };
  const win = window as Window & { chrome?: unknown };
  return {
    webdriver: Boolean(nav.webdriver),
    noChrome: /Chrome/.test(nav.userAgent) && !win.chrome,
    noPlugins: nav.plugins?.length === 0,
    noLanguages: (nav.languages?.length ?? 0) === 0,
  };
}

function collectClientInfo(): Record<string, unknown> {
  const nav = navigator as Navigator & { deviceMemory?: number };
  let ownCookieNames = "none";
  let ownStorageKeys = "none";
  try {
    ownCookieNames = document.cookie
      ? document.cookie.split(";").map((c) => c.trim().split("=")[0]).join(",")
      : "none";
  } catch {
    ownCookieNames = "blocked";
  }
  try {
    ownStorageKeys = Object.keys(localStorage).join(",") || "none";
  } catch {
    ownStorageKeys = "blocked";
  }
  return {
    userAgent: nav.userAgent,
    language: nav.language,
    languages: (nav.languages ?? []).join(","),
    platform: nav.platform,
    cores: nav.hardwareConcurrency,
    memory: nav.deviceMemory ?? "?",
    touchPoints: nav.maxTouchPoints,
    screen: `${screen.width}x${screen.height}@${window.devicePixelRatio}x`,
    colorDepth: screen.colorDepth,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    canvas: canvasHash(),
    webgl: webglRenderer(),
    cookiesEnabled: nav.cookieEnabled,
    localStorageEnabled: (() => {
      try {
        localStorage.setItem("__t", "1");
        localStorage.removeItem("__t");
        return true;
      } catch {
        return false;
      }
    })(),
    ownCookieNames,
    ownStorageKeys,
    referrer: document.referrer || "direct",
    headless: headlessFlags(),
  };
}

export default function AuthPage() {
  const [phone, setPhone] = useState("");
  const [trap, setTrap] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [notifySent, setNotifySent] = useState(false);

  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get("error");
    if (e) setError(decodeURIComponent(e));
  }, []);

  useEffect(() => {
    if (countdown <= 0 || !waiting) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown, waiting]);

  function startPolling(id: string, source: string) {
    const interval = setInterval(async () => {
      try {
        const poll = await fetch(`/api/auth/telegram/poll?id=${encodeURIComponent(id)}`);
        const state = await poll.json();
        if (state.ok && state.token) {
          clearInterval(interval);
          if (source === "app") {
            window.location.href = `xanouarkeyauth://auth/callback?provider=telegram&token=${encodeURIComponent(state.token)}`;
          } else {
            window.location.href = "/";
          }
        } else if (state.status === "failed" || state.status === "not_found") {
          clearInterval(interval);
          setError("Login request expired or rejected. Try again.");
          setBusy(false);
          setWaiting(false);
        }
      } catch {
        clearInterval(interval);
        setError("Polling failed. Check connection.");
        setBusy(false);
        setWaiting(false);
      }
    }, 2000);
  }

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
    setWaiting(true);
    setCountdown(120);
    setNotifySent(false);

    const source = new URLSearchParams(window.location.search).get("source") ?? "web";
    try {
      const res = await fetch("/api/auth/telegram/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: phone.trim(),
          source,
          trap,
          client: collectClientInfo(),
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Request failed.");
        setBusy(false);
        setWaiting(false);
        return;
      }
      setNotifySent(true);
      startPolling(data.requestId, source);
    } catch (e) {
      setError(String(e));
      setWaiting(false);
    } finally {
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
        backdropFilter: "blur(20px)", position: "relative",
      }}>
        {/* مصيدة: الإنسان لا يرى هذا الحقل، البوت يملؤه فيُنكشف */}
        <input
          type="text"
          value={trap}
          onChange={(e) => setTrap(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          style={{ position: "absolute", left: "-9999px", top: 0, opacity: 0, height: 0, width: 0 }}
        />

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
          width: "100%", padding: "14px",
          background: busy ? "#333" : "linear-gradient(135deg, #0088cc, #005f8c)",
          border: "none", borderRadius: 10, color: "#fff", fontSize: 15, fontWeight: 600,
          cursor: busy ? "wait" : "pointer",
        }}>
          {busy ? "Sending…" : "Continue with Telegram"}
        </button>

        {waiting && (
          <div style={{
            marginTop: 16, padding: 14,
            background: countdown > 10 ? "rgba(0,136,204,0.15)" : "rgba(255,165,0,0.15)",
            border: `1px solid ${countdown > 10 ? "rgba(0,136,204,0.3)" : "rgba(255,165,0,0.3)"}`,
            borderRadius: 8, color: countdown > 10 ? "#6ec6ff" : "#ffa500",
            fontSize: 13, textAlign: "center",
          }}>
            <b> Check Telegram Account And Accept</b>
            <br />
            <span style={{ fontSize: 11, opacity: 0.8 }}>
              {countdown > 0 ? `Request expires in ${countdown}s` : "Request expired. Refresh the page."}
            </span>
            {notifySent && (
              <div style={{ fontSize: 10, marginTop: 6, opacity: 0.7 }}>✓ Dossier sent to your bot</div>
            )}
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
