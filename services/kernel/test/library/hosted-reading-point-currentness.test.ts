import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool } from 'pg';
import { bindMainAuthority, verifyMainActor, type MainConnection } from '../../src/command/main-protocol.ts';
import { AuthenticationError } from '../../src/request/authentication-error.ts';
import { createHostedReadingReads } from '../../src/library/hosted-reading.ts';
import { testTokens } from '../support/test-kernel.ts';
import { withQueryAccounting } from '../../src/database/pool.ts';
import readCheckpoint from '../../src/library/hosted-reading-read.sql';
import { hostedReadingFixture, withChapterBodyReads, type ChapterBodyReads } from './support/hosted-reading-fixture.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { peekHostedReadingPort } from '../../src/library/hosted-reading-bind.ts';
import type { HostedChapterAddress, HostedReadingPort } from '../../src/library/contract/hosted-reading.ts';

setDefaultTimeout(180_000);

let f: Awaited<ReturnType<typeof hostedReadingFixture>>;
beforeAll(async () => {
  f = await hostedReadingFixture();
});
afterAll(async () => {
  await f?.close();
});

type ControlledCall = {
  operation: 'metadata' | 'exact';
  address: HostedChapterAddress;
  finish(beforeResolve?: () => Promise<void>): Promise<void>;
};

function controlHostedReadingPort() {
  const port = peekHostedReadingPort();
  if (!port) throw new Error('Hosted reading Content port is not composed');
  const mutablePort = port as unknown as {
    readMetadata: HostedReadingPort['readMetadata'];
    resolveExact: HostedReadingPort['resolveExact'];
  };
  const originalMetadata = port.readMetadata;
  const originalExact = port.resolveExact;
  const calls: ControlledCall[] = [];
  const waiters: Array<{ count: number; resolve(): void }> = [];
  const notify = () => {
    for (let index = waiters.length - 1; index >= 0; index--) {
      if (calls.length < waiters[index]!.count) continue;
      const [waiter] = waiters.splice(index, 1);
      waiter!.resolve();
    }
  };
  mutablePort.readMetadata = (...args) =>
    new Promise<Awaited<ReturnType<HostedReadingPort['readMetadata']>>>((resolve, reject) => {
      let settled = false;
      const inRead = AsyncLocalStorage.snapshot();
      calls.push({
        operation: 'metadata',
        address: args[1],
        async finish(beforeResolve?: () => Promise<void>) {
          if (settled) return;
          settled = true;
          try {
            const value = await inRead(() => originalMetadata(...args));
            await beforeResolve?.();
            resolve(value);
          } catch (error) {
            reject(error);
          }
        },
      });
      notify();
    });
  mutablePort.resolveExact = (...args) =>
    new Promise<Awaited<ReturnType<HostedReadingPort['resolveExact']>>>((resolve, reject) => {
      let settled = false;
      const inRead = AsyncLocalStorage.snapshot();
      calls.push({
        operation: 'exact',
        address: args[1],
        async finish(beforeResolve?: () => Promise<void>) {
          if (settled) return;
          settled = true;
          try {
            const value = await inRead(() => originalExact(...args));
            await beforeResolve?.();
            resolve(value);
          } catch (error) {
            reject(error);
          }
        },
      });
      notify();
    });
  return {
    calls,
    async waitForCalls(count: number, response: Promise<{ status: number }>) {
      if (calls.length >= count) return;
      await Promise.race([
        new Promise<void>((resolve) => waiters.push({ count, resolve })),
        response.then(({ status }) => {
          throw new Error(`Hosted Reading responded ${status} after ${calls.length}/${count} chapter calls`);
        }),
      ]);
    },
    restore() {
      mutablePort.readMetadata = originalMetadata;
      mutablePort.resolveExact = originalExact;
    },
  };
}

