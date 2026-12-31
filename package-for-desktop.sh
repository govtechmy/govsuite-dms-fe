#!/bin/bash
set -euo pipefail

# Builds the edge (frontend nginx) image for one architecture and assembles a deploy folder
# for the airgapped production or development environment. Takes no arguments: it asks the
# architecture and the deployment. Both targets publish the edge on all interfaces :80
# (reachable at <server-ip>:80), on one machine or several:
#   production  -> docker-compose.production.yml, govsuite-edge:production, govsuite-edge-production on 0.0.0.0:80
#   development -> docker-compose.development.yml, govsuite-edge:development, govsuite-edge-development on 80:80
# The package target picks the compose/env file; DEPLOY_ENV (inside the env file) is the startup
# security gate. They are independent. See README "Packaging" and "Versions and CVEs".
# The package follows LAYOUT.md (govsuitedms-deployment-physical-tools):
#   deploy.sh  docker-compose.<target>.yml  frontend-<arch>.tar  frontend.env.<target>.example
#   frontend.env.<target>  scripts/check.sh  reports/ (images-report.txt + scanner output)  BUILT-FROM.txt
# images-report.txt and scan/ are also written at the top, as before, until the installer
# reads reports/ (then they go, in the layout cleanup step).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IMAGE_NAME="govsuite-edge"
# Fixable critical CVEs: a warning until release 1.0.0, then set to stop (README "Versions and CVEs").
CVE_GATE=warn
# The CVE scanner (its counts go into reports/images-report.txt), pinned like every image.
GRYPE_IMAGE="anchore/grype:v0.124.0@sha256:4a04a5aa499cf7b31034a7a64adc098d642ab35b76535db878503dfacf8e9a77"

if [ $# -gt 0 ]; then
  echo "❌ Error: package-for-desktop.sh takes no arguments (got: $*); it asks its questions instead."
  echo "   Run it as: ./package-for-desktop.sh"
  exit 1
fi

# The base images are pinned in one place: the NODE_IMAGE (build stage) and NGINX_IMAGE
# (the shipped image) lines of the Dockerfile.
# shellcheck disable=SC2034 # read through ${!base} below
NODE_IMAGE="$(sed -n 's/^ARG NODE_IMAGE=//p' "$SCRIPT_DIR/Dockerfile" | head -1)"
NGINX_IMAGE="$(sed -n 's/^ARG NGINX_IMAGE=//p' "$SCRIPT_DIR/Dockerfile" | head -1)"
for base in NODE_IMAGE NGINX_IMAGE; do
  if ! [[ "${!base}" =~ ^[a-z0-9./_-]+:[A-Za-z0-9._-]+@sha256:[0-9a-f]{64}$ ]]; then
    echo "❌ Error: $base '${!base}' is not pinned. Use <image>:<tag>@sha256:<digest> (find it with: docker buildx imagetools inspect <image>:<tag>)."
    exit 1
  fi
done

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
echo "  2) development  airgapped testing environment (docker-compose.development.yml, govsuite-edge-development on 80:80)"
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

echo "📦 Packaging for $TARGET on linux/$ARCH ($COMPOSE_NAME, $IMAGE_NAME:$IMAGE_TAG)"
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

if [ ! -f "$SCRIPT_DIR/cve-exceptions.txt" ]; then
  echo "❌ Error: cve-exceptions.txt not found at $SCRIPT_DIR/cve-exceptions.txt (it is tracked in the repo)"
  exit 1
fi

for shipped in "$ENV_NAME.example" scripts/check.sh; do
  if [ ! -f "$SCRIPT_DIR/$shipped" ]; then
    echo "❌ Error: $shipped not found at $SCRIPT_DIR/$shipped (it is tracked in the repo)"
    exit 1
  fi
done

OURS="$IMAGE_NAME:$IMAGE_TAG-$ARCH"
CREATED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

# Build and scan before touching the deploy folder, so a failed build leaves the
# previous package intact.
echo "🔨 Building $IMAGE_NAME:$IMAGE_TAG for linux/$ARCH..."
docker build --platform "linux/$ARCH" -f "$SCRIPT_DIR/Dockerfile" -t "$OURS" "$SCRIPT_DIR"
echo "✓ Image built and tagged as $OURS"
echo ""

# CVE scan of the image that is shipped (README "Versions and CVEs"). Grype gives the counts;
# Scout's output and SBOM are saved next to them when Scout is installed. The report and the
# scanner output go into the package's reports/ folder (reports/images-report.txt).
SCAN_DIR="$(mktemp -d)"
trap 'rm -rf "$SCAN_DIR"' EXIT
REPORTS="$SCAN_DIR/reports"
mkdir -p "$REPORTS"
EXCEPTIONS="$SCRIPT_DIR/cve-exceptions.txt"
PART="edge"
TODAY="$(date -u +%Y-%m-%d)"
# Accepted exceptions whose review date has passed only warn.
while IFS=$'\t' read -r ex_id _ _ ex_review; do
  case "$ex_id" in ''|'#'*) continue ;; esac
  if [[ "$ex_review" < "$TODAY" ]]; then
    echo "⚠️  Warning: cve-exceptions.txt: $ex_id was due for review on $ex_review."
  fi
