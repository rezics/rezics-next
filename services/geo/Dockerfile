ARG BUN_IMAGE=oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d
FROM ${BUN_IMAGE}

WORKDIR /app
COPY --chown=bun:bun src ./src
USER bun
EXPOSE 3838
CMD ["bun", "run", "src/server.ts"]
