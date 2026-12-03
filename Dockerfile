FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:22-alpine
RUN apk add --no-cache git ffmpeg && git config --global --add safe.directory '*'
WORKDIR /app
COPY --from=build /app/.output ./.output
ENV NUXT_VAULT_DIR=/vault NODE_ENV=production
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
