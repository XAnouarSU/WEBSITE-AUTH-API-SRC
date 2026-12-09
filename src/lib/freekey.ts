// Shared helpers for the HWID-bound free-key system.
// No raw HWID is ever stored; only its SHA-256 hash.
import crypto from "node:crypto";

export function requireEnv(name: string): string {
  const v = (process.env[name] ?? "").trim();
  if (!v) throw new Error(`ENV_MISSING:${name}`);
  return v;
}

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function hmacHex(secret: string, input: string): string {
  return crypto.createHmac("sha256", secret).update(input).digest("hex");
}

// Constant-time compare of two hex strings of equal length.
export function safeEqualHex(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length || a.length === 0) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

export function normalizeHwid(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, 255);
}

export function newSid(): string {
  return crypto.randomBytes(16).toString("hex"); // 128-bit, unguessable
}

export function newKeyCode(prefix: string): string {
  return `${prefix}-FREE-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
}

export type GameRow = {
  id: string; slug: string; display_name: string; enabled: boolean; coming_soon: boolean;
  project_id: string | null; key_duration_hours: number; cooldown_hours: number;
  daily_cap: number; provider: string; verify_mode: string; sort_order: number;
};

export function isComingSoon(g: GameRow): boolean {
  return g.coming_soon || !g.enabled;
}
