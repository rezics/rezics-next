import { afterAll, expect, test } from 'bun:test';
import { SignJWT, generateKeyPair, exportJWK } from 'jose';
import { DEVICE_AUTHORIZATION_CLIENT_ID } from '@rezics/auth-contract';
import {
  clearApplicationData,
  createKernelClient,
  exportApplicationData,
  listApplicationData,
  readApplicationData,
  writeApplicationData,
  type ApplicationDataValues,
} from '@rezics/client';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAccess } from '../../src/access/index.ts';
import { createLifecycleCommands, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const pool = createPool(process.env.DATABASE_URL!);
afterAll(() => pool.end());
const pair = await generateKeyPair('ES256');
const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'app-data', alg: 'ES256' };
const auth = {
  issuer: 'https://data.test',
  audience: 'https://api.test',
  jwksUrl: 'https://data.test/jwks',
  fetch: async () => Response.json({ keys: [jwk] }),
  deviceStatusFetch: async () => new Response(null, { status: 204, headers: { 'x-rezics-device-status': 'active' } }),
};
const kernel = createKernel({
  pool,
  routeKey: new Uint8Array(32).fill(63),
  receiptKeys: testReceiptKeys(),
  access: (config) => createAccess({ ...config, auth }),
  writeRate: createWriteRateLimiter({
    secret: 'application-data-write-rate-secret-32bytes',
    overrides: JSON.stringify({ 'new-account': { write: { maximum: 1000, seconds: 3600 } } }),
  }),
});
const grant = 'gate:application_data';
const settings = { kind: 'settings', id: 'default' } as const;
const settingsValue: ApplicationDataValues['settings'] = {
  favoriteExtensions: ['local.favorite'],
  overlay: { enabled: true, shortcut: 'ctrl-shift-f9' },
};
const uuid = () => crypto.randomUUID();

