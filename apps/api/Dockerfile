#Stage 1: Builder (compile TypeScript & Prisma Client)
FROM node:22-slim AS builder

WORKDIR /app

#manifest smua workspace biar npm ci ter cache 
COPY package.json package-lock.json ./
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci

#soruce code
COPY packages/contracts ./packages/contracts
COPY apps/api ./apps/api

RUN npm run build:contracts && npm exec --workspace=@ngomongyuk/api -- prisma generate && npm run build:api

#Stage 2: Runner (image produksi)
FROM node:22-slim AS runner

WORKDIR /app

# Install runtime dependencies saja (skip devDeps seperti jest, eslint, tsc, apps/web)
COPY package.json package-lock.json ./
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --omit=dev --workspace=@ngomongyuk/api --workspace=@ngomongyuk/contracts --include-workspace-root

# Ambil hasil build saja dari stage builder (source .ts & alat build tidak ikut!)
COPY --from=builder /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder /app/apps/api/dist ./apps/api/dist

ENV NODE_ENV=production \
    API_PORT=3001

EXPOSE 3001
# Exec form langsung (main.ts sudah baca process.env.PORT ?? API_PORT & listen 0.0.0.0)
CMD ["node", "apps/api/dist/src/main.js"]