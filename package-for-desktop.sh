#!/bin/bash
set -euo pipefail

# Builds the edge (frontend nginx) image for one architecture and assembles a deploy folder
# for the airgapped production or development environment. Interactive: no arguments.
#   production  -> docker-compose.production.yml, govsuite-dms-fe:production, govsuite-edge-production on 0.0.0.0:80
#   development -> docker-compose.development.yml, govsuite-dms-fe:development, govsuite-edge-development
#                  on 127.0.0.1:80 or all interfaces (asked below)
# The package target picks the compose/env file; DEPLOY_ENV (inside the env file) is the startup
# security gate. They are independent.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IMAGE_NAME="govsuite-dms-fe"

# ask <var> <prompt-line> : reads one answer; stops if stdin closes.
ask() {
  if ! read -r -p "$2" "$1"; then
    echo ""
    echo "❌ Error: no answer given"
    exit 1
  fi
}

# Ask which server architecture to build for; only that image is built and shipped.
echo "Which architecture is the target server?"
echo "  1) amd  (x86_64 / linux/amd64)"
echo "  2) arm  (aarch64 / linux/arm64)"
ARCH=""
while [ -z "$ARCH" ]; do
  ask CHOICE "Enter 1 or 2: "
  case "$CHOICE" in
    1) ARCH=amd64; ARCH_SHORT=amd ;;
    2) ARCH=arm64; ARCH_SHORT=arm ;;
    *) echo "   Please enter 1 (amd) or 2 (arm)." ;;
  esac
done
echo ""

# Ask which deployment to prepare; the answer picks the compose file, env file, image tag, and folder.
echo "Which deployment is this package for?"
echo "  1) production   airgapped production environment (docker-compose.production.yml, govsuite-edge-production on 0.0.0.0:80)"
echo "  2) development  airgapped testing environment (docker-compose.development.yml, govsuite-edge-development on port 80: localhost only or all interfaces, asked next)"
TARGET=""
while [ -z "$TARGET" ]; do
  ask CHOICE "Enter 1 or 2: "
  case "$CHOICE" in
    1) TARGET=production ;;
    2) TARGET=development ;;
    *) echo "   Please enter 1 (production) or 2 (development)." ;;
  esac
done
echo ""

# Separate tags and folders per target and architecture so packages never clobber each other.
IMAGE_TAG="$TARGET"
DEST_DIR="$HOME/Desktop/govsuite-edge-deploy-$TARGET-$ARCH_SHORT"
COMPOSE_NAME="docker-compose.$TARGET.yml"
# Each target has its own env file, shipped under the same name; deploy.sh and the compose file read it.
ENV_NAME="frontend.env.$TARGET"

# Development only: ask how to publish port 80; the answer is written into the shipped compose file.
# Production always publishes govsuite-edge-production on 0.0.0.0:80.
EXPOSE=""
EXPOSE_LABEL=""
if [ "$TARGET" = "development" ]; then
  echo "How should the development edge be exposed?"
  echo "  1) localhost only  (127.0.0.1:80:80)  reachable only from the server itself"
  echo "  2) all interfaces  (80:80)            reachable at http://<server-ip>"
  echo "     (only the production edge may publish on 0.0.0.0 in the airgapped environments; verify.sh will flag this)"
  while [ -z "$EXPOSE" ]; do
    ask CHOICE "Enter 1 or 2: "
    case "$CHOICE" in
      1) EXPOSE=localhost; EXPOSE_LABEL="localhost only" ;;
      2) EXPOSE=all; EXPOSE_LABEL="all interfaces" ;;
      *) echo "   Please enter 1 (localhost only) or 2 (all interfaces)." ;;
    esac
  done
  echo ""
fi

echo "📦 Packaging for $TARGET on linux/$ARCH ($COMPOSE_NAME, $IMAGE_NAME:$IMAGE_TAG${EXPOSE_LABEL:+, $EXPOSE_LABEL})"
echo ""

echo "🔍 Checking docker..."

if ! command -v docker &> /dev/null; then
  echo "❌ Error: docker is not installed or not in PATH"
  exit 1
fi

if ! docker ps &> /dev/null; then
  echo "❌ Error: docker daemon is not running or not accessible"
  exit 1
fi

if ! docker buildx version &> /dev/null; then
  echo "❌ Error: docker buildx is not installed or not in PATH"
  exit 1
fi

echo "✓ Docker is available"
echo ""

ENV_FILE="$SCRIPT_DIR/$ENV_NAME"
if [ ! -f "$ENV_FILE" ]; then
  echo "❌ Error: $ENV_NAME not found at $ENV_FILE"
  echo "   Create it with: cp $ENV_NAME.example $ENV_NAME, then fill in the $TARGET values"
  exit 1
fi
if [ ! -s "$ENV_FILE" ]; then
  echo "❌ Error: $ENV_NAME is empty; fill in the $TARGET values first (see $ENV_NAME.example)"
  exit 1
fi
echo "✓ Using $ENV_NAME"

# env_value <NAME> : reads one setting without sourcing the file.
env_value() {
  grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d'=' -f2- | sed -E "s/^[\"']//; s/[\"']$//" || true
}

