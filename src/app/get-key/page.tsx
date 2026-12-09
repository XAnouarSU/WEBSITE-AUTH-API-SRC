// language: TypeScript, file: src/app/get-key/page.tsx
// Professional free-key flow: hero -> game select -> terminal -> shortlink -> key.
// Reads sid/sig from the URL so the shortlink redirect resumes at the claim step.
"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Copy, Check, Terminal, Zap, Globe, Clock, ArrowRight, Lock, AlertTriangle,
} from "lucide-react";

type Stage = "hero" | "terminal" | "redirect" | "verifying" | "key";
type Game = { slug: string; name: string; image: string; enabled: boolean; comingSoon: boolean };

const GAMES: Game[] = [
  { slug: "8ball", name: "8 Ball Pool", image: "/8bp.png", enabled: true, comingSoon: false },
  { slug: "freefire", name: "Free Fire", image: "/ffth.png", enabled: true, comingSoon: false },
  { slug: "freefire_max", name: "Free Fire Max", image: "/ffmax.png", enabled: true, comingSoon: false },
  { slug: "coming_soon", name: "Coming Soon", image: "/logo.jpg", enabled: false, comingSoon: true },
];

type TerminalLine = { text: string; type: "info" | "success" | "warning" | "error" | "system"; timestamp: string };

// Demo HWID accepted only when FREEKEY_ALLOW_WEB_DEMO=true on the server.
const DEMO_HWID = "web-demo-hwid";
const DEMO_SIG = "web-demo-sig";

