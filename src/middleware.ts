import { NextRequest, NextResponse } from "next/server";
import type { NextFetchEvent } from "next/server";

const SKIP_PREFIXES = [
  "/_next",
  "/favicon.ico",
  "/api/health",
  "/api/security/log",
  "/api/security/tripwire",
];

const HONEYPOT_PATHS = [
  "/wp-login.php", "/wp-admin", "/wordpress", "/.env", "/config.php",
  "/phpmyadmin", "/admin.php", "/shell", "/cmd", "/cgi-bin", "/.git/config",
  "/actuator", "/telescope", "/xmlrpc.php", "/vendor/phpunit", "/console",
  "/solr", "/manager/html", "/invoker", "/owa", "/autodiscover",
];

function classify(path: string): string {
  if (path.startsWith("/api/auth")) return "auth_attempt";
  if (path.startsWith("/api/admin")) return "admin_access";
  if (path.startsWith("/api/security")) return "security_api";
  if (path === "/auth") return "telegram_page";
  if (path === "/") return "homepage";
  return "page_view";
}

function detectBrowser(ua: string): string {
  const m = ua.match(/(Chrome|Firefox|Safari|Edge|Opera|SamsungBrowser)\/[\d.]+/);
  return m ? m[1] : "Unknown";
}

function detectOS(ua: string): string {
  if (/Windows/.test(ua)) return "Windows";
  if (/Android/.test(ua)) return "Android";
  if (/iPhone|iPad/.test(ua)) return "iOS";
  if (/Mac OS/.test(ua)) return "macOS";
  if (/Linux/.test(ua)) return "Linux";
  return "Unknown";
}

export function middleware(request: NextRequest, event: NextFetchEvent) {
  const path = request.nextUrl.pathname;
  const lower = path.toLowerCase();

  if (SKIP_PREFIXES.some((p) => path.startsWith(p))) return NextResponse.next();

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ua = request.headers.get("user-agent") ?? "";

  const honeypot = HONEYPOT_PATHS.find((h) => lower === h || lower.startsWith(`${h}/`));
  if (honeypot) {
    event.waitUntil(
      fetch(new URL("/api/security/tripwire", request.nextUrl.origin).toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-tripwire-internal": process.env.TRIPWIRE_SECRET ?? "",
        },
        body: JSON.stringify({
          path,
          ip,
          country: request.headers.get("x-vercel-ip-country") ?? "",
          ua,
          method: request.method,
        }),
      }).catch(() => undefined),
    );
    return new NextResponse("404: Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain" },
    });
  }

  const queryParams: Record<string, string> = {};
  request.nextUrl.searchParams.forEach((v, k) => {
    queryParams[k] = v;
  });

  const payload = {
    eventType: classify(path),
    path,
    method: request.method,
    ip,
    country: request.headers.get("x-vercel-ip-country") ?? "",
    region: request.headers.get("x-vercel-ip-country-region") ?? "",
    city: request.headers.get("x-vercel-ip-city") ?? "",
    ua,
    browser: detectBrowser(ua),
    os: detectOS(ua),
    deviceType: /Mobile/.test(ua) ? "mobile" : /Tablet/.test(ua) ? "tablet" : "desktop",
    referrer: request.headers.get("referer") ?? "",
    queryParams,
    timestamp: new Date().toISOString(),
  };

  event.waitUntil(
    fetch(new URL("/api/security/log", request.nextUrl.origin).toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-log": "true" },
      body: JSON.stringify(payload),
    }).catch(() => undefined),
  );

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|assets).*)"],
};
