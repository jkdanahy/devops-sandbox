FROM node:24-bookworm-slim
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000

CMD ["npm", "start"]