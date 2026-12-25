# Landing page at / and docs at /docs, served by one nginx image (buncrawl.urdadx.com).
# Build from the repository root: docker build -f apps/landing/Dockerfile .
FROM node:24-slim AS builder
RUN npm install -g pnpm@11
WORKDIR /app

COPY . .
RUN --mount=type=cache,target=/pnpm-store pnpm install --frozen-lockfile --store-dir /pnpm-store

# where the playground (apps/web) is; /playground on the same site when unset
ARG PUBLIC_PLAYGROUND_URL
ENV PUBLIC_PLAYGROUND_URL=${PUBLIC_PLAYGROUND_URL}
ENV NODE_ENV=production
RUN cd apps/landing && pnpm run build
RUN cd apps/docs && pnpm run build

FROM nginx:alpine AS runner
COPY --from=builder /app/apps/landing/dist /usr/share/nginx/html
COPY --from=builder /app/apps/docs/dist /usr/share/nginx/html/docs
COPY apps/landing/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
