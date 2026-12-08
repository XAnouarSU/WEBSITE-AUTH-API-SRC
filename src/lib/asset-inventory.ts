export const ASSET_INVENTORY = {
  target: ["xanouarsu.ccwu.cc", "xanouarsu.vercel.app"],
  hosting: "Vercel serverless edge (shared anycast IP)",
  open_ports: [
    { port: 80, service: "HTTP", banner: "308 Permanent Redirect -> https" },
    { port: 443, service: "HTTPS", banner: "Vercel edge TLS, auto-renewed" },
  ],
  closed_by_design: "all other ports (serverless exposes nothing else)",
  tls: "managed by Vercel; HTTP/2",
  edge_behavior: "reverse-ip neighbours are other Vercel tenants, not ours",
};