async function person(admitted = true) {
  const id = newId(0x7315);
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id,authn_fenced,minimum_authn_epoch,membership_inverse_complete)
    VALUES ($1,$2,'actor','active',$2,false,1,true)`,
    [routeOf(id), id],
  );
  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, id, [admitted ? grant : 'gate:any']);
  return id;
}

async function device(
  accountId: string,
  scope = 'app_data:read app_data:write',
  clientId: string = DEVICE_AUTHORIZATION_CLIENT_ID,
) {
  const bearer = await new SignJWT({
    client_id: clientId,
    scope,
    authn_epoch: 1,
    auth_time: Math.floor(Date.now() / 1000),
    amr: ['pwd'],
    grant_id: 'd'.repeat(43),
    device_check: 'p'.repeat(43),
    sid: uuid(),
  })
    .setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'at+jwt' })
    .setIssuer(auth.issuer)
    .setAudience(auth.audience)
    .setSubject(accountId)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(pair.privateKey);
  return createKernelClient(auth.audience, {
    headers: { authorization: 'Bearer ' + bearer },
    fetch: (async (input, init) => {
      const response = await kernel.handle(new Request(input, init));
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      return response;
    }) as typeof fetch,
  });
}

const createSettings = () => ({ ...settings, generation: 0, expectedRevision: 0, value: settingsValue, key: uuid() });

test('the direct product gate, application client, account and separate scopes are checked even on replay', async () => {
  const id = await person(false);
  const home = await device(id);
  const initial = createSettings();
  await expect(readApplicationData(home, id, settings)).rejects.toMatchObject({ status: 403 });
  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, id, [grant]);
  const foreign = await person();
  await expect(writeApplicationData(home, foreign, initial)).rejects.toMatchObject({ status: 403 });
  await expect(readApplicationData(home, foreign, settings)).rejects.toMatchObject({ status: 403 });
  await expect(readApplicationData(await device(id, 'app_data:read', 'other-app'), id, settings)).rejects.toMatchObject(
    { status: 403 },
  );
  const reader = await device(id, 'app_data:read');
  expect(await readApplicationData(reader, id, settings)).toEqual({
    ...settings,
    generation: 0,
    revision: 0,
    value: null,
    writable: false,
  });
  await expect(writeApplicationData(reader, id, initial)).rejects.toMatchObject({ status: 403 });
  const writer = await device(id, 'app_data:write');
  await expect(listApplicationData(writer, id)).rejects.toMatchObject({ status: 403 });
  const result = await writeApplicationData(writer, id, initial);
  expect(result.revision).toBe(1);
  expect(await readApplicationData(home, id, settings)).toEqual({ ...result, writable: true });
  expect((await listApplicationData(await device(foreign), foreign)).items).toEqual([]);
  await pool.query('DELETE FROM access.resource_grant WHERE subject_id=$1 AND action=$2', [id, grant]);
  await expect(writeApplicationData(home, id, initial)).rejects.toMatchObject({ status: 403 });
});

test('the declared kind controls admission, and clear and export act on one application only', async () => {
  const id = await person();
  const client = await device(id);
  const endpoint = client.accounts({ accountId: id })['application-data'].launcher({ kind: 'settings' })({
    id: 'default',
  });
  const options = { headers: { 'idempotency-key': JSON.stringify(uuid()) } };
  const invalid = await endpoint.put({ generation: 0, expectedRevision: 0, value: { sources: [] } }, options);
  expect(invalid.status).toBe(400);
  const extra = { ...settingsValue, token: 'private' };
  expect((await endpoint.put({ generation: 0, expectedRevision: 0, value: extra }, options)).status).toBe(400);
  const record = await writeApplicationData(client, id, createSettings());
  await pool.query(
    `INSERT INTO application_data.namespace (route, account_id, app, change_no, record_count, used_bytes)
     VALUES ($1,$2,'another',1,1,2)`,
    [routeOf(id), id],
  );
  await pool.query(
    `INSERT INTO application_data.record (route, account_id, app, kind, record_id, revision, value, bytes, change_no)
     VALUES ($1,$2,'another','settings','default',1,'{}',2,1)`,
    [routeOf(id), id],
  );
  expect((await readApplicationData(client, id, settings)).value).toEqual(record.value);
  const page = await exportApplicationData(client, id);
  expect(page.items).toEqual([record]);
  await clearApplicationData(client, id, { cursor: page.cursor, key: uuid() });
  const remaining = await pool.query('SELECT app,value FROM application_data.record WHERE account_id=$1', [id]);
  expect(remaining.rows).toEqual([{ app: 'another', value: {} }]);
});

test('pages advance numerically from single to double digits without skipping changes', async () => {
  const id = await person();
  const client = await device(id);
  const keys: string[] = [];
  for (let i = 1; i <= 11; i++) {
    const key = uuid();
    await writeApplicationData(client, id, {
      kind: 'journal',
      id: key,
      value: null,
      generation: 0,
      expectedRevision: 0,
      key: uuid(),
    });
    keys.push(key);
  }
  const page = await listApplicationData(client, id, { limit: 9 });
  expect(page.items.map((item) => item.id)).toEqual(keys.slice(0, 9));
  const next = await listApplicationData(client, id, { cursor: page.cursor });
  expect(next.items.map((item) => item.id)).toEqual(keys.slice(9));
  expect(next.hasMore).toBe(false);
});

test('editions, account preferences and settings advance independently, with repeatable acknowledgements and tombstones', async () => {
  const id = await person();
  const home = await device(id),
    away = await device(id);
  const upload = createSettings();
  const first = await writeApplicationData(home, id, upload);
  const cursor = (await listApplicationData(away, id)).cursor;
  const subjectId = newId(0x7324);
  const profile = {
    kind: 'profile' as const,
    generation: 0,
    expectedRevision: 0,
    value: { label: 'Night', kind: 'visual-novel' as const, subjectId, edition: 'JP', patch: '' },
  };
  const jp = await writeApplicationData(home, id, { ...profile, id: uuid(), key: uuid() });
  const en = await writeApplicationData(away, id, {
    ...profile,
    id: uuid(),
    key: uuid(),
    value: { ...profile.value, edition: 'EN' },
  });
  expect(jp.revision).toBe(en.revision);
  expect((await pool.query('SELECT version FROM access.account_preferences WHERE account_id=$1', [id])).rows).toEqual(
    [],
  );
  const stale = { ...upload, key: uuid(), value: null };
  await expect(writeApplicationData(away, id, stale)).rejects.toMatchObject({ status: 409 });
  const deleted = await writeApplicationData(away, id, { ...stale, expectedRevision: first.revision });
  expect(deleted).toEqual({ ...settings, generation: 0, revision: 2, value: null });
  expect(await writeApplicationData(home, id, upload)).toEqual(first);
  await expect(writeApplicationData(home, id, { ...upload, value: null })).rejects.toMatchObject({ status: 422 });
  expect(await readApplicationData(away, id, settings)).toEqual({ ...deleted, writable: true });
  const page = await listApplicationData(away, id, { cursor, limit: 2 });
  expect(page.items).toEqual([jp, en]);
  expect(page.hasMore).toBe(true);
  const tail = await listApplicationData(away, id, { cursor: page.cursor });
  expect(tail.items).toEqual([deleted]);
  expect((await listApplicationData(away, id, { cursor: tail.cursor })).items).toEqual([]);
  const other = await person();
  await expect(listApplicationData(await device(other), other, { cursor })).rejects.toMatchObject({ status: 400 });
});

test('an export is one consistent review, and clear invalidates even a queued create of an absent key', async () => {
  const id = await person();
  const client = await device(id);
  const initial = createSettings();
  await writeApplicationData(client, id, initial);
  const journal = {
    kind: 'journal' as const,
    id: uuid(),
    generation: 0,
    expectedRevision: 0,
    key: uuid(),
    value: { status: 'reading' as const, rating: null, routes: [], notes: 'private-' + uuid() },
  };
  await writeApplicationData(client, id, journal);
  const partial = await exportApplicationData(client, id, { limit: 1 });
  await expect(clearApplicationData(client, id, { cursor: partial.cursor, key: uuid() })).rejects.toMatchObject({
    status: 409,
  });
  const reviewed = await exportApplicationData(client, id);
  await writeApplicationData(client, id, { ...initial, expectedRevision: 1, key: uuid(), value: null });
  await expect(exportApplicationData(client, id, { cursor: partial.cursor })).rejects.toMatchObject({ status: 409 });
  await expect(clearApplicationData(client, id, { cursor: reviewed.cursor, key: uuid() })).rejects.toMatchObject({
    status: 409,
  });
  const clear = { cursor: (await exportApplicationData(client, id)).cursor, key: uuid() };
  expect(await clearApplicationData(client, id, clear)).toEqual({ generation: 1 });
  expect(await clearApplicationData(client, id, clear)).toEqual({ generation: 1 });
  await expect(writeApplicationData(client, id, { ...journal, id: uuid(), key: uuid() })).rejects.toMatchObject({
    status: 409,
  });
  expect((await writeApplicationData(client, id, journal)).revision).toBe(1);
  expect((await listApplicationData(client, id)).items).toEqual([]);
  expect((await writeApplicationData(client, id, { ...initial, key: uuid(), generation: 1 })).revision).toBe(1);
  const receipts = await pool.query('SELECT response FROM core.receipt WHERE principal_id=$1', [id]);
  expect(JSON.stringify(receipts.rows)).not.toContain(journal.value.notes);
  expect(JSON.stringify(receipts.rows)).not.toContain(journal.id);
  const events = await pool.query(
    "SELECT subject,data FROM core.outbox WHERE type='com.rezics.application-data.changed.v1'",
  );
  expect(events.rows.length).toBeGreaterThan(0);
  for (const row of events.rows) expect(row.data).toEqual({});
});

test('only one concurrent edit of a record commits, quotas bound new keys and bytes, a damaged row fails closed', async () => {
  const id = await person();
  const client = await device(id);
  const results = await Promise.allSettled([
    writeApplicationData(client, id, createSettings()),
    writeApplicationData(client, id, createSettings()),
  ]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
  const sources = {
    kind: 'sources' as const,
    id: 'default',
    generation: 0,
    expectedRevision: 0,
    value: { sources: [] },
    key: uuid(),
  };
  await pool.query('UPDATE application_data.namespace SET record_count=4096 WHERE account_id=$1', [id]);
  await expect(writeApplicationData(client, id, sources)).rejects.toMatchObject({ status: 413 });
  await pool.query('UPDATE application_data.namespace SET record_count=1,used_bytes=8388608 WHERE account_id=$1', [id]);
  await expect(writeApplicationData(client, id, sources)).rejects.toMatchObject({ status: 413 });
  await pool.query('UPDATE application_data.record SET value=\'{"credentials":true}\' WHERE account_id=$1', [id]);
  await expect(readApplicationData(client, id, settings)).rejects.toMatchObject({ status: 503 });
  await expect(writeApplicationData(client, id, { ...createSettings(), expectedRevision: 1 })).rejects.toMatchObject({
    status: 503,
  });
});

test('account tombstone removes all app namespaces and their records while preserving another account', async () => {
  const id = await person(),
    other = await person();
  await writeApplicationData(await device(id), id, createSettings());
  await writeApplicationData(await device(other), other, createSettings());
  await pool.query("INSERT INTO application_data.namespace(route,account_id,app) VALUES($1,$2,'separate')", [
    routeOf(id),
    id,
  ]);
  await installIdentityGrants(pool, id, id, ['account:delete', 'account:read', 'account:update', 'account:manage']);
  const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });
  const context = { pool, deadline: Date.now() + 10000 };
  const actor = await authenticateAccount(access, context, {
    accountId: id,
    clientId: 'erasure',
    scopes: [...LIFECYCLE_ACTIONS.keys()],
  });
  await createLifecycleCommands({ pool, access }).tombstone({ ...context, actor }, { accountId: id, key: uuid() });
  expect((await pool.query('SELECT app FROM application_data.namespace WHERE account_id=$1', [id])).rows).toEqual([]);
  expect((await pool.query('SELECT value FROM application_data.record WHERE account_id=$1', [id])).rows).toEqual([]);
  expect((await readApplicationData(await device(other), other, settings)).value).toEqual(settingsValue);
});

test('a private Atlas journal is isolated from the Launcher and clearing fences stale playthroughs', async () => {
  const accountId = await person();
  const client = await device(accountId, 'app_data:read app_data:write', 'rezics-website');
  const launcher = await device(accountId);
  const web = client.accounts({ accountId })['application-data'].atlas.exploration;
  const other = await person();
  expect((await client.accounts({ accountId: other })['application-data'].atlas.exploration.get()).status).toBe(403);
  expect((await launcher.accounts({ accountId })['application-data'].atlas.exploration.get()).status).toBe(403);
  expect((await web.get()).data).toEqual({ value: null, generation: 0, revision: 0, writable: true });
  const run = {
    atlasId: uuid(),
    id: 'default',
    label: 'First run',
    profile: '',
    gameVersion: '',
    mod: '',
    save: '',
    targets: [{ target: 'shared:hall', visited: true, note: 'Take the stairs' }],
  };
  const body = { generation: 0, expectedRevision: 0, value: { runs: [run] } };
  const options = () => ({ headers: { 'idempotency-key': JSON.stringify(uuid()) } });
  const attempt = options();
  expect((await web.put(body, attempt)).data).toEqual({ generation: 0, revision: 1 });
  expect((await web.put(body, attempt)).data).toEqual({ generation: 0, revision: 1 });
  expect((await web.get()).data?.value).toEqual(body.value);
  expect((await listApplicationData(launcher, accountId)).items).toEqual([]);
  await writeApplicationData(launcher, accountId, createSettings());
  expect((await web.put({ ...body, value: null }, options())).status).toBe(409);
  expect((await web.put({ ...body, expectedRevision: 1, value: { runs: [run, run] } }, options())).status).toBe(400);
  expect((await web.put({ ...body, expectedRevision: 1, value: null }, options())).data).toEqual({
    generation: 1,
    revision: 0,
  });
  expect((await web.put(body, options())).status).toBe(409);
  expect((await web.get()).data).toEqual({ value: null, generation: 1, revision: 0, writable: true });
  expect((await readApplicationData(launcher, accountId, settings)).value).toEqual(settingsValue);
});
