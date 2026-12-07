import { NextRequest, NextResponse } from "next/server";
import { getRequestIp, serverErrorResponse, withTransaction } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type KeyRow = {
  id: string; key_code: string; hwid: string | null; status: string;
  expires_at: string | null; project_id: string | null;
};
type ProjectRow = { id: string; enabled: boolean; expires_at: string | null };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(request: NextRequest) {
  let input: Record<string, unknown> = {};
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ valid: false, reason: "bad_request" }, 400);
    }
    input = body as Record<string, unknown>;
  } catch {
    return json({ valid: false, reason: "bad_request" }, 400);
  }

  const key = typeof input.key === "string" ? input.key.trim().slice(0, 128) : "";
  const hwid = typeof input.hwid === "string" ? input.hwid.trim().slice(0, 255) : "";
  const projectKey = typeof input.projectKey === "string" ? input.projectKey.trim() : "";
  const ip = getRequestIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));

  if (!key || !hwid) return json({ valid: false, reason: "missing_key" }, 400);

  try {
    const limit = await checkRateLimit("x77-auth", ip || "unknown", 30, 60);
    if (limit.limited) return json({ valid: false, reason: "rate_limited" }, 429);
  } catch {
    return json({ valid: false, reason: "server_error" }, 500);
  }

  try {
    return await withTransaction(async (client) => {
      let projectId: string | null = null;
      if (projectKey) {
        const projectLookup = await client.query<ProjectRow>(
          "SELECT id, enabled, expires_at FROM projects WHERE public_key = $1 AND deleted_at IS NULL LIMIT 1",
          [projectKey],
        );
        const project = projectLookup.rows[0];
        if (!project) return json({ valid: false, reason: "not_found" });
        const projectExpired = project.expires_at !== null && new Date(project.expires_at).getTime() <= Date.now();
        if (!project.enabled || projectExpired) return json({ valid: false, reason: "revoked" });
        projectId = project.id;
      }

      const lookup = await client.query<KeyRow>(
        `SELECT id, key_code, hwid, status, expires_at, project_id FROM license_keys
         WHERE key_code = $1 AND (($2::bigint IS NULL AND project_id IS NULL) OR project_id = $2::bigint)
         FOR UPDATE`,
        [key, projectId],
      );
      const license = lookup.rows[0];
      if (!license) return json({ valid: false, reason: "not_found" });
      if (license.status === "banned") return json({ valid: false, reason: "banned" });
      if (license.status === "revoked") return json({ valid: false, reason: "revoked" });

      const expMs = license.expires_at !== null ? new Date(license.expires_at).getTime() : Number.POSITIVE_INFINITY;
      if (license.status === "expired" || expMs <= Date.now()) {
        if (license.status !== "expired") {
          await client.query("UPDATE license_keys SET status = 'expired' WHERE id = $1", [license.id]);
        }
        return json({ valid: false, reason: "expired" });
      }

      if (license.hwid && license.hwid !== hwid) return json({ valid: false, reason: "hwid_mismatch" });

      if (!license.hwid) {
        await client.query(
          "UPDATE license_keys SET hwid = $2, last_seen_at = NOW(), last_ip = $3 WHERE id = $1",
          [license.id, hwid, ip],
        );
        await client.query(
          `INSERT INTO auth_logs (key_code, hwid, action, success, reason, ip_address, project_id)
           VALUES ($1, $2, 'bind_hwid', TRUE, 'HWID bound to license', $3, $4)`,
          [key, hwid, ip, projectId],
        );
      } else {
        await client.query("UPDATE license_keys SET last_seen_at = NOW(), last_ip = $2 WHERE id = $1", [license.id, ip]);
        await client.query(
          `INSERT INTO auth_logs (key_code, hwid, action, success, reason, ip_address, project_id)
           VALUES ($1, $2, 'verify', TRUE, 'License verified', $3, $4)`,
          [key, hwid, ip, projectId],
        );
      }

      const expiry = Number.isFinite(expMs) ? new Date(expMs).toISOString().slice(0, 10) : "2999-12-31";
      return json({ valid: true, expiry });
    });
  } catch (error) {
    const failure = serverErrorResponse(error);
    return json({ valid: false, reason: "server_error" }, failure.status);
  }
}
