import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const rawState = url.searchParams.get("state") || "";
  const [state, source] = rawState.split(":");

  const cookieStore = await cookies();
  const savedState = cookieStore.get("gh_oauth_state")?.value;

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.json(
      { ok: false, error: "Invalid or expired OAuth state" },
      { status: 400 }
    );
  }

  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const allowedUsername = process.env.ADMIN_GITHUB_USERNAME?.trim().toLowerCase();
  const sessionSecret = process.env.ADMIN_SESSION_SECRET;

  if (!clientId || !clientSecret || !allowedUsername || !sessionSecret) {
    return NextResponse.json(
      { ok: false, error: "Missing server OAuth environment variables" },
      { status: 500 }
    );
  }

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
    }),
  });

  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) {
    return NextResponse.json(
      { ok: false, error: "Failed to exchange GitHub code" },
      { status: 401 }
    );
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: "application/vnd.github+json",
    },
  });

  const githubUser = await userRes.json();
  const username = String(githubUser.login || "").toLowerCase();

  if (!username || username !== allowedUsername) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized GitHub account" },
      { status: 403 }
    );
  }

  const { token: sessionToken } = createSessionToken();

  if (source === "app") {
    const res = NextResponse.redirect(
      `xanouarkeyauth://auth/callback?provider=github&token=${encodeURIComponent(sessionToken)}&username=${encodeURIComponent(username)}&avatar=${encodeURIComponent(String(githubUser.avatar_url ?? ""))}`
    );
    res.cookies.delete("gh_oauth_state");
    return res;
  }

  const origin = `${url.protocol}//${url.host}`;
  const response = NextResponse.redirect(`${origin}/`);
  response.cookies.delete("gh_oauth_state");
  response.cookies.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });

  return response;
}
