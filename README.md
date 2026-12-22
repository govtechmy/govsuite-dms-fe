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

**Container and port:** the production container is named **`govsuite-edge-production`** and publishes `0.0.0.0:80` — the only container allowed on all interfaces in the airgapped environments. The `/<bucket>/` proxy carries presigned **uploads** only and does no auth of its own; downloads go through the backend's `GET /api/v1/record/download/:recordId`.

**Rule of thumb:** any variable prefixed `VITE_` is written into `env.js` at container startup and shipped to every browser (see `docker/entrypoint.sh`) — never put a private/internal address behind a `VITE_` prefix. `PROXY`, `DEPLOY_ENV`, `DEV_API_PROXY_TARGET`, `DEV_STORAGE_PROXY_TARGET`, `BACKEND_INTERNAL_URL`, `STORAGE_INTERNAL_URL`, `S3_BUCKET_NAME`, and `STORAGE_MAX_BODY_SIZE` are deliberately unprefixed so they stay server-side only.

## Setups and deployment

There are three setups. The same names are used in every GovSuite DMS repo:

- **local**: local testing on your own laptop or PC (`pnpm run dev`, see [Local development](#local-development)).
- **development**: development testing in the airgapped testing environment.
- **production**: the airgapped production environment, kept stable.

The edge runs on BM1 (WireGuard `10.8.0.1`, alongside the backend, RabbitMQ and Grafana). The backend is on BM1 and Garage on BM4 (`10.8.0.4`).

| Setup       | How it runs                      | Env file                   | Compose project             | Image                         | Container                   | Port                                                       |
| ----------- | -------------------------------- | -------------------------- | --------------------------- | ----------------------------- | --------------------------- | ---------------------------------------------------------- |
| local       | `pnpm run dev` (Vite)            | `frontend.env.local`       | —                           | —                             | —                           | Vite dev server                                            |
| development | `docker-compose.development.yml` | `frontend.env.development` | `govsuite-edge-development` | `govsuite-dms-fe:development` | `govsuite-edge-development` | `127.0.0.1:80`, or all interfaces if chosen when packaging |
| production  | `docker-compose.production.yml`  | `frontend.env.production`  | `govsuite-edge-production`  | `govsuite-dms-fe:production`  | `govsuite-edge-production`  | `0.0.0.0:80`                                               |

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
| `package-for-desktop.sh`            | Run on a machine **with** internet/Docker access. Asks the architecture and the deployment, builds the image and assembles a ready-to-copy deploy folder on the Desktop                                            |
| `deploy.sh`                         | Run on the **airgapped server**. Loads the image and starts it with whichever compose file was packaged; nothing to choose                                                                                         |
| `docker-compose.development.yml`    | Development: project `govsuite-edge-development`, container `govsuite-edge-development` on `127.0.0.1:80`, reads `frontend.env.development`                                                                        |
| `docker-compose.production.yml`     | Production: project `govsuite-edge-production`, container `govsuite-edge` on `0.0.0.0:80`, reads `frontend.env.production`                                                                                         |
| `Dockerfile`                        | Multi-stage build: `node:24-alpine` build stage → `nginx:alpine` production stage                                                                                                                                  |
| `docker/entrypoint.sh`              | Runtime startup script — renders `env.js` and the nginx config (see above), validates it, then starts nginx                                                                                                        |
| `docker/nginx.proxy.conf.template`  | nginx config used when `PROXY=ON`: serves the static app, reverse-proxies `/api/*` to `BACKEND_INTERNAL_URL` and `/<bucket>/*` (presigned uploads) to `STORAGE_INTERNAL_URL`, SPA fallback, security headers, gzip |
| `docker/nginx.direct.conf.template` | nginx config used when `PROXY` is off/unset: static app + SPA fallback only, no `/api` or storage handling                                                                                                         |
| `CLAUDE-DEPLOY-TEST.md`             | Runbook to test packaging and deploy (fake `docker` cases plus a real local run)                                                                                                                                   |

### Packaging

On a machine with internet/Docker access, create the env file for the target from its template, fill it in, then run the packaging script:

```bash
cp frontend.env.development.example frontend.env.development   # or frontend.env.production
./package-for-desktop.sh
```

**Requirements:** Docker with the `buildx` plugin on the packaging machine, and the Docker Compose v2 plugin (`docker compose ...`) on the server.

The script takes no arguments and asks, in this order (re-asking on an invalid answer, and stopping with `no answer given` if input ends):

1. **Architecture:** `1` amd (`linux/amd64`) or `2` arm (`linux/arm64`). Only that image is built.
2. **Deployment:** `1` production (airgapped production environment) or `2` development (airgapped testing environment).
3. **Development only, exposure:** `1` localhost only (`127.0.0.1:80:80`) or `2` all interfaces (`80:80`). The answer is written into the **shipped** `docker-compose.development.yml` only; the repo copy stays localhost-only. Only the production edge may publish on `0.0.0.0` in the airgapped environments, so `govsuitedms-wireguard/verify.sh` flags the all-interfaces option.

Then it:

- Uses `frontend.env.<target>`; stops if it is missing (with the `cp frontend.env.<target>.example frontend.env.<target>` hint) or empty.
- Stops if `PROXY=ON` but `BACKEND_INTERNAL_URL` is not set.
- Stops if `DEPLOY_ENV=production` (refused until the next production setup). Warns, without stopping, if `DEPLOY_ENV` is a typo (deploy will refuse it), if a production package has `DEPLOY_ENV=development` or unset (plain HTTP, Phase A), or if the env file still has `*.example.internal` placeholders.
- Builds `govsuite-dms-fe:<target>-<arch>`, scans it with Docker Scout for fixable critical/high CVEs (a warning only; skipped if Scout isn't installed), and saves it as `frontend-<arch>.tar`.
- Clears and fills `~/Desktop/govsuite-edge-deploy-<target>-<amd|arm>` with exactly: `deploy.sh`, `docker-compose.<target>.yml`, `frontend.env.<target>`, and `frontend-<amd64|arm64>.tar`.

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
- Loads the tar and tags it `govsuite-dms-fe:<target>`.
- Production only: removes `govsuite-edge`, production's container name in older packages, which would otherwise keep serving the old version and hold port 80. It also removes a container with the new name left by a different compose project.
- Starts it with `docker compose --env-file frontend.env.<target> -f docker-compose.<target>.yml up -d --no-build --force-recreate`, waits up to 30 seconds for the health check, and prints the logs if it fails.
- Reports the real address: production on `<server-ip>:80`; development on `127.0.0.1:80` or `<server-ip>:80`, read from the shipped compose file.

Ensure the backend's firewall only accepts its API port from the edge — that is what keeps the backend off the public network.

### Development (airgapped testing environment)

`frontend.env.development.example` points at the testing environment's WireGuard addresses: `BACKEND_INTERNAL_URL=http://10.8.0.1:3000` and `STORAGE_INTERNAL_URL=http://10.8.0.4:3900`. Inside the edge container `127.0.0.1` is the container itself, so the development API must be packaged with "all interfaces" for the edge to reach it on `10.8.0.1:3000`. Development has no TLS and mounts no certificates.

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

| Old                                                                   | Now                                                                     | What to do                                                                                                         |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `frontend.env`, `frontend.env.example`                                | `frontend.env.<setup>`, `frontend.env.<setup>.example`                  | Locally: `mv frontend.env frontend.env.local`. On servers: use the new folder                                      |
| `~/Desktop/govsuite-fe-deploy` (both architectures)                   | `~/Desktop/govsuite-edge-deploy-<target>-<amd\|arm>` (one architecture) | Delete the old folder on the packaging machine and on the server                                                   |
| `docker-compose.yml` (in an old server folder)                        | `docker-compose.<target>.yml`                                           | Delete it                                                                                                          |
| Image `govsuite-dms-fe:latest`, `govsuite-dms-fe:latest-<arch>`       | `govsuite-dms-fe:production`, `govsuite-dms-fe:production-<arch>`       | `docker image rm govsuite-dms-fe:latest govsuite-dms-fe:latest-amd64 govsuite-dms-fe:latest-arm64`                 |
| Image `govsuite-dms-fe:dev` (local builds of the development compose) | `govsuite-dms-fe:development`                                           | `docker image rm govsuite-dms-fe:dev`                                                                              |
| Container `govsuite-edge` (production)                                | `govsuite-edge-production`                                              | Removed automatically by the first production `deploy.sh`; a development deploy refuses to start while it is there |

**Other repos still on the old name.** These refer to `govsuite-edge` or the old package folder and are updated separately; until then:

- `govsuitedms-wireguard/verify.sh` allows only `govsuite-edge` on `0.0.0.0`, so it reports `govsuite-edge-production` as a failure.
- `govsuitedms-pki` reloads nginx in `EDGE_CONTAINER` (default `govsuite-edge`); run it with `EDGE_CONTAINER=govsuite-edge-production`.
- `govsuitedms-deployment-physical-tools` (`build-all.sh`, `make-lab-env.sh`, `save-env-finalized.sh`) expects `govsuite-fe-deploy` and `frontend.env`; package and deploy the edge by hand with the steps above.
