# Deploy and packaging test runbook (for Claude)

Run this when `deploy.sh`, `package-for-desktop.sh`, a `docker-compose.*.yml`, a `frontend.env.*.example`, `.dockerignore`, `docker/entrypoint.sh`, or the env loading in `vite.config.ts` changes. It checks every behaviour the scripts promise, without touching real servers or the developer's env files.

Report one line per case (`PASS` / `FAIL` + the output that proves it), then the cleanup result, in chat only (never in this file). If a case fails, show the full output and stop; do not "fix" the expected result to match.

## Ground rules

- **Never edit `frontend.env`, `frontend.env.local`, `frontend.env.development`, or `frontend.env.production`.** Every case uses scratch env files.
- **Never run against real servers.** Everything runs on this machine.
- **Production with TLS is out of scope.** `DEPLOY_ENV=production` is refused until the TLS edge (plan.md B4) is built; production cases use `DEPLOY_ENV=development`.
- **Run commands with `bash`, not zsh.** zsh does not split unquoted variables, which silently breaks the helpers below.
- Put scratch files under the session scratchpad (`$S` below), never in the repo.
- Part B builds a real image, deploys real containers on port 80, and needs Docker running. Part A needs neither.

## Expected names

local = local testing on your own laptop or PC; development = development testing in the airgapped testing environment; production = the airgapped production environment (stable).

| Setup       | How it runs                         | Compose project             | Image                         | Container                   | Env file                   | Port                                           |
| ----------- | ----------------------------------- | --------------------------- | ----------------------------- | --------------------------- | -------------------------- | ---------------------------------------------- |
| local       | `pnpm run dev` (Vite, no container) | —                           | —                             | —                           | `frontend.env.local`       | `5173` (Vite)                                  |
| development | `docker-compose.development.yml`    | `govsuite-edge-development` | `govsuite-dms-fe:development` | `govsuite-edge-development` | `frontend.env.development` | `127.0.0.1:80` in the repo; packaged as chosen |
| production  | `docker-compose.production.yml`     | `govsuite-edge-production`  | `govsuite-dms-fe:production`  | `govsuite-edge-production`  | `frontend.env.production`  | `0.0.0.0:80`                                   |

Package folders: `~/Desktop/govsuite-edge-deploy-<development|production>-<amd|arm>`, holding exactly `deploy.sh`, the target's compose file, `frontend.env.<target>`, and `frontend-<amd64|arm64>.tar`.

## Part A: script logic with a fake `docker` (no Docker needed)

### A0. Setup

```bash
S=<scratchpad>/deploy-test          # any empty scratch folder
REPO=$PWD                           # repo root
rm -rf "$S" && mkdir -p "$S/bin" "$S/home/Desktop"

# Fake docker: records every call; answers only what the scripts ask.
#   FAKE_SCOUT=found     -> scout is installed and finds fixable CVEs
#   FAKE_OLD_EDGE=1      -> an old govsuite-edge container (older packages' production name) exists
#   FAKE_OTHER=<name>    -> a container with this name exists (the other setup)
#   FAKE_HEALTH=<status> -> health status reported by "docker inspect" (default healthy)
cat > "$S/bin/docker" <<'EOF'
#!/bin/sh
echo "$*" >> "$FAKE_LOG"
for last; do :; done
case "$1" in
  save) touch "$4" ;;                                   # docker save IMG -o FILE
  scout)
    [ "$FAKE_SCOUT" = found ] || exit 1                 # default: "scout not installed"
    [ "$2" = version ] && exit 0
    exit 2 ;;                                           # cves --exit-code: CVEs found
  inspect) echo "${FAKE_HEALTH:-healthy}" ;;
  container)
    if [ "$last" = govsuite-edge ] && [ "$FAKE_OLD_EDGE" = 1 ]; then echo govsuite-fe-deploy; exit 0; fi
    if [ -n "$FAKE_OTHER" ] && [ "$last" = "$FAKE_OTHER" ]; then echo x; exit 0; fi
    exit 1 ;;
esac
exit 0
EOF
chmod +x "$S/bin/docker"
export FAKE_LOG="$S/calls"
```

Helpers:

