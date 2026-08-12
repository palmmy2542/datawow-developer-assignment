FROM node:24-alpine AS build
WORKDIR /app
# NEXT_PUBLIC_* vars are inlined into the client bundle at `next build` time.
# Default "/api" makes the browser call the Nginx origin (same-origin) so the
# request can be reverse-proxied to the backend instead of hitting it directly.
ARG NEXT_PUBLIC_API_URL=/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static

EXPOSE 3000
CMD ["node", "server.js"]
