# govsuite-dms-fe

Malaysian government frontend application — React 19 + TypeScript + Vite, built on `@govtechmy/myds-react`.

## Local development

Local means testing on your own laptop or PC with the Vite dev server (no container):

```bash
cp frontend.env.local.example frontend.env.local   # fill in your local values (gitignored)
pnpm install
pnpm run dev
```

The dev server reads `frontend.env.local` only. If an old `frontend.env` is still there and `frontend.env.local` is not, it stops with `For local development, please use frontend.env.local: frontend.env is no longer read. Rename it with: mv frontend.env frontend.env.local`.

When `PROXY=ON` in `frontend.env.local`, requests to `/api/*` made by the app are proxied by the Vite dev server to `DEV_API_PROXY_TARGET` (see [`vite.config.ts`](./vite.config.ts)), so local dev mirrors the same-origin `/api` behaviour used in production. When `PROXY` is off/unset, the dev server does not intercept `/api` at all and `VITE_API_BASE_URL` must be the backend's full URL instead.

See `AGENTS.md` for project structure, conventions, and coding guidelines.

## Architecture: frontend, backend, and S3 are separate hosts

This app is deployed as three independent services, each typically on its own VM:

- **Frontend** — this repo. An nginx container that serves the built static app (HTML/CSS/JS) and reverse-proxies API calls.
- **Backend** — a separate API service, reachable only over the **private network** from the frontend.
- **S3 (or S3-compatible storage)** — holds uploaded documents. The browser talks to it **directly** using short-lived presigned URLs issued by the backend; this traffic never passes through the frontend.

```
Browser ──(static assets)──► Frontend nginx
Browser ──(/api/*)─────────► Frontend nginx ──(private network)──► Backend
Browser ──(file bytes)─────────────────────────────────────────► S3 (presigned URL)
```

The key point: the browser never talks to the backend directly. All `/api/*` calls are same-origin (`VITE_API_BASE_URL`, e.g. `/api/v1`) and are reverse-proxied by the frontend's nginx to `BACKEND_INTERNAL_URL`, the backend's private address. This means the backend's host/port is **never** exposed in any browser request or response, so it can be firewalled off from the public internet entirely — only the frontend VM needs network access to it.

File uploads/downloads intentionally bypass this proxy: the backend issues a presigned S3 URL, and the browser uploads/downloads the file bytes straight to/from S3. Proxying that traffic through the frontend would remove the bandwidth-offloading benefit presigned URLs are meant to provide.

