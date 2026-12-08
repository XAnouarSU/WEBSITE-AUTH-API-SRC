import "server-only";
import dns from "node:dns/promises";

const TARGETS = ["xanouarsu.ccwu.cc", "xanouarsu.vercel.app"];

export type EdgeIpReport = {
  target: string;
  ipv4: string[];
  ipv6: string[];
  resolved_at: string;
  note: string;
};

async function resolveOne(host: string): Promise<EdgeIpReport> {
  let ipv4: string[] = [];
  let ipv6: string[] = [];
  try {
    const v4 = await dns.resolve4(host);
    ipv4 = Array.isArray(v4) ? v4 : [];
  } catch {
    ipv4 = [];
  }
  try {
    const v6 = await dns.resolve6(host);
    ipv6 = Array.isArray(v6) ? v6 : [];
  } catch {
    ipv6 = [];
  }
  return {
    target: host,
    ipv4,
    ipv6,
    resolved_at: new Date().toISOString(),
    note: "Vercel anycast edge — IPs rotate per visitor region, these are current DNS answers",
  };
}

export async function resolveEdgeIps(): Promise<EdgeIpReport[]> {
  return Promise.all(TARGETS.map(resolveOne));
}