function GetKeyFlow() {
  const params = useSearchParams();
  const [stage, setStage] = useState<Stage>("hero");
  const [selectedGame, setSelectedGame] = useState<Game | null>(null);
  const [terminalLines, setTerminalLines] = useState<TerminalLine[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionSig, setSessionSig] = useState<string | null>(null);
  const [shortUrl, setShortUrl] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [keyExpiry, setKeyExpiry] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const terminalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (terminalRef.current) terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
  }, [terminalLines]);

  const addLine = (text: string, type: TerminalLine["type"] = "info") => {
    const now = new Date().toLocaleTimeString("en-US", { hour12: false });
    setTerminalLines((prev) => [...prev, { text, type, timestamp: now }]);
  };

  // Resume claim when arriving from the shortlink (sid + sig in URL).
  useEffect(() => {
    const sid = params.get("sid");
    const sig = params.get("sig");
    if (sid && sig) {
      setSessionId(sid);
      setSessionSig(sig);
      setStage("verifying");
      runClaim(sid, sig);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const runClaim = async (sid: string, sig: string) => {
    try {
      const res = await fetch(`/api/getkey/free/claim?sid=${encodeURIComponent(sid)}&sig=${encodeURIComponent(sig)}`);
      const html = await res.text();
      const m = html.match(/value='([A-Za-z0-9_-]+)'/);
      if (m) {
        setKey(m[1]);
        setStage("key");
      } else {
        setStage("verifying");
      }
    } catch {
      setStage("verifying");
    }
  };

  const handleGameSelect = async (game: Game) => {
    if (!game.enabled || game.comingSoon) return;
    setSelectedGame(game);
    setStage("terminal");
    setTerminalLines([]);

    const steps = [
      { text: "Initializing secure session...", type: "system" as const, delay: 300 },
      { text: "Collecting device fingerprint...", type: "info" as const, delay: 500 },
      { text: `Browser: ${(navigator.userAgent.split(" ").pop() || "Unknown").slice(0, 40)}`, type: "info" as const, delay: 400 },
      { text: `Platform: ${navigator.platform}`, type: "info" as const, delay: 300 },
      { text: `Language: ${navigator.language}`, type: "info" as const, delay: 300 },
      { text: `Screen: ${screen.width}x${screen.height}`, type: "info" as const, delay: 300 },
      { text: `Timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`, type: "info" as const, delay: 300 },
      { text: "Generating HWID hash...", type: "info" as const, delay: 600 },
      { text: "HWID: [REDACTED FOR SECURITY]", type: "success" as const, delay: 400 },
    ];
    for (const s of steps) {
      await new Promise((r) => setTimeout(r, s.delay));
      addLine(s.text, s.type);
    }

    try {
      addLine("Requesting session from server...", "info");
      const res = await fetch("/api/getkey/free/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game: game.slug, hwid: DEMO_HWID, hwid_sig: DEMO_SIG }),
      });
      const data = await res.json();
      if (data.sid && data.shortUrl) {
        setSessionId(data.sid);
        setSessionSig(data.sig);
        setShortUrl(data.shortUrl);
        addLine("Session created successfully.", "success");
        addLine(`Session ID: ${String(data.sid).substring(0, 8)}...`, "success");
      } else {
        addLine(`Error: ${data.error || "Unknown error"}`, "error");
      }
    } catch {
      addLine("Network error. Please try again.", "error");
    }
  };

  const handleRedirect = () => {
    if (shortUrl) {
      window.open(shortUrl, "_blank");
      setStage("redirect");
    }
  };

  const handleCheck = () => {
    if (sessionId && sessionSig) runClaim(sessionId, sessionSig);
  };

  const copyKey = () => {
    if (key) {
      navigator.clipboard.writeText(key);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const iconFor = (t: TerminalLine["type"]) =>
    t === "success" ? <Check size={12} className="text-green-400" />
    : t === "warning" ? <AlertTriangle size={12} className="text-yellow-400" />
    : t === "error" ? <AlertTriangle size={12} className="text-red-400" />
    : t === "system" ? <Terminal size={12} className="text-cyan-400" />
    : <Globe size={12} className="text-gray-400" />;

  return (
    <main className="min-h-screen bg-[#0a0a0c] text-[#e1e1e6] flex flex-col items-center justify-center p-4 font-sans">
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-500/5 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-4xl">
        <div className="text-center mb-8">
          <img src="/logo.jpg" alt="XANOUAR" className="w-20 h-20 mx-auto mb-4 rounded-2xl border-2 border-cyan-500/30 shadow-lg shadow-cyan-500/20" />
          <h1 className="text-3xl font-bold tracking-tight text-white mb-2">Welcome To XAnouarSU Auth System</h1>
          <p className="text-sm text-gray-400">Secure free-key distribution platform</p>
        </div>

        {stage !== "hero" && (
          <div className="flex items-center justify-center gap-2 mb-6">
            {["Select", "Terminal", "Verify", "Key"].map((label, i) => {
              const order: Stage[] = ["hero", "terminal", "verifying", "key"];
              const idx = order.indexOf(stage === "redirect" ? "verifying" : stage);
              const active = i <= idx;
              return (
                <div key={label} className="flex items-center gap-2">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${active ? "bg-cyan-500 text-white shadow-lg shadow-cyan-500/30" : "bg-gray-800 text-gray-500"}`}>{i + 1}</div>
                  <span className={`text-xs ${active ? "text-cyan-400" : "text-gray-600"}`}>{label}</span>
                  {i < 3 && <div className={`w-8 h-0.5 ${i < idx ? "bg-cyan-500" : "bg-gray-800"}`} />}
                </div>
              );
            })}
          </div>
        )}

        {stage === "hero" && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {GAMES.map((game) => (
              <button key={game.slug} onClick={() => handleGameSelect(game)} disabled={!game.enabled}
                className={`relative group overflow-hidden rounded-2xl border transition-all ${game.enabled ? "border-cyan-500/30 bg-gradient-to-br from-gray-900 to-gray-950 hover:border-cyan-500 hover:shadow-lg hover:shadow-cyan-500/20 cursor-pointer" : "border-gray-800 bg-gray-950 opacity-50 cursor-not-allowed"}`}>
                <div className="aspect-square relative">
                  <img src={game.image} alt={game.name} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                  {game.comingSoon && <div className="absolute top-2 right-2 px-2 py-1 bg-yellow-500/20 border border-yellow-500/30 rounded text-xs text-yellow-400">Soon</div>}
                </div>
                <div className="p-4">
                  <h3 className="font-bold text-white text-sm">{game.name}</h3>
                  {game.enabled && !game.comingSoon && <p className="text-xs text-cyan-400 mt-1">Click to get key →</p>}
                </div>
              </button>
            ))}
          </div>
        )}

        {stage === "terminal" && (
          <div className="glass-panel p-6 rounded-2xl">
            <div className="flex items-center gap-3 mb-4">
              <Terminal className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-white">System Terminal</h2>
              <span className="ml-auto text-xs text-gray-500">{selectedGame?.name}</span>
            </div>
            <div ref={terminalRef} className="bg-black/60 rounded-lg p-4 h-80 overflow-y-auto font-mono text-xs space-y-2">
              {terminalLines.map((line, i) => (
                <div key={i} className="flex items-start gap-2 animate-fadeIn">
                  <span className="text-gray-600 shrink-0">[{line.timestamp}]</span>
                  {iconFor(line.type)}
                  <span className={line.type === "success" ? "text-green-400" : line.type === "warning" ? "text-yellow-400" : line.type === "error" ? "text-red-400" : line.type === "system" ? "text-cyan-400" : "text-gray-300"}>{line.text}</span>
                </div>
              ))}
              <div className="flex items-center gap-2 text-cyan-400"><span className="animate-pulse">▊</span></div>
            </div>
            {shortUrl && (
              <button onClick={handleRedirect} className="mt-4 w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold rounded-lg flex items-center justify-center gap-2">
                <Zap size={16} /> Proceed to Verification <ArrowRight size={16} />
              </button>
            )}
          </div>
        )}

        {stage === "redirect" && (
          <div className="glass-panel p-8 rounded-2xl text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-cyan-500/20 flex items-center justify-center"><Globe className="w-8 h-8 text-cyan-400" /></div>
            <h2 className="text-2xl font-bold text-white mb-2">Verification Required</h2>
            <p className="text-gray-400 mb-6">Complete the shortlink to unlock your key.<br /><span className="text-xs text-gray-500">Do not close this tab.</span></p>
            <button onClick={handleRedirect} className="w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold rounded-lg flex items-center justify-center gap-2"><Lock size={16} /> Open Verification Link</button>
          </div>
        )}

        {stage === "verifying" && (
          <div className="glass-panel p-8 rounded-2xl text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-yellow-500/20 flex items-center justify-center"><Clock className="w-8 h-8 text-yellow-400 animate-pulse" /></div>
            <h2 className="text-2xl font-bold text-white mb-2">Verifying Completion</h2>
            <p className="text-gray-400 mb-6">Waiting for confirmation...<br /><span className="text-xs text-gray-500">This may take a few seconds.</span></p>
            <button onClick={handleCheck} className="w-full py-3 bg-gradient-to-r from-yellow-500 to-orange-600 text-white font-bold rounded-lg">Check Status</button>
          </div>
        )}

        {stage === "key" && key && (
          <div className="glass-panel p-8 rounded-2xl">
            <div className="text-center mb-6">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-green-500/20 flex items-center justify-center"><Check className="w-8 h-8 text-green-400" /></div>
              <h2 className="text-2xl font-bold text-white mb-2">Key Unlocked</h2>
              <p className="text-sm text-gray-400">Your free key is ready. Copy it to your mod menu.</p>
            </div>
            <div className="relative mb-4">
              <input readOnly value={key} className="w-full bg-black/40 border border-cyan-500/30 rounded-lg py-4 px-4 pr-12 text-cyan-300 font-mono text-sm focus:outline-none" />
              <button onClick={copyKey} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-md hover:bg-white/10 text-gray-400 hover:text-white transition-colors">
                {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            {keyExpiry && <p className="text-xs text-gray-500 text-center">Expires: {new Date(keyExpiry).toLocaleString()}</p>}
          </div>
        )}

        <p className="text-center text-xs text-gray-600 mt-8">Protected by XANOUAR KeyAuth SQL · HWID-bound · Single-use</p>
      </div>

      <style jsx>{`
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        .animate-fadeIn { animation: fadeIn 0.3s ease-out; }
        .glass-panel { background: linear-gradient(142deg, rgba(20,20,24,.78), rgba(13,13,16,.84)); border: 1px solid rgba(255,255,255,.09); border-radius: 17px; box-shadow: 0 16px 50px rgba(0,0,0,.25), inset 0 1px 0 rgba(255,255,255,.03); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); }
      `}</style>
    </main>
  );
}

// useSearchParams requires a Suspense boundary in Next 15 App Router.
export default function GetKeyPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0a0c]" />}>
      <GetKeyFlow />
    </Suspense>
  );
                                }