```bash
# Fake repo with the scripts and compose files; env files are scratch files.
fake_repo() {
  rm -rf "$S/repo" && mkdir -p "$S/repo"
  cp "$REPO"/{package-for-desktop.sh,deploy.sh,docker-compose.development.yml,docker-compose.production.yml} "$S/repo/"
}
# package <answers> : runs package-for-desktop.sh with piped answers
package() { : > "$FAKE_LOG"; printf "$1" | HOME="$S/home" PATH="$S/bin:$PATH" "$S/repo/package-for-desktop.sh" 2>&1; }
# deploy_dir <target> <env-contents> : a fake package folder for deploy.sh (both tars)
deploy_dir() {
  rm -rf "$S/d" && mkdir -p "$S/d" && cp "$REPO/deploy.sh" "$REPO/docker-compose.$1.yml" "$S/d/"
  touch "$S/d/frontend-arm64.tar" "$S/d/frontend-amd64.tar"
  printf "$2" > "$S/d/frontend.env.$1"
}
deploy() { : > "$FAKE_LOG"; PATH="$S/bin:$PATH" bash "$S/d/deploy.sh" 2>&1; }
BASE='DEPLOY_ENV=development\nPROXY=ON\nBACKEND_INTERNAL_URL=http://10.8.0.1:3000\n'
```

Answers to `package-for-desktop.sh`: architecture (`1` amd, `2` arm), deployment (`1` production, `2` development), then for development only exposure (`1` localhost only, `2` all interfaces).

### A1. Packaging

Run `fake_repo` first, then write `$S/repo/frontend.env.<target>` for each case.

| #     | Env file                                                     | Answers              | Expect                                                                                                                                                                                                                                                                                                                                                                                               |
| ----- | ------------------------------------------------------------ | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1.1  | development: `$BASE`                                         | `2\n2\n1\n`          | `✅ Package complete! (development, arm, localhost only)`. Folder `$S/home/Desktop/govsuite-edge-deploy-development-arm` holds exactly `deploy.sh`, `docker-compose.development.yml`, `frontend-arm64.tar`, `frontend.env.development`. Shipped compose has `- '127.0.0.1:80:80'`. `$FAKE_LOG` has one `buildx build --platform linux/arm64 -t govsuite-dms-fe:development-arm64` and no amd64 build |
| A1.2  | development: `$BASE`                                         | `2\n2\n2\n`          | `(development, arm, all interfaces)`. Shipped compose has `- '80:80'` and the "All interfaces" comment; no `.bak` file. **The repo's `docker-compose.development.yml` still has `127.0.0.1:80:80`**                                                                                                                                                                                                  |
| A1.3  | production: `$BASE`                                          | `1\n1\n`             | `(production, amd)`, folder `govsuite-edge-deploy-production-amd` holds exactly `deploy.sh`, `docker-compose.production.yml`, `frontend-amd64.tar`, `frontend.env.production`. No exposure question asked. Build tag `govsuite-dms-fe:production-amd64`. Warning `this is a production package, but frontend.env.production has DEPLOY_ENV=development` … "Phase A"                                  |
| A1.4  | development: `$BASE`                                         | `x\n2\n7\n2\n9\n1\n` | Re-asks after `x` ("Please enter 1 (amd) or 2 (arm)."), after `7` ("Please enter 1 (production) or 2 (development).") and after `9` ("Please enter 1 (localhost only) or 2 (all interfaces)."), then completes                                                                                                                                                                                       |
| A1.5  | —                                                            | (stdin `/dev/null`)  | `❌ Error: no answer given`, nothing built, no folder created                                                                                                                                                                                                                                                                                                                                        |
| A1.6  | development: missing                                         | `2\n2\n1\n`          | `❌ Error: frontend.env.development not found`, with the `cp frontend.env.development.example frontend.env.development` hint. No build                                                                                                                                                                                                                                                               |
| A1.7  | development: empty file                                      | `2\n2\n1\n`          | `❌ Error: frontend.env.development is empty`. No build                                                                                                                                                                                                                                                                                                                                              |
| A1.8  | development: `DEPLOY_ENV=development\nPROXY=ON\n`            | `2\n2\n1\n`          | `❌ Error: PROXY=ON but BACKEND_INTERNAL_URL is not set in frontend.env.development`. No build                                                                                                                                                                                                                                                                                                       |
| A1.9  | production: `DEPLOY_ENV=production\n`                        | `2\n1\n`             | `❌ Error: frontend.env.production has DEPLOY_ENV=production, but the TLS edge (plan.md B4) is not built yet`. No build                                                                                                                                                                                                                                                                              |
| A1.10 | production: `DEPLOY_ENV=produciton\n`                        | `2\n1\n`             | Warning `DEPLOY_ENV='produciton'` … "Check the spelling", plus the production-package warning. Completes                                                                                                                                                                                                                                                                                             |
| A1.11 | production: `PROXY=OFF\n` (no `DEPLOY_ENV`)                  | `2\n1\n`             | Production-package warning with `DEPLOY_ENV=(unset)`. Completes                                                                                                                                                                                                                                                                                                                                      |
| A1.12 | development: `DEPLOY_ENV=" Development "\n`                  | `2\n2\n1\n`          | No `DEPLOY_ENV` warning. Completes                                                                                                                                                                                                                                                                                                                                                                   |
| A1.13 | production: a copy of `frontend.env.production.example`      | `2\n1\n`             | Placeholder warning ("still contains one or more placeholder values (\*.example.internal)"). Completes                                                                                                                                                                                                                                                                                               |
| A1.14 | development: `$BASE`                                         | `2\n2\n1\n`          | Scout is "not available" in the fake: `docker scout not available, skipping CVE scan`, packaging continues                                                                                                                                                                                                                                                                                           |
| A1.15 | development: `$BASE`, `FAKE_SCOUT=found`                     | `2\n2\n1\n`          | `⚠️  Warning: fixable critical or high severity CVEs found` … `(packaging continues)`. Completes                                                                                                                                                                                                                                                                                                     |
| A1.16 | development: `$BASE`, with a stale file in the target folder | `2\n2\n1\n`          | `Existing folder found, clearing it out...`; the stale file is gone                                                                                                                                                                                                                                                                                                                                  |

