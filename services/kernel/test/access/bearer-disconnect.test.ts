import { expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { Pool, PoolClient, QueryConfig } from 'pg';
import { createAuthenticator } from '../../src/access/authenticate.ts';
import { withBoundedReadConnection } from '../../src/database/pool.ts';
import { createApp } from '../../src/http/app.ts';
import { Admission } from '../../src/http/admission.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import type { AccountActor } from '../../src/request/access.ts';

const actorId = newId(0x4a31);
const principalId = newId(0x4a32);
const requestId = newId(0x4a32);
const issuer = 'https://bearer-disconnect.test';
const signing = await generateKeyPair('ES256');
const jwk = { ...(await exportJWK(signing.publicKey)), kid: 'disconnect-test', alg: 'ES256' };
const { authenticate } = createAuthenticator({
  issuer,
  audience: issuer,
  jwksUrl: `${issuer}/jwks`,
  fetch: async () => Response.json({ keys: [jwk] }),
});

function token(delegated = false) {
  const at = Math.floor(Date.now() / 1_000);
  return new SignJWT({
    client_id: 'web',
    scope: 'account:manage',
    authn_epoch: 1,
    auth_time: at,
    amr: ['pwd'],
    ...(delegated ? { requested_by: `urn:rezics:request:${principalId}:${requestId}` } : {}),
  })
    .setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'at+jwt' })
    .setIssuer(issuer)
    .setAudience(issuer)
    .setSubject(actorId)
    .setIssuedAt(at)
    .setExpirationTime(at + 300)
    .sign(signing.privateKey);
}

function fixtureClient(afterQuery?: () => void) {
  let queries = 0;
  let accountReads = 0;
  const releases: (Error | undefined)[] = [];
  const client = {
    async query(statement: string | (QueryConfig & { rowMode?: string })) {
      queries++;
      const sql = typeof statement === 'string' ? statement : statement.text;
      if (sql.includes('AS fresh_table')) {
        throw Object.assign(new Error('The portable client does not expose the PostgreSQL catalog'), {
          code: '42501',
          severity: 'ERROR',
        });
      }
      if (!sql.includes('FROM access.account')) return { rows: [] };
      accountReads++;
      afterQuery?.();
      const row = {
        route: routeOf(actorId),
        accountId: actorId,
        kind: 'actor',
        handle: null,
        displayName: null,
        avatarUrl: null,
        biography: null,
        state: 'active',
        operatorAccountId: null,
        controllerId: null,
        birthDate: null,
        contentPreferences: null,
        suspensionReason: null,
        minimumAuthnEpoch: '1',
        fenced: false,
        createdAt: Date.now(),
        rateTier: 'ordinary',
        transactionId: actorId,
      };
      return {
        rows:
          typeof statement === 'object' && statement.rowMode === 'array'
            ? [Object.values(row).map((value) => (value === false ? 'f' : value === null ? null : String(value)))]
            : [row],
      };
    },
    release(error?: Error) {
      releases.push(error);
    },
  } as unknown as PoolClient;
  return { client, queries: () => queries, accountReads: () => accountReads, releases };
}

test('a disconnected bearer waits for its existing checkout to settle, then releases it without SQL', async () => {
  const checkout = Promise.withResolvers<PoolClient>();
  const started = Promise.withResolvers<void>();
  const pool = {
    connect() {
      started.resolve();
      return checkout.promise;
    },
  } as unknown as Pool;
  const leased = fixtureClient();
  const disconnect = new AbortController();
  const reason = new DOMException('Fixture disconnected', 'AbortError');
  const context = { pool, deadline: Date.now() + 5_000, signal: disconnect.signal };
  const admission = new Admission({ permits: 1, reserved: 1, bearer: 1, queue: 0 });
  const signed = await token();
  const pending = admission.verify(context, false, () => authenticate(signed, context));
  await started.promise;
  disconnect.abort(reason);
  expect(admission.running.bearer).toBe(1);
  checkout.resolve(leased.client);
  await expect(pending).rejects.toBe(reason);
  expect(leased.queries()).toBe(0);
  expect(leased.releases).toEqual([undefined]);
  expect(admission.running.bearer).toBe(0);
  await expect(authenticate(signed, { ...context, deadline: Date.now() - 1 })).rejects.toMatchObject({
    reason: 'deadline',
  });
});

test('a disconnect during the account read prevents another checkout and a resolved actor', async () => {
  const reason = new DOMException('Fixture disconnected', 'AbortError');
  for (const delegated of [false, true]) {
    const disconnect = new AbortController();
    const leased = fixtureClient(() => disconnect.abort(reason));
    let checkouts = 0;
    const pool = {
      async connect() {
        checkouts++;
        return leased.client;
      },
    } as unknown as Pool;
    await expect(
      authenticate(await token(delegated), { pool, deadline: Date.now() + 5_000, signal: disconnect.signal }),
    ).rejects.toBe(reason);
    expect(checkouts).toBe(1);
    expect(leased.accountReads()).toBe(1);
    expect(leased.releases).toEqual([undefined]);
  }
});

test('a canceled bounded read does not dispatch SQL already queued by its callback', async () => {
  const leased = fixtureClient();
  const pool = { connect: async () => leased.client } as unknown as Pool;
  const disconnect = new AbortController();
  const reason = new DOMException('Fixture disconnected', 'AbortError');
  await expect(
    withBoundedReadConnection(
      pool,
      Date.now() + 5_000,
      (client) => {
        const pending = client.query('SELECT 1');
        disconnect.abort(reason);
        return pending;
      },
      { signal: disconnect.signal },
    ),
  ).rejects.toBe(reason);
  expect(leased.queries()).toBe(0);
  expect(leased.releases).toEqual([undefined]);
});

test('HTTP binds the inbound signal and refuses actor publication even when an Access adapter returns an actor', async () => {
  const disconnect = new AbortController();
  const resolvedActor = Promise.withResolvers<AccountActor>();
  const started = Promise.withResolvers<AbortSignal | undefined>();
  let entered = false;
  const app = createApp({
    pool: {} as Pool,
    access: () => ({
      authenticate: (_token, context) => {
        started.resolve(context.signal);
        return resolvedActor.promise;
      },
      async authorize() {
        return true;
      },
    }),
  }).get(
    '/v1/fixture',
    {
      detail: {
        operationId: 'fixture.read',
        'x-action': 'fixture:read',
        'x-exposure': 'public',
        security: [{ bearerAuth: [] }],
      },
    },
    () => {
      entered = true;
      return { entered };
    },
  );
  const request = new Request(`${issuer}/v1/fixture`, {
    signal: disconnect.signal,
    headers: { authorization: 'Bearer fixture' },
  });
  const response = app.handle(request);
  const signal = await started.promise;
  expect(signal).toBe(request.signal);
  disconnect.abort();
  resolvedActor.resolve({
    kind: 'account',
    accountId: actorId,
    clientId: 'web',
    scopes: [],
    requestedBy: null,
    authnEpoch: 1,
  });
  expect((await response).headers.has('www-authenticate')).toBe(false);
  expect(entered).toBe(false);
});
