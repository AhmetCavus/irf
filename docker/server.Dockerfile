FROM node:24.20.0-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json ./server/
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc,required=true \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund && \
    npm install --prefix server --package-lock=false --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24.20.0-bookworm-slim AS administration
WORKDIR /app/admin
COPY admin/package*.json ./
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc,required=true \
    npm ci --ignore-scripts --no-audit --no-fund
COPY core/score.ts /app/core/score.ts
COPY admin ./
RUN npm run build

FROM node:24.20.0-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies /app/server/node_modules ./server/node_modules
COPY package.json ./
COPY core ./core
COPY server ./server
COPY --from=administration /app/server/admin/dist ./server/admin/dist
RUN install -d -m 0700 -o node -g node /var/lib/irf
USER node
EXPOSE 4000
CMD ["node", "server/index.ts"]
