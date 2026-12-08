#!/bin/bash
# Builds a local recbrows log file: markdown wrapper, json payloads inside.

BASE="https://xanouarsu.vercel.app"
DATE=$(date +%Y-%m-%d_%H-%M)
OUT="recbrows_${DATE}.log.md"

{
  echo "# recbrows security log"
  echo ""
  echo "- generated_at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "- source: ${BASE}"
  echo ""
  echo "## events (7 days)"
  echo '```json'
  curl -s "${BASE}/api/security/export?type=events&days=7&limit=1000"
  echo ''
  echo '```'
  echo ""
  echo "## login requests (7 days)"
  echo '```json'
  curl -s "${BASE}/api/security/export?type=logins&days=7"
  echo ''
  echo '```'
  echo ""
  echo "## ip bans"
  echo '```json'
  curl -s "${BASE}/api/security/export?type=bans"
  echo ''
  echo '```'
  echo ""
  echo "## stats (7 days)"
  echo '```json'
  curl -s "${BASE}/api/security/stats?days=7"
  echo ''
  echo '```'
} > "$OUT"

echo "generated: $OUT"
