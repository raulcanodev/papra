# syntax = docker/dockerfile:1

ARG NODE_VERSION=24.22.1
FROM node:${NODE_VERSION}-slim AS base

LABEL fly_launch_runtime="Node.js"

ARG PNPM_VERSION=10.30.3
RUN npm install -g pnpm@${PNPM_VERSION}

WORKDIR /app

ENV NODE_ENV="production"

# -----------------

FROM base AS build

# Install packages needed by some node modules
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y build-essential node-gyp pkg-config python-is-python3

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./

COPY packages/lecture/package.json ./packages/lecture/package.json
COPY packages/webhooks/package.json ./packages/webhooks/package.json
COPY packages/search-parser/package.json ./packages/search-parser/package.json
COPY packages/tool-catalog/package.json ./packages/tool-catalog/package.json
COPY packages/mcp-server/package.json ./packages/mcp-server/package.json
COPY apps/paqui-server/package.json ./apps/paqui-server/package.json

RUN pnpm install --frozen-lockfile --ignore-scripts

COPY packages/lecture ./packages/lecture
COPY packages/webhooks ./packages/webhooks
COPY packages/search-parser ./packages/search-parser
COPY packages/tool-catalog ./packages/tool-catalog
COPY packages/mcp-server ./packages/mcp-server
COPY apps/paqui-server ./apps/paqui-server

RUN pnpm --filter "@paqui/app-server..." run build

RUN pnpm --filter @paqui/app-server --prod --legacy deploy /app/production

# -----------------

FROM base
ENV NODE_ENV="production"
ENV PORT=1221

# Install Tesseract OCR
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y tesseract-ocr tesseract-ocr-all && \
    rm -rf /var/lib/apt/lists/*

COPY --from=build /app/production /app

EXPOSE 1221

HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "require('http').get('http://localhost:1221/api/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD [ "pnpm", "--silent", "start:with-migrations" ]
