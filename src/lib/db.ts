import "server-only";
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

type GlobalWithPool = typeof globalThis & { xanouarPool?: Pool };

function connectionOptions(connectionString: string) {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
  const sslmode = (url.searchParams.get("sslmode") ?? "").toLowerCase();
  const useTls = sslmode === "disable" ? false : !localHosts.has(host);
  for (const parameter of ["sslmode", "sslcert", "sslkey", "sslrootcert", "sslpassword"]) {
    url.searchParams.delete(parameter);
  }

  const ca = process.env.DATABASE_CA_CERT?.replace(/n/g, "\n");
  return {
    connectionString: url.toString(),
    ssl: useTls ? { rejectUnauthorized: false, ...(ca ? { ca } : {}) } : undefined,
  };
}

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_NOT_CONFIGURED");
  const globalPool = globalThis as GlobalWithPool;
  if (!globalPool.xanouarPool) {
    globalPool.xanouarPool = new Pool({
      ...connectionOptions(connectionString),
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    });
  }
  return globalPool.xanouarPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, values);
}

export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const value = await work(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export function getRequestIp(forwardedFor: string | null, realIp: string | null = null): string | null {
  const candidate = realIp?.trim() || forwardedFor?.split(",")[0]?.trim();
  if (!candidate || /[\r\n]/.test(candidate)) return null;
  return candidate.slice(0, 64);
}

export function serverErrorResponse(error: unknown): { error: string; status: number } {
  if (error instanceof Error && error.message === "DATABASE_NOT_CONFIGURED") {
    return { error: "Database is not configured. Add DATABASE_URL on the server.", status: 503 };
  }
  console.error("XANOUAR database operation failed:", error);
  return { error: "Database operation failed. Check server configuration and logs.", status: 500 };
}