done < "$EXCEPTIONS"
# is_excepted <id>: listed in cve-exceptions.txt for this image part.
is_excepted() {
  awk -F'\t' -v id="$1" -v part="$PART" '$1 == id && $2 == part { found = 1 } END { exit !found }' "$EXCEPTIONS"
}

echo "🛡️  Scanning $OURS for known CVEs (Grype; this can take a while the first time)..."
printf '%s\n' '{{range .Matches}}{{.Vulnerability.ID}}	{{.Vulnerability.Severity}}	{{.Vulnerability.Fix.State}}	{{.Artifact.Name}}	{{.Artifact.Version}}	{{range .Vulnerability.Fix.Versions}}{{.}} {{end}}' '{{end}}' \
  > "$SCAN_DIR/grype.tmpl"
SCANNERS=""
STATUS="NOT-SCANNED"
C=- H=- M=- L=- EXCEPTED=-
if docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v govsuite-grype-db:/grype-db \
     -e GRYPE_DB_CACHE_DIR=/grype-db -v "$SCAN_DIR/grype.tmpl:/grype.tmpl:ro" \
     "$GRYPE_IMAGE" "docker:$OURS" -o template -t /grype.tmpl > "$REPORTS/grype-$PART.tsv" 2> "$SCAN_DIR/grype.err"; then
  SCANNERS="grype $(docker run --rm "$GRYPE_IMAGE" version 2>/dev/null | awk '/^Version:/ {print $2}')"
  # One line per fixable CVE: "<severity> <id>", each CVE counted once.
  FIXABLE="$(awk -F'\t' '$3 == "fixed" { print $2, $1 }' "$REPORTS/grype-$PART.tsv" | sort -u)"
  count() { printf '%s\n' "$FIXABLE" | awk -v sev="$1" '$1 == sev' | wc -l | tr -d ' '; }
  C="$(count Critical)"; H="$(count High)"; M="$(count Medium)"; L="$(count Low)"
  OPEN_CRITICAL="" OPEN_HIGH="" EXCEPTED=0
  while read -r sev id; do
    [ -n "$id" ] || continue
    if is_excepted "$id"; then
      EXCEPTED=$((EXCEPTED + 1))
    elif [ "$sev" = Critical ]; then
      OPEN_CRITICAL="$OPEN_CRITICAL $id"
    elif [ "$sev" = High ]; then
      OPEN_HIGH="$OPEN_HIGH $id"
    fi
  done <<< "$FIXABLE"
  if [ -n "$OPEN_CRITICAL" ]; then
    STATUS="CRITICAL"
    n="$(echo "$OPEN_CRITICAL" | wc -w | tr -d ' ')"
    if [ "$CVE_GATE" = stop ]; then
      echo "❌ Error: $IMAGE_NAME:$IMAGE_TAG has $n fixable critical CVE(s) not in cve-exceptions.txt:$OPEN_CRITICAL. Refresh the base (README \"Versions and CVEs\") or add an exception with a reason."
      exit 1
    fi
    echo "⚠️  Warning: $IMAGE_NAME:$IMAGE_TAG has $n fixable critical CVE(s) not in cve-exceptions.txt:$OPEN_CRITICAL. Packaging continues (CVE_GATE=warn until release 1.0.0); fix within 7 days."
  elif [ -n "$OPEN_HIGH" ]; then
    STATUS="HIGH"
  elif [ "$EXCEPTED" -gt 0 ]; then
    STATUS="OK-WITH-EXCEPTIONS"
  else
    STATUS="OK"
  fi
  if [ -n "$OPEN_HIGH" ]; then
    echo "⚠️  Warning: $IMAGE_NAME:$IMAGE_TAG has $(echo "$OPEN_HIGH" | wc -w | tr -d ' ') fixable high CVE(s) not in cve-exceptions.txt:$OPEN_HIGH."
  fi
  [ "$EXCEPTED" -eq 0 ] && EXCEPTED=-
  echo "✓ Fixable CVEs: critical $C, high $H, medium $M, low $L (excepted: $EXCEPTED) → $STATUS"
else
  echo "⚠️  Warning: no CVE scanner could run (offline?). The package is marked NOT-SCANNED in reports/images-report.txt."
  sed 's/^/   /' "$SCAN_DIR/grype.err" | tail -3
  rm -f "$REPORTS/grype-$PART.tsv"
