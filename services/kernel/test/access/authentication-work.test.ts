import { createProofKey, signDPoP } from '@rezics/auth-contract/dpop';
import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { Pool } from 'pg';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { calculateJwkThumbprint, decodeJwt, exportJWK, generateKeyPair, importJWK, SignJWT, type JWK } from 'jose';
import { createAccess } from '../../src/access/index.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { authenticationWorkBound } from '../../src/access/authentication-work.ts';
import { PROBLEMS } from '../../src/http/problem.ts';
import {
  AccessWorkUnavailableError,
  AccessWorkAccounting,
  EMPTY_ACCESS_WORK,
  type AccessWork,
  type AccessWorkSink,
} from '../../src/access/work.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { actorOf, type Access } from '../../src/request/access.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = new Pool({ connectionString: databaseUrl, max: 1 });
const actorId = newId(0x4a31);
const principalId = newId(0x4a32);
const requestId = newId(0x4a32);
const issuer = 'https://authentication-work.test';
const audience = 'https://api.authentication-work.test';
const actions = new Map([['account:manage', { anonymous: false }]]);
const signing = await generateKeyPair('ES256', { extractable: true });
const jwk: JWK = { ...(await exportJWK(signing.publicKey)), kid: 'work-test', alg: 'ES256', use: 'sig' };
let access: Access;
let derived: Access;
let fetches = 0;
const statements: string[] = [];
function observeActor(...args: Parameters<typeof actorOf>) {
  return withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query: (sql, _operands, dispatch) => {
        statements.push(sql);
        return dispatch();
      },
    },
    () => actorOf(...args),
  );
}

type Reservation = { operation: string; bound: AccessWork; kind: 'native' | 'owner'; actual?: AccessWork };
function accounting(deadline: number) {
  const reservations: Reservation[] = [];
  const sink: AccessWorkSink = {
    reserve(operation, bound, kind) {
      const entry: Reservation = { operation, bound, kind };
      reservations.push(entry);
      return {
        settle(actual) {
          entry.actual = actual;
        },
      };
    },
  };
  return { work: new AccessWorkAccounting(sink, deadline), reservations };
}

async function token(extra: Record<string, unknown> = {}, tokenAudience = audience, kid = jwk.kid!) {
  const issuedAt = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: issuer,
    aud: tokenAudience,
    sub: actorId,
    client_id: 'web',
    scope: 'account:manage',
    authn_epoch: 1,
    iat: issuedAt,
    exp: issuedAt + 300,
    auth_time: issuedAt,
    amr: ['pwd'],
    ...extra,
  })
    .setProtectedHeader({ alg: 'ES256', kid, typ: 'at+jwt' })
    .sign(signing.privateKey);
}

function bearer(value: string) {
  return new Request(audience, { headers: { authorization: `Bearer ${value}` } });
}

beforeAll(async () => {
  for (const id of [actorId, principalId]) {
    await pool.query(
      `INSERT INTO access.account
       (route,account_id,kind,state,transaction_id,membership_inverse_complete)
       VALUES ($1,$2,'actor','active',$2,true)`,
      [routeOf(id), id],
    );
  }
  await pool.query(
    `INSERT INTO access.principal_assignment
     (route,principal_id,request_id,assigned_actor_id,creator_principal_id,valid,issued_valid,transaction_id)
     VALUES ($1,$2,$3,$4,$2,'(,)','(,)',$3)`,
    [routeOf(principalId), principalId, requestId, actorId],
  );
  await pool.query(
    `INSERT INTO access.resource_grant
     (route,resource_id,subject_id,action,valid,transaction_id)
     VALUES ($1,$2,$2,'account:manage','(,)',$2)`,
    [routeOf(actorId), actorId],
  );
  access = createAccess({
    actions,
    auth: {
      issuer,
      audience,
      jwksUrl: `${issuer}/.well-known/jwks.json`,
      async fetch() {
        fetches++;
        return Response.json({ keys: [jwk] });
      },
    },
  });
  derived = deriveAccess(access, {});
});

