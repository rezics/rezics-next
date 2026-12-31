import { expect, test } from 'bun:test';
import { buildInteractiveWeb } from '@rezics/interactive-web';
import { INTERACTIVE_CHUNK_BYTES } from '@rezics/operations/interactive-post';
import {
  changeInteractiveObject,
  createInteractiveStore,
  interactiveStatus,
  interactiveUploads,
  prepareInteractiveObject,
  readInteractiveManifest,
  readInteractiveSource,
  type InteractiveObjectCommand,
  type PreparedInteractiveObject,
} from '../../src/content/interactive/objects.ts';
import { eraseInteractivePage, interactiveErasureTarget } from '../../src/content/interactive/objects/erasure.ts';
import { interactiveObjectKey, runtimeSlot, sha256 } from '../../src/content/interactive/objects/store.ts';
import { interactiveMaintenancePage } from '../../src/content/interactive/objects/worker.ts';
import { LOCAL_MEDIA_MAX_OBJECT_BYTES, LOCAL_MEDIA_ROOT } from '../../src/content/local-media.ts';
import { developmentMediaHandler } from '../../src/content/media-local-http.ts';
import { withWritableNoticeRoute } from '../../src/content/notices.ts';
import { videoErasureComplete } from '../../src/content/video/erasure.ts';
import { createPool } from '../../src/database/pool.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { memoryFileStore } from '../support/file-store.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('local renderer transport exposes only the authenticated, measured output as opaque bytes', async () => {
  const store = createInteractiveStore({
    kind: 'local',
    root: LOCAL_MEDIA_ROOT,
    maxObjectBytes: LOCAL_MEDIA_MAX_OBJECT_BYTES,
  });
  const token = crypto.randomUUID();
  const fetch = developmentMediaHandler(token);
  const output = interactiveObjectKey(newId(3), runtimeSlot);
  const source = interactiveObjectKey(newId(3), 0);
  const bytes = new TextEncoder().encode('<script>window.loaded=true</script>');
  const read = (key: string, secret = token, digest = sha256(bytes)) =>
    fetch(
      new Request('http://127.0.0.1/_local/media/' + key, {
        headers: {
          'x-local-media-key': secret,
          'x-interactive-size': String(bytes.length),
          'x-interactive-sha256': digest,
        },
      }),
    );
  try {
    await store.put(source, bytes);
    await store.put(output, bytes);
    await expect(store.put(output, new Uint8Array([1]))).rejects.toThrow();
    expect((await read(source)).status).toBe(404);
    expect((await read(output, '')).status).toBe(404);
    expect((await read(output, token, 'f'.repeat(64))).status).toBe(404);
    const result = await read(output);
    expect(result.headers.get('content-type')).toBe('application/octet-stream');
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(bytes);
  } finally {
    await Promise.all([store.remove(output), store.remove(source)]);
  }
});

