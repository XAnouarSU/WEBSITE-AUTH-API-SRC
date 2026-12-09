// URL-shortener + completion-verification clients.
// 'wall'  = trust that the shortener only redirects after its step-gate.
// 'webhook'= server-to-server proof that the human completed the tasks.
import { requireEnv, safeEqualHex } from "./freekey";

type ShortenResult = { shortUrl: string; linkId: string | null };

export async function createShortLink(
  provider: string,
  destination: string,
): Promise<ShortenResult> {
  if (provider === "shrinkme") {
    const token = requireEnv("SHRINKME_API_TOKEN");
    const base = (process.env.SHRINKME_API_URL ?? "https://shrinkme.io/api").trim();
    const url = `${base}?api=${encodeURIComponent(token)}` +
      `&url=${encodeURIComponent(destination)}&format=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    const data: any = await res.json().catch(() => ({}));
    if (data?.status !== "success" || typeof data.shortenedUrl !== "string") {
      throw new Error("SHORTEN_FAILED");
    }
    // ShrinkMe gives no check API -> linkId null, must use verify_mode 'wall'.
    return { shortUrl: data.shortenedUrl, linkId: null };
  }

  if (provider === "linkvertise") {
    const userId = requireEnv("LINKVERTISE_USER_ID");
    const apiKey = requireEnv("LINKVERTISE_API_KEY");
    const res = await fetch("https://api.linkvertise.de/creator/link/create", {
      method: "POST",
      headers: {
        "X-User-Id": userId,
        "X-Api-Key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url: destination, domain: "lky.to", captcha: true }),
      signal: AbortSignal.timeout(10_000),
    });
    const data: any = await res.json().catch(() => ({}));
    const linkId = data?.data?.id ?? data?.id;
    const shortUrl = data?.data?.shortUrl ?? data?.shortUrl;
    if (!linkId || !shortUrl) throw new Error("SHORTEN_FAILED");
    return { shortUrl: String(shortUrl), linkId: String(linkId) };
  }

  if (provider === "lootlabs") {
    const apiKey = requireEnv("LOOTLABS_API_KEY");
    const res = await fetch("https://www.lootlabs.io/api/links", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url: destination }),
      signal: AbortSignal.timeout(10_000),
    });
    const data: any = await res.json().catch(() => ({}));
    const linkId = data?.id ?? data?.data?.id;
    const shortUrl = data?.shortUrl ?? data?.data?.shortUrl;
    if (!linkId || !shortUrl) throw new Error("SHORTEN_FAILED");
    return { shortUrl: String(shortUrl), linkId: String(linkId) };
  }

  throw new Error(`UNKNOWN_PROVIDER:${provider}`);
}

// Returns true only when the provider confirms completion. Used for verify_mode='webhook'.
export async function verifyCompletion(
  provider: string,
  linkId: string | null,
): Promise<boolean> {
  if (!linkId) return false;

  if (provider === "linkvertise") {
    const userId = requireEnv("LINKVERTISE_USER_ID");
    const apiKey = requireEnv("LINKVERTISE_API_KEY");
    const res = await fetch(
      `https://api.linkvertise.de/link/check?link=${encodeURIComponent(linkId)}`,
      { headers: { "X-User-Id": userId, "X-Api-Key": apiKey }, signal: AbortSignal.timeout(8_000) },
    );
    const data: any = await res.json().catch(() => ({}));
    return data?.data?.verified === true;
  }

  if (provider === "lootlabs") {
    const apiKey = requireEnv("LOOTLABS_API_KEY");
    const res = await fetch(
      `https://www.lootlabs.io/api/links/${encodeURIComponent(linkId)}`,
      { headers: { "Authorization": `Bearer ${apiKey}` }, signal: AbortSignal.timeout(8_000) },
    );
    const data: any = await res.json().catch(() => ({}));
    const l = data?.data ?? data;
    return l?.completed === true || l?.verified === true;
  }

  // ShrinkMe has no check endpoint.
  return false;
}

// Validates the shared secret on the inbound webhook (provider -> us).
export function webhookAuthorized(headerSecret: string | null, querySecret: string | null): boolean {
  const expected = requireEnv("FREEKEY_WEBHOOK_SECRET");
  const given = (headerSecret ?? querySecret ?? "").trim();
  if (!given) return false;
  return safeEqualHex(sha256Hex(given), sha256Hex(expected));
}

function sha256HexLocal(s: string): string {
  // local copy to avoid circular import cost; identical semantics
  return requireEnv ? s : s; // placeholder guard (never used directly)
}