afterAll(async () => {
  await pool.query('DELETE FROM access.principal_assignment WHERE route=$1 AND principal_id=$2', [
    routeOf(principalId),
    principalId,
  ]);
  await pool.query('DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2', [routeOf(actorId), actorId]);
  await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [routeOf(actorId), actorId]);
  await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [routeOf(principalId), principalId]);
  await pool.end();
});

test('fresh Bearer authentication charges the original verifier and exact native account and assignment reads', async () => {
  const unknownKidToken = await token({}, audience, 'not-published');
  const unknownKidDeadline = Date.now() + 5000;
  const unknownKidAccounting = accounting(unknownKidDeadline);
  await expect(
    observeActor(derived, bearer(unknownKidToken), {
      pool,
      deadline: unknownKidDeadline,
      work: unknownKidAccounting.work,
    }),
  ).rejects.toMatchObject({ status: 401, challenge: 'Bearer error="invalid_token"' });
  expect(fetches).toBe(2);
  expect(unknownKidAccounting.reservations).toHaveLength(1);
  expect(unknownKidAccounting.reservations[0]).toMatchObject({
    operation: 'access.authenticate',
    actual: unknownKidAccounting.work.usage(),
  });
  expect(unknownKidAccounting.work.usage()).toMatchObject({ points: 3, keys: 2, rows: 2 });
  expect(JSON.stringify(unknownKidAccounting.reservations)).not.toContain(unknownKidToken);

  const directToken = await token();
  const directDeadline = Date.now() + 5000;
  const directAccounting = accounting(directDeadline);
  statements.length = 0;
  const actor = await observeActor(derived, bearer(directToken), {
    pool,
    deadline: directDeadline,
    work: directAccounting.work,
  });
  expect(actor).toMatchObject({ kind: 'account', accountId: actorId, requestedBy: null });
  expect(statements).toHaveLength(1);
  expect(statements[0]).toContain('access.account');
  expect(fetches).toBe(2);
  expect(directAccounting.reservations).toHaveLength(1);
  expect(directAccounting.reservations[0]).toMatchObject({
    operation: 'access.authenticate',
    kind: 'owner',
    bound: authenticationWorkBound(directToken),
    actual: directAccounting.work.usage(),
  });
  for (const axis of Object.keys(EMPTY_ACCESS_WORK) as (keyof AccessWork)[]) {
    expect(Number.isSafeInteger(directAccounting.reservations[0]!.actual![axis])).toBe(true);
    expect(directAccounting.reservations[0]!.actual![axis]).toBeLessThanOrEqual(
      directAccounting.reservations[0]!.bound[axis],
    );
  }
  expect(JSON.stringify(directAccounting.reservations)).not.toContain(directToken);
  expect(JSON.stringify(directAccounting.reservations)).not.toContain(actorId);

  const privateEvidence = await access.prepare!(
    actor,
    'account:manage',
    { route: routeOf(actorId)!, id: actorId },
    {
      pool,
      deadline: Date.now() + 5000,
    },
  );
  expect(privateEvidence).not.toBeNull();
  expect(
    await access.prepare!(
      { ...actor },
      'account:manage',
      { route: routeOf(actorId)!, id: actorId },
      {
        pool,
        deadline: Date.now() + 5000,
      },
    ),
  ).toBeNull();

  const reference = `urn:rezics:request:${principalId}:${requestId}`;
  const delegatedToken = await token({ requested_by: reference });
  const delegatedDeadline = Date.now() + 5000;
  const delegatedAccounting = accounting(delegatedDeadline);
  statements.length = 0;
  const delegated = await observeActor(derived, bearer(delegatedToken), {
    pool,
    deadline: delegatedDeadline,
    work: delegatedAccounting.work,
  });
  expect(delegated).toMatchObject({ kind: 'account', accountId: actorId, requestedBy: reference });
  expect(statements).toHaveLength(2);
  expect(statements[0]).toContain('access.account');
  expect(statements[1]).toContain('principal_assignment');
  expect(fetches).toBe(2);
  expect(delegatedAccounting.reservations[0]).toMatchObject({
    operation: 'access.authenticate',
    bound: authenticationWorkBound(delegatedToken),
    actual: delegatedAccounting.work.usage(),
  });
  expect(delegatedAccounting.work.usage().rows).toBe(4);
  expect(JSON.stringify(delegatedAccounting.reservations)).not.toContain(reference);
  expect(JSON.stringify(delegatedAccounting.reservations)).not.toContain(delegatedToken);
});

