#!/bin/bash
set -euo pipefail

# Deploys the edge (frontend nginx) on BM1. Reads frontend.env.
#   DEPLOY_ENV=development -> plain HTTP on 0.0.0.0:80 (plan.md Phase A)
#   DEPLOY_ENV=production  -> refused: TLS edge not implemented yet (plan.md B4)
# Unset, a typo or any other value (prod, produciton, …) runs development, with a warning; case and spaces are ignored, so only "production" (Production, PRODUCTION, …) selects production.
# (The compose file is called docker-compose.production.yml; that's only its name, not DEPLOY_ENV.)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/frontend.env"
COMPOSE_FILE="$SCRIPT_DIR/docker-compose.production.yml"
IMAGE_NAME="govsuite-dms-fe"
IMAGE_TAG="latest"

case "$(uname -m)" in
  x86_64|amd64)
    ARCH="amd64"
    ;;
  aarch64|arm64)
    ARCH="arm64"
    ;;
  *)
    echo "❌ Error: unsupported architecture $(uname -m)"
    exit 1
    ;;
esac
TAR_FILE="$SCRIPT_DIR/frontend-$ARCH.tar"

echo "🔍 Checking prerequisites..."

if ! command -v docker &> /dev/null; then
  echo "❌ Error: docker is not installed or not in PATH"
  exit 1
fi

if ! docker ps &> /dev/null; then
  echo "❌ Error: docker daemon is not running or not accessible"
  exit 1
fi

if ! docker compose version &> /dev/null; then
  echo "❌ Error: docker compose (v2 plugin) is not installed or not in PATH"
  exit 1
fi

if [ ! -f "$TAR_FILE" ]; then
  echo "❌ Error: $(basename "$TAR_FILE") not found at $TAR_FILE"
  echo "   Make sure to copy $(basename "$TAR_FILE") to the same directory as this script"
  exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "❌ Error: frontend.env not found at $ENV_FILE"
  echo "   Copy frontend.env.example to frontend.env and fill in your values"
  exit 1
fi

PROXY_VALUE=$(grep -E '^PROXY=' "$ENV_FILE" | tail -n1 | cut -d'=' -f2- | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')
if [ "$PROXY_VALUE" = "on" ] && ! grep -qE '^BACKEND_INTERNAL_URL=.+' "$ENV_FILE"; then
  echo "❌ Error: PROXY=ON but BACKEND_INTERNAL_URL is not set in $ENV_FILE"
  echo "   The frontend reverse-proxies /api/* to this address (host:port only,"
  echo "   e.g. http://10.20.51.42:3000). The container will not start without it."
  exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
  echo "❌ Error: docker-compose.production.yml not found at $COMPOSE_FILE"
  exit 1
fi

DEPLOY_ENV=$(grep -E '^DEPLOY_ENV=' "$ENV_FILE" | tail -n1 | cut -d'=' -f2- | tr -d '[:space:]"'"'"'' || true)
DEPLOY_ENV=$(printf '%s' "${DEPLOY_ENV:-}" | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')   # case and spaces ignored: Production = production
case "$DEPLOY_ENV" in
  development) ;;
  "")
    echo "⚠️  DEPLOY_ENV not set: DEPLOYMENT ENVIRONMENT = DEVELOPMENT (no TLS)"
    DEPLOY_ENV=development
    ;;
  production)
    echo "❌ Error: DEPLOY_ENV=production is not implemented for the edge yet (plan.md Phase B, B4)"
    exit 1
    ;;
  *)
    # Typos or unknown values (e.g. prod, produciton) run as development: only the
    # value "production" (any case; normalised above) selects production mode.
    echo "⚠️  DEPLOY_ENV='$DEPLOY_ENV' not recognised: DEPLOYMENT ENVIRONMENT = DEVELOPMENT (no TLS)"
    DEPLOY_ENV=development
    ;;
esac

echo "✓ All prerequisites met (DEPLOY_ENV=$DEPLOY_ENV)"
echo ""

echo "📦 Loading frontend image from $TAR_FILE..."
docker load -i "$TAR_FILE"
docker tag "$IMAGE_NAME:$IMAGE_TAG-$ARCH" "$IMAGE_NAME:$IMAGE_TAG"
echo "✓ Image loaded successfully"
echo ""

# The compose project is now named govsuite-edge-production; a govsuite-edge left by
# the old folder-named project would block the new one with a name conflict.
EDGE_PROJECT=$(docker container inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' govsuite-edge 2>/dev/null || true)
if [ -n "$EDGE_PROJECT" ] && [ "$EDGE_PROJECT" != "govsuite-edge-production" ]; then
  echo "🧹 Removing govsuite-edge from the old '$EDGE_PROJECT' compose project..."
  docker rm -f govsuite-edge > /dev/null
fi

echo "🚀 Starting the edge with docker compose..."
cd "$SCRIPT_DIR"
# --force-recreate: env changes (and the old container name) need a new container.
docker compose -f "$COMPOSE_FILE" up -d --force-recreate

echo ""
echo "⏳ Waiting for frontend to be healthy..."
MAX_RETRIES=30
RETRY_COUNT=0

while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
  HEALTH_STATUS=$(docker compose -f "$COMPOSE_FILE" ps -q frontend 2>/dev/null | xargs -r docker inspect --format='{{.State.Health.Status}}' 2>/dev/null || echo "none")

  if [ "$HEALTH_STATUS" = "healthy" ]; then
    echo "✓ Frontend is healthy"
    break
  elif [ "$HEALTH_STATUS" = "starting" ] || [ "$HEALTH_STATUS" = "none" ]; then
    RETRY_COUNT=$((RETRY_COUNT + 1))
    echo "  Status: $HEALTH_STATUS... (attempt $RETRY_COUNT/$MAX_RETRIES)"
    sleep 1
  else
    echo "❌ Frontend health check failed: $HEALTH_STATUS"
    docker compose -f "$COMPOSE_FILE" logs frontend
    exit 1
  fi
done

if [ $RETRY_COUNT -eq $MAX_RETRIES ]; then
  echo "⚠️  Timeout waiting for frontend health check, but container may still be starting"
  echo "   Check status manually with: docker compose -f $COMPOSE_FILE ps"
  echo ""
  echo "Recent container logs:"
  docker compose -f "$COMPOSE_FILE" logs --tail=50 frontend
  exit 1
fi

echo ""
echo "✅ Deployment complete! (DEPLOY_ENV=$DEPLOY_ENV)"
echo ""
docker compose -f "$COMPOSE_FILE" ps
echo ""
echo "Edge (plain HTTP, no TLS) is available on port 80 of this server's LAN IP."