test('unknown PUTs, duplicate attempts and failed deletes retain custody across seal, hold and expiry', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url, { max: 1 });
  try {
    const deadline = Date.now() + 60_000;
    const owner = newId(64);
    const home = 96;
    const other = newId(80);
    await pool.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id,authn_fenced) VALUES (64,$1,'actor','active',$1,false)",
      [owner],
    );
    const store = memoryFileStore();
    const deps = { pool, interactiveStore: store };
    const commit = (command: InteractiveObjectCommand, prepared?: PreparedInteractiveObject) =>
      withWritableNoticeRoute(
        pool,
        home,
        (db) => changeInteractiveObject(db, owner, command, new Date().toISOString(), prepared),
        deadline,
      );
    const { manifest, source } = await buildInteractiveWeb({
      html: '<p>' + 'x'.repeat(INTERACTIVE_CHUNK_BYTES) + '</p>',
    });
    const threadId = newId(home);
    const begin: InteractiveObjectCommand = {
      op: 'begin',
      input: {
        threadId,
        target: { kind: 'reply', threadId, parentId: null },
        source: manifest.source,
        output: manifest.output,
      },
    };
    const packageVersionId = await commit(begin);
    const append = (index: number) => {
      const bytes = source.subarray(index * INTERACTIVE_CHUNK_BYTES, (index + 1) * INTERACTIVE_CHUNK_BYTES);
      return {
        op: 'append' as const,
        input: { packageVersionId, index, base64: Buffer.from(bytes).toString('base64'), sha256: sha256(bytes) },
      };
    };
    const first = append(0);
    const last = append(1);
    const seal = { op: 'seal' as const, input: { packageVersionId } };
    const status = () => interactiveStatus(deps, owner, packageVersionId, deadline);
    const prepare = (command: typeof first | typeof seal) => prepareInteractiveObject(deps, owner, command, deadline);
    await expect(prepare(last)).rejects.toMatchObject({ code: 'conflict' });
    await expect(prepareInteractiveObject(deps, other, first, deadline)).rejects.toMatchObject({ code: 'not_found' });
    expect(store.data.size).toBe(0);

    const lost = {
      ...store,
      async put(key: string, bytes: Uint8Array) {
        await store.put(key, bytes);
        throw new Error('Lost reply');
      },
    };
    await expect(
      prepareInteractiveObject({ pool, interactiveStore: lost }, owner, first, deadline),
    ).rejects.toMatchObject({ code: 'dependency_unavailable' });
    expect((await status()).nextIndex).toBe(0);
    const a = await prepare(first);
    const b = await prepare(first);
    await commit(first, a);
    await commit(first, b);
    expect((await status()).nextIndex).toBe(1);
    await commit(last, await prepare(last));

    const corrupt = {
      ...store,
      async read(key: string) {
        const bytes = await store.read(key);
        if (key.startsWith('i/')) bytes[0] = 0;
        return bytes;
      },
    };
    await expect(
      prepareInteractiveObject({ pool, interactiveStore: corrupt }, owner, seal, deadline),
    ).rejects.toMatchObject({ code: 'private_file_integrity' });
    expect((await status()).state).toBe('uploading');
    await commit(seal, await prepare(seal));
    expect(await readInteractiveManifest(deps, owner, packageVersionId, deadline)).toEqual(manifest);
    expect(await readInteractiveSource(deps, owner, packageVersionId, 1, deadline)).toMatchObject({
      base64: last.input.base64,
      sha256: last.input.sha256,
    });
    const usage = async () =>
      (
        await pool.query(
          "SELECT physical_bytes,reserved_bytes FROM content.file_binding WHERE source='interactive' AND id=$1",
          [packageVersionId],
        )
      ).rows[0];
    expect(await usage()).toEqual({
      physical_bytes: String(manifest.source.byteCount + manifest.output.byteCount),
      reserved_bytes: '0',
    });

    // Expired attempts can retire while a live review keeps the committed
    // source and runnable document. A client cannot release this hold.
    await pool.query('UPDATE content.interactive_package SET expires_at=NULL WHERE package_version_id=$1', [
      packageVersionId,
    ]);
    await expect(commit({ op: 'cancel', input: { packageVersionId } })).rejects.toMatchObject({ code: 'conflict' });
    const abandoned = await commit(begin);
    await pool.query('UPDATE content.interactive_package SET expires_at=now() WHERE package_version_id=$1', [
      abandoned,
    ]);
    const makeDue = () => pool.query("UPDATE content.interactive_object SET due=now() WHERE state<>'held'");
    await makeDue();
    await interactiveMaintenancePage(pool, store);
    expect(store.data.size).toBe(3);
    expect((await status()).state).toBe('sealed');
    await expect(interactiveStatus(deps, owner, abandoned, deadline)).rejects.toMatchObject({ code: 'not_found' });
    await retirePublishedPackage(pool, home, packageVersionId, owner, other);
    expect(await usage()).toBeUndefined();
    expect(await videoErasureComplete(pool, owner)).toBeFalse();
    await expect(
      interactiveMaintenancePage(pool, {
        ...store,
        async remove(key) {
          await store.remove(key);
          if (key.startsWith('i/')) throw new Error('Lost acknowledgement');
        },
      }),
    ).rejects.toThrow('cleanup pending');
    expect(store.data.size).toBe(0);
    expect(await videoErasureComplete(pool, owner)).toBeFalse();
    await makeDue();
    await interactiveMaintenancePage(pool, store);
    expect(await videoErasureComplete(pool, owner)).toBeTrue();
  } finally {
    await pool.end();
    await db.close();
  }
}, 90_000);

