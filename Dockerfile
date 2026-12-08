FROM node:24-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY tsconfig.json index.html style.css server.ts ./
COPY src ./src

RUN npm run build && mkdir -p /app/data/uploads

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

CMD ["node", "server.ts"]