fi
if docker scout version &> /dev/null; then
  docker scout cves "local://$OURS" --format packages > "$REPORTS/scout-$PART.txt" 2>&1 || true
  docker scout sbom "local://$OURS" --format spdx --output "$REPORTS/sbom-$PART.spdx.json" > /dev/null 2>&1 || true
  SCANNERS="${SCANNERS:+$SCANNERS, }scout $(docker scout version 2>/dev/null | grep -oE 'v[0-9][0-9.]*' | head -1)"
  echo "✓ Scout report and SBOM saved"
fi

if COMMIT="$(git -C "$SCRIPT_DIR" rev-parse --short HEAD 2> /dev/null)"; then
  if [ -n "$(git -C "$SCRIPT_DIR" status --porcelain 2> /dev/null)" ]; then COMMIT="$COMMIT (dirty)"; else COMMIT="$COMMIT (clean)"; fi
else
  COMMIT="unknown (not a git checkout)"
fi
BRANCH="$(git -C "$SCRIPT_DIR" rev-parse --abbrev-ref HEAD 2> /dev/null || echo unknown)"
# The shipped image is built FROM NGINX_IMAGE (NODE_IMAGE only builds the static files).
DIGEST="${NGINX_IMAGE#*@sha256:}"
{
  echo "# govsuite images report v1"
  echo "repo: govsuite-dms-fe"
  echo "commit: $COMMIT"
  echo "packaged: $CREATED"
  echo "answers: arch=$ARCH_SHORT target=$TARGET machines=-"
  echo "scanners: ${SCANNERS:-none}"
  echo "cve-gate: $CVE_GATE"
  printf 'image\tbase\tcritical\thigh\tmedium\tlow\texcepted\tstatus\n'
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$IMAGE_NAME:$IMAGE_TAG" "${NGINX_IMAGE%@*}@sha256:${DIGEST:0:12}…" "$C" "$H" "$M" "$L" "$EXCEPTED" "$STATUS"
  echo "result: $STATUS"
} > "$REPORTS/images-report.txt"
echo ""

echo "📁 Preparing $DEST_DIR..."
if [ -d "$DEST_DIR" ]; then
  echo "   Existing folder found, clearing it out..."
  rm -rf "$DEST_DIR"
fi
mkdir -p "$DEST_DIR"
echo "✓ Folder ready"
echo ""

echo "💾 Saving image to $DEST_DIR/frontend-$ARCH.tar..."
docker save "$OURS" -o "$DEST_DIR/frontend-$ARCH.tar"
echo "✓ Image saved"
echo ""

echo "📋 Copying deployment files..."
cp "$SCRIPT_DIR/deploy.sh" "$DEST_DIR/"
cp "$SCRIPT_DIR/$COMPOSE_NAME" "$DEST_DIR/"

cp "$ENV_FILE" "$DEST_DIR/"
cp "$SCRIPT_DIR/$ENV_NAME.example" "$DEST_DIR/"
# The service's jobs (LAYOUT.md "Standard script verbs"); scripts/dev.mjs is for local development only.
mkdir -p "$DEST_DIR/scripts"
cp "$SCRIPT_DIR/scripts/check.sh" "$DEST_DIR/scripts/"
cp -R "$REPORTS" "$DEST_DIR/"
# Old names, kept until the installer reads reports/ (LAYOUT.md "Old names stay working").
cp "$REPORTS/images-report.txt" "$DEST_DIR/"
mkdir -p "$DEST_DIR/scan"
find "$REPORTS" -maxdepth 1 -type f ! -name images-report.txt -exec cp {} "$DEST_DIR/scan/" \;
{
  echo "# govsuite built-from v1"
  echo "service: frontend"
  echo "repo: govsuite-dms-fe"
  echo "branch: $BRANCH"
  echo "commit: $COMMIT"
  echo "packaged: $CREATED"
  echo "target: $TARGET"
  echo "arch: $ARCH"
  echo "image: $IMAGE_NAME:$IMAGE_TAG (saved as $IMAGE_NAME:$IMAGE_TAG-$ARCH in frontend-$ARCH.tar)"
  echo "base: NODE_IMAGE=$NODE_IMAGE"
  echo "base: NGINX_IMAGE=$NGINX_IMAGE"
} > "$DEST_DIR/BUILT-FROM.txt"
chmod +x "$DEST_DIR/deploy.sh" "$DEST_DIR/scripts/check.sh"
echo "✓ Files copied"
echo ""

TOTAL_SIZE=$(du -sh "$DEST_DIR" | cut -f1)
echo "✅ Package complete! ($TARGET, $ARCH_SHORT)"
echo "   Location: $DEST_DIR"
echo "   Size: $TOTAL_SIZE"
echo ""
echo "Next steps:"
echo "  1. Copy the entire '$DEST_DIR' folder to your pendrive"
echo "  2. On the target server (BM1), run: ./deploy.sh"
echo "  3. Check it any time with: ./scripts/check.sh"