### A2. Deploy

Use `deploy_dir <target> <env>` then `deploy`. This machine is arm64 unless `uname -m` says otherwise; swap the tar names in A2.5 if not.

| #     | Setup                                                                                  | Expect                                                                                                                                                                                                                                                                                                  |
| ----- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A2.1  | `deploy_dir development "$BASE"`                                                       | `🎯 Deploy target: development`. `$FAKE_LOG` has `tag govsuite-dms-fe:development-arm64 govsuite-dms-fe:development` and `compose --env-file …/frontend.env.development -f …/docker-compose.development.yml up -d --no-build --force-recreate`. Final line `available on 127.0.0.1:80 (localhost only)` |
| A2.2  | As A2.1, then replace the shipped port line with `- '80:80'`                           | `edge on <server-ip>:80 (all interfaces)`                                                                                                                                                                                                                                                               |
| A2.3  | `deploy_dir production "$BASE"`                                                        | `🎯 Deploy target: production`, tag `govsuite-dms-fe:production`, compose with `frontend.env.production` / `docker-compose.production.yml`, `available on <server-ip>:80 (all interfaces)`                                                                                                              |
| A2.4  | Folder with both compose files                                                         | `❌ Error: both docker-compose.production.yml and docker-compose.development.yml are here`; nothing loaded                                                                                                                                                                                              |
| A2.5  | Remove `frontend-arm64.tar`, keep `frontend-amd64.tar`                                 | `This package was built for amd64, but this server is arm64.` and `choose arm`. Nothing loaded                                                                                                                                                                                                          |
| A2.6  | No compose file at all                                                                 | `❌ Error: no docker-compose.production.yml or docker-compose.development.yml found`                                                                                                                                                                                                                    |
| A2.7  | development, env file renamed to `frontend.env` (older package)                        | `❌ Error: frontend.env.development not found` and `frontend.env (from an older package) is no longer read` with the `mv frontend.env frontend.env.development` hint                                                                                                                                    |
| A2.8  | development env file with Windows line endings (`printf 'DEPLOY_ENV=development\r\n'`) | `❌ Error: frontend.env.development has Windows (CRLF) line endings`                                                                                                                                                                                                                                    |
| A2.9  | development, `DEPLOY_ENV=produciton\n`                                                 | `❌ Error: DEPLOY_ENV='produciton' in frontend.env.development is not recognised.` and `Check the spelling`. Nothing loaded                                                                                                                                                                             |
| A2.10 | production, `DEPLOY_ENV=Production\n`                                                  | `❌ Error: DEPLOY_ENV=production in frontend.env.production is not implemented for the edge yet`. Nothing loaded                                                                                                                                                                                        |
| A2.11 | development, `PROXY=ON\n` (no `DEPLOY_ENV`)                                            | `⚠️  DEPLOY_ENV not set` warning, then `❌ Error: PROXY=ON but BACKEND_INTERNAL_URL is not set in frontend.env.development` (order may vary; it must stop)                                                                                                                                              |
| A2.12 | development, `PROXY=OFF\n`                                                             | `⚠️  DEPLOY_ENV not set: DEPLOYMENT ENVIRONMENT = DEVELOPMENT (no TLS)`, then deploys                                                                                                                                                                                                                   |
| A2.13 | production with `FAKE_OLD_EDGE=1`                                                      | `🧹 Removing govsuite-edge left by an older package (now govsuite-edge-production)...` and `rm -f govsuite-edge` in `$FAKE_LOG`                                                                                                                                                                         |
| A2.14 | production with `FAKE_OTHER=govsuite-edge-development`                                 | `❌ Error: govsuite-edge-development is still on this server and would hold port 80`. Nothing loaded                                                                                                                                                                                                    |
| A2.15 | development with `FAKE_OTHER=govsuite-edge-production`                                 | `❌ Error: govsuite-edge-production is still on this server and would hold port 80`. Nothing loaded                                                                                                                                                                                                     |
| A2.17 | development with `FAKE_OLD_EDGE=1`                                                     | `❌ Error: govsuite-edge is still on this server and would hold port 80`; no `rm -f govsuite-edge` in `$FAKE_LOG`                                                                                                                                                                                       |
| A2.16 | development, `FAKE_HEALTH=unhealthy`                                                   | `❌ Edge health check failed: unhealthy`, exit code 1                                                                                                                                                                                                                                                   |

