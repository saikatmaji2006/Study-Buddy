FROM node:24.12.0-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src/ ./src/
COPY scripts/ ./scripts/

RUN mkdir -p tmp && chown node:node tmp
USER node

EXPOSE 5000

CMD ["node", "src/server.js"]
