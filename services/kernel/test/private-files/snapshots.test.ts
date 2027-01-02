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
import { expireTransferPage, purgeObjectPage } from '../../src/content/files/object-worker.ts';
import { chunkKey } from '../../src/content/files/objects.ts';
import { memoryFileStore } from '../support/file-store.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { createLifecycleCommands, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createRealAccess } from '../semantic/real-access.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

const accounts = {
  player: newId(121),
  other: newId(121),
  full: newId(122),
  paged: newId(124),
  erased: newId(123),
  uncapped: newId(125),
  expiry: newId(126),
};
const gate = 'gate:private_files';
const sha256 = (value: Buffer) => createHash('sha256').update(value).digest('hex');
const vn = (bytes: Buffer): PrivateFileInput => ({
  snapshotId: randomUUID(),
  profileId: randomUUID(),
  kind: 'vn-save',
  worldId: null,
  parentId: null,
  savedAt: '2026-01-01T00:00:00.000Z',
  sourceDevice: '123456789abc',
  nativeScope: null,
  gameVersion: null,
  bytes: bytes.length,
  sha256: sha256(bytes),
});
async function fixture() {
  const db = await openGrowthDatabase();
  const access = await createRealAccess(db.pool, accounts, ['private_file:read', 'private_file:write']);
  for (const persona of ['player', 'full', 'erased', 'paged', 'uncapped', 'expiry'] as const)
    await access.grant(PLATFORM_RESOURCE, persona, gate);
  const fileStore = memoryFileStore();
  const kernel = createKernel({
    content: { fileStore },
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
  return { db, access, client, fileStore };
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
  await native.db.admin.query(
    "UPDATE access.private_file SET created_at=now()-interval '8 days' WHERE account_id=$1 AND snapshot_id=$2",
    [player, item.snapshotId],
  );
  await expireTransferPage(native.db.pool, () => new Date(), 0);
  expect(
    (
      await native.db.admin.query(
        'SELECT trashed,state FROM access.private_file WHERE account_id=$1 AND snapshot_id=$2',
        [player, item.snapshotId],
      )
    ).rows,
  ).toEqual([{ trashed: true, state: 'uploading' }]);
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
  const objects = (
    await native.db.admin.query<{ object_id: string }>(
      'SELECT object_id FROM access.private_file_chunk WHERE account_id=$1 AND snapshot_id=$2 ORDER BY chunk_index',
      [owner, id],
    )
  ).rows.map(({ object_id }) => chunkKey(object_id));
  expect(objects).toHaveLength(2);
  expect([...native.fileStore.data.keys()].sort()).toEqual([...objects].sort());
  native.fileStore.data.set(objects[1]!, Buffer.from('bad'));
  await expect(downloadPrivateFileChunk(client(), owner, id, 1)).rejects.toMatchObject({ status: 422 });
  await deletePrivateFile(client(), owner, id);
  await expect(beginPrivateFile(client(), owner, input)).rejects.toMatchObject({ status: 409 });
  await expect(downloadPrivateFileChunk(client(), owner, id, 0)).rejects.toMatchObject({ status: 404 });
  await purgeObjectPage(native.db.pool, native.fileStore);
  expect([...native.fileStore.data.keys()].sort()).toEqual([...objects].sort());
  const state = await native.db.admin.query(
    'SELECT state FROM content.file_object WHERE owner_id=$1 AND id=ANY($2::uuid[])',
    [
      owner,
      (
        await native.db.admin.query(
          'SELECT object_id FROM access.private_file_chunk WHERE account_id=$1 AND snapshot_id=$2',
          [owner, id],
        )
      ).rows.map((row) => row.object_id),
    ],
  );
  expect(state.rows).toEqual([{ state: 'held' }, { state: 'held' }]);
}, 60_000);

test('two children survive independent of their parent, with no cross-world or cross-edition lineage', async () => {
  const client = native.client();
  const owner = accounts.player;
  const payload = Buffer.from('world');
  const previous = (await listPrivateFiles(client, owner)).reservedBytes;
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
  expect(remaining.usedBytes).toBe(0);
  expect(remaining.reservedBytes).toBe(previous + payload.length * 3);
  await deletePrivateFile(client, owner, child.snapshotId);
  await deletePrivateFile(client, owner, newer.snapshotId);
}, 60_000);

test('a partial upload retains its reservation after a withdrawal and an idempotent retry', async () => {
  const owner = accounts.full;
  const client = native.client(native.access.bearer('full'));
  const huge = () => ({ ...vn(Buffer.from('x')), bytes: 2 * 1024 ** 3 });
  const item = huge();
  await beginPrivateFile(client, owner, item);
  for (let i = 0; i < 3; i++) await beginPrivateFile(client, owner, huge());
  const current = await listPrivateFiles(client, owner);
  expect(current.usedBytes).toBe(0);
  expect(current.reservedBytes).toBe(current.quotaBytes);
  await expect(beginPrivateFile(client, owner, huge())).rejects.toMatchObject({ status: 413 });
  await deletePrivateFile(client, owner, item.snapshotId);
  await deletePrivateFile(client, owner, item.snapshotId);
  expect((await listPrivateFiles(client, owner)).reservedBytes).toBe(4 * item.bytes);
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
  const pending = () => db.admin.query('SELECT state FROM content.file_object WHERE owner_id=$1', [owner]);
  expect((await pending()).rows).toEqual([{ state: 'retired' }]);
  await purgeObjectPage(db.pool, native.fileStore);
  expect((await pending()).rowCount).toBe(0);
}, 60_000);

// Exercise the native chunk retirement triggers without writing archive payloads to a provider.
async function seedParts(owner: string, snapshotId: string, count: number, part: Buffer) {
  const route = routeOf(owner)!;
  await native.db.admin.query(
    `WITH held AS (
       INSERT INTO content.file_object(id,route,owner_id,sha256,size_bytes,state)
       SELECT id,$1,$2,$4,$6,'held' FROM unnest($5::uuid[]) id RETURNING route,owner_id,id,sha256
     ) INSERT INTO access.private_file_chunk
       SELECT route,owner_id,$3,(row_number() OVER (ORDER BY id)-1)::integer,sha256,id FROM held`,
    [route, owner, snapshotId, sha256(part), Array.from({ length: count }, () => newId(route)), part.length],
  );
}

test('withdrawal hides every chunk, reserves its quota and retains the entire snapshot across clear and retry', async () => {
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
  await seedParts(owner, item.snapshotId, 65, part);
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
    chargedBytes: 0,
    reservedBytes: item.bytes,
    snapshots: [],
  });
  await expect(downloadPrivateFileChunk(client, owner, item.snapshotId, 0)).rejects.toMatchObject({ status: 404 });
  await deletePrivateFile(client, owner, item.snapshotId);
  const cleared = await native.db.admin.query(
    `UPDATE core.trash_item SET cleared_at=statement_timestamp()
     WHERE route=$1 AND owner_id=$2 AND resource_id=$3 AND kind='private_file'`,
    key,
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

test('an uncertain provider write is never visible and a stale transfer retains only the spent identity', async () => {
  const { db, fileStore } = native;
  const client = native.client();
  const owner = accounts.player;
  const bytes = Buffer.from('failed upload');
  const item = vn(bytes);
  const original = fileStore.put;
  await beginPrivateFile(client, owner, item);
  fileStore.put = async (key, payload) => {
    await original(key, payload);
    throw new Error('Lost response');
  };
  try {
    await expect(uploadPrivateFileChunk(client, owner, item.snapshotId, 0, bytes)).rejects.toMatchObject({
      status: 503,
    });
  } finally {
    fileStore.put = original;
  }
  expect((await listPrivateFiles(client, owner)).snapshots[0]?.nextChunk).toBe(0);
  await uploadPrivateFileChunk(client, owner, item.snapshotId, 0, bytes);
  const { rows } = await db.admin.query(
    'SELECT state,id FROM content.file_object WHERE owner_id=$1 AND sha256=$2 ORDER BY state',
    [owner, item.sha256],
  );
  expect(rows.map((row) => row.state)).toEqual(['held', 'staged']);
  await db.admin.query('UPDATE content.file_object SET due=now() WHERE id=$1', [rows[1]!.id]);
  await db.admin.query(
    "UPDATE access.private_file SET created_at=now()-interval '8 days' WHERE account_id=$1 AND snapshot_id=$2",
    [owner, item.snapshotId],
  );
  await expireTransferPage(db.pool, () => new Date(), 0);
  expect((await listPrivateFiles(client, owner)).snapshots).toEqual([]);
  await expect(beginPrivateFile(client, owner, item)).rejects.toMatchObject({ status: 409 });
  for (let page = 0; page < 3; page++) if (!(await purgeObjectPage(db.pool, fileStore))) break;
  for (const { id } of rows) expect(fileStore.data.has(chunkKey(id))).toBeFalse();
}, 60_000);

test('account paging and reservations survive observing, warning and tightening an independent save policy', async () => {
  const { db, access } = native;
  const client = native.client(access.bearer('uncapped'));
  const owner = accounts.uncapped;
  await db.admin.query(
    "INSERT INTO content.file_policy_rule(account_id,category,mode,limit_bytes,limit_files) VALUES($1,'save','observe',1,1)",
    [owner],
  );
  await db.admin.query(
    `WITH reserved AS (
      INSERT INTO access.private_file_identity(route,account_id,snapshot_id,generation)
      SELECT $1,$2,gen_random_uuid(),n FROM generate_series(1,128) n RETURNING *
    )
    INSERT INTO access.private_file(route,account_id,snapshot_id,generation,profile_id,kind,size_bytes,sha256,created_at,saved_at,source_device,state)
    SELECT route,account_id,snapshot_id,generation,'test','vn-save',1,$3,now(),now(),repeat('a',12),'uploading' FROM reserved`,
    [routeOf(owner), owner, sha256(Buffer.from('x'))],
  );
  // A discounted generation must still reconcile with its full archive size across pages.
  await db.admin.query(
    `SELECT content.set_charge_rule('save',$1,NULL,$2,'0','0','0',
      '{"currentPercent":40,"historyPercent":40,"allowanceBytes":0,"releaseTarget":"owner","historyTarget":"owner"}')`,
    [owner, routeOf(owner)],
  );
  const payload = Buffer.from('ab');
  const first = await beginPrivateFile(client, owner, vn(payload));
  const page = await listPrivateFiles(client, owner);
  expect(page.snapshots).toHaveLength(129);
  expect(page.snapshots[0]).toEqual(first);
  expect(page.snapshots.at(-1)?.generation).toBe(1);
  expect(page).toMatchObject({
    usedBytes: 0,
    chargedBytes: 0,
    reservedBytes: 130,
    quotaBytes: null,
    usedFiles: 0,
    reservedFiles: 129,
    quotaFiles: null,
  });
  const change = (mode: string) =>
    db.admin.query("UPDATE content.file_policy_rule SET mode=$2 WHERE category='save' AND account_id=$1", [
      owner,
      mode,
    ]);
  await change('warn');
  await beginPrivateFile(client, owner, vn(payload));
  await change('enforce');
  await expect(beginPrivateFile(client, owner, vn(payload))).rejects.toMatchObject({ status: 413 });
  await uploadPrivateFileChunk(client, owner, first.snapshotId, 0, payload);
  await completePrivateFile(client, owner, first.snapshotId);
  expect(await listPrivateFiles(client, owner)).toMatchObject({
    usedBytes: 2,
    chargedBytes: 1,
    reservedBytes: 130,
    quotaBytes: 1,
    usedFiles: 1,
    reservedFiles: 129,
    quotaFiles: 1,
  });
}, 60_000);

test('irreversible expiry frees the whole reservation while bounded cleanup resumes from the remaining parts', async () => {
  const { db, access } = native;
  const owner = accounts.expiry;
  const route = routeOf(owner)!;
  const client = native.client(access.bearer('expiry'));
  const part = Buffer.alloc(PRIVATE_FILE_CHUNK_BYTES, 0x41);
  const small = { ...vn(part), bytes: part.length * 65 };
  const large = { ...vn(part), bytes: part.length * 4096 };
  await db.admin.query(
    `INSERT INTO content.file_policy_rule(account_id,category,mode,limit_bytes,limit_files)
     VALUES($1,'save','enforce',$2,2)`,
    [owner, small.bytes + large.bytes],
  );
  for (const item of [small, large]) {
    await beginPrivateFile(client, owner, item);
    const count = item.bytes / part.length;
    await seedParts(owner, item.snapshotId, count, part);
    await db.admin.query(
      `UPDATE access.private_file SET next_chunk=$4,created_at=now()-interval '8 days'
       WHERE route=$1 AND account_id=$2 AND snapshot_id=$3`,
      [route, owner, item.snapshotId, count],
    );
  }
  const replacement = { ...large, snapshotId: randomUUID() };
  await expect(beginPrivateFile(client, owner, replacement)).rejects.toMatchObject({ status: 413 });
  const sweep = () => expireTransferPage(db.pool, () => new Date(), 0);
  const remaining = async () =>
    (
      await db.admin.query(
        `SELECT next_chunk FROM access.private_file WHERE route=$1 AND account_id=$2 AND state='expiring'
       ORDER BY next_chunk`,
        [route, owner],
      )
    ).rows;
  await sweep();
  expect(await remaining()).toEqual([{ next_chunk: 1 }, { next_chunk: 4032 }]);
  expect(await listPrivateFiles(client, owner)).toMatchObject({ snapshots: [], reservedBytes: 0 });
  const usage = async () =>
    (
      await db.admin.query(
        `SELECT physical_bytes,reserved_files FROM content.file_usage
       WHERE owner_kind='account' AND owner_id=$1 AND category='save' AND stripe=0`,
        [owner],
      )
    ).rows[0];
  expect(await usage()).toEqual({ physical_bytes: String(4033 * part.length), reserved_files: '0' });
  await beginPrivateFile(client, owner, replacement);
  await expect(beginPrivateFile(client, owner, small)).rejects.toMatchObject({ status: 409 });

  // Each new invocation must resume from the stored count without releasing the replacement's slot.
  await sweep();
  expect(await remaining()).toEqual([{ next_chunk: 3968 }]);
  for (let i = 2; i < 64; i++) await sweep();
  expect(await remaining()).toEqual([]);
  expect(await usage()).toEqual({ physical_bytes: '0', reserved_files: '1' });
  expect((await listPrivateFiles(client, owner)).reservedBytes).toBe(replacement.bytes);
  expect(
    (
      await db.admin.query(
        "SELECT count(*)::int AS pending FROM content.file_object WHERE owner_id=$1 AND state='retired'",
        [owner],
      )
    ).rows[0],
  ).toEqual({ pending: 4161 });
}, 60_000);
