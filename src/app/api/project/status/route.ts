import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getRequestIp, query, serverErrorResponse } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PublicProject = { enabled: boolean; announcement: string; latest_version: string; update_url: string };

function reply(body: Record<string, unknown>, status = 200, extraHeaders: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0", ...extraHeaders } });
}

export async function GET(request: NextRequest) {
  const projectKey = (request.nextUrl.searchParams.get("projectKey") ?? "").trim();
  if (!/^XKS_[A-Za-z0-9_-]{24,64}$/.test(projectKey)) return reply({ ok: false, error: "A valid project key is required." }, 400);
  try {
    const ip = getRequestIp(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
    const limit = await checkRateLimit("project-status", ip || "unknown", 120, 60);
    if (limit.limited) return reply({ ok: false, error: "Too many status requests. Try again shortly." }, 429, { "Retry-After": String(limit.retryAfterSeconds) });
    const result = await query<PublicProject>(
      `SELECT enabled, announcement, latest_version, update_url FROM projects WHERE public_key = $1 LIMIT 1`,
      [projectKey],
    );
    const project = result.rows[0];
    if (!project) return reply({ ok: false, error: "Project was not found." }, 404);
    return reply({
      ok: true,
      project: {
        enabled: project.enabled,
        message: project.announcement,
        latestVersion: project.latest_version,
        updateUrl: project.update_url,
      },
    });
  } catch (error) {
    const failure = serverErrorResponse(error);
    return reply({ ok: false, error: failure.error }, failure.status);
  }
}
