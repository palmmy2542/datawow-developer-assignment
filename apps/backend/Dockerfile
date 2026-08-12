FROM node:24-alpine AS build
WORKDIR /app
# Copy package manifests plus the Prisma schema/config *before* `npm install`
# so the `postinstall` hook (`prisma generate`) can run: the generated client is
# imported from src/, so without it `npm run build` fails on a fresh checkout.
COPY package*.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts
RUN npm install
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
# --ignore-scripts: skip the `postinstall` (prisma generate) here. The runtime
# doesn't need the .ts client source — `dist/` (copied next) already contains the
# compiled client from the build stage, and the schema isn't present at this
# point anyway. We only need the `prisma` CLI itself for `migrate deploy`.
COPY package*.json ./
RUN npm install --omit=dev --ignore-scripts
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts

EXPOSE 3001
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/prisma/seed.js && node dist/main.js"]
