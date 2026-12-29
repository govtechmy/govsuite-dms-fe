#!/bin/bash
set -euo pipefail

# Deploys the edge (frontend nginx) on BM1. Reads frontend.env.<target> (frontend.env.production
# or frontend.env.development). Nothing to choose here: package-for-desktop.sh decided.
#   DEPLOY_ENV=development -> plain HTTP on :80 (plan.md Phase A)
#   DEPLOY_ENV=production  -> refused: TLS edge not implemented yet (plan.md B4)
# Unset runs development, with a warning. Case and surrounding spaces are ignored
# (Production = production). Any other value (prod, produciton, …) is refused with a
# message to check the spelling.
# The deploy target comes from the compose file package-for-desktop.sh shipped:
#   docker-compose.production.yml  -> govsuite-edge:production as govsuite-edge-production on 0.0.0.0:80
#   docker-compose.development.yml -> govsuite-edge:development as govsuite-edge-development on 80:80
# Both publish the edge on all interfaces :80 (reachable at <server-ip>:80), on one machine or several.
# The target and DEPLOY_ENV are independent: the target picks the compose/env file,
# DEPLOY_ENV is the startup security gate.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IMAGE_NAME="govsuite-edge"

# package-for-desktop.sh ships exactly one compose file; it decides the target.
if [ -f "$SCRIPT_DIR/docker-compose.production.yml" ] && [ -f "$SCRIPT_DIR/docker-compose.development.yml" ]; then
  echo "❌ Error: both docker-compose.production.yml and docker-compose.development.yml are here"
  echo "   Re-run package-for-desktop.sh and copy a fresh folder"
  exit 1
elif [ -f "$SCRIPT_DIR/docker-compose.production.yml" ]; then
  TARGET=production
  CONTAINER_NAME="govsuite-edge-production"
elif [ -f "$SCRIPT_DIR/docker-compose.development.yml" ]; then
  TARGET=development
  CONTAINER_NAME="govsuite-edge-development"
else
  echo "❌ Error: no docker-compose.production.yml or docker-compose.development.yml found in $SCRIPT_DIR"
  echo "   Re-run package-for-desktop.sh and copy a fresh folder"
  exit 1
fi
IMAGE_TAG="$TARGET"
COMPOSE_FILE="$SCRIPT_DIR/docker-compose.$TARGET.yml"
ENV_FILE="$SCRIPT_DIR/frontend.env.$TARGET"
ENV_NAME="$(basename "$ENV_FILE")"
COMPOSE_PROJECT="govsuite-edge-$TARGET"
echo "🎯 Deploy target: $TARGET ($(basename "$COMPOSE_FILE"))"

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
  # package-for-desktop.sh builds one architecture; say which one this folder holds.
  PACKAGED_TAR=$(ls "$SCRIPT_DIR"/frontend-*.tar 2>/dev/null | head -1 || true)
  if [ -n "$PACKAGED_TAR" ]; then
    echo "   This package was built for $(basename "$PACKAGED_TAR" .tar | sed 's/^frontend-//'), but this server is $ARCH."
    echo "   Re-run package-for-desktop.sh and choose ${ARCH%64}."
  else
    echo "   Make sure to copy $(basename "$TAR_FILE") to the same directory as this script"
  fi
  exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "❌ Error: $ENV_NAME not found at $ENV_FILE"
  if [ -f "$SCRIPT_DIR/frontend.env" ]; then
    echo "   frontend.env (from an older package) is no longer read. Re-run package-for-desktop.sh"
    echo "   and copy a fresh folder, or rename it with: mv frontend.env $ENV_NAME"
  else
    echo "   Copy it into this folder before deploying"
  fi
  exit 1
fi

if grep -q $'\r' "$ENV_FILE"; then
  echo "❌ Error: $ENV_NAME has Windows (CRLF) line endings"
  echo "   Convert it with: sed -i 's/\r$//' $ENV_NAME"
  exit 1
fi

# env_value <NAME> : reads one setting without sourcing the file.
env_value() {
  grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -n1 | cut -d'=' -f2- | sed -E "s/^[\"']//; s/[\"']$//" || true
}

PROXY_VALUE=$(env_value PROXY | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')
if [ "$PROXY_VALUE" = "on" ] && [ -z "$(env_value BACKEND_INTERNAL_URL)" ]; then
  echo "❌ Error: PROXY=ON but BACKEND_INTERNAL_URL is not set in $ENV_NAME"
  echo "   The frontend reverse-proxies /api/* to this address (scheme://host:port only,"
  echo "   e.g. http://10.8.0.1:3000). The container will not start without it."
  exit 1
fi

# Trim only surrounding spaces, matching docker/entrypoint.sh; embedded spaces remain invalid.
DEPLOY_ENV=$(env_value DEPLOY_ENV | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | tr '[:upper:]' '[:lower:]')
case "$DEPLOY_ENV" in
  development) ;;
  "")
    echo "⚠️  DEPLOY_ENV not set: DEPLOYMENT ENVIRONMENT = DEVELOPMENT (no TLS)"
    DEPLOY_ENV=development
    ;;
  production)
    echo "❌ Error: DEPLOY_ENV=production in $ENV_NAME is not implemented for the edge yet (plan.md Phase B, B4)"
    echo "   Set DEPLOY_ENV=development until the next production setup."
    exit 1
    ;;
  *)
    echo "❌ Error: DEPLOY_ENV='$DEPLOY_ENV' in $ENV_NAME is not recognised."
    echo "   Check the spelling: it must be exactly 'development' or 'production'."
    exit 1
    ;;
