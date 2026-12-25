# TECH-007: production image of the API.   docker build -t krishna-api backend/
# Needs at run time: the variables of .env.example (pass them with --env-file / compose), a MySQL 8 database, and a volume for /app/uploads.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# production dependencies only; bcrypt and sharp ship prebuilt binaries for Debian
RUN npm ci --omit=dev && npm cache clean --force

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
# curl is used only by the HEALTHCHECK
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# uploaded files live here: mount a persistent volume on /app/uploads (they are NOT part of the image)
RUN mkdir -p /app/uploads && chown -R node:node /app
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-5000}/api/health" || exit 1
# node handles SIGTERM itself (graceful shutdown in server.js), so it is the main process
CMD ["node", "server.js"]
