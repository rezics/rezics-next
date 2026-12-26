# syntax=docker/dockerfile:1
# Use the repository root as the build context and the adjacent allowlist.
FROM oven/bun:1.5.0 AS build
WORKDIR /srv/rezics
COPY . .
RUN bun install --frozen-lockfile --production --ignore-scripts --filter @rezics/bot \
 && bun build packages/client/src/publisher-key.ts --target=bun --outfile=/srv/publisher-key.js \
 && bun build services/bot/src/main.ts --target=bun --outfile=/srv/bot.js

FROM oven/bun:1.5.0
RUN install -d -o bun -g bun -m 700 /var/lib/rezics-bot
COPY --from=build /srv/bot.js /srv/publisher-key.js /srv/
ENV NODE_ENV=production BOT_DATABASE=/var/lib/rezics-bot/bot.sqlite
WORKDIR /srv
USER bun
CMD ["bun", "/srv/bot.js"]