test('ordinary Bearer verification reuses the public key set without copying it for accounting', async () => {
  const value = await token();
  const verify = () => actorOf(access, bearer(value), { pool, deadline: Date.now() + 5000 });
  await verify();
  const count = fetches;
  const copies = spyOn(globalThis, 'structuredClone');
  try {
    expect(await verify()).toMatchObject({ kind: 'account', accountId: actorId });
    expect(fetches).toBe(count);
    const snapshots = copies.mock.calls.filter(
      ([input]) => typeof input === 'object' && input !== null && 'keys' in input && Array.isArray(input.keys),
    );
    expect(snapshots).toHaveLength(0);
  } finally {
    copies.mockRestore();
  }
});

test('a warm verified Bearer skips key selection while reading the current account floor', async () => {
  const revocable = newId(0x4a31);
  const route = routeOf(revocable);
  const value = await token({ sub: revocable });
  const verify = async () => {
    const deadline = Date.now() + 5000;
    const meter = accounting(deadline);
    const result = await observeActor(derived, bearer(value), { pool, deadline, work: meter.work });
    return { result, work: meter.work.usage() };
  };
  await pool.query(
    `INSERT INTO access.account
     (route,account_id,kind,state,transaction_id,membership_inverse_complete)
     VALUES ($1,$2,'actor','active',$2,true)`,
    [route, revocable],
  );
  try {
    const cold = await verify();
    const count = fetches;
    statements.length = 0;
    const warm = await verify();
    expect(warm.result).toEqual(cold.result);
    expect(warm.result).not.toBe(cold.result);
    expect(warm.work.keys).toBe(cold.work.keys - 1);
    expect(fetches).toBe(count);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('access.account');
    await pool.query('UPDATE access.account SET minimum_authn_epoch=2 WHERE route=$1 AND account_id=$2', [
      route,
      revocable,
    ]);
    statements.length = 0;
    await expect(verify()).rejects.toMatchObject({ status: 401 });
    expect(statements).toHaveLength(1);
    expect(fetches).toBe(count);
  } finally {
    await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [route, revocable]);
  }
});

test('invalid and unresolved delegated Bearers settle their reached reads without exposing identity', async () => {
  const invalidToken = await token({}, 'https://wrong-audience.authentication-work.test');
  const invalidDeadline = Date.now() + 5000;
  const invalidAccounting = accounting(invalidDeadline);
  statements.length = 0;
  await expect(
    observeActor(derived, bearer(invalidToken), {
      pool,
      deadline: invalidDeadline,
      work: invalidAccounting.work,
    }),
  ).rejects.toMatchObject({ status: 401, challenge: 'Bearer error="invalid_token"' });
  expect(statements).toHaveLength(0);
  expect(invalidAccounting.reservations).toHaveLength(1);
  expect(invalidAccounting.reservations[0]!.actual).toEqual(invalidAccounting.work.usage());

  const absentReference = `urn:rezics:request:${principalId}:${newId(0x4a32)}`;
  const unresolvedToken = await token({ requested_by: absentReference });
  const unresolvedDeadline = Date.now() + 5000;
  const unresolvedAccounting = accounting(unresolvedDeadline);
  statements.length = 0;
  await expect(
    observeActor(derived, bearer(unresolvedToken), {
      pool,
      deadline: unresolvedDeadline,
      work: unresolvedAccounting.work,
    }),
  ).rejects.toMatchObject({ status: 401, challenge: 'Bearer error="invalid_token"' });
  expect(statements).toHaveLength(2);
  expect(unresolvedAccounting.work.usage().emptySeeks).toBeGreaterThan(0);
  expect(unresolvedAccounting.reservations[0]!.actual).toEqual(unresolvedAccounting.work.usage());
  expect(JSON.stringify(unresolvedAccounting.reservations)).not.toContain(absentReference);
});

