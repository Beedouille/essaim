# ESSAIM — images de production, construites depuis la racine du dépôt.
# Étape 1 : compiler le serveur et la PWA.
FROM node:22-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY packages/crypto/package.json packages/crypto/
COPY packages/protocol/package.json packages/protocol/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build -w @essaim/server && npm run build -w @essaim/web

# Étape 2 : le relais. Un seul fichier, aucun disque, aucun journal.
FROM node:22-alpine AS server
WORKDIR /app
COPY --from=build /src/server/dist/main.js ./main.js
ENV NODE_ENV=production PORT=8787
# Seul dossier où le serveur écrit : la liste des admins (identifiants + clés publiques).
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8787
CMD ["node", "main.js"]

# Étape 3 : Caddy sert la PWA et fait le HTTPS automatique.
FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/web/dist /srv
