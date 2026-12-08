export function GET() {
  const html = `<!doctype html><meta name="viewport" content="width=device-width"><body style="background:#fff;color:#000"><h2>TEST</h2><input type="tel" placeholder="+212"></body>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
