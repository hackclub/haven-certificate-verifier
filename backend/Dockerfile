FROM oven/bun:1-alpine
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src ./src
ENV HOST=0.0.0.0 PORT=3000
EXPOSE 3000
USER bun
CMD ["bun", "src/index.ts"]
