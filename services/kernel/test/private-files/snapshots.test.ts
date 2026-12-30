import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import {
  beginPrivateFile,
  completePrivateFile,
  createKernelClient,
  deletePrivateFile,
  downloadPrivateFileChunk,
  listPrivateFiles,
  PRIVATE_FILE_CHUNK_BYTES,
  uploadPrivateFileChunk,
  type PrivateFileInput,
} from '@rezics/client';
import { advanceNativeErasure, NATIVE_ERASURE_GROUPS, openNativeErasure } from '../../src/access/erasure-native.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { createLifecycleCommands, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createRealAccess } from '../semantic/real-access.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

const accounts = { player: newId(121), other: newId(121), full: newId(122), paged: newId(124), erased: newId(123) };
const gate = 'gate:private_files';
const sha256 = (value: Buffer) => createHash('sha256').update(value).digest('hex');
const vn = (bytes: Buffer): PrivateFileInput => ({
  snapshotId: randomUUID(),
  profileId: randomUUID(),
  kind: 'vn-save',
  worldId: null,
  parentId: null,
  bytes: bytes.length,
  sha256: sha256(bytes),
});
async function fixture() {
  const db = await openGrowthDatabase();
  const access = await createRealAccess(db.pool, accounts, ['private_file:read', 'private_file:write']);
  for (const persona of ['player', 'full', 'erased', 'paged'] as const)
    await access.grant(PLATFORM_RESOURCE, persona, gate);
  const kernel = createKernel({
    pool: db.pool,
    access: access.access,
    routeKey: new Uint8Array(32).fill(7),
    receiptKeys: testReceiptKeys(),
    requestDeadlineMs: 30_000,
    writeRate: access.writeRate,
    ratePeer: () => '127.0.0.1',
  });
  const client = (bearer = access.bearer('player')) =>
    createKernelClient('https://kernel.test', {
      headers: { authorization: `Bearer ${bearer}` },
      fetch: (async (url, init) => {
        const response = await kernel.handle(new Request(url, init));
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        return response;
      }) as typeof fetch,
    });
  return { db, access, client };
}

let native: Awaited<ReturnType<typeof fixture>>;
beforeAll(async () => {
  native = await fixture();
}, 120_000);
afterAll(async () => native?.db.close());

test('the exact Global grant, scope and owner are independent and checked again on resume', async () => {
  const { access, client } = native;
  const { player, other } = accounts;
  await access.grant(PLATFORM_RESOURCE, 'other', 'gate:any');
  const outsider = client(access.bearer('other'));
  await expect(listPrivateFiles(outsider, other)).rejects.toMatchObject({ status: 403 });
  await access.grant(PLATFORM_RESOURCE, 'other', gate);
  expect((await listPrivateFiles(outsider, other)).snapshots).toEqual([]);
  await expect(listPrivateFiles(outsider, player)).rejects.toMatchObject({ status: 403 });
  const item = vn(Buffer.from('secret'));
  const readOnly = client(await access.bearerFor('player', ['private_file:read']));
  const writeOnly = client(await access.bearerFor('player', ['private_file:write']));
  await expect(beginPrivateFile(readOnly, player, item)).rejects.toMatchObject({ status: 403 });
  await expect(listPrivateFiles(writeOnly, player)).rejects.toMatchObject({ status: 403 });
  await beginPrivateFile(writeOnly, player, item);
  await expect(deletePrivateFile(outsider, player, item.snapshotId)).rejects.toMatchObject({ status: 403 });
  await access.revoke(PLATFORM_RESOURCE, 'player', gate);
  await expect(beginPrivateFile(writeOnly, player, item)).rejects.toMatchObject({ status: 403 });
  await access.grant(PLATFORM_RESOURCE, 'player', gate);
  await deletePrivateFile(writeOnly, player, item.snapshotId);
}, 60_000);

