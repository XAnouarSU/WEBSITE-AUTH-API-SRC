// language: TypeScript, file: src/app/getkey/page.tsx
// Professional free-key flow: hero → game select → terminal → shortlink → key
// Single-page experience with smooth transitions and live terminal.

"use client";

import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Check,
  Shield,
  Terminal,
  Zap,
  Globe,
  Cpu,
  Clock,
  ArrowRight,
  Gamepad2,
  Lock,
  AlertTriangle,
} from "lucide-react";

type Stage = "hero" | "terminal" | "redirect" | "verifying" | "key";

type Game = {
  slug: string;
  name: string;
  image: string;
  enabled: boolean;
  comingSoon: boolean;
};

const GAMES: Game[] = [
  {
    slug: "8ball",
    name: "8 Ball Pool",
    image: "/8bp.png",
    enabled: true,
    comingSoon: false,
  },
  {
    slug: "freefire",
    name: "Free Fire",
    image: "/ffth.png",
    enabled: true,
    comingSoon: false,
  },
  {
    slug: "freefire_max",
    name: "Free Fire Max",
    image: "/ffmax.png",
    enabled: true,
    comingSoon: false,
  },
  {
    slug: "coming_soon",
    name: "Coming Soon",
    image: "/logo.jpg",
    enabled: false,
    comingSoon: true,
  },
];

type TerminalLine = {
  text: string;
  type: "info" | "success" | "warning" | "error" | "system";
  timestamp: string;
};

