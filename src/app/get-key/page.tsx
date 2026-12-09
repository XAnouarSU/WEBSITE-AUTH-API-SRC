// language: TypeScript, file: src/app/get-key/page.tsx
// Free-key flow without Tailwind: all styling is inline so it renders
// correctly even when no CSS framework is installed.
// Compact centered card: logo -> icon grid -> single action -> terminal -> key.
"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

type Stage = "pick" | "terminal" | "gate" | "key";

type Game = {
  slug: string;
  name: string;
  image: string;
  enabled: boolean;
  comingSoon: boolean;
};

const GAMES: Game[] = [
  { slug: "8ball", name: "8 Ball Pool", image: "/8bp.png", enabled: true, comingSoon: false },
  { slug: "freefire", name: "Free Fire", image: "/ffth.png", enabled: true, comingSoon: false },
  { slug: "freefire_max", name: "Free Fire Max", image: "/ffmax.png", enabled: true, comingSoon: false },
  { slug: "coming_soon", name: "Coming Soon", image: "/logo.jpg", enabled: false, comingSoon: true },
];

type Line = { text: string; tone: "sys" | "info" | "ok" | "warn" | "err" };

// Demo HWID accepted only when FREEKEY_ALLOW_WEB_DEMO=true on the server.
const DEMO_HWID = "web-demo-hwid";
const DEMO_SIG = "web-demo-sig";

const TONES: Record<Line["tone"], string> = {
  sys: "#22d3ee",
  info: "#94a3b8",
  ok: "#7ce0ac",
  warn: "#e6b86f",
  err: "#f87171",
};