/** Change the owner state after the selection releases its connection, before the final read. */
async function changeAfterCheckpointSelection<T>(
  subjectId: string,
  change: () => Promise<void>,
  read: () => Promise<T>,
) {
  let selected = false;
  let changed = false;
  const result = await withQueryAccounting(
    {
      query(sql, values, dispatch) {
        if (
          sql === readCheckpoint['~standard'].query.text &&
          values[readCheckpoint.params.indexOf('subject_id')] === subjectId
        )
          selected = true;
        return dispatch();
      },
      async connection(dispatch) {
        const result = await dispatch();
        if (selected && !changed) {
          changed = true;
          await change();
        }
        return result;
      },
    },
    read,
  );
  expect(changed).toBe(true);
  return result;
}

test('point resume and metadata bind saved and empty results to the current owner home', () =>
  withChapterBodyReads(pointCurrentness));

/** Leave the local account and saved address intact. Only the remote decision changes. */
async function suspendAtDisclosure(subjectId: string) {
  const deadline = Date.now() + 10_000;
  const owner = await f.native.authenticate('other', deadline);
  const pool = new Pool({ connectionString: f.native.pool.options.connectionString!, max: 1 });
  let suspended = false;
  const unexpected = (): never => {
    throw new Error('Unexpected write while reading a checkpoint');
  };
  const installation = crypto.randomUUID();
  const authority: MainConnection = {
    recoveryBinding: 'a'.repeat(43),
    current: async () => ({ installation, vote: suspended ? 'deny' : 'allow' }),
    decide: unexpected,
    resolve: unexpected,
    delivered: unexpected,
  };
  try {
    bindMainAuthority(pool, authority);
    await verifyMainActor(authority, owner, 1n, deadline, deadline);
    const content = peekHostedReadingPort()!;
    const reads = createHostedReadingReads({
      pool,
      tokens: testTokens(),
      content: {
        ...content,
        async readMetadata(...args) {
          const current = await content.readMetadata(...args);
          suspended = true;
          return current;
        },
      },
    });
    await expect(reads.getMetadata(owner, subjectId, deadline)).rejects.toBeInstanceOf(AuthenticationError);
    expect(suspended).toBe(true);
    suspended = false;
    expect((await reads.get(owner, subjectId, deadline)).state).toBe('saved');
  } finally {
    await pool.end();
  }
}

