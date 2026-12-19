# CRM de Prospecção Aceleradora.i — imagem para a VPS (prospectorpro.aceleradorai.com.br)
# Build multi-stage: compila o frontend e roda só o servidor Express.
# A porta interna é configurável (PORT, padrão 3001) e o banco SQLite fica
# no volume /app/data — a imagem nunca contém dados de leads.

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY client ./client
COPY server ./server
COPY tsconfig.base.json vite.config.ts ./
RUN npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3001 \
    HOST=0.0.0.0 \
    DATABASE_URL=file:./data/crm.db
WORKDIR /app
COPY package.json package-lock.json ./
# Dependências de produção + tsx (executa o servidor TypeScript).
RUN npm ci --omit=dev && npm install --no-save tsx@4.23.16 && npm cache clean --force
COPY server ./server
COPY scripts ./scripts
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/data && chown -R node:node /app
USER node
VOLUME ["/app/data"]
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1 || exit 1
CMD ["npx", "tsx", "server/src/index.ts"]