// Start at an existing publication's fiftieth decision. Role cleanup must
// preserve the Post and the other reviewer's evidence across the page edge.
async function retirePublishedPackage(
  pool: ReturnType<typeof createPool>,
  home: number,
  id: string,
  owner: string,
  principal: string,
) {
  const approval = newId(home),
    reviewer = newId(128);
  await pool.query('UPDATE content.interactive_package SET post_id=$2 WHERE package_version_id=$1', [id, newId(home)]);
  await pool.query(
    `INSERT INTO content.interactive_submission(
       route,approval_id,package_version_id,thread_id,place_id,author_id,author_principal_id,reviewer_id,
       target,body,excerpt,licence,media_ids,subject_ids,draft,state,version,reason,post_id,revision_id,created_at,updated_at)
     SELECT route,$2,package_version_id,thread_id,$3,owner_id,$4,$5,target,'body','excerpt','licence',
       '{}','{}',false,'published',51,'restored',post_id,$6,now(),now()
     FROM content.interactive_package WHERE package_version_id=$1`,
    [id, approval, newId(0), principal, reviewer, newId(home)],
  );
  await pool.query(
    `INSERT INTO content.interactive_decision(route,approval_id,version,reviewer_id,decision,reason,decided_at)
     SELECT $1,$2,n,CASE WHEN n<>3 THEN $3::uuid END,
       CASE WHEN n=2 THEN 'approve' WHEN n=3 THEN 'publish' WHEN n%2=0 THEN 'suspend' ELSE 'restore' END,
       CASE WHEN n<>3 THEN 'private review' END,now() FROM generate_series(2,51) n`,
    [home, approval, reviewer],
  );
  const erase = (account: string) =>
    withWritableNoticeRoute(
      pool,
      home,
      async (db) => {
        const target = await interactiveErasureTarget(db, account);
        if (!target) throw new Error('Missing actor role');
        expect(await eraseInteractivePage(db, account, target)).toBeTrue();
      },
      Date.now() + 10_000,
    );
  const review = async () =>
    (await pool.query('SELECT state,reason FROM content.interactive_submission WHERE approval_id=$1', [approval]))
      .rows[0];
  await erase(principal);
  expect(await videoErasureComplete(pool, principal)).toBeTrue();
  expect(await review()).toEqual({ state: 'published', reason: 'restored' });
  await erase(reviewer);
  expect(await videoErasureComplete(pool, reviewer)).toBeFalse();
  await erase(reviewer);
  expect(await videoErasureComplete(pool, reviewer)).toBeTrue();
  expect(await review()).toEqual({ state: 'published', reason: null });
  await erase(owner);
  expect(await review()).toBeDefined();
  await erase(owner);
  expect(await review()).toBeUndefined();
}

test('an author recovers uploads across Thread homes with a bounded, actor-bound cursor and a shared quota', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url, { max: 1 });
  try {
    const owner = newId(64);
    const deadline = Date.now() + 30_000;
    const part = { byteCount: 1, sha256: 'a'.repeat(64) };
    const insert = (home: number, count: number) =>
      withWritableNoticeRoute(
        pool,
        home,
        async (tx) => {
          const threadId = newId(home);
          const input = {
            threadId,
            target: { kind: 'reply' as const, threadId, parentId: null },
            source: part,
            output: part,
          };
          for (let i = 0; i < count; i++)
            await changeInteractiveObject(tx, owner, { op: 'begin', input }, new Date().toISOString());
        },
        deadline,
      );
    await insert(96, 16);
    await insert(112, 16);
    await expect(insert(128, 1)).rejects.toMatchObject({ code: 'RZ413' });
    // Leave the newest page awaiting disposal. Its boundary must still reach
    // the older, resumable versions without exposing another viewer's uploads.
    await pool.query(
      `UPDATE content.interactive_package SET expires_at=now() WHERE package_version_id IN
       (SELECT package_version_id FROM content.interactive_package WHERE owner_id=$1 ORDER BY package_version_id DESC LIMIT 24)`,
      [owner],
    );
    const deps = {
      pool,
      clock: () => new Date(),
      tokens: { current: 1, keys: new Map([[1, crypto.getRandomValues(new Uint8Array(32))]]) },
    };
    const actor = {
      kind: 'account' as const,
      accountId: owner,
      clientId: 'author',
      scopes: ['posts'],
      requestedBy: null,
      authnEpoch: 1,
    };
    const first = await interactiveUploads(deps, actor, undefined, deadline);
    expect(first.items).toEqual([]);
    expect(first.next).toBeString();
    await expect(interactiveUploads(deps, { ...actor, authnEpoch: 2 }, first.next!, deadline)).rejects.toMatchObject({
      code: 'invalid_cursor',
    });
    const last = await interactiveUploads(deps, actor, first.next!, deadline);
    expect(last.items).toHaveLength(8);
    expect(last.next).toBeNull();
    const packageVersionId = last.items[0]!.packageVersionId;
    const at = new Date().toISOString();
    await withWritableNoticeRoute(
      pool,
      routeOf(packageVersionId)!,
      (tx) => changeInteractiveObject(tx, owner, { op: 'cancel', input: { packageVersionId } }, at),
      deadline,
    );
    expect((await interactiveStatus(deps, owner, packageVersionId, deadline)).state).toBe('cancelled');
    await insert(128, 1);
  } finally {
    await pool.end();
    await db.close();
  }
}, 60_000);
