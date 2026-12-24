# --- Stage 1: Build dependencies (compiles native better-sqlite3 addon) ---
FROM node:24-slim AS builder

WORKDIR /app

# Install build tools needed if better-sqlite3 compiles from source
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# --- Stage 2: Clean production runtime image ---
FROM node:24-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Copy only production node_modules from builder (no compilers left behind)
COPY --from=builder /app/node_modules ./node_modules
COPY package.json server.js ./
COPY public ./public

# Create data dir and hand ownership to the built-in non-root 'node' user
RUN mkdir -p /app/data && chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]