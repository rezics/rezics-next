import {
  MAIN_REQUEST_BYTES,
  mainAuthorityHandler,
  validMainSecret,
  type MainService,
} from './composition/main-transport.ts';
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

export function platformHandler(
  vault: ReturnType<typeof vaultAccessHandler>,
  main: ReturnType<typeof mainAuthorityHandler>,
) {
  return (request: Request) =>
    new URL(request.url).pathname.startsWith('/internal/main/') ? main(request) : vault(request);
}

if (import.meta.main) {
  const { DATABASE_URL, VAULT_ACCESS_ENABLED, VAULT_ACCESS_SECRET, HOST, PORT } = process.env;
  if (VAULT_ACCESS_ENABLED !== 'true' && VAULT_ACCESS_ENABLED !== 'false')
    throw new Error('Set VAULT_ACCESS_ENABLED to true or false');
  const { MAIN_AUTHORITY_ENABLED = 'false', MAIN_AUTHORITY_SECRET } = process.env;
  const mainEnabled = MAIN_AUTHORITY_ENABLED === 'true';
  if (!mainEnabled && MAIN_AUTHORITY_ENABLED !== 'false') {
    if (VAULT_ACCESS_ENABLED !== 'true') throw new Error('Invalid MAIN_AUTHORITY_ENABLED');
    console.error('Invalid MAIN_AUTHORITY_ENABLED. Main authority remains disabled.');
  }
  const port = Number(PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  if (HOST !== undefined && !HOST.trim()) throw new Error('Invalid HOST');
  let pool: Pool | undefined;
  let read: ReadGeneration | undefined;
  let mainPool: Pool | undefined;
  let service: MainService | undefined;
  if (VAULT_ACCESS_ENABLED === 'true' || mainEnabled) {
    if (VAULT_ACCESS_ENABLED === 'true' && !validSecret(VAULT_ACCESS_SECRET))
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
    if (VAULT_ACCESS_ENABLED === 'true') read = (account, deadline) => readVaultGeneration(database, account, deadline);
    if (mainEnabled) {
      try {
        if (!validMainSecret(MAIN_AUTHORITY_SECRET) || MAIN_AUTHORITY_SECRET === VAULT_ACCESS_SECRET)
          throw new Error('Set an independent 32-byte MAIN_AUTHORITY_SECRET');
        // A separate admission limit and checkout pool keep Vault independent of Main load.
        const main = createPool(DATABASE_URL, { max: CONCURRENCY, connectionTimeoutMillis: DEADLINE_MS });
        mainPool = main;
        const { platformMainAuthority, verifyPlatformDecisions } = await import('./access/main-authority.ts');
        const { readMainAuthClosure } = await import('./access/main-auth-closure.ts');
        const { readMainLifecycle } = await import('./access/main-lifecycle.ts');
        const { receiveMainErasureEvidence, enableMainErasureReceiving } = await import('./access/main-erasure.ts');
        await verifyPlatformDecisions(main, Date.now() + DEADLINE_MS);
        await enableMainErasureReceiving(main, Date.now() + DEADLINE_MS);
        service = {
          ...platformMainAuthority(main),
          authClosure: (request, deadline) => readMainAuthClosure(main, request, deadline),
          lifecycle: (request, deadline) => readMainLifecycle(main, request, deadline),
          erasure: (evidence, deadline) => receiveMainErasureEvidence(main, evidence, deadline),
        };
      } catch (error) {
        if (!read) throw error;
        // A Main-only readiness failure must never withdraw existing Vault
        // access. No Main request can fall through to the Vault handler.
        console.error('Main authority unavailable. Check Main credentials, schema and database durability.');
        await mainPool?.end();
        mainPool = undefined;
      }
    }
  }
  const server = Bun.serve({
    hostname: HOST ?? '0.0.0.0',
    port,
    development: false,
    idleTimeout: 3,
    maxRequestBodySize: service ? MAIN_REQUEST_BYTES : BODY_LIMIT,
    fetch: platformHandler(
      vaultAccessHandler(VAULT_ACCESS_SECRET, read),
      mainAuthorityHandler(MAIN_AUTHORITY_SECRET, service),
    ),
    error: () => empty(503),
  });
  const stop = async () => {
    await server.stop();
    await Promise.all([pool?.end(), mainPool?.end()]);
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
