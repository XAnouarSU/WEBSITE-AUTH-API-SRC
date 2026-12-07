import { NextRequest, NextResponse } from "next/server";
import { getRequestIp, query, serverErrorResponse, withTransaction } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type KeyRow = { id: string; key_code: string; hwid: string | null; status: string; expires_at: string | null };
type ProjectRow = { id: string; enabled: boolean; announcement: string; latest_version: string; update_url: string; expires_at: string | null };
type Outcome = { status: number; body: Record<string, unknown> };

function reply(body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0", ...headers } });
}

function trustedCountry(request: NextRequest): string | null {
  if (process.env.VERCEL !== "1") return null;
  const value = request.headers.get("x-vercel-ip-country")?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(value) ? value : null;
}

async function logEarlyAttempt(key: string, hwid: string | null, action: string, reason: string, ip: string | null, country: string | null) {
  await query(
    `INSERT INTO auth_logs (key_code, hwid, action, success, reason, ip_address, country_code)
     VALUES ($1, $2, $3, FALSE, $4, $5, $6)`,
    [key, hwid, action, reason, ip, country],
  );
}

export async function POST(request: NextRequest) {
  let input: Record<string, unknown> = {};
  let invalidJson = false;
  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) invalidJson = true;
    else input = body as Record<string, unknown>;
  } catch { invalidJson = true; }

  const key = typeof input.key === "string" ? input.key.trim().slice(0, 128) : "";
  const hwid = typeof input.hwid === "string" ? input.hwid.trim().slice(0, 255) : "";
  const projectKey = typeof input.projectKey === "string" ? input.projectKey.trim() : "";
  const ip = getRequestIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  const country = trustedCountry(request);

  try {
    const limit = await checkRateLimit("client-verify", ip || "unknown", 60, 60);
    if (limit.limited) {
      await logEarlyAttempt(key || "(missing)", hwid || null, "reject_rate_limited", "Verification rate limit exceeded", ip, country);
      return reply({ ok: false, valid: false, reason: "RATE_LIMITED", message: "Too many verification requests. Try again later." }, 429, { "Retry-After": String(limit.retryAfterSeconds) });
    }
    if (invalidJson) {
      await logEarlyAttempt("(invalid request)", null, "reject_invalid", "A JSON request body is required", ip, country);
      return reply({ ok: false, valid: false, reason: "INVALID_JSON", message: "A JSON request body is required." }, 400);
    }
    if (!key || !hwid) {
      await logEarlyAttempt(key || "(missing)", hwid || null, "reject_invalid", "License key and HWID are required", ip, country);
      return reply({ ok: false, valid: false, reason: "MISSING_KEY_OR_HWID", message: "License key and HWID are required." }, 400);
    }
    if (projectKey && !/^XKS_[A-Za-z0-9_-]{24,64}$/.test(projectKey)) {
      await logEarlyAttempt(key, hwid, "reject_project", "Invalid project key format", ip, country);
      return reply({ ok: false, valid: false, reason: "INVALID_PROJECT", message: "Project key is invalid." }, 400);
    }

    const outcome = await withTransaction<Outcome>(async (client) => {
      let project: ProjectRow | undefined;
      if (projectKey) {
        const projectLookup = await client.query<ProjectRow>(
          "SELECT id, enabled, announcement, latest_version, update_url, expires_at FROM projects WHERE public_key = $1 AND deleted_at IS NULL LIMIT 1",
          [projectKey],
        );
        project = projectLookup.rows[0];
        if (!project) return { status: 404, body: { ok: false, valid: false, reason: "PROJECT_NOT_FOUND", message: "Project was not found." } };
        const expired = project.expires_at !== null && new Date(project.expires_at).getTime() <= Date.now();
        if (!project.enabled || expired) {
          const autoExpired = expired && project.enabled;
          const action = autoExpired ? "reject_project_expired" : "reject_project_disabled";
          const reason = autoExpired ? "Project auto-expired" : "Project disabled by administrator";
          const code = autoExpired ? "PROJECT_EXPIRED" : "PROJECT_DISABLED";
          await client.query(
            `INSERT INTO auth_logs (key_code, hwid, action, success, reason, ip_address, project_id, country_code)
             VALUES ($1, $2, $3, FALSE, $4, $5, $6, $7)`,
            [key, hwid, action, reason, ip, project.id, country],
          );
          return { status: 403, body: { ok: false, valid: false, projectEnabled: false, reason: code, message: project.announcement || "This project is temporarily unavailable." } };
        }
      }
      const projectId = project?.id ?? null;
      const lookup = await client.query<KeyRow>(
        `SELECT id, key_code, hwid, status, expires_at FROM license_keys
         WHERE key_code = $1 AND (($2::bigint IS NULL AND project_id IS NULL) OR project_id = $2::bigint)
         FOR UPDATE`,
        [key, projectId],
      );
      const license = lookup.rows[0];
      const audit = async (action: string, success: boolean, reason: string) => {
        await client.query(
          `INSERT INTO auth_logs (key_code, hwid, action, success, reason, ip_address, project_id, country_code)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [key, hwid, action, success, reason, ip, projectId, country],
        );
      };
      if (!license) {
        await audit("reject_invalid", false, "License key not found for this project");
        return { status: 401, body: { ok: false, valid: false, reason: "INVALID_KEY", message: "License key was not found for this project." } };
      }
      if (license.status === "revoked" || license.status === "banned") {
        await audit(license.status === "banned" ? "reject_banned" : "reject_revoked", false, `License ${license.status}`);
        return { status: 403, body: { ok: false, valid: false, reason: license.status.toUpperCase(), message: `License is ${license.status}.` } };
      }
      if (license.status === "expired" || (license.expires_at !== null && new Date(license.expires_at).getTime() <= Date.now())) {
        if (license.status !== "expired") await client.query("UPDATE license_keys SET status = 'expired' WHERE id = $1", [license.id]);
        await audit("reject_expired", false, "License expired");
        return { status: 403, body: { ok: false, valid: false, reason: "EXPIRED", message: "License has expired." } };
      }
      if (license.hwid && license.hwid !== hwid) {
        await audit("reject_hwid", false, "HWID does not match bound device");
        return { status: 403, body: { ok: false, valid: false, reason: "HWID_MISMATCH", message: "License is bound to another device." } };
      }
      if (!license.hwid) {
        await client.query("UPDATE license_keys SET hwid = $2, last_seen_at = NOW(), last_ip = $3 WHERE id = $1", [license.id, hwid, ip]);
        await audit("bind_hwid", true, "HWID bound to license");
      } else {
        await client.query("UPDATE license_keys SET last_seen_at = NOW(), last_ip = $2 WHERE id = $1", [license.id, ip]);
      }
      await audit("verify", true, "License verified");
      return { status: 200, body: { ok: true, valid: true, key: license.key_code, hwid, expiry: license.expires_at, reason: "VERIFIED" } };
    });
    return reply(outcome.body, outcome.status);
  } catch (error) {
    const failure = serverErrorResponse(error);
    return reply({ ok: false, valid: false, reason: failure.status === 503 ? "DATABASE_NOT_CONFIGURED" : "SERVER_ERROR", message: failure.error }, failure.status);
  }
}
