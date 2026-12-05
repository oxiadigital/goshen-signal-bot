FROM node:20-alpine AS base
RUN apk update && apk add --no-cache libc6-compat
WORKDIR /app

# ---
FROM base AS prepare
RUN npm install -g turbo
COPY . .

# Make sure "server" matches the exact "name" field at the top of apps/server/package.json
RUN turbo prune server --docker

# ---
FROM base AS installer
# Install only production dependencies
COPY --from=prepare /app/out/json/ .
RUN npm ci --omit=dev

# Copy pruned source files
COPY --from=prepare /app/out/full/ .

# ---
FROM base AS runner
WORKDIR /app

# Run as non-root user for security
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 appuser
USER appuser

COPY --from=installer --chown=appuser:nodejs /app .

# Match the port the server listens on by default (overridden by $PORT at runtime)
ENV PORT=3001
EXPOSE 3001

CMD ["node", "apps/server/src/index.js"]