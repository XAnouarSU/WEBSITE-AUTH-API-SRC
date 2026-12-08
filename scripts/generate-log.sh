#!/bin/bash
# recbrows continuous monitor — one .md log every 60 seconds, JSON inside.
# Domain: xanouarsu.ccwu.cc
# Stop: pkill -f recbrows-loop.sh

set -euo pipefail

BASE="https://xanouarsu.ccwu.cc"
OUTDIR="recbrows_logs"
INTERVAL=60

mkdir -p "$OUTDIR"

echo "[recbrows] starting continuous monitor on ${BASE}"
echo "[recbrows] logs in ./${OUTDIR}/ — one file every ${INTERVAL}s"
echo "[recbrows] stop with: pkill -f recbrows-loop.sh"
echo ""

while true; do
  TS=$(date -u +%Y-%m-%dT%H-%M-%SZ)
  TS_HUMAN=$(date -u +"%Y-%m-%d %H:%M:%S UTC")
  FILE="${OUTDIR}/recbrows_${TS}.log.md"

  EVENTS=$(curl -sf "${BASE}/api/security/export?type=events&days=1&limit=100" 2>/dev/null || echo '{"ok":false,"error":"unreachable"}')
  LOGINS=$(curl -sf "${BASE}/api/security/export?type=logins&days=1" 2>/dev/null || echo '{"ok":false,"error":"unreachable"}')
  BANS=$(curl -sf "${BASE}/api/security/export?type=bans" 2>/dev/null || echo '{"ok":false,"error":"unreachable"}')
  STATS=$(curl -sf "${BASE}/api/security/stats?days=1" 2>/dev/null || echo '{"ok":false,"error":"unreachable"}')

  {
    echo "# recbrows — continuous monitor"
    echo ""
    echo "- target: ${BASE}"
    echo "- generated_at: ${TS_HUMAN}"
    echo "- interval: ${INTERVAL}s"
    echo "- format: json-in-markdown"
    echo ""
    echo "## security events (24h)"
    echo '```json'
    echo "$EVENTS"
    echo '```'
    echo ""
    echo "## login requests (24h)"
    echo '```json'
    echo "$LOGINS"
    echo '```'
    echo ""
    echo "## ip bans (live)"
    echo '```json'
    echo "$BANS"
    echo '```'
    echo ""
    echo "## stats (24h)"
    echo '```json'
    echo "$STATS"
    echo '```'
  } > "$FILE"

  echo "[recbrows] $(date +%H:%M:%S) -> ${FILE}"
  sleep "$INTERVAL"
done
