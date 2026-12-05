# Recipe for packing the app into a container image.
# Three stages: install, build, run. Only the last stage becomes the final image, so it stays small.

# ---- Stage 1: install the libraries ----
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---- Stage 2: build the app ----
FROM node:24-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- Stage 3: the image that actually runs ----
FROM node:24-slim AS run
WORKDIR /app
# HOSTNAME=0.0.0.0 so the app can be reached from outside the container.
# The database goes in /data, a separate folder that a volume can keep safe.
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    OPS_DB_PATH=/data/ops-desk.db
RUN mkdir /data && chown node:node /data
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Don't run as root: if someone breaks in, they get a normal user, not the whole container.
USER node
EXPOSE 3000
# Every 30 seconds, ask the app "are you OK?". Docker marks the container healthy or unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
