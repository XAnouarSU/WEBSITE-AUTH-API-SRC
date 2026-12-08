"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    onTelegramAuth?: (user: Record<string, string>) => void;
  }
}

export default function AuthPage() {
  const widgetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const source = params.get("source");
    const botId = process.env.NEXT_PUBLIC_TELEGRAM_BOT_ID ?? "";

    if (!botId || !widgetRef.current) return;

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", botId);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    script.setAttribute("data-request-access", "write");
    widgetRef.current.appendChild(script);

    window.onTelegramAuth = async (user: Record<string, string>) => {
      try {
        const res = await fetch("/api/auth/telegram", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(user),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          alert(data.error ?? "Telegram auth failed.");
          return;
        }
        if (source === "app" && data.token) {
          window.location.href = `xanouarkeyauth://auth/callback?provider=telegram&token=${encodeURIComponent(data.token)}`;
        } else {
          window.location.href = "/";
        }
      } catch {
        alert("Network error during Telegram auth.");
      }
    };

    return () => {
      if (widgetRef.current) widgetRef.current.innerHTML = "";
    };
  }, []);

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <div className="auth-copy">
          <h1>Telegram sign-in</h1>
          <p>Confirm with your Telegram account to continue.</p>
        </div>
        <div className="login-card glass-panel">
          <div ref={widgetRef} />
        </div>
      </div>
    </main>
  );
}
