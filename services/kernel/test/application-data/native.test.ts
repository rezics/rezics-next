import { afterAll, expect, test } from 'bun:test';
import { firstPartyAuth as auth, firstPartyCredentials } from '../support/first-party-credentials.ts';
import { DEVICE_AUTHORIZATION_CLIENT_ID, WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import {
  clearApplicationData,
  exportApplicationData,
  listApplicationData,
  readApplicationData,
  readGameSave,
  writeApplicationData,
  writeGameSave,
  type ApplicationDataValues,
  type KernelClient,
} from '@rezics/client';
import { encodeVideoPosition, videoPositionId } from '@rezics/operations/account-sync';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAccess } from '../../src/access/index.ts';
import { createLifecycleCommands, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { encodeReceiptKey } from '../../src/command/receipt-key.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const pool = createPool(process.env.DATABASE_URL!);
afterAll(() => pool.end());
const receiptKeys = testReceiptKeys();
const kernel = createKernel({
  pool,
  routeKey: new Uint8Array(32).fill(63),
  receiptKeys,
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

const credential = firstPartyCredentials(kernel);
const device = (id: string, scope = 'app_data:read app_data:write') =>
  credential(id, scope, DEVICE_AUTHORIZATION_CLIENT_ID);
const gameScopes = 'game_save:read game_save:write';
const website = (id: string, scope = gameScopes) => credential(id, scope, WEBSITE_CLIENT_ID);
async function restoreTrash(accountId: string, kind: string, scope = 'app_data:read app_data:write') {
  await installIdentityGrants(pool, accountId, accountId, ['account:read', 'account:update']);
  const client = await website(accountId, scope + ' account:read account:update');
  const trash = client.accounts({ accountId }).trash;
  const items = (await trash.get({ query: {} })).data?.items ?? [];
  const ticket = items.find((row) => row.kind === kind)?.ticket;
  if (!ticket) throw new Error('Expected a recoverable item');
  return trash({ ticket }).restore.post(undefined, { headers: { 'idempotency-key': JSON.stringify(uuid()) } });
}

const createSave = (gameKey: string = uuid()) => ({
  gameKey,
  key: uuid(),
  generation: 0,
  expectedRevision: 0,
  value: { slots: [{ name: 'auto', data: 'cHJpdmF0ZQ==' }] },
});

async function exposedSaves(client: KernelClient) {
  const { data, status } = await client.platform.exposure.get();
  expect(status).toBe(200);
  return data!.admitted.filter((operation) => operation.startsWith('game_save.'));
}

const createSettings = () => ({ ...settings, generation: 0, expectedRevision: 0, value: settingsValue, key: uuid() });

async function expectPrivateChanges(
  accountId: string,
  app: 'launcher' | 'game_saves' | 'sync_video_positions',
  committedKeys: string[],
  privateValues: string[],
) {
  const kind = 'application_data.' + app;
  const principal = { kind: 'account', id: accountId } as const;
  const { rows } = await pool.query(
    `SELECT r.idempotency_key, r.response, e.event_count, e.type, e.subject, e.data
     FROM core.receipt r LEFT JOIN core.outbox e USING (partition_no, epoch, position)
     WHERE r.partition_no=$1 AND r.principal_kind='account' AND r.principal_id=$2 AND r.command_kind=$3`,
    [partitionOf(routeOf(accountId)!), accountId, kind],
  );
  // A replay keeps its first receipt. A missing event must leave the receipt visible to this check.
  expect(rows.map((row) => row.idempotency_key).sort()).toEqual(
    committedKeys.map((key) => encodeReceiptKey(receiptKeys, kind, principal, key)).sort(),
  );
  for (const row of rows) {
    expect(row.event_count).toBe(1);
    expect(row.type).toBe('com.rezics.application-data.changed.v1');
    expect(row.subject).toBeNull();
    expect(row.data).toEqual({});
  }
  const responses = JSON.stringify(rows.map((row) => row.response));
  for (const value of privateValues) expect(responses).not.toContain(value);
}

test('the direct product gate, application client, account and separate scopes are checked even on replay', async () => {
  const id = await person(false);
  const home = await device(id);
  const initial = createSettings();
  await expect(readApplicationData(home, id, settings)).rejects.toMatchObject({ status: 403 });
  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, id, [grant]);
  const foreign = await person();
  await expect(writeApplicationData(home, foreign, initial)).rejects.toMatchObject({ status: 403 });
  await expect(readApplicationData(home, foreign, settings)).rejects.toMatchObject({ status: 403 });
  await expect(
    readApplicationData(await credential(id, 'app_data:read', 'other-app'), id, settings),
  ).rejects.toMatchObject({ status: 403 });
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

test('the published application data header replays verbatim and the bare UUID is refused', async () => {
  const path = '/v1/accounts/{accountId}/application-data/launcher/{kind}/{id}';
  const parameters = committedOpenApi().paths[path]!.put!.parameters as {
    name: string;
    example: string;
    description: string;
  }[];
  const header = parameters.find(({ name }) => name === 'idempotency-key')!;
  expect(header.description).toContain('UUID');
  const id = await person();
  const client = await device(id);
  const endpoint = client.accounts({ accountId: id })['application-data'].launcher({ kind: 'settings' })({
    id: 'default',
  });
  const send = (value: string) =>
    endpoint.put(
      { generation: 0, expectedRevision: 0, value: settingsValue },
      { headers: { 'idempotency-key': value } },
    );
  const refusal = await send(JSON.parse(header.example));
  expect(refusal).toMatchObject({ status: 400, error: { value: { code: 'invalid_request' } } });
  const first = await send(header.example);
  expect(first).toMatchObject({ status: 200, data: { revision: 1 } });
  expect(await send(header.example)).toMatchObject({ status: 200, data: first.data });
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
  const game = createSave();
  const web = await website(id);
  const record = await writeApplicationData(client, id, { ...createSettings(), key: game.key });
  const receipt = await writeGameSave(web, id, game);
  expect((await readApplicationData(client, id, settings)).value).toEqual(record.value);
  const page = await exportApplicationData(client, id);
  expect(page.items).toEqual([record]);
  await clearApplicationData(client, id, { cursor: page.cursor, key: uuid() });
  const remaining = await pool.query(
    'SELECT app,value FROM application_data.record WHERE account_id=$1 AND deletion_id IS NULL',
    [id],
  );
  const snapshot = await pool.query(
    "SELECT value FROM application_data.record WHERE account_id=$1 AND app='launcher' AND deletion_id IS NOT NULL",
    [id],
  );
  expect(snapshot.rows).toEqual([{ value: record.value }]);
  expect(remaining.rows).toEqual([{ app: 'game_saves', value: game.value }]);
  expect(await readGameSave(web, id, game.gameKey)).toEqual({ ...receipt, value: game.value, writable: true });
  await installIdentityGrants(pool, id, id, ['account:read', 'account:update']);
  const account = await website(id, 'account:read account:update app_data:read app_data:write');
  const trash = account.accounts({ accountId: id }).trash;
  const ticket = (await trash.get({ query: {} })).data?.items[0]?.ticket;
  if (!ticket) throw new Error('Missing Launcher snapshot');
  expect((await trash({ ticket }).get()).data).toEqual({ title: 'Launcher' });
  await expect(readApplicationData(account, id, settings)).rejects.toMatchObject({ status: 403 });
  expect(
    (await trash({ ticket }).restore.post(undefined, { headers: { 'idempotency-key': JSON.stringify(uuid()) } }))
      .status,
  ).toBe(200);
  await expect(readApplicationData(account, id, settings)).rejects.toMatchObject({ status: 403 });
  expect((await readApplicationData(client, id, settings)).value).toEqual(record.value);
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
  const removal = { ...initial, expectedRevision: 1, key: uuid(), value: null };
  await writeApplicationData(client, id, removal);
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
  const recreated = { ...initial, key: uuid(), generation: 1 };
  expect((await writeApplicationData(client, id, recreated)).revision).toBe(1);
  await expectPrivateChanges(
    id,
    'launcher',
    [initial.key, journal.key, removal.key, clear.key, recreated.key],
    [journal.value.notes, journal.id],
  );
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
  const game = createSave();
  await writeGameSave(await website(id), id, game);
  await writeGameSave(await website(other), other, game);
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
  expect((await readGameSave(await website(other), other, game.gameKey)).value).toEqual(game.value);
});

test('only the directly admitted website owner discovers or uses each game operation, including retries', async () => {
  const id = await person(false);
  const game = createSave();
  const web = await website(id);
  expect(await exposedSaves(web)).toEqual([]);
  await expect(readGameSave(web, id, game.gameKey)).rejects.toMatchObject({ status: 403 });
  await expect(writeGameSave(web, id, game)).rejects.toMatchObject({ status: 403 });
  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, id, [grant]);

  const other = await person();
  await expect(readGameSave(web, other, game.gameKey)).rejects.toMatchObject({ status: 403 });
  await expect(writeGameSave(web, other, game)).rejects.toMatchObject({ status: 403 });
  const assignment = newId(routeOf(other)!);
  await pool.query(
    `INSERT INTO access.principal_assignment
       (route,principal_id,creator_principal_id,request_id,assigned_actor_id,valid,issued_valid,transaction_id)
     VALUES ($1,$2,$2,$3,$4,'(,)','(,)',$3)`,
    [routeOf(other), other, assignment, id],
  );
  const delegated = await credential(id, gameScopes, WEBSITE_CLIENT_ID, `urn:rezics:request:${other}:${assignment}`);
  const thirdParty = await credential(id, gameScopes, 'publisher');
  const wrongScopes = await website(id, 'app_data:read app_data:write');
  for (const denied of [delegated, thirdParty, wrongScopes, await device(id)]) {
    expect(await exposedSaves(denied)).toEqual([]);
    await expect(readGameSave(denied, id, game.gameKey)).rejects.toMatchObject({ status: 403 });
    await expect(writeGameSave(denied, id, game)).rejects.toMatchObject({ status: 403 });
  }
  await expect(readApplicationData(wrongScopes, id, settings)).rejects.toMatchObject({ status: 403 });
  const reader = await website(id, 'game_save:read');
  const writer = await website(id, 'game_save:write');
  expect(await exposedSaves(reader)).toEqual(['game_save.read']);
  expect(await exposedSaves(writer)).toEqual(['game_save.write']);
  expect(await readGameSave(reader, id, game.gameKey)).toEqual({
    generation: 0,
    revision: 0,
    value: null,
    writable: false,
  });
  await expect(writeGameSave(reader, id, game)).rejects.toMatchObject({ status: 403 });
  await expect(readGameSave(writer, id, game.gameKey)).rejects.toMatchObject({ status: 403 });
  expect(await writeGameSave(writer, id, game)).toEqual({ generation: 0, revision: 1 });
  expect((await readGameSave(web, id, game.gameKey)).writable).toBe(true);
  await pool.query('DELETE FROM access.resource_grant WHERE subject_id=$1 AND action=$2', [id, grant]);
  expect(await exposedSaves(web)).toEqual([]);
  await expect(writeGameSave(writer, id, game)).rejects.toMatchObject({ status: 403 });
  await expect(readGameSave(web, id, game.gameKey)).rejects.toMatchObject({ status: 403 });
});

test('game PUT validates the raw body and key and accounts for padding across all slots', async () => {
  const id = await person();
  const web = await website(id);
  const games = web.accounts({ accountId: id })['application-data']['game-saves'];
  const gameKey = 'c592ab51-b5a0-8f31-8b3e-6d067330307b';
  expect((await games({ gameKey: gameKey.toUpperCase() }).get()).status).toBe(400);
  const target = games({ gameKey });
  const options = () => ({ headers: { 'idempotency-key': JSON.stringify(uuid()) } });
  const base = { generation: 0, expectedRevision: 0 };
  const full = { name: 'large', data: 'AAAA'.repeat(32768) };
  const small = { name: 'small', data: 'AA==' };
  for (const value of [
    { slots: [] },
    { slots: [small], accountId: id },
    { slots: [{ ...small, manifest: 'rejected' }] },
    { slots: [small, { ...small, data: 'AQ==' }] },
    { slots: [{ ...small, data: 'AB==' }] },
    { slots: [full, small] },
  ]) {
    const response = await target.put({ ...base, value }, options());
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.error)).not.toContain(small.data);
  }
  const body = { ...base, value: { slots: [full] } };
  expect((await target.put(body, { headers: { 'idempotency-key': '"not-a-uuid"' } })).status).toBe(400);
  expect((await target.put(body, options())).data).toEqual({ generation: 0, revision: 1 });
  expect((await readGameSave(web, id, gameKey)).value).toEqual(body.value);
  await pool.query(
    "UPDATE application_data.namespace SET used_bytes=8388608 WHERE account_id=$1 AND app='game_saves'",
    [id],
  );
  await expect(writeGameSave(web, id, createSave())).rejects.toMatchObject({ status: 413 });
  expect((await writeApplicationData(await device(id), id, createSettings())).revision).toBe(1);
});

test('slots share a revision and replay never restores an erased save or affects another game', async () => {
  const id = await person();
  const web = await website(id);
  const game = createSave();
  const other = createSave();
  const first = await writeGameSave(web, id, game);
  expect(first).toEqual({ generation: 0, revision: 1 });
  await expect(writeGameSave(web, id, { ...other, key: game.key })).rejects.toMatchObject({ status: 422 });
  await expect(writeGameSave(web, id, { ...game, value: null })).rejects.toMatchObject({ status: 422 });
  await expect(writeGameSave(web, id, { ...other, generation: 1 })).rejects.toMatchObject({ status: 409 });
  await writeGameSave(web, id, other);
  const writers = ['east', 'west'].map((name) => ({
    ...game,
    expectedRevision: first.revision,
    key: uuid(),
    value: { slots: [...game.value.slots, { name, data: 'c2F2ZQ==' }] },
  }));
  const results = await Promise.allSettled(writers.map((input) => writeGameSave(web, id, input)));
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.find((result) => result.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
  const winner = writers[results.findIndex((result) => result.status === 'fulfilled')]!;
  const current = await readGameSave(web, id, game.gameKey);
  expect(current).toEqual({ generation: 0, revision: 2, value: winner.value, writable: true });
  const deletion = { ...game, key: uuid(), expectedRevision: current.revision, value: null };
  const deleted = await writeGameSave(web, id, deletion);
  expect(deleted).toEqual({ generation: 0, revision: 3 });
  expect(await writeGameSave(web, id, game)).toEqual(first);
  await expect(writeGameSave(web, id, { ...game, key: uuid() })).rejects.toMatchObject({ status: 409 });
  expect(await readGameSave(web, id, game.gameKey)).toEqual({ ...deleted, value: null, writable: true });
  expect((await readGameSave(web, id, other.gameKey)).value).toEqual(other.value);
  await expectPrivateChanges(
    id,
    'game_saves',
    [game.key, other.key, winner.key, deletion.key],
    [game.gameKey, game.value.slots[0]!.data],
  );
  await pool.query(
    `UPDATE application_data.record SET value='{"slots":[{"name":"auto","data":"Zh=="}]}'
     WHERE account_id=$1 AND app='game_saves' AND record_id=$2`,
    [id, other.gameKey],
  );
  await expect(readGameSave(web, id, other.gameKey)).rejects.toMatchObject({ status: 503 });
  await expect(writeGameSave(web, id, { ...other, expectedRevision: 1, key: uuid() })).rejects.toMatchObject({
    status: 503,
  });
});

test('a saved millisecond belongs to one account and cut, and a stale save cannot undo a clear', async () => {
  const accountId = await person();
  const client = await website(accountId, 'app_data:read app_data:write');
  const data = client.accounts({ accountId })['application-data'];
  const positions = data.sync({ area: 'video-positions' });
  const read = () => positions.get({ query: {} });
  const first = {
    subjectId: uuid(),
    timelineId: uuid(),
    title: 'Harbour Lights',
    positionMs: 42137,
    durationMs: 70000,
    savedAt: 1,
  };
  const recut = { ...first, timelineId: uuid(), positionMs: 123 };
  const id = await videoPositionId(accountId, first);
  const other = await videoPositionId(accountId, recut);
  const key = uuid();
  const save = (value: string | null, expectedRevision = 0, requestKey = uuid()) =>
    positions.put(
      { operation: 'save', generation: 0, changes: [{ id, expectedRevision, value }] },
      { headers: { 'idempotency-key': JSON.stringify(requestKey) } },
    );
  expect((await save(encodeVideoPosition(recut))).status).toBe(400);
  expect((await save(encodeVideoPosition({ ...first, positionMs: first.durationMs }))).status).toBe(400);
  expect((await save(JSON.stringify({ ...first, manifestUrl: 'private-handle' }))).status).toBe(400);
  const initial = encodeVideoPosition(first);
  expect((await save(initial, 0, key)).status).toBe(200);
  const secondKey = uuid();
  expect(
    (
      await positions.put(
        {
          operation: 'save',
          generation: 0,
          changes: [{ id: other, expectedRevision: 0, value: encodeVideoPosition(recut) }],
        },
        { headers: { 'idempotency-key': JSON.stringify(secondKey) } },
      )
    ).status,
  ).toBe(200);
  const foreign = await person();
  expect(
    (
      await client
        .accounts({ accountId: foreign })
        ['application-data'].sync({ area: 'video-positions' })
        .get({ query: {} })
    ).status,
  ).toBe(403);
  expect((await read()).data?.items).toEqual([
    { id, revision: 1, value: initial },
    { id: other, revision: 1, value: encodeVideoPosition(recut) },
  ]);
  const clearKey = uuid();
  expect((await save(null, 1, clearKey)).status).toBe(200);
  expect((await save(initial, 1)).status).toBe(409);
  expect((await save(initial, 0, key)).status).toBe(200);
  expect((await read()).data?.items).toEqual([
    { id: other, revision: 1, value: encodeVideoPosition(recut) },
    { id, revision: 2, value: null },
  ]);
  await expectPrivateChanges(accountId, 'sync_video_positions', [key, secondKey, clearKey], [first.title, id, other]);
  expect((await restoreTrash(accountId, 'application_record')).status).toBe(200);
  expect((await read()).data?.items).toContainEqual({ id, revision: 3, value: initial });
  expect((await save(null, 2)).status).toBe(409);
});

test('a private Atlas journal is isolated from the Launcher and clearing fences stale playthroughs', async () => {
  const accountId = await person();
  const client = await website(accountId, 'app_data:read app_data:write');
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
  expect((await restoreTrash(accountId, 'application_area')).status).toBe(200);
  expect((await web.get()).data).toEqual({ value: body.value, generation: 2, revision: 1, writable: true });
  expect((await web.put({ ...body, generation: 1 }, options())).status).toBe(409);
  expect((await readApplicationData(launcher, accountId, settings)).value).toEqual(settingsValue);
});

test('Gamebook replay and rewind keep both branches private and separate by publication', async () => {
  const accountId = await person(false);
  const catalogueId = newId(0x7315);
  const releaseId = newId(0x7315);
  const occurrenceId = newId(0x7315);
  const client = await website(accountId, 'progress_session:read progress_session:update');
  const endpoint = client.accounts({ accountId }).gamebooks({ catalogueId }).saves({ releaseId });
  const options = () => ({ headers: { 'idempotency-key': JSON.stringify(uuid()) } });
  const first = options();
  const entry = {
    parent: 0,
    chosenAt: occurrenceId,
    selected: ['option:' + 'c'.repeat(32)],
    position: { occurrenceId, point: 1 },
    returns: [],
    counters: [],
    ended: false,
  };
  const input = { generation: 0, expectedRevision: 0, change: { kind: 'visit' as const, visit: entry } };
  expect((await endpoint.put(input, first)).data).toEqual({ generation: 0, revision: 1 });
  expect((await endpoint.put(input, options())).status).toBe(409);
  const rewind = await endpoint.put(
    { generation: 0, expectedRevision: 1, change: { kind: 'revisit', step: 0 } },
    options(),
  );
  expect(rewind.data?.revision).toBe(2);
  const alternative = { ...entry, selected: ['option:' + 'd'.repeat(32)], ended: true };
  const fork = await endpoint.put(
    { ...input, expectedRevision: 2, change: { kind: 'visit', visit: alternative } },
    options(),
  );
  expect(fork.data?.revision).toBe(3);
  expect((await endpoint.put(input, first)).data?.revision).toBe(1);
  const saved = await endpoint.get({ query: { step: 1 } });
  expect(saved.data).toEqual({
    generation: 0,
    revision: 3,
    count: 2,
    cursor: 2,
    writable: true,
    first: 1,
    visits: [entry, alternative],
    endings: [2],
    lastRelease: releaseId,
  });
  const hintKeys = [
    entry.selected[0]!,
    'picked:' + occurrenceId + '/' + alternative.selected[0]!,
    'picked:' + newId(0x7315) + '/' + alternative.selected[0]!,
  ] as const;
  const hints = (revision: number) =>
    endpoint.hints.get({ query: { generation: 0, revision, keys: hintKeys.join(',') } });
  expect((await hints(3)).data?.chosen).toEqual([hintKeys[1]]);
  expect(
    (await endpoint.put({ generation: 0, expectedRevision: 3, change: { kind: 'revisit', step: 1 } }, options())).data
      ?.revision,
  ).toBe(4);
  expect((await hints(3)).status).toBe(409);
  expect((await hints(4)).data?.chosen).toEqual([hintKeys[0]]);
  const later = client
    .accounts({ accountId })
    .gamebooks({ catalogueId })
    .saves({ releaseId: newId(0x7315) });
  expect((await later.get({ query: {} })).data).toMatchObject({
    revision: 0,
    count: 0,
    visits: [],
    lastRelease: releaseId,
  });
  expect((await later.put(input, first)).status).toBe(422);
  const reader = await website(accountId, 'progress_session:read');
  const read = reader.accounts({ accountId }).gamebooks({ catalogueId }).saves({ releaseId });
  expect((await read.get({ query: {} })).data?.writable).toBe(false);
  expect((await read.put(input, first)).status).toBe(403);
  const other = await website(await person(false), 'progress_session:read');
  expect(
    (await other.accounts({ accountId }).gamebooks({ catalogueId }).saves({ releaseId }).get({ query: {} })).status,
  ).toBe(403);
});

test('Gamebook trials join across a page boundary and deletion cannot revive an erased route or invalidate a sibling', async () => {
  const accountId = await person(false);
  const catalogueId = newId(0x7315),
    releaseId = newId(0x7315);
  const books = (await website(accountId, 'progress_session:read progress_session:update')).accounts({
    accountId,
  }).gamebooks;
  const slot = books({ catalogueId }).saves({ releaseId });
  const sibling = books({ catalogueId }).saves({ releaseId: newId(0x7315) });
  const options = () => ({ headers: { 'idempotency-key': JSON.stringify(uuid()) } });
  const visit = {
    parent: 0,
    position: { occurrenceId: newId(0x7315), point: 1 },
    returns: [],
    selected: ['option:' + '1'.repeat(32)],
    counters: [],
    ended: false,
  };
  const fresh = { generation: 0, expectedRevision: 0, change: { kind: 'visit' as const, visit } };
  await sibling.put(fresh, options());
  await slot.put(fresh, options());
  const trial = {
    cursor: 9,
    visits: Array.from({ length: 9 }, (_, i) => ({ ...visit, parent: i })),
    markers: [{ step: 1, name: 'Quay' }],
    endings: [9],
  };
  const add = { generation: 0, expectedRevision: 1, language: 'zh-Hans', change: { kind: 'import' as const, trial } };
  const retry = options();
  expect((await slot.put(add, retry)).data?.revision).toBe(2);
  expect((await slot.put(add, retry)).data?.revision).toBe(2);
  expect((await slot.get({ query: {} })).data).toMatchObject({
    cursor: 10,
    first: 9,
    endings: [10],
    markers: [{ step: 2, name: 'Quay' }],
    visits: [{ parent: 8 }, { parent: 9 }],
  });
  expect((await slot.get({ query: { step: 2 } })).data?.visits[1]?.parent).toBe(0);
  const saved = await books.get({ query: {} });
  expect(saved.data?.items[0]).toMatchObject({ releaseId, cursor: 10, count: 10, bookmarks: 1, language: 'zh-Hans' });
  expect(JSON.stringify(saved.data)).not.toContain('Quay');
  const erase = { generation: 0, expectedRevision: 2, change: { kind: 'trash' as const } };
  const deletion = options();
  expect((await slot.put(erase, deletion)).data).toEqual({ generation: 1, revision: 0 });
  expect((await slot.put(erase, deletion)).data).toEqual({ generation: 1, revision: 0 });
  expect((await slot.put(fresh, options())).status).toBe(409);
  expect((await slot.get({ query: {} })).data).toMatchObject({ generation: 1, revision: 0, count: 0, visits: [] });
  const archived = await pool.query(
    "SELECT kind,deletion_id FROM application_data.record WHERE account_id=$1 AND app='gamebook' AND deletion_id IS NOT NULL ORDER BY kind",
    [accountId],
  );
  expect(archived.rows.map((row) => row.kind)).toEqual(['head', 'page', 'page']);
  expect(new Set(archived.rows.map((row) => row.deletion_id)).size).toBe(1);
  const after = await books.get({ query: {} });
  expect(after.data?.items).toHaveLength(1);
  expect(after.data!.usedBytes).toBeLessThan(saved.data!.usedBytes);
  expect(
    (
      await sibling.put(
        { generation: 0, expectedRevision: 1, change: { kind: 'marker', step: 1, name: 'Still here' } },
        options(),
      )
    ).data?.revision,
  ).toBe(2);
  const opening = { cursor: 0, visits: [], markers: [{ step: 0, name: 'Opening bell' }] };
  const claim = { generation: 1, expectedRevision: 0, change: { kind: 'import' as const, trial: opening } };
  expect((await slot.put(claim, options())).data).toEqual({ generation: 1, revision: 1 });
  expect((await restoreTrash(accountId, 'gamebook_save', 'progress_session:read progress_session:update')).status).toBe(
    409,
  );
  expect((await slot.get({ query: {} })).data).toMatchObject({ ...opening, count: 0, first: 0 });
});

test('Gamebook clue lookup ignores 896 abandoned visits and a full quota rolls the entire import back', async () => {
  const accountId = await person(false);
  const occurrenceId = newId(0x7315);
  const books = (await website(accountId, 'progress_session:read progress_session:update')).accounts({
    accountId,
  }).gamebooks;
  const slot = books({ catalogueId: newId(0x7315) }).saves({ releaseId: newId(0x7315) });
  const options = () => ({ headers: { 'idempotency-key': JSON.stringify(uuid()) } });
  const signal = (n: number) => 'option:' + n.toString(16).padStart(32, '0');
  const exact = (n: number) => 'picked:' + occurrenceId + '/' + signal(n);
  const append = (expectedRevision: number) =>
    slot.put(
      {
        generation: 0,
        expectedRevision,
        change: {
          kind: 'import',
          trial: {
            cursor: 128,
            visits: Array.from({ length: 128 }, (_, parent) => ({
              parent,
              chosenAt: occurrenceId,
              position: { occurrenceId, point: 0 },
              returns: [],
              counters: [],
              selected: [signal(parent ? 0 : expectedRevision + 1)],
              ended: false,
            })),
          },
        },
      },
      options(),
    );
  for (let n = 0; n < 8; n++) expect((await append(n)).data?.revision).toBe(n + 1);
  const hints = (revision: number) =>
    slot.hints.get({
      query: {
        generation: 0,
        revision,
        keys: Array.from({ length: 24 }, (_, i) => exact(i + 1)).join(','),
      },
    });
  expect((await hints(8)).data?.chosen).toEqual([exact(8)]);
  const absent = await slot.hints.get({ query: { generation: 0, revision: 8, keys: exact(25) } });
  expect(absent.data).toEqual({ chosen: [], writable: true });
  expect(
    (await slot.put({ generation: 0, expectedRevision: 8, change: { kind: 'revisit', step: 128 } }, options())).data
      ?.revision,
  ).toBe(9);
  expect((await hints(9)).data?.chosen).toEqual([exact(1)]);
  // The first page fits, the second does not. Both page writes and the new head must roll back together.
  await pool.query("UPDATE application_data.namespace SET record_count=4095 WHERE account_id=$1 AND app='gamebook'", [
    accountId,
  ]);
  expect((await append(9)).status).toBe(413);
  expect((await slot.get({ query: {} })).data).toMatchObject({ revision: 9, count: 1024, cursor: 128, first: 121 });
  expect((await hints(9)).data?.chosen).toEqual([exact(1)]);
  expect((await books.get({ query: {} })).data?.usedRecords).toBe(4095);
  // Another edition can consume the last free bytes after a rewind. A saved path still fits,
  // including the first explicit reading language and the longer active prefix.
  await pool.query("UPDATE application_data.namespace SET used_bytes=8388608 WHERE account_id=$1 AND app='gamebook'", [
    accountId,
  ]);
  const resumed = await slot.put(
    { generation: 0, expectedRevision: 9, language: 'zh-Hans', change: { kind: 'revisit', step: 1024 } },
    options(),
  );
  expect(resumed.data?.revision).toBe(10);
  expect((await hints(10)).data?.chosen).toEqual([exact(8)]);
  expect((await slot.get({ query: {} })).data).toMatchObject({
    count: 1024,
    cursor: 1024,
    first: 1017,
    language: 'zh-Hans',
  });
  expect((await books.get({ query: {} })).data?.usedBytes).toBe(8388608);
  const bookmark = await slot.put(
    { generation: 0, expectedRevision: 10, change: { kind: 'marker', step: 1024, name: 'Island' } },
    options(),
  );
  expect(bookmark.status).toBe(413);
  expect((await slot.get({ query: {} })).data).toMatchObject({ revision: 10, cursor: 1024 });
}, 30_000);
