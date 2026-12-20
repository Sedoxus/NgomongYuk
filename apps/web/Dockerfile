#Stage 1: Builder (compile contracts + Vite build) 
FROM node:22-slim AS builder

WORKDIR /app

# Copy manifest semua workspace dulu biar npm ci ter-cache
COPY package.json package-lock.json ./
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci

# Fix bug:package-lock.json (dari Windows) gak bawa binary Linux Tailwind
RUN npm install --no-save @tailwindcss/oxide-linux-x64-gnu@4.3.3

# Copy source code untuk build web
COPY packages/contracts ./packages/contracts
COPY apps/web ./apps/web

ARG VITE_API_URL=http://localhost:3001
ARG VITE_ASR_WS_URL=ws://localhost:8001/ws/transcribe
ARG VITE_DATA_SOURCE=http

ENV VITE_API_URL=${VITE_API_URL} \
    VITE_ASR_WS_URL=${VITE_ASR_WS_URL} \
    VITE_DATA_SOURCE=${VITE_DATA_SOURCE}

RUN npm run build:contracts && npm run build:web

#Stage 2: Runner (Nginx)
FROM nginx:alpine AS runner

COPY apps/web/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

ENV PORT=3000 \
    NGINX_ENVSUBST_FILTER=^PORT$

EXPOSE 3000