**Opting out:** the `PROXY` env var is an escape hatch back to the original direct-connection setup — see [Environment variables](#environment-variables). Setting `PROXY=OFF` (or leaving it unset) disables the `/api` reverse proxy entirely, and the browser calls `VITE_API_BASE_URL` (now the backend's full public URL) directly, bypassing the frontend for all API traffic. `PROXY=ON` is the recommended mode, since it's what actually keeps the backend off the public internet.

## Environment variables

Each setup has its own git-ignored env file, created from a tracked template that lists only the settings that setup uses:

| Setup       | Env file (git-ignored)     | Template                                                                 |
| ----------- | -------------------------- | ------------------------------------------------------------------------ |
| local       | `frontend.env.local`       | [`frontend.env.local.example`](./frontend.env.local.example)             |
| development | `frontend.env.development` | [`frontend.env.development.example`](./frontend.env.development.example) |
| production  | `frontend.env.production`  | [`frontend.env.production.example`](./frontend.env.production.example)   |

Never commit the env files themselves. The required `VITE_*` keys are read from `frontend.env.local.example` (`scripts/dev.mjs`); add every new `VITE_*` key to all three templates.

| Variable                   | Prefix rule                                                  | Where it's used                                                                                                                                                   | Required                                   | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PROXY`                    | Not `VITE_*` (deployment-only, never shipped to the browser) | Toggles the `/api` reverse proxy (`docker/entrypoint.sh`, `vite.config.ts`)                                                                                       | Recommended: `ON`                          | `ON` (case-insensitive) enables the reverse proxy. Anything else/unset disables it and reverts to direct browser→backend calls. See [Architecture](#architecture-frontend-backend-and-s3-are-separate-hosts).                                                                                                                                                                                                                                                |
| `VITE_APP_NAME`            | `VITE_*` (public, browser-visible)                           | App display name (`index.html` title, UI)                                                                                                                         | Yes                                        | —                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `VITE_API_BASE_URL`        | `VITE_*` (public, browser-visible)                           | Base path for every API call (`src/services/*.svc.ts`)                                                                                                            | Yes                                        | When `PROXY=ON`: a **same-origin relative path** including the backend's own prefix, e.g. `/api/v1`, no trailing slash. When `PROXY` is off: the backend's **full public URL**, e.g. `http://10.20.51.42:3000/api/v1`.                                                                                                                                                                                                                                       |
| `VITE_EMAIL_SUPPORT`       | `VITE_*` (public, browser-visible)                           | Support contact shown in the UI                                                                                                                                   | Yes                                        | —                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `DEV_API_PROXY_TARGET`     | Not `VITE_*` (dev-only, never shipped to the browser)        | Vite dev server's `/api` proxy target (`vite.config.ts`)                                                                                                          | Dev only, when `PROXY=ON`                  | Backend **host:port only** (e.g. `http://localhost:3000`) — no `/api/v1` suffix; the full path is forwarded verbatim.                                                                                                                                                                                                                                                                                                                                        |
| `BACKEND_INTERNAL_URL`     | Not `VITE_*` (deployment-only, never shipped to the browser) | Frontend nginx's `/api` reverse-proxy target (`docker/nginx.proxy.conf.template`, `docker/entrypoint.sh`)                                                         | Yes, in Docker/production, when `PROXY=ON` | Backend **host:port only** on the private network (e.g. `http://10.20.51.42:3000`) — no trailing slash, no `/api/v1` suffix. The container refuses to start without it when `PROXY=ON`.                                                                                                                                                                                                                                                                      |
| `STORAGE_INTERNAL_URL`     | Not `VITE_*` (deployment-only, never shipped to the browser) | Frontend nginx's `/<bucket>/` reverse-proxy target (`docker/nginx.proxy.conf.template`); also the `Host` header for the Vite dev storage proxy (`vite.config.ts`) | Yes, in Docker, when `PROXY=ON`            | Garage's private **host:port only** (e.g. `http://10.20.51.43:3900`), no trailing slash. Must equal the backend's `S3_ENDPOINT` (backend running with `S3_PROXY=true`), because presigned URLs are signed for that exact host. The container refuses to start without it when `PROXY=ON`.                                                                                                                                                                    |
| `DEV_STORAGE_PROXY_TARGET` | Not `VITE_*` (dev-only, never shipped to the browser)        | Vite dev server's `/<bucket>/` proxy target (`vite.config.ts`)                                                                                                    | Dev only, when `PROXY=ON`                  | Garage as reachable from this machine (e.g. `http://localhost:3900`). Can differ from `STORAGE_INTERNAL_URL`, which still supplies the `Host` header.                                                                                                                                                                                                                                                                                                        |
| `S3_BUCKET_NAME`           | Not `VITE_*` (deployment-only, never shipped to the browser) | Path of the `/<bucket>/` proxy (`docker/nginx.proxy.conf.template`, `vite.config.ts`)                                                                             | No (default `dms-documents`)               | Must match the backend's bucket name.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `STORAGE_MAX_BODY_SIZE`    | Not `VITE_*` (deployment-only, never shipped to the browser) | Max upload body through the `/<bucket>/` proxy (`docker/nginx.proxy.conf.template`)                                                                               | No (default `105M`)                        | nginx size syntax (e.g. `105M`).                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `DEPLOY_ENV`               | Not `VITE_*` (deployment-only, never shipped to the browser) | Startup security gate (`deploy.sh`, `docker/entrypoint.sh`); not used by `pnpm run dev`                                                                           | Recommended: `development`                 | Exactly `development` or `production` (case and surrounding spaces ignored). `development`: plain HTTP on `:80` (plan.md Phase A). `production` (TLS edge, plan.md B4) is refused until the next production setup. Unset = development, with a `DEPLOYMENT ENVIRONMENT = DEVELOPMENT` warning. Any other value (a typo like `prod`) is refused: `DEPLOY_ENV='prod' is not recognised. Check the spelling: it must be exactly 'development' or 'production'.` |

**Container and port:** the edge is the platform's LAN entry point, so both its containers publish on all interfaces, port 80 (reachable at `http://<server-ip>`), whether the setup runs on one machine or several: **`govsuite-edge-production`** on `0.0.0.0:80` and **`govsuite-edge-development`** on `80:80`. No other container may publish on all interfaces in the airgapped environments. The `/<bucket>/` proxy carries presigned **uploads** only and does no auth of its own; downloads go through the backend's `GET /api/v1/record/download/:recordId`.

**Rule of thumb:** any variable prefixed `VITE_` is written into `env.js` at container startup and shipped to every browser (see `docker/entrypoint.sh`) — never put a private/internal address behind a `VITE_` prefix. `PROXY`, `DEPLOY_ENV`, `DEV_API_PROXY_TARGET`, `DEV_STORAGE_PROXY_TARGET`, `BACKEND_INTERNAL_URL`, `STORAGE_INTERNAL_URL`, `S3_BUCKET_NAME`, and `STORAGE_MAX_BODY_SIZE` are deliberately unprefixed so they stay server-side only.

## Setups and deployment

There are three setups. The same names are used in every GovSuite DMS repo:

- **local**: local testing on your own laptop or PC (`pnpm run dev`, see [Local development](#local-development)).
- **development**: development testing in the airgapped testing environment.
- **production**: the airgapped production environment, kept stable.

The edge runs on BM1 (WireGuard `10.8.0.1`, alongside the backend, RabbitMQ and Grafana). The backend is on BM1 and Garage on BM4 (`10.8.0.4`).

| Setup       | How it runs                      | Env file                   | Compose project             | Image                       | Container                   | Port                     |
| ----------- | -------------------------------- | -------------------------- | --------------------------- | --------------------------- | --------------------------- | ------------------------ |
| local       | `pnpm run dev` (Vite)            | `frontend.env.local`       | —                           | —                           | —                           | Vite dev server          |
| development | `docker-compose.development.yml` | `frontend.env.development` | `govsuite-edge-development` | `govsuite-edge:development` | `govsuite-edge-development` | all interfaces (`80:80`) |
| production  | `docker-compose.production.yml`  | `frontend.env.production`  | `govsuite-edge-production`  | `govsuite-edge:production`  | `govsuite-edge-production`  | `0.0.0.0:80`             |

The production container was called `govsuite-edge` in older packages (see [Upgrading from an older package](#upgrading-from-an-older-package)). Both containers publish port 80, so one server runs one setup at a time.

The airgapped servers have no internet access. The image is built and packaged on a machine with internet/Docker access, carried over on a pendrive, and loaded and started entirely offline.

The container serves the built app via nginx. At startup, `docker/entrypoint.sh`:

1. Checks `DEPLOY_ENV` (see [DEPLOY_ENV vs package target](#deploy_env-vs-package-target)): a typo or `production` stops the container before nginx starts.
2. Writes all `VITE_*` environment variables into `env.js`, loaded by the browser as `window.__APP_ENV__`, so the same image can be deployed with different `frontend.env.<target>` values without rebuilding.
3. Picks a template based on `PROXY`: `docker/nginx.proxy.conf.template` (reverse-proxies `/api` to `BACKEND_INTERNAL_URL` and `/<S3_BUCKET_NAME>/` to `STORAGE_INTERNAL_URL`, substituting only its own variables — nginx's runtime variables like `$host` are left untouched) when `PROXY=ON`, otherwise `docker/nginx.direct.conf.template` (static-only, no `/api` or storage handling).
4. Runs `nginx -t` to validate the generated config before nginx starts.
5. Fails fast with a clear error if `PROXY=ON` but `BACKEND_INTERNAL_URL` or `STORAGE_INTERNAL_URL` is missing, rather than starting nginx with a broken proxy.

### Files

| File                                | Purpose                                                                                                                                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `package-for-desktop.sh`            | Run on a machine **with** internet/Docker access. Asks the architecture and the deployment, builds and scans the image and assembles a ready-to-copy deploy folder on the Desktop                                  |
| `deploy.sh`                         | Run on the **airgapped server**. Loads the image and starts it with whichever compose file was packaged; nothing to choose                                                                                         |
| `scripts/check.sh`                  | Shipped in the package as `scripts/check.sh`: the edge's health on the server (see [Checking](#checking)). `scripts/dev.mjs` is only for `pnpm run dev` and is not shipped                                         |
| `docker-compose.development.yml`    | Development: project `govsuite-edge-development`, container `govsuite-edge-development` on all interfaces (`80:80`), reads `frontend.env.development`                                                              |
| `docker-compose.production.yml`     | Production: project `govsuite-edge-production`, container `govsuite-edge-production` on `0.0.0.0:80`, reads `frontend.env.production`                                                                              |
| `Dockerfile`                        | Multi-stage build: `NODE_IMAGE` build stage → `NGINX_IMAGE` production stage, both pinned by tag and digest (see [Versions and CVEs](#versions-and-cves))                                                          |
| `cve-exceptions.txt`                | Accepted fixable CVEs, read by `package-for-desktop.sh` (see [Versions and CVEs](#versions-and-cves))                                                                                                              |
| `docker/entrypoint.sh`              | Runtime startup script — renders `env.js` and the nginx config (see above), validates it, then starts nginx                                                                                                        |
| `docker/nginx.proxy.conf.template`  | nginx config used when `PROXY=ON`: serves the static app, reverse-proxies `/api/*` to `BACKEND_INTERNAL_URL` and `/<bucket>/*` (presigned uploads) to `STORAGE_INTERNAL_URL`, SPA fallback, security headers, gzip |
| `docker/nginx.direct.conf.template` | nginx config used when `PROXY` is off/unset: static app + SPA fallback only, no `/api` or storage handling                                                                                                         |
| `CLAUDE-DEPLOY-TEST.md`             | Runbook to test packaging and deploy (fake `docker` cases plus a real local run), see [Testing](#testing)                                                                                                          |
| `CLAUDE-UI-TEST.md`                 | Runbook for the browser test (upload → approve → view) against a real backend, see [Testing](#testing)                                                                                                             |

### Packaging

On a machine with internet/Docker access, create the env file for the target from its template, fill it in, then run the packaging script:

```bash
cp frontend.env.development.example frontend.env.development   # or frontend.env.production
./package-for-desktop.sh
```

**Requirements:** Docker on the packaging machine, with internet (the build pulls the pinned base images; the CVE scanner, Grype, runs as a Docker image: nothing to install), and the Docker Compose v2 plugin (`docker compose ...`) on the server.

Before the first question it reads the base images from the `NODE_IMAGE` and `NGINX_IMAGE` lines of the `Dockerfile` and stops if one isn't pinned by tag and digest. The script takes no arguments (any argument is refused) and asks, in this order (re-asking on an invalid answer, and stopping with `no answer given` if input ends):

1. **Architecture:** `1` amd (`linux/amd64`) or `2` arm (`linux/arm64`). Only that image is built.
2. **Deployment:** `1` production (airgapped production environment) or `2` development (airgapped testing environment).

Nothing more is asked for either target. Both publish the edge on all interfaces, port 80 (reachable at `http://<server-ip>`), whether the setup runs on one machine or several: production on `0.0.0.0:80`, development on `80:80`. The edge is the LAN entry point, so unlike the other repos there is no machines or WireGuard question; the shipped compose file is the repo's file, unchanged.

Then it:

- Uses `frontend.env.<target>`; stops if it is missing (with the `cp frontend.env.<target>.example frontend.env.<target>` hint) or empty.
- Stops if `PROXY=ON` but `BACKEND_INTERNAL_URL` is not set.
- Stops if `DEPLOY_ENV=production` (refused until the next production setup). Warns, without stopping, if `DEPLOY_ENV` is a typo (deploy will refuse it), if a production package has `DEPLOY_ENV=development` or unset (plain HTTP, Phase A), or if the env file still has `*.example.internal` placeholders.
- Builds `govsuite-edge:<target>-<arch>` with `docker build --platform linux/<arch>` and scans it with Grype (see [Versions and CVEs](#versions-and-cves)): a fixable critical CVE warns until release 1.0.0 (then it stops packaging), a fixable high warns, and the result goes into `reports/images-report.txt`. Docker Scout is optional: when installed, its report and an SBOM are saved in `reports/`.
- Clears and fills `~/Desktop/govsuite-edge-deploy-<target>-<amd|arm>` (only after the build and scan, so a failed build leaves the previous package) with the package layout every GovSuite service follows (`LAYOUT.md` in `govsuitedms-deployment-physical-tools`):

```
govsuite-edge-deploy-<target>-<amd|arm>/
├── deploy.sh
├── docker-compose.<target>.yml
├── frontend-<amd64|arm64>.tar          the image
├── frontend.env.<target>               the env file deploy.sh reads
├── frontend.env.<target>.example       its template
├── scripts/check.sh                    the edge's health (see Checking)
├── reports/                            images-report.txt (what's inside and its CVE scan result),
│                                       grype-edge.tsv (Grype's findings); scout-edge.txt and
│                                       sbom-edge.spdx.json when Scout is installed
├── BUILT-FROM.txt                      repo, branch, commit, target, arch, image and base images
├── images-report.txt                   old name: a copy of reports/images-report.txt
└── scan/                               old name: a copy of the scanner files in reports/
```

`images-report.txt` and `scan/` at the top are the old names, kept until the installer reads `reports/`; they go in the layout cleanup step. The edge needs no keys, so the package has no `secrets/`.

### Deploying

Copy the whole folder to the server (BM1) and run, inside it:

```bash
./deploy.sh
```

There is nothing to choose: it

- Takes the target from the compose file in the folder (stops if both are present) and reads `frontend.env.<target>` (stops if it is missing or has Windows CRLF line endings).
- Detects the server's architecture. If the folder holds the other architecture's tar it says so, e.g. `This package was built for amd64, but this server is arm64.` and `Re-run package-for-desktop.sh and choose arm.`
- Checks `PROXY` / `BACKEND_INTERNAL_URL` and `DEPLOY_ENV` (see [DEPLOY_ENV vs package target](#deploy_env-vs-package-target)).
- Stops if the other setup's container is still on the server (both use port 80); for development this includes an old `govsuite-edge`.
- Loads the tar and tags it `govsuite-edge:<target>`.
- Production only: removes `govsuite-edge`, production's container name in older packages, which would otherwise keep serving the old version and hold port 80. It also removes a container with the new name left by a different compose project.
- Starts it with `docker compose --env-file frontend.env.<target> -f docker-compose.<target>.yml up -d --no-build --force-recreate`, waits up to 30 seconds for the health check, and prints the logs if it fails.
- Reports the address: `<server-ip>:80 (all interfaces)` for both targets.

On its own it needs nothing else. The installer may set, both optional (`LAYOUT.md`):

| Variable             | Default                                   | Meaning                                                                                                    |
| -------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `GOVSUITE_ENV_FILE`  | `frontend.env.<target>` next to deploy.sh | the env file to use (the compose file's `env_file` reads the same one); relative = from the current folder |
| `GOVSUITE_IMAGE_DIR` | the package folder                        | where `frontend-<arch>.tar` is                                                                             |

### Checking

On the server, from the package folder:

```bash
./scripts/check.sh
```

It exits 0 when the edge is fine and 1 otherwise, with one line per check:

1. `govsuite-edge-<target>` (the target comes from the compose file in the folder) is running and healthy.
2. `http://127.0.0.1/` answers 200: the web app is served on port 80.
3. With `PROXY=ON` in the running container: `http://127.0.0.1/api/v1/auth/me` answers 401, which shows the backend is reachable through the edge. With `PROXY` off the browser calls the backend itself, so this check is skipped.

Once the installer moves to the new layout it runs this as `install.sh check frontend` (`LAYOUT.md`).

Ensure the backend's firewall only accepts its API port from the edge — that is what keeps the backend off the public network.

### Development (airgapped testing environment)

`frontend.env.development.example` points at the testing environment's WireGuard addresses: `BACKEND_INTERNAL_URL=http://10.8.0.1:3000` and `STORAGE_INTERNAL_URL=http://10.8.0.4:3900`. Inside the edge container `127.0.0.1` is the container itself, so the development API must listen on an address the container can reach (`10.8.0.1:3000`), not on `127.0.0.1` only. Development has no TLS and mounts no certificates.

To try the development container on your own machine (nginx, `env.js` injection, the `/api` proxy), build it from the working tree with a `frontend.env.development` that points at services on your machine via `host.docker.internal` (e.g. `http://host.docker.internal:3000`):

```bash
docker compose -f docker-compose.development.yml up -d --build
docker compose -f docker-compose.development.yml down
```

For day-to-day work, `pnpm run dev` (Vite, hot reload) is still the faster loop.

### Production (airgapped production environment)

`frontend.env.production.example` has `https://` upstreams with `*.example.internal` placeholder hosts; replace them before packaging. The TLS edge (plan.md B4) is not built yet, so the template sets `DEPLOY_ENV=development` and the edge serves plain HTTP on `0.0.0.0:80` until the next production setup.

### DEPLOY_ENV vs package target

They are independent:

- The **package target** (development or production, chosen in `package-for-desktop.sh`) picks the compose file, env file, image tag, container, and package folder.
- **`DEPLOY_ENV`** (inside the env file) is the startup security gate, checked by `deploy.sh` and again by the container (`docker/entrypoint.sh`). It must be exactly `development` or `production` (case and surrounding spaces ignored). Unset runs development with a warning; any other value is refused with `DEPLOY_ENV='<value>' in frontend.env.<target> is not recognised. Check the spelling: it must be exactly 'development' or 'production'.` `production` is refused until the TLS edge is built.

So a production package currently runs with `DEPLOY_ENV=development`.

### Updating a deployment

Re-run `./package-for-desktop.sh` with the same answers, copy the refreshed folder to the server, and re-run `./deploy.sh`. It loads the new image and recreates the container.

To switch a server between development and production, remove the running one first (`docker rm -f govsuite-edge-development` or `docker rm -f govsuite-edge-production`); `deploy.sh` refuses to start while the other is present.

### Upgrading from an older package

Older packages used different names. After the first deploy with a new package, delete what is left:

| Old                                                                                     | Now                                                                                             | What to do                                                                                                                                     |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend.env`, `frontend.env.example`                                                  | `frontend.env.<setup>`, `frontend.env.<setup>.example`                                          | Locally: `mv frontend.env frontend.env.local`. On servers: use the new folder                                                                  |
| `~/Desktop/govsuite-fe-deploy` (both architectures)                                     | `~/Desktop/govsuite-edge-deploy-<target>-<amd\|arm>` (one architecture)                         | Delete the old folder on the packaging machine and on the server                                                                               |
| `docker-compose.yml` (in an old server folder)                                          | `docker-compose.<target>.yml`                                                                   | Delete it                                                                                                                                      |
| Images `govsuite-dms-fe:latest`, `govsuite-dms-fe:latest-<arch>`, `govsuite-dms-fe:dev` | `govsuite-edge:production`, `govsuite-edge:development` (and `-<arch>` tags)                    | `docker image rm $(docker images -q govsuite-dms-fe)`                                                                                          |
| Development edge on `127.0.0.1:80` only (localhost)                                     | Development edge on all interfaces (`80:80`), reachable at `http://<server-ip>` like production | Nothing to remove; re-package and deploy. Allow port 80 from the LAN in the server's firewall if development users connect from other machines |
| Container `govsuite-edge` (production)                                                  | `govsuite-edge-production`                                                                      | Removed automatically by the first production `deploy.sh`; a development deploy refuses to start while it is there                             |

Some other repos still use the old names: see [Other repos still on the old names](#other-repos-still-on-the-old-names).

## Versions and CVEs

### Base images

Both bases are pinned in one place, the `ARG` lines at the top of the `Dockerfile` (exact tag **and** multi-arch index digest); `package-for-desktop.sh` reads them from there and stops if one isn't pinned. Only `NGINX_IMAGE` is in the shipped image, so it is the `base` in `images-report.txt`; `NODE_IMAGE` only builds the static files (a build stage, not shipped). The CVE counts come from scanning the shipped image.

| `ARG` in `Dockerfile` | Tag                             | Digest                 | Pinned     |
| --------------------- | ------------------------------- | ---------------------- | ---------- |
| `NODE_IMAGE`          | `node:24.24.0-alpine3.25`       | `sha256:deb5d6677935…` | 2026-12-24 |
| `NGINX_IMAGE`         | `nginx:1.31.11-alpine3.24-slim` | `sha256:16e1ee2677b0…` | 2026-12-24 |

There is no `apk upgrade` in the `Dockerfile`: it would pull whatever is newest at build time, so two builds of the same commit could differ (the old one also pulled `busybox` and `musl` from Alpine edge). Instead, the fixable CVEs the base still carries are fixed with **exact package versions** from the Alpine 3.24 repo, each with the CVEs it fixes:

| Package                                  | Pinned version | CVEs                                                                                                    | Remove when the base ships |
| ---------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------- | -------------------------- |
| `zlib`                                   | `1.4-r0`       | CVE-2026-4738 (critical)                                                                                | `zlib` ≥ that version      |
| `busybox`, `busybox-binsh`, `ssl_client` | `1.37.0-r35`   | CVE-2026-140044, CVE-2026-124747, CVE-2026-38753, CVE-2026-38754, CVE-2026-38755 (high), CVE-2025-60876 | `busybox` ≥ that version   |

### Last scan

Grype 0.124.0, 2026-12-24, the production stage (`NGINX_IMAGE` plus the pins) on arm64 (fixable findings, each CVE counted once):

| Image                                               | Critical | High  | Medium | Low   |
| --------------------------------------------------- | -------- | ----- | ------ | ----- |
| with `apk upgrade` + edge `busybox`/`musl` (before) | 0        | 0     | 0      | 0     |
| without them, no pins                               | 1        | 5     | 1      | 0     |
| **with the exact pins (now)**                       | **0**    | **0** | **0**  | **0** |

amd64 wasn't scanned in this check; every package carries its own result in `reports/images-report.txt`.

### Accepted exceptions

None: `cve-exceptions.txt` holds only its header. An accepted fixable CVE (no fix available in a way we can use, with a reason) goes there as one tab-separated line, `<cve> <image-part> <reason> <review-by YYYY-MM-DD>`, with image part `edge`; packaging then doesn't warn about it, and warns once its review date has passed.

### How to refresh

1. `docker buildx imagetools inspect node:<tag>` and `docker buildx imagetools inspect nginx:<tag>` → copy the index digest (`Digest:`).
2. Update the `NODE_IMAGE` / `NGINX_IMAGE` line in `Dockerfile`. Same tag = a refresh; a new tag = a version bump, in its own PR with a test run ([CLAUDE-DEPLOY-TEST.md](CLAUDE-DEPLOY-TEST.md)).
3. Run `./package-for-desktop.sh` and check `reports/images-report.txt`. A fixable CVE that comes back: pin that package, or add an exception.
4. Branch `hotfix/govsuitedms/refresh-bases` off `develop`, commit `hotfix : govsuitedms : refresh base image digests`, PR to `develop` with the before/after counts.

**What packaging does with the scan.** Grype runs as a Docker image (`anchore/grype`, pinned by digest in `package-for-desktop.sh`; the first run downloads it and its database into the Docker volume `govsuite-grype-db`), so it needs internet on the packaging machine and nothing on the server. Docker Scout is optional: when installed, its report and an SBOM are saved in `reports/`.

| Finding (fixable, not in `cve-exceptions.txt`) | Before release 1.0.0 (`CVE_GATE=warn`)                                                             | From release 1.0.0 (`CVE_GATE=stop`)                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| critical                                       | `⚠️ … fixable critical CVE(s) … Packaging continues … fix within 7 days`; report status `CRITICAL` | `❌ … Refresh the base … or add an exception`; no package |
| high                                           | `⚠️ … fixable high CVE(s) …`; status `HIGH`                                                        | the same                                                  |
| Grype can't run (offline)                      | `⚠️ no CVE scanner could run`; status `NOT-SCANNED`                                                | the same                                                  |

`CVE_GATE` is one line near the top of `package-for-desktop.sh`, deliberately not an option or a question. `reports/images-report.txt` in every package:

```
# govsuite images report v1
repo: govsuite-dms-fe
commit: <short hash> (clean|dirty)
packaged: <UTC time>
answers: arch=<amd|arm> target=<development|production> machines=-
scanners: grype 0.124.0[, scout <version>]
cve-gate: warn
image	base	critical	high	medium	low	excepted	status
govsuite-edge:<target>	nginx:1.31.11-alpine3.24-slim@sha256:16e1ee2677b0…	0	0	0	0	-	OK
result: OK
```

`machines` is always `-`: the edge asks no machines question (the field keeps the report format the same in every repo). Status (and `result`, the worst of them): `OK`, `OK-WITH-EXCEPTIONS`, `HIGH`, `CRITICAL` (only while `cve-gate: warn`), `NOT-SCANNED`.

## Testing

There is no unit test suite and no CI test job (the only workflow, `.github/workflows/deploy-dev.yml`, builds and deploys to AWS ECS development). Before a PR:

- `pnpm run lint` (ESLint) and `pnpm run build` (`tsc -b` + `vite build`). The husky pre-commit hook also runs `prettier --check .`, `eslint .` and `tsc --noEmit`.
- [`CLAUDE-DEPLOY-TEST.md`](CLAUDE-DEPLOY-TEST.md): Part A checks every refusal, warning, question and name of `package-for-desktop.sh` and `deploy.sh` (including the Grype scan, `images-report.txt` and `cve-exceptions.txt`) with a fake `docker`, plus the container's `DEPLOY_ENV` gate and the local env loading; Part B builds a real image and deploys it on this machine, and ends with a cleanup.
- [`CLAUDE-UI-TEST.md`](CLAUDE-UI-TEST.md): the browser test (login, upload, approve, view) against a real backend, in Chrome.

## Troubleshooting

| Symptom                                                                                                              | Cause / fix                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package-for-desktop.sh takes no arguments`                                                                          | Run it without arguments; it asks                                                                                                                                                                                                                    |
| `no answer given`                                                                                                    | Input ended (e.g. piped answers ran out); run it in a terminal                                                                                                                                                                                       |
| `Please enter 1 (…) or 2 (…)`                                                                                        | Not a valid answer; it asks again                                                                                                                                                                                                                    |
| `NODE_IMAGE '…' is not pinned` / `NGINX_IMAGE '…' is not pinned. Use <image>:<tag>@sha256:<digest>`                  | The `ARG` line in `Dockerfile` needs tag and digest ([How to refresh](#how-to-refresh))                                                                                                                                                              |
| `docker is not installed or not in PATH` / `docker daemon is not running or not accessible`                          | Install or start Docker                                                                                                                                                                                                                              |
| `docker compose (v2 plugin) is not installed`                                                                        | Install the Docker Compose v2 plugin on the server                                                                                                                                                                                                   |
| `frontend.env.<target> not found` (packaging)                                                                        | `cp frontend.env.<target>.example frontend.env.<target>` and fill it in                                                                                                                                                                              |
| `frontend.env.<target> not found` … `frontend.env (from an older package) is no longer read` (deploy)                | Copy a fresh package folder, or `mv frontend.env frontend.env.<target>`                                                                                                                                                                              |
| `frontend.env.<target> is empty`                                                                                     | Fill in the values (see the `.example` template)                                                                                                                                                                                                     |
| `frontend.env.<target> has Windows (CRLF) line endings`                                                              | `sed -i 's/\r$//' frontend.env.<target>`                                                                                                                                                                                                             |
| `PROXY=ON but BACKEND_INTERNAL_URL is not set`                                                                       | Set the backend's private `scheme://host:port` (e.g. `http://10.8.0.1:3000`), or `PROXY=OFF`                                                                                                                                                         |
| Container exits: `BACKEND_INTERNAL_URL must be set when PROXY=ON` / `STORAGE_INTERNAL_URL must be set when PROXY=ON` | Set both in `frontend.env.<target>` (see [Environment variables](#environment-variables))                                                                                                                                                            |
| `DEPLOY_ENV=production … is not built yet` / `is not implemented for the edge yet`                                   | The TLS edge (plan.md B4) isn't built: set `DEPLOY_ENV=development`                                                                                                                                                                                  |
| `DEPLOY_ENV='…' is not recognised. Check the spelling` (error in deploy and the container, warning in packaging)     | It must be exactly `development` or `production` (case and surrounding spaces ignored)                                                                                                                                                               |
| `⚠️ DEPLOY_ENV not set: DEPLOYMENT ENVIRONMENT = DEVELOPMENT`                                                        | Add `DEPLOY_ENV=development` to silence it                                                                                                                                                                                                           |
| `⚠️ this is a production package, but … DEPLOY_ENV=development`                                                      | Expected until the TLS edge is built                                                                                                                                                                                                                 |
| `⚠️ … still contains one or more placeholder values (*.example.internal)`                                            | Replace the placeholder hosts with real ones                                                                                                                                                                                                         |
| `both docker-compose.production.yml and docker-compose.development.yml are here` / `no docker-compose…found`         | Copy a fresh package folder (one setup per folder)                                                                                                                                                                                                   |
| `unsupported architecture`                                                                                           | The server must be amd64 or arm64                                                                                                                                                                                                                    |
| `frontend-<arch>.tar not found` … `This package was built for amd64, but this server is arm64`                       | Re-package and choose the server's architecture                                                                                                                                                                                                      |
| `govsuite-edge-<other> is still on this server and would hold port 80` / `govsuite-edge is still on this server`     | `docker rm -f` the container named (one setup per server)                                                                                                                                                                                            |
| `Edge health check failed` / `⚠️ Timeout waiting for the edge health check`                                          | Read the printed logs (`docker logs govsuite-edge-<target>`); usually the env file                                                                                                                                                                   |
| `cve-exceptions.txt not found`                                                                                       | It is tracked in the repo; restore it (`git checkout cve-exceptions.txt`)                                                                                                                                                                            |
| `⚠️ … has N fixable critical CVE(s) not in cve-exceptions.txt … Packaging continues`                                 | Before release 1.0.0 it ships, marked `CRITICAL` in `reports/images-report.txt`; fix within 7 days: refresh the base or pin the package ([How to refresh](#how-to-refresh))                                                                          |
| `❌ … has N fixable critical CVE(s) not in cve-exceptions.txt … Refresh the base`                                    | From release 1.0.0 (`CVE_GATE=stop`): refresh the base or pin the package, or add an exception with a reason                                                                                                                                         |
| `⚠️ … has N fixable high CVE(s) not in cve-exceptions.txt`                                                           | Fix within 30 days, or add an exception with a reason ([Accepted exceptions](#accepted-exceptions))                                                                                                                                                  |
| `⚠️ cve-exceptions.txt: <id> was due for review on <date>`                                                           | Check whether a fix exists now; fix it, or set a new review date                                                                                                                                                                                     |
| `⚠️ no CVE scanner could run (offline?)`                                                                             | Grype needs internet for its image and database; the package is marked `NOT-SCANNED`. Re-package online                                                                                                                                              |
| `verify.sh` flags `govsuite-edge-development` on `0.0.0.0`                                                           | Expected: the development edge publishes on all interfaces by design (the LAN entry point, like production). `govsuitedms-wireguard/verify.sh` still has to allow it (see [Other repos still on the old names](#other-repos-still-on-the-old-names)) |
| Packaging pulls fail                                                                                                 | The packaging machine needs internet; for Docker Hub rate limits run `docker login`                                                                                                                                                                  |

## Other repos still on the old names

Not changed here; update them separately:

| Repo / file                                                                                                                                                                                                          | Old                                                                                                                            | New                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `govsuitedms-wireguard`: `verify.sh`, README                                                                                                                                                                         | allows only `govsuite-edge` on `0.0.0.0`, so it reports `govsuite-edge-production` and `govsuite-edge-development` as failures | `govsuite-edge-production` and `govsuite-edge-development`                                                                                                                                                                                                                                                                                          |
| `govsuitedms-pki`: `govsuite-pki.sh`, README                                                                                                                                                                         | reloads nginx in `EDGE_CONTAINER` (default `govsuite-edge`)                                                                    | run it with `EDGE_CONTAINER=govsuite-edge-production` until the default changes                                                                                                                                                                                                                                                                     |
| `govsuitedms-mod-api`: README (S3 proxy note)                                                                                                                                                                        | container `govsuite-edge`                                                                                                      | `govsuite-edge-production` / `govsuite-edge-development`                                                                                                                                                                                                                                                                                            |
| `govsuitedms-deployment-physical-tools`: `lab/` and `prod/` `build-all.sh`, `make-lab-env.sh`, `save-env-finalized.sh`, `readme-*.md`; `dev-single-base-manual/` (`build-bundles-…`, `make-env-…` and their READMEs) | package folder `govsuite-fe-deploy`, env file `frontend.env`, image `govsuite-dms-fe:latest`                                   | interactive `package-for-desktop.sh` (two answers piped for both targets: architecture, deployment; the development edge is now on all interfaces `80:80`, where an old localhost-only development package published `127.0.0.1:80` only), folders `govsuite-edge-deploy-<target>-<arch>`, `frontend.env.<target>`, images `govsuite-edge:<target>` |
| same: `dev-single-base-auto/` (`lib/build-all.sh`, `lib/common.sh`, `lib/make-env.sh`, `lib/deploy.sh`, `docker-net/govsuite-docker-net.sh`, READMEs)                                                                | `govsuite-fe-deploy`, `frontend.env`, container `govsuite-edge`                                                                | as above, container `govsuite-edge-<target>`                                                                                                                                                                                                                                                                                                        |

Until then, package and deploy the edge by hand with the steps above.
