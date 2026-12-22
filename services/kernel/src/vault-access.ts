import { timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import { within } from './access/deadline.ts';
import { parseBoundedBody } from './http/body.ts';
import { ProblemError } from './http/problem-error.ts';
import { httpRequestDeadline } from './request/deadline.ts';
import { routeOf } from './route/route.ts';

const BODY_LIMIT = 256;
const CONCURRENCY = 8;
const DEADLINE_MS = 2_000;
const headers = { 'cache-control': 'private, no-store' };
const empty = (status: number) => new Response(null, { status, headers });
type ReadGeneration = (account: string, deadline: number) => Promise<string | null>;

function validSecret(value: string | undefined): value is string {
  return !!value && value.length === 43 && Buffer.from(value, 'base64url').toString('base64url') === value;
}

/** Private service listener. Neither Website sessions nor client bearers are accepted here. */
export function vaultAccessHandler(secret: string | undefined, read: ReadGeneration | undefined) {
  const expected = validSecret(secret) ? Buffer.from(`Bearer ${secret}`) : null;
  let active = 0;
  return async (request: Request): Promise<Response> => {
    const { pathname, search } = new URL(request.url);
    if (search) return empty(400);
    if (pathname === '/health' && request.method === 'GET') return empty(200);
    if (pathname !== '/internal/vault/access' || request.method !== 'POST') return empty(404);
    if (!expected || !read) return empty(503);
    const supplied = Buffer.from(request.headers.get('authorization') ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return empty(401);
    if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json')
      return empty(415);
    if (active >= CONCURRENCY) return empty(503);
    const deadline = httpRequestDeadline(request, DEADLINE_MS);
    active++;
    try {
      const body = await within(deadline, () => parseBoundedBody(request, BODY_LIMIT, 'json'));
      if (
        !body ||
        typeof body !== 'object' ||
        Object.keys(body).length !== 1 ||
        !('account' in body) ||
        typeof body.account !== 'string' ||
        routeOf(body.account) === null
      )
        return empty(400);
      const generation = await read(body.account, deadline);
      return generation === null ? empty(403) : Response.json({ generation }, { headers });
    } catch (error) {
      if (error instanceof ProblemError && error.code === 'content_too_large') return empty(413);
      if (error instanceof ProblemError && error.code === 'invalid_request') return empty(400);
      return empty(503);
    } finally {
      active--;
    }
  };
}

if (import.meta.main) {
  const { DATABASE_URL, VAULT_ACCESS_ENABLED, VAULT_ACCESS_SECRET, HOST, PORT } = process.env;
  if (VAULT_ACCESS_ENABLED !== 'true' && VAULT_ACCESS_ENABLED !== 'false')
    throw new Error('Set VAULT_ACCESS_ENABLED to true or false');
  const port = Number(PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  if (HOST !== undefined && !HOST.trim()) throw new Error('Invalid HOST');
  let pool: Pool | undefined;
  let read: ReadGeneration | undefined;
  if (VAULT_ACCESS_ENABLED === 'true') {
    if (!validSecret(VAULT_ACCESS_SECRET))
      throw new Error('VAULT_ACCESS_SECRET must contain 32 bytes in unpadded base64url');
    const address = DATABASE_URL && URL.canParse(DATABASE_URL) ? new URL(DATABASE_URL) : undefined;
    if (!DATABASE_URL || !address?.hostname || !['postgres:', 'postgresql:'].includes(address.protocol))
      throw new Error('Set DATABASE_URL to the Platform PostgreSQL URL');
    await import('reylo/register');
    const { createPool } = await import('./database/pool.ts');
    const { readVaultGeneration } = await import('./access/gates/vault-admission.ts');
    const database = createPool(DATABASE_URL, { max: CONCURRENCY, connectionTimeoutMillis: DEADLINE_MS });
    const marker = await database.query('SELECT singleton FROM platform_control.installation WHERE singleton');
    if (marker.rowCount !== 1) throw Error('Expected the Platform database');
    pool = database;
    read = (account, deadline) => readVaultGeneration(database, account, deadline);
  }
  const server = Bun.serve({
    hostname: HOST ?? '0.0.0.0',
    port,
    development: false,
    idleTimeout: 3,
    maxRequestBodySize: BODY_LIMIT,
    fetch: vaultAccessHandler(VAULT_ACCESS_SECRET, read),
    error: () => empty(503),
  });
  const stop = async () => {
    await server.stop();
    await pool?.end();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
