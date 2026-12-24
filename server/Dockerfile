# Сборка из корня репозитория:  docker build -f server/Dockerfile .
# Или просто: cd server && docker compose up -d --build
FROM node:22-alpine

WORKDIR /app
COPY server/package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY server/server.mjs ./
# Файлы игры, которые раздаёт сервер (статика корня репозитория)
COPY index.html manifest.webmanifest sw.js moderation.json update.json ./
COPY icon-192.png icon-512.png icon.png ./

ENV PORT=9000 \
    MF_STATIC_DIR=/app
EXPOSE 9000
CMD ["node", "server.mjs"]
