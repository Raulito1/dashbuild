FROM node:22-alpine AS builder

WORKDIR /app

RUN npm install -g pnpm@9

# Copy workspace manifests for layer caching
COPY package.json pnpm-workspace.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/bff/package.json ./apps/bff/

RUN pnpm install --frozen-lockfile

# Copy source
COPY packages/shared/ ./packages/shared/
COPY apps/bff/ ./apps/bff/

# Build shared first, then bff
RUN pnpm --filter @dashbuild/shared build
RUN pnpm --filter @dashbuild/bff build

# ── runtime ──────────────────────────────────────────────────────────────────
FROM node:22-alpine

WORKDIR /app

COPY --from=builder /app/apps/bff/dist ./dist
COPY --from=builder /app/apps/bff/node_modules ./node_modules
COPY --from=builder /app/apps/bff/package.json ./

ENV NODE_ENV=production

EXPOSE 3001

CMD ["node", "dist/index.js"]
