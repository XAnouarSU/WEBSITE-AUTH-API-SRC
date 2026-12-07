import "server-only";
import { getPool } from "./db";

export type RateLimitResult = { limited: boolean; retryAfterSeconds: number; remaining: number };

export async function checkRateLimit(bucket: string, identifier: string, maxRequests: number, windowSeconds: number): Promise<RateLimitResult> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    const bucketKey = `${bucket}:${identifier}`;
    const now = new Date();
    const windowStart = new Date(now.getTime() - windowSeconds * 1000);

    await client.query(
      `INSERT INTO api_rate_limits (bucket_key, window_started_at, request_count, updated_at)
       VALUES ($1, $2, 1, $3)
       ON CONFLICT (bucket_key)
       DO UPDATE SET
         window_started_at = CASE WHEN api_rate_limits.window_started_at < $4 THEN $2 ELSE api_rate_limits.window_started_at END,
         request_count = CASE WHEN api_rate_limits.window_started_at < $4 THEN 1 ELSE api_rate_limits.request_count + 1 END,
         updated_at = $3`,
      [bucketKey, now, now, windowStart],
    );

    const result = await client.query(
      "SELECT request_count, window_started_at FROM api_rate_limits WHERE bucket_key = $1",
      [bucketKey],
    );

    if (result.rows.length === 0) {
      return { limited: false, retryAfterSeconds: 0, remaining: maxRequests };
    }

    const row = result.rows[0];
    const count = Number(row.request_count);
    const windowStarted = new Date(row.window_started_at);
    const isWithinWindow = windowStarted.getTime() > windowStart.getTime();

    if (isWithinWindow && count >= maxRequests) {
      const retryAfter = Math.ceil((windowStarted.getTime() + windowSeconds * 1000 - now.getTime()) / 1000);
      return { limited: true, retryAfterSeconds: Math.max(1, retryAfter), remaining: 0 };
    }

    return { limited: false, retryAfterSeconds: 0, remaining: Math.max(0, maxRequests - count) };
  } finally {
    client.release();
  }
}
