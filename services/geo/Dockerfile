ARG BUN_IMAGE=oven/bun:1.4.5-slim@sha256:b780593f3e10918cbdaec3d5a08d52224b9198069a65eb47812085c2ec007643
FROM ${BUN_IMAGE}

WORKDIR /app
COPY --chown=bun:bun src ./src
USER bun
EXPOSE 3838
CMD ["bun", "run", "src/server.ts"]