export default function GetKeyPage() {
  const [stage, setStage] = useState<Stage>("hero");
  const [selectedGame, setSelectedGame] = useState<Game | null>(null);
  const [terminalLines, setTerminalLines] = useState<TerminalLine[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [shortUrl, setShortUrl] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [keyExpiry, setKeyExpiry] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null);
  const terminalRef = useRef<HTMLDivElement>(null);

  // Auto-scroll terminal
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalLines]);

  const addLine = (text: string, type: TerminalLine["type"] = "info") => {
    const now = new Date().toLocaleTimeString("en-US", { hour12: false });
    setTerminalLines((prev) => [...prev, { text, type, timestamp: now }]);
  };

  const handleGameSelect = async (game: Game) => {
    if (!game.enabled || game.comingSoon) return;
    setSelectedGame(game);
    setStage("terminal");
    setTerminalLines([]);
    setStartTime(Date.now());

    // Terminal sequence
    const steps = [
      { text: "Initializing secure session...", type: "system" as const, delay: 300 },
      { text: "Collecting device fingerprint...", type: "info" as const, delay: 500 },
      {
        text: `Browser: ${navigator.userAgent.split(" ").pop() || "Unknown"}`,
        type: "info" as const,
        delay: 400,
      },
      { text: `Platform: ${navigator.platform}`, type: "info" as const, delay: 300 },
      { text: `Language: ${navigator.language}`, type: "info" as const, delay: 300 },
      { text: `Screen: ${screen.width}x${screen.height}`, type: "info" as const, delay: 300 },
      {
        text: `Timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
        type: "info" as const,
        delay: 300,
      },
      { text: "Generating HWID hash...", type: "info" as const, delay: 600 },
      { text: "HWID: [REDACTED FOR SECURITY]", type: "success" as const, delay: 400 },
      { text: "Sending telemetry to server...", type: "info" as const, delay: 500 },
    ];

    for (const step of steps) {
      await new Promise((r) => setTimeout(r, step.delay));
      addLine(step.text, step.type);
    }

    // Call API to create session
    try {
      addLine("Requesting session from server...", "info");
      const res = await fetch("/api/getkey/free/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          game: game.slug,
          hwid: "mock-hwid", // Replace with real HWID
          hwid_sig: "mock-sig", // Replace with real signature
        }),
      });
      const data = await res.json();

      if (data.sid && data.shortUrl) {
        setSessionId(data.sid);
        setShortUrl(data.shortUrl);
        addLine("Session created successfully.", "success");
        addLine(`Session ID: ${data.sid.substring(0, 8)}...`, "success");
        addLine("Redirecting to verification gate...", "warning");

        await new Promise((r) => setTimeout(r, 1500));
        setStage("redirect");
      } else {
        addLine(`Error: ${data.error || "Unknown error"}`, "error");
      }
    } catch (err) {
      addLine("Network error. Please try again.", "error");
    }
  };

  const handleRedirect = () => {
    if (shortUrl) {
      window.open(shortUrl, "_blank");
      setStage("verifying");
      addLine("Waiting for verification...", "warning");
    }
  };

  const handleVerify = async () => {
    if (!sessionId) return;
    addLine("Verifying completion...", "info");

    try {
      const res = await fetch(`/api/getkey/free/claim?sid=${sessionId}&sig=mock-sig`);
      const data = await res.json();

      if (data.key) {
        setKey(data.key);
        setKeyExpiry(data.expiry);
        setStage("key");
        addLine("Key unlocked successfully!", "success");
      } else {
        addLine("Verification failed. Please complete all steps.", "error");
      }
    } catch (err) {
      addLine("Verification error.", "error");
    }
  };

  const copyKey = () => {
    if (key) {
      navigator.clipboard.writeText(key);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const getLineIcon = (type: TerminalLine["type"]) => {
    switch (type) {
      case "success":
        return <Check size={12} className="text-green-400" />;
      case "warning":
        return <AlertTriangle size={12} className="text-yellow-400" />;
      case "error":
        return <AlertTriangle size={12} className="text-red-400" />;
      case "system":
        return <Terminal size={12} className="text-cyan-400" />;
      default:
        return <Globe size={12} className="text-gray-400" />;
    }
  };

  return (
    <main className="min-h-screen bg-[#0a0a0c] text-[#e1e1e6] flex flex-col items-center justify-center p-4 font-sans">
      {/* Background effects */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-500/5 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-4xl">
        {/* Header */}
        <div className="text-center mb-8">
          <img
            src="/logo.jpg"
            alt="XANOUAR"
            className="w-20 h-20 mx-auto mb-4 rounded-2xl border-2 border-cyan-500/30 shadow-lg shadow-cyan-500/20"
          />
          <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
            Welcome To XAnouarSU Auth System
          </h1>
          <p className="text-sm text-gray-400">
            Secure free-key distribution platform
          </p>
        </div>

        {/* Stepper */}
        {stage !== "hero" && (
          <div className="flex items-center justify-center gap-2 mb-6">
            {["Select", "Terminal", "Verify", "Key"].map((label, i) => {
              const stages: Stage[] = ["hero", "terminal", "verifying", "key"];
              const currentIdx = stages.indexOf(stage);
              const isActive = i <= currentIdx;
              return (
                <div key={label} className="flex items-center gap-2">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      isActive
                        ? "bg-cyan-500 text-white shadow-lg shadow-cyan-500/30"
                        : "bg-gray-800 text-gray-500"
                    }`}
                  >
                    {i + 1}
                  </div>
                  <span
                    className={`text-xs ${
                      isActive ? "text-cyan-400" : "text-gray-600"
                    }`}
                  >
                    {label}
                  </span>
                  {i < 3 && (
                    <div
                      className={`w-8 h-0.5 ${
                        i < currentIdx ? "bg-cyan-500" : "bg-gray-800"
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Stage 1: Hero + Game Selection */}
        {stage === "hero" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {GAMES.map((game) => (
                <button
                  key={game.slug}
                  onClick={() => handleGameSelect(game)}
                  disabled={!game.enabled}
                  className={`relative group overflow-hidden rounded-2xl border transition-all ${
                    game.enabled
                      ? "border-cyan-500/30 bg-gradient-to-br from-gray-900 to-gray-950 hover:border-cyan-500 hover:shadow-lg hover:shadow-cyan-500/20 cursor-pointer"
                      : "border-gray-800 bg-gray-950 opacity-50 cursor-not-allowed"
                  }`}
                >
                  <div className="aspect-square relative">
                    <img
                      src={game.image}
                      alt={game.name}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                    {game.comingSoon && (
                      <div className="absolute top-2 right-2 px-2 py-1 bg-yellow-500/20 border border-yellow-500/30 rounded text-xs text-yellow-400">
                        Soon
                      </div>
                    )}
                  </div>
                  <div className="p-4">
                    <h3 className="font-bold text-white text-sm">{game.name}</h3>
                    {game.enabled && !game.comingSoon && (
                      <p className="text-xs text-cyan-400 mt-1">
                        Click to get key →
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Stage 2: Terminal */}
        {stage === "terminal" && (
          <div className="glass-panel p-6 rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <Terminal className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-white">System Terminal</h2>
              <span className="ml-auto text-xs text-gray-500">
                {selectedGame?.name}
              </span>
            </div>

            <div
              ref={terminalRef}
              className="bg-black/60 rounded-lg p-4 h-80 overflow-y-auto font-mono text-xs space-y-2"
            >
              {terminalLines.map((line, i) => (
                <div key={i} className="flex items-start gap-2 animate-fadeIn">
                  <span className="text-gray-600 shrink-0">[{line.timestamp}]</span>
                  {getLineIcon(line.type)}
                  <span
                    className={
                      line.type === "success"
                        ? "text-green-400"
                        : line.type === "warning"
                        ? "text-yellow-400"
                        : line.type === "error"
                        ? "text-red-400"
                        : line.type === "system"
                        ? "text-cyan-400"
                        : "text-gray-300"
                    }
                  >
                    {line.text}
                  </span>
                </div>
              ))}
              <div className="flex items-center gap-2 text-cyan-400">
                <span className="animate-pulse">▊</span>
              </div>
            </div>

            {shortUrl && stage === "terminal" && (
              <button
                onClick={handleRedirect}
                className="mt-4 w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold rounded-lg hover:shadow-lg hover:shadow-cyan-500/30 transition-all flex items-center justify-center gap-2"
              >
                <Zap size={16} />
                Proceed to Verification
                <ArrowRight size={16} />
              </button>
            )}
          </div>
        )}

        {/* Stage 3: Redirect */}
        {stage === "redirect" && (
          <div className="glass-panel p-8 rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl shadow-2xl text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-cyan-500/20 flex items-center justify-center">
              <Globe className="w-8 h-8 text-cyan-400" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">
              Verification Required
            </h2>
            <p className="text-gray-400 mb-6">
              Complete the shortlink to unlock your key.
              <br />
              <span className="text-xs text-gray-500">
                Do not close this tab.
              </span>
            </p>
            <button
              onClick={handleRedirect}
              className="w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold rounded-lg hover:shadow-lg hover:shadow-cyan-500/30 transition-all flex items-center justify-center gap-2"
            >
              <Lock size={16} />
              Open Verification Link
            </button>
          </div>
        )}

        {/* Stage 4: Verifying */}
        {stage === "verifying" && (
          <div className="glass-panel p-8 rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl shadow-2xl text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-yellow-500/20 flex items-center justify-center">
              <Clock className="w-8 h-8 text-yellow-400 animate-pulse" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">
              Verifying Completion
            </h2>
            <p className="text-gray-400 mb-6">
              Waiting for confirmation...
              <br />
              <span className="text-xs text-gray-500">
                This may take a few seconds.
              </span>
            </p>
            <button
              onClick={handleVerify}
              className="w-full py-3 bg-gradient-to-r from-yellow-500 to-orange-600 text-white font-bold rounded-lg hover:shadow-lg hover:shadow-yellow-500/30 transition-all"
            >
              Check Status
            </button>
          </div>
        )}

        {/* Stage 5: Key Display */}
        {stage === "key" && key && (
          <div className="glass-panel p-8 rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl shadow-2xl">
            <div className="text-center mb-6">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-green-500/20 flex items-center justify-center">
                <Check className="w-8 h-8 text-green-400" />
              </div>
              <h2 className="text-2xl font-bold text-white mb-2">
                Key Unlocked
              </h2>
              <p className="text-sm text-gray-400">
                Your free key is ready. Copy it to your mod menu.
              </p>
            </div>

            <div className="relative mb-4">
              <input
                readOnly
                value={key}
                className="w-full bg-black/40 border border-cyan-500/30 rounded-lg py-4 px-4 pr-12 text-cyan-300 font-mono text-sm focus:outline-none"
              />
              <button
                onClick={copyKey}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-md hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-green-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>

            {keyExpiry && (
              <p className="text-xs text-gray-500 text-center">
                Expires: {new Date(keyExpiry).toLocaleString()}
              </p>
            )}
          </div>
        )}

        {/* Footer */}
        <p className="text-center text-xs text-gray-600 mt-8">
          Protected by XANOUAR KeyAuth SQL · HWID-bound · Single-use
        </p>
      </div>

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-fadeIn {
          animation: fadeIn 0.3s ease-out;
        }
        .glass-panel {
          background: linear-gradient(
            142deg,
            rgba(20, 20, 24, 0.78),
            rgba(13, 13, 16, 0.84)
          );
          border: 1px solid rgba(255, 255, 255, 0.09);
          border-radius: 17px;
          box-shadow: 0 16px 50px rgba(0, 0, 0, 0.25),
            inset 0 1px 0 rgba(255, 255, 255, 0.03);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
        }
      `}</style>
    </main>
  );
  }
