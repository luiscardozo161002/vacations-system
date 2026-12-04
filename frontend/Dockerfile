FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY sdk/package.json sdk/
COPY frontend/package.json frontend/
RUN npm ci --workspace=sdk --workspace=frontend --legacy-peer-deps

COPY sdk sdk
COPY frontend frontend

ARG VITE_API_BASE_URL
ARG VITE_APP_NAME
ARG VITE_RESET_PASSWORD_PATH
ARG VITE_PASSWORD_MIN_LENGTH
ARG VITE_LOCKOUT_MINUTES
ARG VITE_PASSWORD_MAX_LENGTH

RUN test -n "$VITE_API_BASE_URL" || (echo "VITE_API_BASE_URL is required: the web app would not know where the API is" && exit 1)

RUN npm run build --workspace=sdk && npm run build --workspace=frontend

FROM caddy:2-alpine

COPY frontend/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist /srv

EXPOSE 8080
