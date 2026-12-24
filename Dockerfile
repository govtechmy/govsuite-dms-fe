# Multi-stage build for production-ready React + Vite frontend (govsuite-edge).
# Both bases are pinned by exact tag AND multi-arch index digest, here only (README "Versions
# and CVEs"); package-for-desktop.sh reads them from these lines.
ARG NODE_IMAGE=node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
ARG NGINX_IMAGE=nginx:1.31.11-alpine3.24-slim@sha256:16e1ee2677b0d3bd86f318c5d92e53e77fd84ee60a51313f712b805367059865

# Stage 1: Build
FROM ${NODE_IMAGE} AS build

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Set working directory
WORKDIR /app

# Copy package files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Build the application
RUN pnpm run -w build

# Stage 2: Production
# alpine-slim omits the optional xslt/image-filter/njs modules (and libxslt),
# none of which our nginx config uses.
FROM ${NGINX_IMAGE} AS production
# Exact package pins from the Alpine 3.24 repo for the fixable CVEs the pinned base still
# carries, instead of `apk upgrade` (README "Versions and CVEs"). Remove a pin when the base
# image ships that version or newer.
# CVE-2026-4738: remove when the base ships zlib >= 1.4-r0
# CVE-2026-140044, CVE-2026-124747, CVE-2026-38753, CVE-2026-38754, CVE-2026-38755, CVE-2025-60876:
#   remove when the base ships busybox, busybox-binsh and ssl_client >= 1.37.0-r35
RUN apk add --no-cache zlib=1.4-r0 \
    busybox=1.37.0-r35 busybox-binsh=1.37.0-r35 ssl_client=1.37.0-r35


# Copy built assets from build stage
COPY --from=build /app/dist /usr/share/nginx/html

# Copy startup script for runtime environment injection
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# Copy both nginx configuration templates. entrypoint.sh picks one at
# container start based on the PROXY env var: nginx.proxy.conf.template
# (reverse-proxies /api to BACKEND_INTERNAL_URL, kept off the browser) or
# nginx.direct.conf.template (static-only, browser calls the backend directly).
COPY docker/nginx.proxy.conf.template /etc/nginx/templates/nginx.proxy.conf.template
COPY docker/nginx.direct.conf.template /etc/nginx/templates/nginx.direct.conf.template

# Expose port 80
EXPOSE 80

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --quiet --spider http://127.0.0.1/ || exit 1

# Start nginx
ENTRYPOINT ["/entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
