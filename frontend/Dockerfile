FROM node:24-alpine AS build
WORKDIR /app
RUN npm install -g pnpm@12.26.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build

# Imagen Nginx sin privilegios de root (escucha en 8080)
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY --chmod=755 docker-entrypoint.d/40-analytics.sh /docker-entrypoint.d/
EXPOSE 8080
