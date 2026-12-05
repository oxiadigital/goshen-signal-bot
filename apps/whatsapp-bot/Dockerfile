FROM node:20-alpine AS base
RUN apk update && apk add --no-cache libc6-compat
WORKDIR /app

# ---
FROM base AS prepare
RUN npm install -g turbo
COPY . .
# Replace "whatsapp" with the exact "name" inside your bot's package.json
RUN turbo prune whatsapp --docker

# ---
FROM base AS installer
RUN apk add --no-cache git
COPY --from=prepare /app/out/json/ .
RUN npm ci --omit=dev

COPY --from=prepare /app/out/full/ .

# ---
FROM base AS runner
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 botuser
USER botuser

COPY --from=installer --chown=botuser:nodejs /app .

# Update entry point to match your bot's package.json "main"
CMD ["node", "apps/whatsapp/src/index.js"]