PROXY_VALUE=$(env_value PROXY | tr -d '[:space:]' | tr '[:upper:]' '[:lower:]')
if [ "$PROXY_VALUE" = "on" ] && [ -z "$(env_value BACKEND_INTERNAL_URL)" ]; then
  echo "❌ Error: PROXY=ON but BACKEND_INTERNAL_URL is not set in $ENV_NAME"
  echo "   The frontend reverse-proxies /api/* to this address (scheme://host:port only,"
  echo "   e.g. http://10.8.0.1:3000). Set it before packaging."
  exit 1
fi

# DEPLOY_ENV only takes effect when the container starts; the image is the same either way.
ENV_DEPLOY_ENV=$(env_value DEPLOY_ENV | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | tr '[:upper:]' '[:lower:]')
case "$ENV_DEPLOY_ENV" in
  development|"") ;;
  production)
    echo "❌ Error: $ENV_NAME has DEPLOY_ENV=production, but the TLS edge (plan.md B4) is not built yet:"
    echo "   deploy.sh and the container refuse it until the next production setup."
    echo "   Set DEPLOY_ENV=development in $ENV_NAME."
    exit 1
    ;;
  *)
    echo "⚠️  Warning: $ENV_NAME has DEPLOY_ENV='$ENV_DEPLOY_ENV'. deploy.sh and the container will refuse"
    echo "   this value. Check the spelling: it must be exactly 'development' or 'production'."
    echo ""
    ;;
esac
if [ "$TARGET" = "production" ] && [ "$ENV_DEPLOY_ENV" != "production" ]; then
  echo "⚠️  Warning: this is a production package, but $ENV_NAME has DEPLOY_ENV=${ENV_DEPLOY_ENV:-(unset)}."
  echo "   The edge serves plain HTTP on :80 with no TLS (as in Phase A). This is expected until"
  echo "   the TLS edge (plan.md B4) is built; DEPLOY_ENV=production is refused until then."
  echo ""
fi

if grep -qE "example\.internal" "$ENV_FILE"; then
  echo "⚠️  Warning: $ENV_NAME still contains one or more placeholder values (*.example.internal)."
  echo "   Update it with real $TARGET values before deploying."
  echo ""
fi

echo "📁 Preparing $DEST_DIR..."
if [ -d "$DEST_DIR" ]; then
  echo "   Existing folder found, clearing it out..."
  rm -rf "$DEST_DIR"
fi
mkdir -p "$DEST_DIR"
echo "✓ Folder ready"
echo ""

echo "🔨 Building $IMAGE_NAME:$IMAGE_TAG for linux/$ARCH..."
docker buildx build --platform "linux/$ARCH" -t "$IMAGE_NAME:$IMAGE_TAG-$ARCH" --load "$SCRIPT_DIR"
echo "✓ Image built and tagged as $IMAGE_NAME:$IMAGE_TAG-$ARCH"
echo ""

echo "🛡️  Scanning $IMAGE_NAME:$IMAGE_TAG-$ARCH for known CVEs..."
if docker scout version &> /dev/null; then
  if docker scout cves "$IMAGE_NAME:$IMAGE_TAG-$ARCH" --only-severity critical,high --only-fixed --exit-code; then
    echo "✓ No fixable critical/high severity CVEs found"
  else
    echo "⚠️  Warning: fixable critical or high severity CVEs found in the linux/$ARCH image (packaging continues)."
  fi
else
  echo "⚠️  docker scout not available, skipping CVE scan"
  echo "   Install Docker Desktop or the docker-scout CLI plugin to enable automated CVE scanning"
fi
echo ""

echo "💾 Saving image to $DEST_DIR/frontend-$ARCH.tar..."
docker save "$IMAGE_NAME:$IMAGE_TAG-$ARCH" -o "$DEST_DIR/frontend-$ARCH.tar"
echo "✓ Image saved"
echo ""

echo "📋 Copying deployment files..."
cp "$SCRIPT_DIR/deploy.sh" "$DEST_DIR/"
cp "$SCRIPT_DIR/$COMPOSE_NAME" "$DEST_DIR/"
if [ "$EXPOSE" = "all" ]; then
  # Only the shipped copy changes; the repo file stays loopback-only.
  SHIPPED_COMPOSE="$DEST_DIR/$COMPOSE_NAME"
  sed -i.bak \
    -e "s|# Loopback only: same :80 as production, but not reachable from the LAN.|# All interfaces (chosen in package-for-desktop.sh): reachable at http://<server-ip>.|" \
    -e "s|- '127.0.0.1:80:80'|- '80:80'|" \
    "$SHIPPED_COMPOSE"
  rm -f "$SHIPPED_COMPOSE.bak"
  if ! grep -q "^      - '80:80'$" "$SHIPPED_COMPOSE"; then
    echo "❌ Error: could not set the port to 80:80 in $SHIPPED_COMPOSE"
    exit 1
  fi
fi
cp "$ENV_FILE" "$DEST_DIR/"
chmod +x "$DEST_DIR/deploy.sh"
echo "✓ Files copied"
echo ""

TOTAL_SIZE=$(du -sh "$DEST_DIR" | cut -f1)
echo "✅ Package complete! ($TARGET, $ARCH_SHORT${EXPOSE_LABEL:+, $EXPOSE_LABEL})"
echo "   Location: $DEST_DIR"
echo "   Size: $TOTAL_SIZE"
echo ""
echo "Next steps:"
echo "  1. Copy the entire '$DEST_DIR' folder to your pendrive"
echo "  2. On the target server (BM1), run: ./deploy.sh"