async function pointCurrentness(bodyReads: ChapterBodyReads) {
  const ownerId = f.native.system.actors.other.actor.accountId;
  const ownerRoute = routeOf(ownerId)!;
  const subjectId = await f.subjectOnRoute(ownerRoute);

  const chapter = await f.native.thread('published', fromPlainText('Exact saved point chapter'));
  const target = f.target(chapter);
  const opening = await f.native.thread('draft');
  const catalogueId = opening.firstPost.id;
  const occurrenceId = f.newOccurrenceIdFor(catalogueId);
  const structure = await f.native.call(
    'POST',
    '/v1/hostedCatalogues',
    {
      postId: catalogueId,
      threadId: opening.id,
      placements: [{ occurrenceId, parentId: null, position: 0, title: 'Saved chapter', kind: 'chapter', target }],
    },
    { key: crypto.randomUUID() },
  );
  expect(structure.status).toBe(201);
  await f.publishOpening(opening.firstPost, [subjectId]);
  const publication = await f.native.call(
    'POST',
    `/v1/hostedCatalogues/${catalogueId}:publish`,
    { expectedRevisionId: structure.value.revisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
    { key: crypto.randomUUID() },
  );
  expect(publication.status).toBe(200);
  await f.projectSubjectThread(opening.id);
  const getPath = `/v1/libraryHostedReading?subjectId=${subjectId}`;
  const metadataPath = `/v1/libraryHostedReading/metadata?subjectId=${subjectId}`;
  const ownerRead = (path: string) => f.native.call('GET', path, undefined, { other: true });
  const save = (expectedRevision: string) =>
    f.native.call(
      'PUT',
      '/v1/libraryHostedReading',
      {
        subjectId,
        catalogueId,
        publicationRevisionId: publication.value.revisionId,
        occurrenceId,
        targetPostId: target.postId,
        targetRevisionId: target.revisionId,
        targetSha256: target.sha256,
        documentPosition: { blockId: 'keep-this-position', offset: 27 },
        expectedRevision,
      },
      { other: true, key: crypto.randomUUID() },
    );

  // The checkpoint is empty at both cuts. The intervening clear invalidates the first observation.
  const obsolete = await changeAfterCheckpointSelection(
    subjectId,
    async () => {
      const first = await save('0');
      expect(first.status).toBe(200);
      const clear = await f.native.call(
        'POST',
        '/v1/libraryHostedReading:clear',
        { subjectId, expectedRevision: first.value.revision },
        { other: true, key: crypto.randomUUID() },
      );
      expect(clear.status).toBe(200);
    },
    () => ownerRead(metadataPath),
  );
  expect(obsolete.status).toBe(503);
  const empty = await ownerRead(metadataPath);
  expect(empty.value).toEqual({ state: 'none', subjectId, revision: '2' });
  const saved = await save(empty.value.revision);
  expect(saved.status).toBe(200);
  const { documentPosition, ...chapterAddress } = saved.value.address;
  expect(documentPosition).toEqual({ blockId: 'keep-this-position', offset: 27 });
  await suspendAtDisclosure(subjectId);
  bodyReads.reset();

  const partitionNo = partitionOf(ownerRoute);
  const accountBefore = await f.native.pool.query<{ state: string }>(
    'SELECT state FROM access.account WHERE route=$1 AND account_id=$2',
    [ownerRoute, ownerId],
  );
  const partitionBefore = await f.native.pool.query<{ write_state: string; moved_to: string | null }>(
    'SELECT write_state,moved_to FROM core.partition WHERE partition_no=$1',
    [partitionNo],
  );
  const account = accountBefore.rows[0]!;
  const partition = partitionBefore.rows[0]!;
  const controlled = controlHostedReadingPort();
  const updatePartition = async (state: string, movedTo: string | null) =>
    f.native.pool.query('UPDATE core.partition SET write_state=$2,moved_to=$3 WHERE partition_no=$1', [
      partitionNo,
      state,
      movedTo,
    ]);
  const restorePartition = async () => updatePartition(partition.write_state, partition.moved_to);
  const restoreAccount = async () =>
    f.native.pool.query('UPDATE access.account SET state=$3 WHERE route=$1 AND account_id=$2', [
      ownerRoute,
      ownerId,
      account.state,
    ]);
  try {
    bodyReads.reset();
    const resumePending = ownerRead(getPath);
    await controlled.waitForCalls(1, resumePending);
    expect(controlled.calls[0]!.operation).toBe('exact');
    expect(controlled.calls[0]!.address).toStrictEqual(chapterAddress);
    await controlled.calls[0]!.finish();
    const resumed = await resumePending;
    expect(resumed.status).toBe(200);
    expect(resumed.value).toMatchObject({ state: 'saved', subjectId, address: saved.value.address });
    expect(bodyReads.count()).toBeGreaterThan(0);

    bodyReads.reset();
    const metadataPending = ownerRead(metadataPath);
    await controlled.waitForCalls(2, metadataPending);
    expect(controlled.calls[1]!.operation).toBe('metadata');
    expect(controlled.calls[1]!.address).toStrictEqual(chapterAddress);
    await controlled.calls[1]!.finish();
    const metadata = await metadataPending;
    expect(metadata.status).toBe(200);
    expect(metadata.value).toMatchObject({ state: 'saved', subjectId, address: saved.value.address });
    expect(bodyReads.count()).toBe(0);

    const absentSubject = newId(ownerRoute);
    expect((await ownerRead(`/v1/libraryHostedReading?subjectId=${absentSubject}`)).value).toEqual({
      state: 'none',
      subjectId: absentSubject,
      revision: '0',
    });
    expect((await ownerRead(`/v1/libraryHostedReading/metadata?subjectId=${absentSubject}`)).value).toEqual({
      state: 'none',
      subjectId: absentSubject,
      revision: '0',
    });
    expect(controlled.calls).toHaveLength(2);

    for (const path of [
      `/v1/libraryHostedReading?subjectId=${absentSubject}`,
      `/v1/libraryHostedReading/metadata?subjectId=${absentSubject}`,
    ]) {
      try {
        const response = await changeAfterCheckpointSelection(
          absentSubject,
          async () => {
            await updatePartition('moved', 'hosted-reading-point-test');
          },
          () => ownerRead(path),
        );
        expect(response.status).toBe(503);
      } finally {
        await restorePartition();
      }
    }

    for (const [state, movedTo, path] of [
      ['moved', 'hosted-reading-point-test', `/v1/libraryHostedReading?subjectId=${absentSubject}`],
      ['fenced', null, `/v1/libraryHostedReading/metadata?subjectId=${absentSubject}`],
    ] as const) {
      await updatePartition(state, movedTo);
      const unavailable = await ownerRead(path);
      expect(unavailable.status).toBe(503);
      await restorePartition();
    }
    expect(controlled.calls).toHaveLength(2);

    await f.native.command(`/v1/posts/${target.postId}`, undefined, 204, 'DELETE');
    const hiddenResumePending = ownerRead(getPath);
    await controlled.waitForCalls(3, hiddenResumePending);
    bodyReads.reset();
    await controlled.calls[2]!.finish();
    const hiddenResume = await hiddenResumePending;
    expect(hiddenResume.value).toMatchObject({
      state: 'saved',
      address: saved.value.address,
      resume: { availability: 'unavailable', occurrenceId, kind: 'chapter' },
    });

    const hiddenMetadataPending = ownerRead(metadataPath);
    await controlled.waitForCalls(4, hiddenMetadataPending);
    bodyReads.reset();
    await controlled.calls[3]!.finish();
    const hiddenMetadata = await hiddenMetadataPending;
    expect(hiddenMetadata.value).toMatchObject({
      state: 'saved',
      address: saved.value.address,
      metadata: { availability: 'unavailable', occurrenceId, kind: 'chapter' },
    });
    expect(bodyReads.count()).toBe(0);

    const revokedPending = ownerRead(metadataPath);
    await controlled.waitForCalls(5, revokedPending);
    await controlled.calls[4]!.finish(async () => {
      await f.native.pool.query("UPDATE access.account SET state='suspended' WHERE route=$1 AND account_id=$2", [
        ownerRoute,
        ownerId,
      ]);
    });
    expect((await revokedPending).status).toBe(403);
    await restoreAccount();

    const movedPending = ownerRead(getPath);
    await controlled.waitForCalls(6, movedPending);
    await controlled.calls[5]!.finish(async () => {
      await updatePartition('moved', 'hosted-reading-point-test');
    });
    expect((await movedPending).status).toBe(503);
    await restorePartition();

    const fencedPending = ownerRead(metadataPath);
    await controlled.waitForCalls(7, fencedPending);
    await controlled.calls[6]!.finish(async () => {
      await updatePartition('fenced', null);
    });
    expect((await fencedPending).status).toBe(503);
    await restorePartition();

    // Advancing the minimum authentication epoch permanently revokes this credential.
    const floorPending = ownerRead(getPath);
    await controlled.waitForCalls(8, floorPending);
    await controlled.calls[7]!.finish(() => f.invalidateReader(f.native.system.actors.other.actor.authnEpoch));
    const stale = await floorPending;
    expect(stale.status).toBe(403);
    expect(stale.value).not.toHaveProperty('address');
    expect(stale.value).not.toHaveProperty('resume');
  } finally {
    controlled.restore();
    await restoreAccount();
    await restorePartition();
  }
}