### A3. Container `DEPLOY_ENV` gate (`docker/entrypoint.sh`)

The gate runs before anything touches the container filesystem, so the refusals can run locally: `DEPLOY_ENV=<value> sh docker/entrypoint.sh true`.

| #    | `DEPLOY_ENV` | Expect                                                                                                               |
| ---- | ------------ | -------------------------------------------------------------------------------------------------------------------- |
| A3.1 | `prod`       | `DEPLOY_ENV='prod' is not recognised. Check the spelling: it must be exactly 'development' or 'production'.`, exit 1 |
| A3.2 | `Production` | `DEPLOY_ENV=production is not implemented for the edge yet`, exit 1                                                  |

(The accepted values are checked in Part B, inside the real image.)

### A4. Local env loading (`vite.config.ts`)

Run each in an empty scratch folder `$S/e` with `node -e "import('$REPO/vite.config.ts').then(() => console.log('loaded'))"` (Node 22.18+ strips the types itself).

| #    | Folder contains                         | Expect                                                                                                                                     |
| ---- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| A4.1 | only `frontend.env` (any content)       | `For local development, please use frontend.env.local: frontend.env is no longer read. Rename it with: mv frontend.env frontend.env.local` |
| A4.2 | nothing                                 | `loaded` (the Docker build has no env file either)                                                                                         |
| A4.3 | `frontend.env.local` and `frontend.env` | `loaded` (the new file wins; the old one is ignored)                                                                                       |

### A5. Repo checks