test('a fresh client resumes the verified prefix and a corrupt final chunk never publishes', async () => {
  const { client } = native;
  const owner = accounts.player;
  const first = Buffer.alloc(PRIVATE_FILE_CHUNK_BYTES, 231);
  const last = Buffer.from('end');
  const input = vn(Buffer.concat([first, last]));
  const id = input.snapshotId;
  await beginPrivateFile(client(), owner, input);
  await expect(uploadPrivateFileChunk(client(), owner, id, 1, last)).rejects.toMatchObject({ status: 409 });
  await uploadPrivateFileChunk(client(), owner, id, 0, first);
  await uploadPrivateFileChunk(client(), owner, id, 0, first);
  expect(await beginPrivateFile(client(), owner, input)).toMatchObject({ nextChunk: 1, state: 'uploading' });
  await expect(uploadPrivateFileChunk(client(), owner, id, 0, Buffer.alloc(first.length))).rejects.toMatchObject({
    status: 409,
  });
  await expect(completePrivateFile(client(), owner, id)).rejects.toMatchObject({ status: 409 });
  await expect(uploadPrivateFileChunk(client(), owner, id, 1, Buffer.from('bad'))).rejects.toMatchObject({
    status: 422,
  });
  expect((await listPrivateFiles(client(), owner)).snapshots[0]?.nextChunk).toBe(1);
  await uploadPrivateFileChunk(client(), owner, id, 1, last);
  await expect(downloadPrivateFileChunk(client(), owner, id, 0)).rejects.toMatchObject({ status: 404 });
  const complete = await completePrivateFile(client(), owner, id);
  expect(await completePrivateFile(client(), owner, id)).toEqual(complete);
  expect(Buffer.from(await downloadPrivateFileChunk(client(), owner, id, 1))).toEqual(last);
  expect(sha256(Buffer.from(await downloadPrivateFileChunk(client(), owner, id, 0)))).toBe(sha256(first));
  await native.db.admin.query(
    'UPDATE access.private_file_chunk SET payload=$1 WHERE account_id=$2 AND snapshot_id=$3 AND chunk_index=1',
    [Buffer.from('bad'), owner, id],
  );
  await expect(downloadPrivateFileChunk(client(), owner, id, 1)).rejects.toMatchObject({ status: 422 });
  await deletePrivateFile(client(), owner, id);
  await expect(beginPrivateFile(client(), owner, input)).rejects.toMatchObject({ status: 409 });
}, 60_000);

test('two children survive independent of their parent, with no cross-world or cross-edition lineage', async () => {
  const client = native.client();
  const owner = accounts.player;
  const payload = Buffer.from('world');
  const parent: PrivateFileInput = { ...vn(payload), kind: 'minecraft-world', worldId: 'a' };
  const child = { ...parent, snapshotId: randomUUID(), parentId: parent.snapshotId };
  await beginPrivateFile(client, owner, parent);
  await uploadPrivateFileChunk(client, owner, parent.snapshotId, 0, payload);
  await completePrivateFile(client, owner, parent.snapshotId);
  for (const mismatch of [{ worldId: 'b' }, { profileId: randomUUID() }])
    await expect(beginPrivateFile(client, owner, { ...child, ...mismatch })).rejects.toMatchObject({ status: 409 });
  const older = await beginPrivateFile(client, owner, child);
  const newer = await beginPrivateFile(client, owner, { ...child, snapshotId: randomUUID() });
  await deletePrivateFile(client, owner, parent.snapshotId);
  const remaining = await listPrivateFiles(client, owner);
  expect(remaining.snapshots).toEqual([newer, older]);
  expect(remaining.usedBytes).toBe(payload.length * 2);
  await deletePrivateFile(client, owner, child.snapshotId);
  await deletePrivateFile(client, owner, newer.snapshotId);
}, 60_000);

test('reserving a partial upload charges the full size and cancellation refunds only that reservation', async () => {
  const owner = accounts.full;
  const client = native.client(native.access.bearer('full'));
  const huge = () => ({ ...vn(Buffer.from('x')), bytes: 2 * 1024 ** 3 });
  const item = huge();
  await beginPrivateFile(client, owner, item);
  for (let i = 0; i < 3; i++) await beginPrivateFile(client, owner, huge());
  const current = await listPrivateFiles(client, owner);
  expect(current.usedBytes).toBe(current.quotaBytes);
  await expect(beginPrivateFile(client, owner, huge())).rejects.toMatchObject({ status: 413 });
  await deletePrivateFile(client, owner, item.snapshotId);
  await deletePrivateFile(client, owner, item.snapshotId);
  expect((await listPrivateFiles(client, owner)).usedBytes).toBe(3 * item.bytes);
}, 60_000);

test('native erasure consumes committed chunks, incomplete uploads and spent identities on the selected home', async () => {
  const { db, access, client } = native;
  const owner = accounts.erased;
  const route = routeOf(owner)!;
  const transport = client(access.bearer('erased'));
  const payload = Buffer.from('archive');
  const input = vn(payload);
  await beginPrivateFile(transport, owner, input);
  await uploadPrivateFileChunk(transport, owner, input.snapshotId, 0, payload);
  await completePrivateFile(transport, owner, input.snapshotId);
  await beginPrivateFile(transport, owner, vn(payload));
  const spent = vn(payload);
  await beginPrivateFile(transport, owner, spent);
  await deletePrivateFile(transport, owner, spent.snapshotId);
  const receipts = await db.admin.query(
    "SELECT response FROM core.receipt WHERE principal_id=$1 AND command_kind='access.private_file.change'",
    [owner],
  );
  expect(receipts.rows).toEqual(Array.from({ length: 6 }, () => ({ response: { done: true } })));
  await access.grant({ route, id: owner }, 'erased', 'account:delete');
  const lifecycle = admittedAccess({ actions: LIFECYCLE_ACTIONS });
  const deadline = Date.now() + 30_000;
  const actor = await authenticateAccount(
    lifecycle,
    { pool: db.pool, deadline },
    { accountId: owner, clientId: 'private-file-erasure', scopes: [...LIFECYCLE_ACTIONS.keys()] },
  );
  await createLifecycleCommands({ pool: db.pool, access: lifecycle }).tombstone(
    { actor, deadline },
    { accountId: owner, key: randomUUID() },
  );
  await expect(listPrivateFiles(transport, owner)).rejects.toMatchObject({ status: 401 });
  // Enter the native worker at its first private-file phase with the committed obligation.
  const progress = await openNativeErasure(db.pool, owner);
  const phase = NATIVE_ERASURE_GROUPS().findIndex(([store]) => store === 'private_file_chunk');
  await db.admin.query('UPDATE access.erasure_native_progress SET phase=$2 WHERE progress_id=$1', [progress, phase]);
  for (const store of ['private_file_chunk', 'private_file', 'private_file_identity']) {
    const rows = () => db.admin.query(`SELECT 1 FROM access.${store} WHERE route=$1 AND account_id=$2`, [route, owner]);
    expect((await rows()).rowCount).toBeGreaterThan(0);
    await advanceNativeErasure(db.pool, progress);
    expect((await rows()).rowCount).toBe(0);
  }
}, 60_000);

