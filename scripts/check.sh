#!/bin/bash
set -euo pipefail

# Health of the frontend (the web app + nginx edge, the only port open to users: 80).
# Runs from the deployed package (<package>/scripts/check.sh) on the server; package-for-desktop.sh
# ships it. Exit 0 when everything below is fine, 1 otherwise:
#   1. the edge container (govsuite-edge-<target>) is running and healthy
#   2. http://127.0.0.1/ answers 200 (the web app is served on port 80)
#   3. with PROXY=ON (nginx forwards /api to the backend): /api/v1/auth/me answers 401,
#      which shows the backend is reachable through the edge. With PROXY off the browser
#      calls the backend itself, so this step is skipped.
# The target comes from the compose file next to deploy.sh, as in deploy.sh.
# Called as `install.sh check frontend` by the installer (LAYOUT.md) or on its own.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PKG_DIR="$(dirname "$SCRIPT_DIR")"
EDGE_URL="http://127.0.0.1"

if [ -f "$PKG_DIR/docker-compose.production.yml" ] && [ -f "$PKG_DIR/docker-compose.development.yml" ]; then
  echo "❌ frontend: both docker-compose.production.yml and docker-compose.development.yml are in $PKG_DIR"
  exit 1
elif [ -f "$PKG_DIR/docker-compose.production.yml" ]; then
  TARGET=production
elif [ -f "$PKG_DIR/docker-compose.development.yml" ]; then
  TARGET=development
else
  echo "❌ frontend: no docker-compose.production.yml or docker-compose.development.yml in $PKG_DIR"
  exit 1
fi
CONTAINER_NAME="govsuite-edge-$TARGET"

for tool in docker curl; do
  if ! command -v "$tool" > /dev/null 2>&1; then
    echo "❌ frontend: $tool is not installed or not in PATH"
    exit 1
  fi
done

FAILED=0

# 1. The container and its own health check (wget http://127.0.0.1/ inside it).
STATE=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$CONTAINER_NAME" 2> /dev/null) || STATE=missing
[ -n "$STATE" ] || STATE=missing
if [ "$STATE" = healthy ]; then
  echo "✓ frontend: $CONTAINER_NAME is healthy"
else
  echo "❌ frontend: $CONTAINER_NAME is $STATE (see: docker logs $CONTAINER_NAME)"
  FAILED=1
fi

# http_code <url>: the HTTP status, or 000 when nothing answers.
http_code() {
  curl -s -o /dev/null -m 10 -w '%{http_code}' "$1" 2> /dev/null || true
}

# 2. The web app on port 80.
CODE=$(http_code "$EDGE_URL/")
if [ "$CODE" = 200 ]; then
  echo "✓ frontend: $EDGE_URL/ answers 200"
else
  echo "❌ frontend: $EDGE_URL/ answers ${CODE:-000} (expected 200)"
  FAILED=1
fi

# 3. The backend through the edge, when nginx proxies /api (PROXY in the running container).
PROXY_VALUE=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$CONTAINER_NAME" 2> /dev/null \
  | sed -n 's/^PROXY=//p' | tail -n1 | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]' || true)
if [ "$STATE" = missing ]; then
  echo "❌ frontend: backend check skipped ($CONTAINER_NAME is not there)"
elif [ "$PROXY_VALUE" = on ]; then
  CODE=$(http_code "$EDGE_URL/api/v1/auth/me")
  if [ "$CODE" = 401 ]; then
    echo "✓ frontend: $EDGE_URL/api/v1/auth/me answers 401 (the backend is reachable)"
  else
    echo "❌ frontend: $EDGE_URL/api/v1/auth/me answers ${CODE:-000} (expected 401: is the backend running and BACKEND_INTERNAL_URL right?)"
    FAILED=1
  fi
else
  echo "✓ frontend: PROXY is off, the browser calls the backend itself (backend check skipped)"
fi

exit "$FAILED"
