# Build-Kontext ist das Repository-Root (siehe docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
RUN npm install --workspace @sap-platform/api --include-workspace-root=false --no-audit --no-fund
COPY apps/api apps/api
RUN npm run build --workspace @sap-platform/api

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/package.json /repo/package-lock.json* ./
COPY --from=build /repo/apps/api/package.json apps/api/
RUN npm install --omit=dev --workspace @sap-platform/api --include-workspace-root=false --no-audit --no-fund
COPY --from=build /repo/apps/api/dist apps/api/dist
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
