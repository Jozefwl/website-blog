# Built from the root of the repository, because the rules of the games are shared with the website:
#   docker build -f casino-server/Dockerfile .
# Only the production packages. Tests run in the workflow, because the MongoDB used by them has no Alpine build.
FROM node:24-alpine AS builder
WORKDIR /app/casino-server
COPY casino-server/package*.json casino-server/.npmrc ./
RUN npm ci --omit=dev --ignore-scripts

# Run: Chainguard node (distroless, non-root). Same folders as in the repository.
FROM cgr.dev/chainguard/node:latest AS runner
WORKDIR /app
COPY package.json ./
COPY src/lib/casino ./src/lib/casino
COPY --from=builder /app/casino-server/node_modules ./casino-server/node_modules
COPY casino-server/package.json ./casino-server/
COPY casino-server/src ./casino-server/src
ENV NODE_ENV=production
EXPOSE 5000
# Chainguard's entrypoint is /usr/bin/node, so CMD is just the script.
CMD ["/app/casino-server/src/index.js"]
