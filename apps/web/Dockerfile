# Build-Kontext ist das Repository-Root (siehe docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* ./
COPY apps/web/package.json apps/web/
RUN npm install --workspace @sap-platform/web --include-workspace-root=false --no-audit --no-fund
COPY apps/web apps/web
RUN npm run build --workspace @sap-platform/web

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
