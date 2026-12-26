# Fish Market PRO — production image
# Build:  docker build -t fish-market-pro .
# Run:    docker run --env-file .env -p 5000:5000 fish-market-pro
# The container serves the API + built frontend from dist/ (single path:
# `node dist/index.js`, same as `npm start`). No tsx in production.

# ---- Build stage: install everything (incl. dev deps) and build ----
FROM node:22-slim AS build
WORKDIR /app

# Puppeteer's Chromium download is large and not needed to build; the
# runtime stage installs the distro Chromium instead (server PDFs and
# WhatsApp bill images render through it with the bundled Tamil fonts).
# Without Chromium the client falls back to browser print / Save-as-PDF.
ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build

# Prune to production dependencies for the runtime image.
RUN npm prune --omit=dev --ignore-scripts

# ---- Runtime stage ----
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=5000 \
    UPLOAD_DIR=/app/uploads

# Chromium for server PDF/bill-image rendering (Tamil shaping + embedded
# fonts). sharp ships prebuilt binaries via npm.
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-noto-core \
 && rm -rf /var/lib/apt/lists/*
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/migrations ./migrations

RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]