test('metered original authentication keeps suspended-account denial after charging its anchored read', async () => {
  const value = await token();
  const deadline = Date.now() + 5000;
  const metered = accounting(deadline);
  statements.length = 0;
  try {
    await pool.query('UPDATE access.account SET state = $3 WHERE route = $1 AND account_id = $2', [
      routeOf(actorId),
      actorId,
      'suspended',
    ]);
    await expect(observeActor(derived, bearer(value), { pool, deadline, work: metered.work })).rejects.toMatchObject({
      code: 'account_suspended',
    });
    expect(PROBLEMS.account_suspended.status).toBe(403);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('access.account');
    expect(metered.reservations).toHaveLength(1);
    expect(metered.reservations[0]).toMatchObject({
      operation: 'access.authenticate',
      bound: authenticationWorkBound(value),
      actual: metered.work.usage(),
    });
    expect(metered.work.usage().rows).toBe(2);
    expect(JSON.stringify(metered.reservations)).not.toContain(value);
    expect(JSON.stringify(metered.reservations)).not.toContain(actorId);
  } finally {
    await pool.query('UPDATE access.account SET state = $3 WHERE route = $1 AND account_id = $2', [
      routeOf(actorId),
      actorId,
      'active',
    ]);
  }
});

test('a dispatched account-read failure burns the original finite authentication declaration', async () => {
  const failingAccess = deriveAccess(
    createAccess({
      actions,
      auth: {
        issuer,
        audience,
        jwksUrl: `${issuer}/.well-known/jwks.json`,
        async fetch() {
          fetches++;
          return Response.json({ keys: [jwk] });
        },
      },
    }),
    {},
  );
  const value = await token();
  const deadline = Date.now() + 5000;
  const metered = accounting(deadline);
  const bound = authenticationWorkBound(value);
  await expect(
    withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query: (sql, _operands, dispatch) => {
          if (sql.includes('FROM access.account')) throw new Error('account read unavailable');
          return dispatch();
        },
      },
      () => actorOf(failingAccess, bearer(value), { pool, deadline, work: metered.work }),
    ),
  ).rejects.toMatchObject({ name: 'AccessUnavailableError', reason: 'overloaded' });
  expect(metered.reservations).toHaveLength(1);
  expect(metered.reservations[0]).toMatchObject({ operation: 'access.authenticate', bound, actual: bound });
  expect(metered.work.usage()).toEqual(bound);
  expect(JSON.stringify(metered.reservations)).not.toContain(value);
});

test('custom authenticate callbacks remain unavailable when a request supplies accounting', async () => {
  let invoked = false;
  const custom = {
    async authenticate() {
      invoked = true;
      return { kind: 'account', accountId: actorId, clientId: 'web', scopes: [], requestedBy: null, authnEpoch: 1 };
    },
    async authorize() {
      return false;
    },
  } as Access;
  const deadline = Date.now() + 5000;
  const metered = accounting(deadline);
  await expect(actorOf(custom, bearer(await token()), { pool, deadline, work: metered.work })).rejects.toBeInstanceOf(
    AccessWorkUnavailableError(),
  );
  expect(invoked).toBe(false);
  expect(metered.reservations).toEqual([]);
});

