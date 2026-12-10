// language: TypeScript, file: src/app/get-key/page.tsx
// Free-key flow: pick -> terminal -> gate (auto-verify on return) -> key.
// No Tailwind dependency. Compact centered card.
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

  // Auto-verify when returning from shortlink (sid + sig in URL).
  useEffect(() => {
    const s = params.get("sid");
    const g = params.get("sig");
    if (s && g) {
      setSid(s);
      setSig(g);
      setStage("gate");
      autoVerify(s, g);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  async function autoVerify(s: string, g: string) {
    setBusy(true);
    add("Returned from verification gate.", "sys");
    try {
      // Mark as visited first.
      const markRes = await fetch("/api/getkey/free/mark-visited", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sid: s, sig: g }),
      });
      const markData = await markRes.json();
      if (!markRes.ok) {
        add(`Mark error: ${markData.error || "unknown"}`, "err");
        setBusy(false);
        return;
      }
      add("Visit recorded. Claiming key...", "info");

      // Now claim.
      const res = await fetch(`/api/getkey/free/claim?sid=${encodeURIComponent(s)}&sig=${encodeURIComponent(g)}`);
      const html = await res.text();
      const m = html.match(/value='([A-Za-z0-9_-]+)'/);
      if (m) {
        setKey(m[1]);
        setStage("key");
        add("Key unlocked.", "ok");
      } else if (html.includes("Complete the steps")) {
        add("Verification incomplete. Try again.", "warn");
      } else if (html.includes("already used")) {
        setKey("ALREADY_USED");
        add("Link already used.", "err");
      } else {
        add("Waiting for verification...", "warn");
      }
    } catch {
      add("Network error.", "err");
    } finally {
      setBusy(false);
    }
  }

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
      add("Network error.", "err");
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
          {stage === "gate" && (busy ? "Verifying..." : "Complete the steps to unlock.")}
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
              <a href={shortUrl} target="_blank" rel="noreferrer" style={btn}>
                OPEN VERIFICATION LINK
              </a>
            )}
          </>
        )}

        {stage === "gate" && (
          <>
            <div style={gateBox}>
              <p style={{ margin: 0, fontSize: 12, color: "#cbd5e1", textAlign: "center" }}>
                {key ? "Verification finished." : busy ? "Checking..." : "Open the link, finish the steps, then return here."}
              </p>
            </div>
            {shortUrl && !key && !busy && (
              <a href={shortUrl} target="_blank" rel="noreferrer" style={btn}>
                OPEN VERIFICATION LINK
              </a>
            )}
            {key === "ALREADY_USED" && (
              <p style={errText}>This link was already used. Start again from the app.</p>
            )}
            {key && key !== "ALREADY_USED" && (
              <>
                <input readOnly value={key} style={keyInput} />
                <button style={copyBtn} onClick={copyKey}>
                  {copied ? "COPIED" : "COPY KEY"}
                </button>
              </>
            )}
          </>
        )}

        {stage === "key" && key && (
          <>
            <input readOnly value={key} style={keyInput} />
            <button style={copyBtn} onClick={copyKey}>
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
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  textDecoration: "none",
  boxSizing: "border-box",
};

const copyBtn: React.CSSProperties = {
  ...btn,
  background: "linear-gradient(120deg,#065f46,#047857)",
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

export default function GetKeyPage() {
  return (
    <Suspense fallback={<div style={page} />}>
      <GetKeyFlow />
    </Suspense>
  );
}
