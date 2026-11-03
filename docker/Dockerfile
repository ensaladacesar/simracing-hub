# syntax=docker/dockerfile:1
#
# One Dockerfile, two images. Build context: the repository root.
#   docker compose build              (see docker-compose.yml)
#   docker build -f docker/Dockerfile --target ingest .
#   docker build -f docker/Dockerfile --target dashboard .

ARG NODE_VERSION=24

# --- Build both apps with Nx -------------------------------------------------
# Debian rather than Alpine: build tools ship native binaries (esbuild,
# rollup, lightningcss) that are most reliable on glibc.
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /repo
ENV NX_DAEMON=false \
    NX_NO_CLOUD=true \
    NX_SKIP_NX_CACHE=true \
    CI=true

COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY . .
RUN npx nx run-many -t build -p ingest dashboard \
      --configuration=production --output-style=static

# --- ingest: Node service (UDP in, WebSocket/REST out) ------------------------
FROM node:${NODE_VERSION}-alpine AS ingest
WORKDIR /app
ENV NODE_ENV=production

# The build bundles the workspace libraries and writes a package.json and
# lockfile with only the runtime dependencies (ws, pg).
COPY --from=build /repo/dist/apps/ingest/ ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

USER node
EXPOSE 3000 5601/udp 5602/udp 20777/udp 20778/udp
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1:3000/health || exit 1
CMD ["node", "main.js"]

# --- dashboard: nginx serving the Angular build, proxying to ingest ----------
FROM nginx:1.30-alpine AS dashboard
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/dist/apps/dashboard/browser/ /usr/share/nginx/html/
# Fail the build, not the container, on a config error.
RUN nginx -t
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
