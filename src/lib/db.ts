import "server-only";
import { Pool } from "pg";

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured");
    }
    pool = new Pool({
      connectionString,
      ssl: connectionString.includes("supabase.com") ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  }
  return pool;
}

export function getRequestIp(xForwardedFor?: string | null, xRealIp?: string | null): string {
  if (xForwardedFor) {
    return xForwardedFor.split(",")[0].trim();
  }
  if (xRealIp) {
    return xRealIp.trim();
  }
  return "unknown";
}

export function serverErrorResponse(error: unknown): { error: string; status: number } {
  console.error("Server error:", error);
  return { error: "Internal server error", status: 500 };
}
