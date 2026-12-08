# ---- base: prod dependencies + generated Prisma client ----
FROM node:22-bookworm-slim AS base
WORKDIR /app
# `openssl` is what Prisma detects the query engine target from and what the
# runtime needs to load it; without it the client is generated for the
# 1.1.x target and fails to start in the runtime stage.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npx prisma generate

# ---- build: full install + NestJS build ----
# The seed service runs from this stage, so it needs the same openssl the base
# stage installs for Prisma's engine target.
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
COPY src ./src
# The one-shot seed service runs these, so they belong in the image.
COPY scripts ./scripts
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
RUN npx prisma generate && npm run build

# ---- dev: full install, Stockfish, source mounted at runtime ----
FROM node:22-bookworm-slim AS dev
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl stockfish && rm -rf /var/lib/apt/lists/*
# Debian puts the game binaries in /usr/games.
ENV STOCKFISH_PATH=/usr/games/stockfish
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
EXPOSE 3001
CMD ["npm", "run", "start:dev"]

# ---- runtime: minimal image running the compiled API ----
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV STOCKFISH_PATH=/usr/games/stockfish
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl stockfish && rm -rf /var/lib/apt/lists/*
# Reuse the generated Prisma client from `base` so the runtime stays offline.
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/prisma ./prisma
COPY --from=build /app/dist ./dist
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x docker-entrypoint.sh
EXPOSE 3001
ENTRYPOINT ["./docker-entrypoint.sh"]