esac

# Both targets publish the edge on all interfaces :80.
EDGE_ADDRESS="<server-ip>:80 (all interfaces)"

# Both setups publish port 80, so one server runs one setup at a time.
# (govsuite-edge is production's name in older packages.)
if [ "$TARGET" = "production" ]; then OTHER_CONTAINERS="govsuite-edge-development"; else OTHER_CONTAINERS="govsuite-edge-production govsuite-edge"; fi
for OTHER_CONTAINER in $OTHER_CONTAINERS; do
  if docker container inspect "$OTHER_CONTAINER" > /dev/null 2>&1; then
    echo "❌ Error: $OTHER_CONTAINER is still on this server and would hold port 80"
    echo "   Remove it first with: docker rm -f $OTHER_CONTAINER"
    exit 1
  fi
done

echo "✓ All prerequisites met (DEPLOY_ENV=$DEPLOY_ENV, edge on $EDGE_ADDRESS)"
echo ""

echo "📦 Loading frontend image from $TAR_FILE..."
docker load -i "$TAR_FILE"
docker tag "$IMAGE_NAME:$IMAGE_TAG-$ARCH" "$IMAGE_NAME:$IMAGE_TAG"
echo "✓ Image loaded successfully"
echo ""

# Older packages ran production as "govsuite-edge"; left running, it would keep serving the old
# version and hold port 80.
if [ "$TARGET" = "production" ] && docker container inspect govsuite-edge > /dev/null 2>&1; then
  echo "🧹 Removing govsuite-edge left by an older package (now $CONTAINER_NAME)..."
  docker rm -f govsuite-edge > /dev/null
fi

# A container with the same name left by an older compose project would block the new one
# with a name conflict.
OLD_PROJECT=$(docker container inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' "$CONTAINER_NAME" 2>/dev/null || true)
if docker container inspect "$CONTAINER_NAME" > /dev/null 2>&1 && [ "$OLD_PROJECT" != "$COMPOSE_PROJECT" ]; then
  echo "🧹 Removing $CONTAINER_NAME from the old '${OLD_PROJECT:-(none)}' compose project..."
  docker rm -f "$CONTAINER_NAME" > /dev/null
fi

COMPOSE=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE")
# Single machine: join the shared Docker network from the moment the edge is created
# (docker-compose.govsuite.yml), so nginx finds its upstreams at its start. Set by
# dev-single-base's installer.
GOVSUITE_NETWORK=$(env_value GOVSUITE_NETWORK | tr -d '[:space:]')
if [ -n "$GOVSUITE_NETWORK" ]; then
  if [ ! -f "$SCRIPT_DIR/docker-compose.govsuite.yml" ]; then
    echo "❌ Error: GOVSUITE_NETWORK is set in $ENV_NAME, but docker-compose.govsuite.yml isn't in this folder"
    exit 1
  fi
  if ! docker network inspect "$GOVSUITE_NETWORK" > /dev/null 2>&1; then
    echo "❌ Error: GOVSUITE_NETWORK=$GOVSUITE_NETWORK in $ENV_NAME, but Docker has no network of that name."
    echo "   Create it first (dev-single-base's installer does), or remove GOVSUITE_NETWORK for multiple machines."
    exit 1
  fi
  COMPOSE+=(-f "$SCRIPT_DIR/docker-compose.govsuite.yml")
  echo "🔗 The edge joins the Docker network $GOVSUITE_NETWORK as it is created"
fi

echo "🚀 Starting the edge with docker compose..."
# --no-build: the image comes from the tar; the development file's build: section needs source.
# --force-recreate: env changes need a new container.
"${COMPOSE[@]}" up -d --no-build --force-recreate

echo ""
echo "⏳ Waiting for the edge to be healthy..."
MAX_RETRIES=30
RETRY_COUNT=0

while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
  HEALTH_STATUS=$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$CONTAINER_NAME" 2>/dev/null || echo "missing")

  if [ "$HEALTH_STATUS" = "healthy" ]; then
    echo "✓ Edge is healthy"
    break
  elif [ "$HEALTH_STATUS" = "starting" ] || [ "$HEALTH_STATUS" = "none" ]; then
    RETRY_COUNT=$((RETRY_COUNT + 1))
    echo "  Status: $HEALTH_STATUS... (attempt $RETRY_COUNT/$MAX_RETRIES)"
    sleep 1
  else
    echo "❌ Edge health check failed: $HEALTH_STATUS"
    docker logs "$CONTAINER_NAME" 2>&1 || true
    exit 1
  fi
done

if [ $RETRY_COUNT -eq $MAX_RETRIES ]; then
  echo "⚠️  Timeout waiting for the edge health check, but the container may still be starting"
  echo "   Check status manually with: docker compose --env-file $ENV_FILE -f $COMPOSE_FILE ps"
  echo ""
  echo "Recent container logs:"
  docker logs --tail=50 "$CONTAINER_NAME" 2>&1 || true
  exit 1
fi

echo ""
echo "✅ Deployment complete! (target=$TARGET, DEPLOY_ENV=$DEPLOY_ENV)"
echo ""
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps
echo ""
echo "Edge (plain HTTP, no TLS) is available on $EDGE_ADDRESS."
