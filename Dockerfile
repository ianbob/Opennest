FROM node:22-alpine
WORKDIR /app
COPY . .
ENV DATA_DIR=/data PORT=3000 HOST=0.0.0.0
VOLUME /data
EXPOSE 3000
CMD ["node","server.js"]
