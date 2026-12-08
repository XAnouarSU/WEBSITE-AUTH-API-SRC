import { NextRequest, NextResponse } from "next/server";
import type { NextFetchEvent } from "next/server";

const HONEYPOT_PATHS = [
  "/wp-login.php", "/wp-admin", "/wordpress", "/.env", "/config.php",
  "/phpmyadmin", "/admin.php", "/shell", "/cmd", "/cgi-bin", "/.git/config",
  "/actuator", "/telescope", "/xmlrpc.php", "/vendor/phpunit", "/console",
  "/solr", "/manager/html", "/invoker", "/owa", "/autodiscover",
];

export function middleware(request: NextRequest, event: NextFetchEvent) {
  const path = request.nextUrl.pathname.toLowerCase();
  const hit = HONEYPOT_PATHS.find((h) => path === h || path.startsWith(`${h}/`));

  if (hit) {
    const payload = {
      path,
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "",
      country: request.headers.get("x-vercel-ip-country") ?? "",
      ua: request.headers.get("user-agent") ?? "",
      method: request.method,
    };
    const target = new URL("/api/security/tripwire", request.nextUrl.origin);
    event.waitUntil(
      fetch(target.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-tripwire-internal": process.env.TRIPWIRE_SECRET ?? "",
        },
        body: JSON.stringify(payload),
      }).catch(() => undefined),
    );

    return new NextResponse("404: Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|assets).*)"],
};
