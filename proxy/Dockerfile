FROM node:18-alpine

WORKDIR /app

# Копируем package.json и устанавливаем зависимости
COPY package*.json ./
RUN npm install --production

# Копируем код сервера
COPY server.js ./

EXPOSE 4000

CMD ["node", "server.js"]
