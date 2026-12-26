FROM oven/bun:1
WORKDIR /app
COPY package.json bun.lock* ./
RUN bun install --production
COPY fonts ./fonts
COPY railway ./railway
COPY wwwroot ./wwwroot
ENV THIN_ICE_BASE=file:///app/ THIN_ICE_DATA=/data PORT=8080
VOLUME /data
EXPOSE 8080
CMD ["bun", "railway/server.ts"]
