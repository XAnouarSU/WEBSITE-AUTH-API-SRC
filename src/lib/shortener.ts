// URL shortener client for ShrinkMe.io
// 'wall' mode: trust that ShrinkMe redirects only after step-gate completion.
// ShrinkMe has no check API, so linkId is always null.
import { requireEnv } from "./freekey";

type ShortenResult = { shortUrl: string; linkId: string | null };

export async function createShortLink(
  provider: string,
  destination: string,
): Promise<ShortenResult> {
  if (provider !== "shrinkme") {
    throw new Error(`UNKNOWN_PROVIDER:${provider}`);
  }

  const token = requireEnv("SHRINKME_API_TOKEN");
  const base = (process.env.SHRINKME_API_URL ?? "https://shrinkme.io/api").trim();
  const url = `${base}?api=${encodeURIComponent(token)}` +
    `&url=${encodeURIComponent(destination)}&format=json`;
  
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  const data: any = await res.json().catch(() => ({}));
  
  if (data?.status !== "success" || typeof data.shortenedUrl !== "string") {
    throw new Error("SHORTEN_FAILED");
  }

  // ShrinkMe has no check API -> linkId null, must use verify_mode 'wall'.
  return { shortUrl: data.shortenedUrl, linkId: null };
}

// ShrinkMe has no verification endpoint.
// Returns false always (wall mode only).
export async function verifyCompletion(
  _provider: string,
  _linkId: string | null,
): Promise<boolean> {
  return false;
}

// Webhook authorization (not used with ShrinkMe, but kept for future providers).
export function webhookAuthorized(_headerSecret: string | null, _querySecret: string | null): boolean {
  return false;
}
