// language: TypeScript, file: next.config.ts
// Security headers. NOTE: script-src MUST allow 'unsafe-inline' because
// Next.js App Router emits inline hydration scripts (self.__next_f.push(...)).
// Without it, CSP blocks them and every page renders then goes blank.
import type { NextConfig } from "next";

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://telegram.org https://oauth.telegram.org",
  "style-src 'self' 'unsafe-inline' https://telegram.org",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://oauth.telegram.org",
  "frame-src https://oauth.telegram.org",
  "form-action 'self' https://oauth.telegram.org",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/xanouar-routes.json", destination: "/xanouar-routes.json" }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=check" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
          { key: "Content-Security-Policy", value: CSP },
        ],
      },
    ];
  },
};

export default nextConfig;
