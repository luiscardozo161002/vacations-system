FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY sdk/package.json sdk/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev --workspace=backend --legacy-peer-deps

COPY backend backend

USER node
WORKDIR /app/backend
EXPOSE 3000

CMD ["sh", "-c", "npm run migrate && exec node src/index.js"]
