import { SQL } from 'bun';

import { createGeoHttpHandler } from './http';
import { createPostgresGeoPort } from './postgres';

function start(): void {
  const { GEO_DATABASE_URL, GEO_HOST = '127.0.0.1', GEO_SERVICE_TOKEN, GEO_PORT = '3838' } = Bun.env;
  const port = Number(GEO_PORT);
  if (!GEO_DATABASE_URL || !GEO_SERVICE_TOKEN) {
    throw new Error('GEO_DATABASE_URL and GEO_SERVICE_TOKEN must be set');
  }
  if (!GEO_HOST || !Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error('Invalid Geo listen configuration');
  }
  const database = new SQL({
    adapter: 'postgres',
    url: GEO_DATABASE_URL,
    max: 8,
    connectionTimeout: 3,
    idleTimeout: 30,
    connection: {
      application_name: 'rezics-geo',
      statement_timeout: '5s',
      lock_timeout: '3s',
      idle_in_transaction_session_timeout: '10s',
    },
  });
  const server = Bun.serve({
    hostname: GEO_HOST,
    port,
    idleTimeout: 15,
    fetch: createGeoHttpHandler({
      port: createPostgresGeoPort(database),
      token: GEO_SERVICE_TOKEN,
      ready: async () => {
        const [row] = await database`
          SELECT public.postgis_lib_version()
          FROM geo.projection_state
          WHERE singleton
        `;
        return row !== undefined;
      },
    }),
    error: () =>
      Response.json(
        { error: 'internal_error' },
        {
          status: 500,
          headers: { 'cache-control': 'no-store' },
        },
      ),
  });

  async function shutdown(): Promise<void> {
    const force = setTimeout(() => void server.stop(true), 10_000);
    try {
      await server.stop();
      await database.close({ timeout: 2 });
    } finally {
      clearTimeout(force);
    }
  }
  function stop(): void {
    void shutdown().catch(() => {
      process.exitCode = 1;
    });
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (import.meta.main) {
  try {
    start();
  } catch {
    console.error('Geo service failed to start. Check its database, token and listen configuration.');
    process.exitCode = 1;
  }
}