test('the original producer refuses a caller deadline that differs from its Access frame before dispatch', async () => {
  const value = await token();
  const frameDeadline = Date.now() + 5000;
  const metered = accounting(frameDeadline);
  const fetchCount = fetches;
  await expect(
    observeActor(derived, bearer(value), {
      pool,
      deadline: frameDeadline + 1,
      work: metered.work,
    }),
  ).rejects.toBeInstanceOf(AccessWorkUnavailableError());
  expect(fetches).toBe(fetchCount);
  expect(metered.reservations).toEqual([]);
});

test('Library device authentication requires a fresh issuer verdict even with a cached JWT signature', async () => {
  let status = 204;
  let verdict = 'active';
  let calls = 0;
  const launcher = createAccess({
    actions,
    auth: {
      issuer,
      audience,
      jwksUrl: issuer + '/.well-known/jwks.json',
      fetch: async () => Response.json({ keys: [jwk] }),
      async deviceStatusFetch(request) {
        calls++;
        expect(request.url).toBe(issuer + '/device/status');
        expect(request.method).toBe('POST');
        expect(request.redirect).toBe('error');
        expect(request.credentials).toBe('omit');
        const text = await request.text();
        expect(text.includes(actorId)).toBe(false);
        expect(text.includes('test-session')).toBe(false);
        return new Response(null, { status, headers: { 'x-rezics-device-status': verdict } });
      },
    },
  });
  const key = await createProofKey();
  const fields = {
    cnf: { jkt: await calculateJwkThumbprint(key) },
    client_id: 'rezics-library',
    scope: 'library_entry:list',
    sid: 'test-session',
    grant_id: 'X'.repeat(43),
    device_check: 'Y'.repeat(43),
  };
  const value = await token(fields);
  const url = new URL('/v1/libraryEntries?view=FULL', audience);
  const authenticate = async (value: string, proof?: string) => {
    const deadline = Date.now() + 5000;
    const request = new Request(url, {
      headers: { authorization: 'DPoP ' + value, dpop: proof ?? (await signDPoP(key, 'GET', url, value)) },
    });
    return observeActor(launcher, request, { pool, deadline, work: accounting(deadline).work });
  };
  await expect(observeActor(launcher, bearer(value), { pool, deadline: Date.now() + 5000 })).rejects.toMatchObject({
    status: 401,
  });
  const { d: _private, ...jwkPublic } = key;
  const payload = decodeJwt(await signDPoP(key, 'GET', url, value));
  const withClaims = async (fields: Record<string, unknown>) =>
    new SignJWT({ ...payload, ...fields })
      .setProtectedHeader({ alg: 'ES256', typ: 'dpop+jwt', jwk: jwkPublic })
      .sign(await importJWK(key, 'ES256'));
  for (const proof of [
    await withClaims({ iat: Math.floor(Date.now() / 1000) - 61 }),
    await withClaims({ iat: Math.floor(Date.now() / 1000) + 120 }),
    await withClaims({ jti: '' }),
    await signDPoP(key, 'POST', url, value),
    await signDPoP(key, 'GET', new URL('/v1/other', url), value),
    await signDPoP(key, 'GET', url, 'another.access.token'),
    await signDPoP(key, 'GET', url),
    await signDPoP(await createProofKey(), 'GET', url, value),
  ])
    await expect(authenticate(value, proof)).rejects.toMatchObject({ status: 401 });
  for (const malformed of [{ device_check: null }, { scope: 'account:manage' }, { sid: '' }])
    await expect(authenticate(await token({ ...fields, ...malformed }))).rejects.toMatchObject({ status: 401 });
  expect(calls).toBe(0);
  expect(await authenticate(value)).toMatchObject({ accountId: actorId });
  status = 401;
  await expect(authenticate(value)).rejects.toMatchObject({ status: 401 });
  status = 503;
  await expect(authenticate(value)).rejects.toMatchObject({ reason: 'overloaded' });
  status = 204;
  verdict = '';
  await expect(authenticate(value)).rejects.toMatchObject({ reason: 'overloaded' });
  expect(calls).toBe(4);
});
