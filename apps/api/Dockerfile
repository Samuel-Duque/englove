# Stage 1: Base & Dependencies
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.5.1 --activate

# Stage 2: Dependencies builder
FROM base AS dependencies
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY tooling/ ./tooling/
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/api/prisma/ ./apps/api/prisma/
COPY apps/api/prisma.config.ts ./apps/api/
COPY apps/web/package.json ./apps/web/

RUN pnpm install --frozen-lockfile

# Stage 3: Builder
FROM dependencies AS builder
COPY packages/shared/ ./packages/shared/
COPY apps/api/ ./apps/api/

# Generate prisma client and build shared & api
RUN pnpm --filter @upward-english/shared build
RUN pnpm --filter @upward-english/api db:generate
RUN pnpm --filter @upward-english/api build
RUN pnpm --filter @upward-english/api deploy --prod --legacy --offline --ignore-scripts /out/api
# Prisma genera fuera del paquete @prisma/client; conservar ese artefacto en el despliegue aislado.
RUN cd apps/api && node -e "const fs = require('node:fs'); const path = require('node:path'); const generated = path.resolve(path.dirname(require.resolve('@prisma/client/package.json')), '../../.prisma'); const deployed = path.resolve(path.dirname(require.resolve('@prisma/client/package.json', { paths: ['/out/api'] })), '../../.prisma'); fs.cpSync(generated, deployed, { recursive: true });"

# Stage 4: Production runner
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS runner
WORKDIR /app

# Install ffmpeg and ffprobe (Rule G-B07, Decision 64, RF-6)
RUN apk add --no-cache ffmpeg

ENV NODE_ENV=production
ENV PORT=3001
ENV NODE_OPTIONS="--max-old-space-size=256"

# Copy built application and required packages
COPY --chown=node:node --from=builder /out/api/ ./

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/src/main.js"]