| #    | Command                                                                                                                                                                          | Expect                                                                                                |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| A5.1 | `git check-ignore frontend.env frontend.env.local frontend.env.development frontend.env.production`                                                                              | Prints all four (all ignored)                                                                         |
| A5.2 | `git check-ignore frontend.env.local.example frontend.env.development.example frontend.env.production.example`                                                                   | Prints nothing (templates are tracked)                                                                |
| A5.3 | For each of development / production, from a scratch copy of the compose file and its template: `docker compose --env-file frontend.env.<t> -f docker-compose.<t>.yml config -q` | Passes; `config` shows the project, container, image, and port from [Expected names](#expected-names) |
| A5.4 | `bash -n deploy.sh package-for-desktop.sh`; both are executable                                                                                                                  | No output                                                                                             |
| A5.5 | `pnpm run lint`                                                                                                                                                                  | Passes (this repo has no unit test suite)                                                             |

## Part B: real end-to-end on this machine (Docker required)

Uses a real image and real containers on port 80, which must be free (`docker ps` shows nothing on `:80`; if `govsuite-edge-development` is running for a UI test, stop and ask first). It uses a scratch env file with `PROXY=OFF` so no backend is needed.

```bash
ARCH=$(uname -m | sed 's/x86_64/amd64/; s/aarch64/arm64/')
docker buildx build --platform linux/$ARCH -t govsuite-dms-fe:development-$ARCH --load "$REPO"
docker tag govsuite-dms-fe:development-$ARCH govsuite-dms-fe:production-$ARCH
# real_dir <target> : a package folder like package-for-desktop.sh builds, with a scratch env file
real_dir() {
  rm -rf "$S/r" && mkdir -p "$S/r" && cp "$REPO/deploy.sh" "$REPO/docker-compose.$1.yml" "$S/r/"
  docker save govsuite-dms-fe:$1-$ARCH -o "$S/r/frontend-$ARCH.tar"
  printf 'DEPLOY_ENV=development\nPROXY=OFF\nVITE_APP_NAME=Deploy Test\nVITE_EMAIL_SUPPORT=test@example.internal\nVITE_API_BASE_URL=http://127.0.0.1:3000/api/v1\n' > "$S/r/frontend.env.$1"
}
```

| #   | Steps                                                                                                                                                                                                                                               | Expect                                                                                                                                                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B1  | `real_dir development && bash "$S/r/deploy.sh"`                                                                                                                                                                                                     | `✓ Edge is healthy`. Container `govsuite-edge-development`, image `govsuite-dms-fe:development`, ports `127.0.0.1:80->80`, project `govsuite-edge-development`. `curl -s http://127.0.0.1/env.js` contains `"VITE_APP_NAME": 'Deploy Test'`; `curl http://127.0.0.1/` → 200                      |
| B2  | Deploy B1's folder again while `govsuite-edge-development` runs, after `real_dir production` in a second folder: run production's `deploy.sh`                                                                                                       | `❌ Error: govsuite-edge-development is still on this server and would hold port 80`. Then `docker compose --env-file frontend.env.development -f docker-compose.development.yml down` in B1's folder                                                                                            |
| B3  | Stand-in for an old package: `docker tag govsuite-dms-fe:production-$ARCH govsuite-dms-fe:production && docker run -d --name govsuite-edge --entrypoint sleep govsuite-dms-fe:production 3600`, then `real_dir production && bash "$S/r/deploy.sh"` | `🧹 Removing govsuite-edge left by an older package (now govsuite-edge-production)...`, the stand-in is gone, then healthy. Container `govsuite-edge-production`, image `govsuite-dms-fe:production`, ports `0.0.0.0:80->80`, project `govsuite-edge-production`. `curl http://127.0.0.1/` → 200 |
| B4  | `docker run --rm -e DEPLOY_ENV=prod govsuite-dms-fe:production; echo $?` (no pipe, so `$?` is the container's); then with `-e DEPLOY_ENV=production`                                                                                                | Refused with the spelling message / the "not implemented" message, exit code 1                                                                                                                                                                                                                   |
| B5  | `docker run --rm --entrypoint sh govsuite-dms-fe:production-$ARCH -c 'find / -name "frontend.env*" -not -path "/proc/*"'`                                                                                                                           | Prints nothing                                                                                                                                                                                                                                                                                   |

## Cleanup (always, even after a failure)

Removes only this repo's containers, images, networks, and Desktop folders (this repo creates no volumes):

```bash
docker rm -f govsuite-edge govsuite-edge-production govsuite-edge-development 2>/dev/null
docker network rm govsuite-edge-development_default govsuite-edge-production_default 2>/dev/null
docker image rm $(docker images --format '{{.Repository}}:{{.Tag}}' govsuite-dms-fe) 2>/dev/null
rm -rf ~/Desktop/govsuite-edge-deploy-development-amd ~/Desktop/govsuite-edge-deploy-development-arm \
       ~/Desktop/govsuite-edge-deploy-production-amd ~/Desktop/govsuite-edge-deploy-production-arm
rm -rf "$S"
```

Then confirm none of these are left: containers `govsuite-edge`, `govsuite-edge-production`, `govsuite-edge-development`; images `govsuite-dms-fe:*`; networks `govsuite-edge-*`; the Desktop folders above. Do not remove anything else (other repos' containers, images, or volumes). If `govsuite-dms-fe` images existed before the run (for example a UI-test build), note them first and leave them.