test('withdrawal hides every chunk, frees active quota and retains the entire snapshot across clear and retry', async () => {
  const owner = accounts.paged;
  const client = native.client(native.access.bearer('paged'));
  const route = routeOf(owner)!;
  const part = Buffer.alloc(PRIVATE_FILE_CHUNK_BYTES, 0x41);
  const hash = createHash('sha256');
  for (let i = 0; i < 65; i++) hash.update(part);
  const item = { ...vn(part), bytes: 65 * part.length, sha256: hash.digest('hex') };
  await beginPrivateFile(client, owner, item);
  // Seed a full 65-chunk file without exhausting the caller's ordinary write budget.
  const key = [route, owner, item.snapshotId];
  const chunkIndexes = async () => {
    const { rows } = await native.db.admin.query<{ chunk_index: number }>(
      `SELECT chunk_index FROM access.private_file_chunk
       WHERE route=$1 AND account_id=$2 AND snapshot_id=$3 ORDER BY chunk_index`,
      key,
    );
    return rows.map((row) => row.chunk_index);
  };
  await native.db.admin.query(
    'INSERT INTO access.private_file_chunk SELECT $1,$2,$3,i,$4,$5 FROM generate_series(0,64) i',
    [...key, sha256(part), part],
  );
  await native.db.admin.query(
    "UPDATE access.private_file SET next_chunk=65,state='complete' WHERE route=$1 AND account_id=$2 AND snapshot_id=$3",
    key,
  );
  expect(await chunkIndexes()).toEqual(Array.from({ length: 65 }, (_, index) => index));
  const remote = client.accounts({ accountId: owner })['private-files']({ snapshotId: item.snapshotId });
  const headers = { 'idempotency-key': JSON.stringify(randomUUID()) };
  for (let i = 0; i < 2; i++) {
    expect((await remote.$retire.post({}, { headers })).data).toEqual({ done: true });
    expect(await chunkIndexes()).toHaveLength(65);
  }
  expect(await listPrivateFiles(client, owner)).toMatchObject({
    usedBytes: 0,
    snapshots: [],
  });
  await expect(downloadPrivateFileChunk(client, owner, item.snapshotId, 0)).rejects.toMatchObject({ status: 404 });
  await deletePrivateFile(client, owner, item.snapshotId);
  const cleared = await native.db.admin.query(
    `UPDATE core.trash_item SET cleared_at=statement_timestamp()
     WHERE route=$1 AND owner_id=$2 AND resource_id=$3 AND kind='private_file'`, key,
  );
  expect(cleared.rowCount).toBe(1);
  await deletePrivateFile(client, owner, item.snapshotId);
  expect(await chunkIndexes()).toHaveLength(65);
  expect((await listPrivateFiles(client, owner)).usedBytes).toBe(0);
}, 60_000);

test('a local-game generation cannot become the parent of a VN backup under the same profile', async () => {
  const client = native.client();
  const owner = accounts.player;
  const payload = Buffer.from('local game');
  const parent: PrivateFileInput = { ...vn(payload), kind: 'local-save' };
  await beginPrivateFile(client, owner, parent);
  await uploadPrivateFileChunk(client, owner, parent.snapshotId, 0, payload);
  const complete = await completePrivateFile(client, owner, parent.snapshotId);
  expect(complete).toMatchObject({ kind: 'local-save', worldId: null });
  const child = { ...parent, snapshotId: randomUUID(), parentId: parent.snapshotId };
  await expect(beginPrivateFile(client, owner, { ...child, kind: 'vn-save' })).rejects.toMatchObject({ status: 409 });
  const pending = await beginPrivateFile(client, owner, child);
  expect((await listPrivateFiles(client, owner)).snapshots).toEqual([pending, complete]);
  await deletePrivateFile(client, owner, child.snapshotId);
  await deletePrivateFile(client, owner, parent.snapshotId);
}, 60_000);
