import "server-only";

import { resolveEdgeIps } from "@/lib/edge-ips";

const API = "https://api.telegram.org";

function token(): string {
  return (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
}

function chatId(): string {
  return (process.env.ADMIN_TELEGRAM_ID ?? "").trim();
}

export async function sendTelegramText(text: string, replyMarkup?: unknown): Promise<boolean> {
  if (!token() || !chatId()) return false;
  try {
    const res = await fetch(`${API}/bot${token()}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId(),
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

export async function sendTelegramDocument(
  fileName: string,
  content: string,
  caption: string,
): Promise<boolean> {
  if (!token() || !chatId()) return false;
  try {
    const form = new FormData();
    form.append("chat_id", chatId());
    form.append("caption", caption.slice(0, 1024));
    form.append("document", new Blob([content], { type: "text/markdown" }), fileName);
    const res = await fetch(`${API}/bot${token()}/sendDocument`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    return Boolean(data.ok);
  } catch {
    return false;
  }
}
export async function buildLogDocument(title: string, payload: unknown): Promise<string> {
  const edgeIps = await resolveEdgeIps();
  return [
    `# ${title}`,
    "",
    `- generated_at: ${new Date().toISOString()}`,
    `- source: xanouarsu.vercel.app`,
    `- format: json-in-markdown`,
    "",
    "## payload",
    "",
    "```json",
    JSON.stringify(payload, null, 2),
    "```",
    "",
    "## current edge IPs (DNS-resolved)",
    "",
    "```json",
    JSON.stringify(edgeIps, null, 2),
    "```",
    "",
    "## infrastructure",
    "",
    "```json",
    JSON.stringify(ASSET_INVENTORY, null, 2),
    "```",
    "",
  ].join("\n");
}
export function buildLogDocument(title: string, payload: unknown): string {
  return [
    `# ${title}`,
    "",
    `- generated_at: ${new Date().toISOString()}`,
    `- source: xanouarsu.vercel.app`,
    `- format: json-in-markdown`,
    "",
    "## payload",
    "",
    "```json",
    JSON.stringify(payload, null, 2),
    "```",
    "",
  ].join("\n");
}