function GetKeyFlow() {
  const params = useSearchParams();
  const [stage, setStage] = useState<Stage>("pick");
  const [picked, setPicked] = useState<Game | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [sid, setSid] = useState<string | null>(null);
  const [sig, setSig] = useState<string | null>(null);
  const [shortUrl, setShortUrl] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [lines]);

  const add = (text: string, tone: Line["tone"] = "info") =>
    setLines((prev) => [...prev, { text, tone }]);

  // Resume claim when arriving back from the shortlink (sid + sig in URL).
  useEffect(() => {
    const s = params.get("sid");
    const g = params.get("sig");
    if (s && g) {
      setSid(s);
      setSig(g);
      setStage("gate");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  async function startSession(game: Game) {
    setPicked(game);
    setStage("terminal");
    setLines([]);
    setBusy(true);
    add("Initializing secure session...", "sys");
    await new Promise((r) => setTimeout(r, 350));
    add(`Device: ${navigator.platform || "unknown"}`, "info");
    add(`Region: ${navigator.language || "unknown"}`, "info");
    add("Requesting session from server...", "info");
    try {
      const res = await fetch("/api/getkey/free/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game: game.slug, hwid: DEMO_HWID, hwid_sig: DEMO_SIG }),
      });
      const data = await res.json();
      if (data.sid && data.shortUrl) {
        setSid(data.sid);
        setSig(data.sig);
        setShortUrl(data.shortUrl);
        add("Session created.", "ok");
        add(`SID ${String(data.sid).slice(0, 8)}...`, "ok");
      } else {
        add(`Error: ${data.error || "unknown"}`, "err");
      }
    } catch {
      add("Network error. Check the server and try again.", "err");
    } finally {
      setBusy(false);
    }
  }

  async function checkClaim() {
    if (!sid || !sig) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/getkey/free/claim?sid=${encodeURIComponent(sid)}&sig=${encodeURIComponent(sig)}`);
      const html = await res.text();
      const m = html.match(/value='([A-Za-z0-9_-]+)'/);
      if (m) setKey(m[1]);
      else if (html.includes("already used")) setKey("ALREADY_USED");
    } catch {
      /* stay on gate */
    } finally {
      setBusy(false);
    }
  }

  function copyKey() {
    if (!key || key === "ALREADY_USED") return;
    navigator.clipboard.writeText(key);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div style={page}>
      <div style={card}>
        <img
          src="/logo.jpg"
          alt="XANOUAR"
          style={logo}
          onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = "hidden"; }}
        />
        <h1 style={title}>XANOUAR KEYAUTH</h1>
        <p style={sub}>
          {stage === "pick" && "Select a game to get your free key."}
          {stage === "terminal" && `Session — ${picked?.name ?? ""}`}
          {stage === "gate" && "Complete the steps to unlock."}
          {stage === "key" && "Key unlocked."}
        </p>

        {stage === "pick" && (
          <div style={grid}>
            {GAMES.map((g) => (
              <button
                key={g.slug}
                disabled={!g.enabled}
                onClick={() => startSession(g)}
                style={{
                  ...tile,
                  opacity: g.enabled ? 1 : 0.4,
                  cursor: g.enabled ? "pointer" : "not-allowed",
                  borderColor: g.enabled ? "#22d3ee55" : "#ffffff14",
                }}
              >
                <span style={iconBox}>
                  <img
                    src={g.image}
                    alt=""
                    style={iconImg}
                    onError={(e) => {
                      const el = e.currentTarget as HTMLImageElement;
                      el.style.display = "none";
                      (el.parentElement as HTMLElement).innerText = g.name.slice(0, 2).toUpperCase();
                    }}
                  />
                </span>
                <span style={tileName}>{g.name}</span>
                {g.comingSoon && <span style={soonTag}>SOON</span>}
              </button>
            ))}
          </div>
        )}

        {stage === "terminal" && (
          <>
            <div ref={logRef} style={log}>
              {lines.map((l, i) => (
                <div key={i} style={{ color: TONES[l.tone], fontFamily: "ui-monospace,monospace", fontSize: 11, lineHeight: 1.7 }}>
                  &gt; {l.text}
                </div>
              ))}
            </div>
            {shortUrl && (
              <button style={btn} onClick={() => setStage("gate")}>
                CONTINUE
              </button>
            )}
          </>
        )}

        {stage === "gate" && (
          <>
            <div style={gateBox}>
              <p style={{ margin: 0, fontSize: 12, color: "#cbd5e1" }}>
                {key ? "Verification finished." : "Open the link, finish the steps, then check below."}
              </p>
            </div>
            {shortUrl && !key && (
              <a href={shortUrl} target="_blank" rel="noreferrer" style={{ ...btn, textDecoration: "none", display: "block", textAlign: "center" }}>
                OPEN VERIFICATION LINK
              </a>
            )}
            {!key && (
              <button style={{ ...btn, background: "#0e7490" }} disabled={busy} onClick={checkClaim}>
                {busy ? "CHECKING..." : "CHECK STATUS"}
              </button>
            )}
            {key === "ALREADY_USED" && (
              <p style={errText}>This link was already used. Start again from the app.</p>
            )}
            {key && key !== "ALREADY_USED" && (
              <>
                <input readOnly value={key} style={keyInput} />
                <button style={{ ...btn, background: "#065f46" }} onClick={copyKey}>
                  {copied ? "COPIED" : "COPY KEY"}
                </button>
              </>
            )}
          </>
        )}

        {stage === "key" && key && (
          <>
            <input readOnly value={key} style={keyInput} />
            <button style={{ ...btn, background: "#065f46" }} onClick={copyKey}>
              {copied ? "COPIED" : "COPY KEY"}
            </button>
          </>
        )}

        <p style={foot}>HWID-bound · single-use · XANOUAR KeyAuth SQL</p>
      </div>
    </div>
  );
}

const page: React.CSSProperties = {
  minHeight: "100dvh",
  background: "#0a0a0c",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
  fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  color: "#e2e8f0",
};

const card: React.CSSProperties = {
  width: "100%",
  maxWidth: 380,
  background: "linear-gradient(142deg, rgba(20,20,24,.92), rgba(13,13,16,.96))",
  border: "1px solid rgba(255,255,255,.10)",
  borderRadius: 16,
  padding: "22px 20px",
  boxShadow: "0 16px 50px rgba(0,0,0,.5)",
  textAlign: "center",
};

const logo: React.CSSProperties = {
  width: 56,
  height: 56,
  borderRadius: 14,
  objectFit: "cover",
  border: "1px solid rgba(34,211,238,.35)",
  marginBottom: 10,
};

const title: React.CSSProperties = { margin: "0 0 4px", fontSize: 16, letterSpacing: ".08em", color: "#fff" };
const sub: React.CSSProperties = { margin: "0 0 16px", fontSize: 11, color: "#64748b" };

const grid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 10,
};

const tile: React.CSSProperties = {
  position: "relative",
  background: "#0d0d10",
  border: "1px solid",
  borderRadius: 12,
  padding: "12px 8px 10px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 8,
  color: "#e2e8f0",
};

const iconBox: React.CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 10,
  overflow: "hidden",
  background: "#121215",
  border: "1px solid rgba(255,255,255,.08)",
  display: "grid",
  placeItems: "center",
  fontSize: 12,
  color: "#22d3ee",
  fontWeight: 700,
};

const iconImg: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
const tileName: React.CSSProperties = { fontSize: 10, fontWeight: 600 };
const soonTag: React.CSSProperties = {
  position: "absolute",
  top: 6,
  right: 6,
  fontSize: 8,
  padding: "2px 6px",
  borderRadius: 6,
  background: "rgba(230,184,111,.15)",
  color: "#e6b86f",
  border: "1px solid rgba(230,184,111,.3)",
};

const log: React.CSSProperties = {
  background: "#050507",
  border: "1px solid rgba(255,255,255,.08)",
  borderRadius: 10,
  padding: "10px 12px",
  height: 150,
  overflowY: "auto",
  textAlign: "left",
  marginBottom: 12,
};

const gateBox: React.CSSProperties = {
  background: "#0d0d10",
  border: "1px solid rgba(255,255,255,.08)",
  borderRadius: 10,
  padding: "12px",
  marginBottom: 12,
};

const btn: React.CSSProperties = {
  width: "100%",
  minHeight: 42,
  border: "1px solid rgba(34,211,238,.6)",
  borderRadius: 10,
  background: "linear-gradient(120deg,#06b6d4,#0e7490)",
  color: "#fff",
  fontWeight: 800,
  fontSize: 12,
  letterSpacing: ".06em",
  cursor: "pointer",
  marginTop: 10,
};

const keyInput: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#06131a",
  border: "1px solid rgba(34,211,238,.5)",
  borderRadius: 10,
  padding: "12px",
  color: "#67e8f9",
  fontFamily: "ui-monospace,monospace",
  fontSize: 14,
  textAlign: "center",
  marginTop: 12,
};

const errText: React.CSSProperties = { color: "#f87171", fontSize: 11, marginTop: 10 };
const foot: React.CSSProperties = { marginTop: 16, fontSize: 9, color: "#475569", letterSpacing: ".05em" };

// useSearchParams requires a Suspense boundary in Next 15 App Router.
export default function GetKeyPage() {
  return (
    <Suspense fallback={<div style={page} />}>
      <GetKeyFlow />
    </Suspense>
  );
}
