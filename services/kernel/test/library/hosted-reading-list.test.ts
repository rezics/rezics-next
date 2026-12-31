import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { hostedReadingFixture, withChapterBodyReads, type ChapterBodyReads } from './support/hosted-reading-fixture.ts';
import { encodeReceiptKey, receiptKeysFor } from '../../src/command/receipt-key.ts';
import { ACCOUNT_ROLE_BITS as bits, encodeLocator } from '../../src/history/contract/index.ts';
import { matchesHostedReadingReceipt } from '../../src/library/hosted-reading-history.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { readHostedReadingExportPage } from '../../src/library/hosted-reading.ts';
import { peekHostedReadingPort } from '../../src/library/hosted-reading-bind.ts';
import type { HostedReadingAddress, HostedReadingPort } from '../../src/library/contract/hosted-reading.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof hostedReadingFixture>>;
beforeAll(async () => {
  f = await hostedReadingFixture();
});
afterAll(async () => {
  restorePositionProjection?.();
  await f?.close();
});

let restorePositionProjection: (() => void) | undefined;
const ownerCall = (method: 'GET' | 'POST' | 'PUT', path: string, body: unknown, key?: string) =>
  f.native.call(method, path, body, { other: true, ...(key ? { key } : {}) });

async function mountedHostedReadingList(signal?: AbortSignal) {
  const response = await f.native.system.kernel.handle(
    new Request('https://content.test/v1/libraryHostedReading/checkpoints?limit=5', {
      headers: { authorization: `Bearer ${f.native.system.actors.other.bearer}` },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  return {
    status: response.status,
    value: (await response.json()) as Record<string, any>,
    cacheControl: response.headers.get('cache-control'),
  };
}

function watchHostedReadingPort() {
  const port = peekHostedReadingPort();
  if (!port) throw new Error('Hosted reading Content port is not composed');
  const mutablePort = port as unknown as {
    readMetadata: HostedReadingPort['readMetadata'];
    resolveExact: HostedReadingPort['resolveExact'];
  };
  const originalMetadata = port.readMetadata;
  const originalExact = port.resolveExact;
  let metadataCalls = 0;
  let exactCalls = 0;
  mutablePort.readMetadata = (...args) => {
    metadataCalls += 1;
    return Reflect.apply(originalMetadata, port, args) as ReturnType<typeof originalMetadata>;
  };
  mutablePort.resolveExact = (...args) => {
    exactCalls += 1;
    return Reflect.apply(originalExact, port, args) as ReturnType<typeof originalExact>;
  };
  return {
    reset() {
      metadataCalls = 0;
      exactCalls = 0;
    },
    counts() {
      return { metadata: metadataCalls, exact: exactCalls };
    },
    restore() {
      mutablePort.readMetadata = originalMetadata;
      mutablePort.resolveExact = originalExact;
    },
  };
}

function controlHostedReadingPort() {
  const port = peekHostedReadingPort();
  if (!port) throw new Error('Hosted reading Content port is not composed');
  const mutablePort = port as unknown as { readMetadata: HostedReadingPort['readMetadata'] };
  const originalMetadata = port.readMetadata;
  const calls: Array<{
    address: Parameters<HostedReadingPort['readMetadata']>[1];
    finish(beforeResolve?: () => Promise<void>): Promise<void>;
    fail(error: unknown): void;
  }> = [];
  const started: Promise<unknown>[] = [];
  const waiters: Array<{ count: number; resolve(): void }> = [];
  let active = 0;
  let maximumActive = 0;
  const notify = () => {
    for (let index = waiters.length - 1; index >= 0; index--) {
      if (calls.length < waiters[index]!.count) continue;
      const [waiter] = waiters.splice(index, 1);
      waiter!.resolve();
    }
  };
  mutablePort.readMetadata = (...args) =>
    new Promise<Awaited<ReturnType<HostedReadingPort['readMetadata']>>>((resolve, reject) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      let settled = false;
      // Exercise the real bounded fanout. Delay delivery in the chosen order, leaving
      // the independent database reads concurrent and inside their own request scope.
      const pending = originalMetadata(...args).then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      );
      started.push(pending);
      calls.push({
        address: args[1],
        async finish(beforeResolve?: () => Promise<void>) {
          if (settled) return;
          settled = true;
          try {
            const result = await pending;
            if ('error' in result) throw result.error;
            const metadata = result.value;
            await beforeResolve?.();
            resolve(metadata);
          } catch (error) {
            reject(error);
            throw error;
          } finally {
            active -= 1;
          }
        },
        fail(error) {
          if (settled) return;
          settled = true;
          active -= 1;
          reject(error);
        },
      });
      notify();
    });
  return {
    calls,
    active: () => active,
    maximumActive: () => maximumActive,
    async waitForCalls(count: number, response: ReturnType<typeof mountedHostedReadingList>) {
      if (calls.length >= count) return;
      const arrived = Promise.withResolvers<void>();
      const waiter = { count, resolve: arrived.resolve };
      waiters.push(waiter);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          arrived.promise,
          response.then(({ status, value }) => {
            throw new Error(
              `Hosted Reading responded ${status} ${value.code ?? ''} after ${calls.length}/${count} metadata calls`,
            );
          }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`Hosted Reading reached ${calls.length}/${count} metadata calls`)),
              8000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
        const index = waiters.indexOf(waiter);
        if (index >= 0) waiters.splice(index, 1);
      }
    },
    async restore() {
      mutablePort.readMetadata = originalMetadata;
      for (const call of calls) call.fail(new Error('Hosted Reading fixture released its hold'));
      await Promise.all(started);
    },
  };
}

function projectHostedReadingPosition(occurrenceId: string, position: number) {
  const port = peekHostedReadingPort();
  if (!port) throw new Error('Hosted reading Content port is not composed');
  const mutablePort = port as unknown as {
    readMetadata: HostedReadingPort['readMetadata'];
    resolveExact: HostedReadingPort['resolveExact'];
  };
  const originalMetadata = port.readMetadata;
  const originalExact = port.resolveExact;
  mutablePort.readMetadata = async (...args) => {
    const result = await Reflect.apply(originalMetadata, port, args);
    return result.availability === 'available' && result.occurrenceId === occurrenceId
      ? { ...result, position }
      : result;
  };
  mutablePort.resolveExact = async (...args) => {
    const result = await Reflect.apply(originalExact, port, args);
    return result.availability === 'available' && result.occurrenceId === occurrenceId
      ? { ...result, position }
      : result;
  };
  return () => {
    mutablePort.readMetadata = originalMetadata;
    mutablePort.resolveExact = originalExact;
  };
}

// Given a signed-in reader saves exact chapter addresses across a published catalogue's history.
// When the reader lists private checkpoints and opens a selected saved address.
// Then the list is bounded and body-free, and opening keeps the saved history subject to current disclosure.
test('owner checkpoint pages keep exact history, current disclosure and body-free metadata', () =>
  withChapterBodyReads(checkpointPages));

async function checkpointPages(bodyReads: ChapterBodyReads) {
  const firstDocument = fromPlainText('Saved exact chapter');
  const secondDocument = fromPlainText('Second chapter');
  const firstThread = await f.native.thread('published', firstDocument);
  const secondThread = await f.native.thread('published', secondDocument);
  const firstTarget = f.target(firstThread);
  const secondTarget = f.target(secondThread);
  const opening = await f.native.thread('draft');
  const catalogueId = opening.firstPost.id;
  const firstOccurrence = f.newOccurrenceIdFor(catalogueId);
  const secondOccurrence = f.newOccurrenceIdFor(catalogueId);
  const cataloguePath = `/v1/hostedCatalogues/${catalogueId}`;
  const structure = await f.native.call(
    'POST',
    '/v1/hostedCatalogues',
    {
      postId: catalogueId,
      threadId: opening.id,
      placements: [
        {
          occurrenceId: firstOccurrence,
          parentId: null,
          position: 0,
          title: 'First chapter',
          kind: 'chapter',
          target: firstTarget,
        },
        {
          occurrenceId: secondOccurrence,
          parentId: null,
          position: 1,
          title: 'Second chapter',
          kind: 'chapter',
          target: secondTarget,
        },
      ],
    },
    { key: crypto.randomUUID() },
  );
  expect(structure.status).toBe(201);
  const ownerId = f.native.system.actors.other.actor.accountId;
  const ownerRoute = routeOf(ownerId)!;
  const catalogueRoute = routeOf(catalogueId)!;
  const subjectRoutes = [
    catalogueRoute,
    catalogueRoute ^ 0x10,
    catalogueRoute ^ 0x20,
    catalogueRoute ^ 0x30,
    catalogueRoute ^ 0x40,
  ];
  const subjectOne = await f.subjectOnRoute(subjectRoutes[0]!);
  const subjectTwo = await f.subjectOnRoute(subjectRoutes[1]!);
  const subjectThree = await f.subjectOnRoute(subjectRoutes[2]!);
  const subjectFour = await f.subjectOnRoute(subjectRoutes[3]!);
  const subjectFive = await f.subjectOnRoute(subjectRoutes[4]!);
  const subjects = [subjectOne, subjectTwo, subjectThree, subjectFour, subjectFive];
  expect(subjects.map((subjectId) => routeOf(subjectId))).toEqual(subjectRoutes);
  expect(new Set(subjects.map((subjectId) => partitionOf(routeOf(subjectId)!))).size).toBe(subjects.length);
  const publishedOpening = await f.publishOpening(opening.firstPost, subjects);
  const publication = await f.native.call(
    'POST',
    `${cataloguePath}:publish`,
    {
      expectedRevisionId: structure.value.revisionId,
      expectedPublicationId: null,
      occurrenceIds: [firstOccurrence, secondOccurrence],
    },
    { key: crypto.randomUUID() },
  );
  expect(publication.status).toBe(200);

  const firstObservation = await ownerCall('GET', `/v1/libraryHostedReading?subjectId=${subjectOne}`, undefined);
  expect(firstObservation.value).toEqual({ state: 'none', subjectId: subjectOne, revision: '0' });
  const saveOne = {
    subjectId: subjectOne,
    catalogueId,
    publicationRevisionId: publication.value.revisionId,
    occurrenceId: firstOccurrence,
    targetPostId: firstTarget.postId,
    targetRevisionId: firstTarget.revisionId,
    targetSha256: firstTarget.sha256,
    documentPosition: { blockId: 'opening-block', offset: 12 },
    expectedRevision: firstObservation.value.revision,
  };
  const saveTwo = {
    ...saveOne,
    subjectId: subjectTwo,
    occurrenceId: secondOccurrence,
    targetPostId: secondTarget.postId,
    targetRevisionId: secondTarget.revisionId,
    targetSha256: secondTarget.sha256,
    documentPosition: null,
  };
  const savedOne = await f.native.call('PUT', '/v1/libraryHostedReading', saveOne, {
    other: true,
    key: 'hosted-reading-save-one',
  });
  expect(savedOne.status, JSON.stringify(savedOne.value)).toBe(200);
  const projectedThreads = async (subjectId: string) =>
    (
      await f.native.pool.query(
        `SELECT 1 FROM content.subject_thread
         WHERE route=$1 AND subject_id=$2 AND thread_route=$3 AND thread_id=$4`,
        [routeOf(subjectId), subjectId, catalogueRoute, opening.id],
      )
    ).rows;
  expect(await projectedThreads(subjectOne)).toHaveLength(0);
  expect(await projectedThreads(subjectTwo)).toHaveLength(0);
  const unprojected = await ownerCall('PUT', '/v1/libraryHostedReading', saveTwo, crypto.randomUUID());
  expect(unprojected.status, JSON.stringify(unprojected.value)).toBe(404);
  await f.projectSubjectThread(opening.id);
  expect(await projectedThreads(subjectTwo)).toHaveLength(1);
  const savedTwo = await f.native.call('PUT', '/v1/libraryHostedReading', saveTwo, {
    other: true,
    key: 'hosted-reading-save-two',
  });
  expect(savedTwo.status, JSON.stringify(savedTwo.value)).toBe(200);
  const saveThree = {
    ...saveOne,
    subjectId: subjectThree,
    documentPosition: { blockId: 'third-checkpoint', offset: 31 },
  };
  const savedThree = await f.native.call('PUT', '/v1/libraryHostedReading', saveThree, {
    other: true,
    key: 'hosted-reading-save-three',
  });
  expect(savedThree.status, JSON.stringify(savedThree.value)).toBe(200);
  const saveFour = {
    ...saveTwo,
    subjectId: subjectFour,
    documentPosition: { blockId: 'fourth-checkpoint', offset: 41 },
  };
  const savedFour = await f.native.call('PUT', '/v1/libraryHostedReading', saveFour, {
    other: true,
    key: 'hosted-reading-save-four',
  });
  expect(savedFour.status, JSON.stringify(savedFour.value)).toBe(200);
  const saveFive = {
    ...saveOne,
    subjectId: subjectFive,
    documentPosition: { blockId: 'fifth-checkpoint', offset: 51 },
  };
  const savedFive = await f.native.call('PUT', '/v1/libraryHostedReading', saveFive, {
    other: true,
    key: 'hosted-reading-save-five',
  });
  expect(savedFive.status, JSON.stringify(savedFive.value)).toBe(200);
  restorePositionProjection = projectHostedReadingPosition(firstOccurrence, 512);

  const orderedReads = controlHostedReadingPort();
  try {
    bodyReads.reset();
    const response = mountedHostedReadingList();
    await orderedReads.waitForCalls(4, response);
    expect(orderedReads.maximumActive()).toBe(4);
    await orderedReads.calls[2]!.finish();
    await orderedReads.waitForCalls(5, response);
    await Promise.all([4, 0, 3, 1].map((index) => orderedReads.calls[index]!.finish()));
    const page = await response;
    expect(page.status).toBe(200);
    expect(page.value.items.map((item: { subjectId: string }) => item.subjectId)).toEqual([
      subjectFive,
      subjectFour,
      subjectThree,
      subjectTwo,
      subjectOne,
    ]);
    const savedAddresses: HostedReadingAddress[] = [
      savedFive.value.address,
      savedFour.value.address,
      savedThree.value.address,
      savedTwo.value.address,
      savedOne.value.address,
    ];
    expect(page.value.items.map((item: { address: unknown }) => item.address)).toEqual(savedAddresses);
    expect(orderedReads.calls.map(({ address }) => address)).toStrictEqual(
      savedAddresses.map(({ documentPosition: _position, ...chapter }) => chapter),
    );
    expect(page.value.nextCursor).toBeNull();
    expect(orderedReads.calls).toHaveLength(5);
    expect(orderedReads.maximumActive()).toBe(4);
    expect(orderedReads.active()).toBe(0);
    expect(bodyReads.count()).toBe(0);
  } finally {
    await orderedReads.restore();
  }

  const dependencyReads = controlHostedReadingPort();
  try {
    const response = mountedHostedReadingList();
    await dependencyReads.waitForCalls(4, response);
    dependencyReads.calls[1]!.fail(new Error('Content metadata dependency failed'));
    await Promise.all([3, 0, 2].map((index) => dependencyReads.calls[index]!.finish()));
    const failure = await response;
    expect(failure.status).toBe(500);
    expect(failure.value).not.toHaveProperty('items');
    expect(dependencyReads.calls).toHaveLength(4);
    expect(dependencyReads.active()).toBe(0);
  } finally {
    await dependencyReads.restore();
  }

  const cancellationReads = controlHostedReadingPort();
  try {
    const cancellation = new AbortController();
    const response = mountedHostedReadingList(cancellation.signal);
    await cancellationReads.waitForCalls(4, response);
    cancellation.abort();
    await Promise.all([2, 0, 3, 1].map((index) => cancellationReads.calls[index]!.finish()));
    const cancelled = await response;
    expect(cancelled.status).toBe(503);
    expect(cancelled.value.code).toBe('deadline_exceeded');
    expect(cancelled.cacheControl).toBe('private, no-store');
    expect(cancelled.value).not.toHaveProperty('items');
    expect(cancellationReads.calls).toHaveLength(4);
    expect(cancellationReads.active()).toBe(0);
  } finally {
    await cancellationReads.restore();
  }

  const revocationReads = controlHostedReadingPort();
  try {
    const response = mountedHostedReadingList();
    await revocationReads.waitForCalls(4, response);
    await revocationReads.calls[2]!.finish();
    await revocationReads.waitForCalls(5, response);
    await Promise.all([0, 3, 1].map((index) => revocationReads.calls[index]!.finish()));
    await revocationReads.calls[4]!.finish(async () => {
      const revoked = await f.native.pool.query(
        `UPDATE access.account SET state='suspended' WHERE route=$1 AND account_id=$2`,
        [ownerRoute, ownerId],
      );
      expect(revoked.rowCount).toBe(1);
    });
    const denied = await response;
    expect(denied.status).toBe(403);
    expect(denied.value).not.toHaveProperty('items');
    expect(revocationReads.calls).toHaveLength(5);
    expect(revocationReads.active()).toBe(0);
  } finally {
    await f.native.pool.query(`UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2`, [
      ownerRoute,
      ownerId,
    ]);
    await revocationReads.restore();
  }
  const clearedFive = await f.native.call(
    'POST',
    '/v1/libraryHostedReading:clear',
    { subjectId: subjectFive, expectedRevision: savedFive.value.revision },
    { other: true, key: 'hosted-reading-clear-five' },
  );
  expect(clearedFive.status, JSON.stringify(clearedFive.value)).toBe(200);

  // Clearing removed the live checkpoint. Both historical originals must still
  // bind the exact actor, command and event without reading that checkpoint.
  const partition = partitionOf(ownerRoute);
  const principal = { kind: 'account' as const, id: ownerId };
  for (const [kind, kindId, key] of [
    ['library.hosted_reading.save', 4007, 'hosted-reading-save-five'],
    ['library.hosted_reading.clear', 4008, 'hosted-reading-clear-five'],
  ] as const) {
    const stored = encodeReceiptKey(receiptKeysFor(f.native.pool), kind, principal, key);
    const [, version, token] = stored.split('.');
    const row = (
      await f.native.pool.query(
        `SELECT r.position, r.response, encode(r.request_digest,'hex') AS digest, b.client_id, b.requested_by,
                o.data->>'revision' AS revision
         FROM core.receipt r
         JOIN editorial.write_basis b USING(partition_no,epoch,position,transaction_id,principal_kind,principal_id)
         JOIN core.outbox o USING(partition_no,epoch,position)
         WHERE r.partition_no=$1 AND r.principal_id=$2 AND r.principal_kind='account' AND r.command_kind=$3
           AND r.idempotency_key=$4 AND r.history_kind_id=$5 AND r.history_roles=1 AND o.history_roles=1
           AND o.event_seq=0 AND o.event_count=1 AND o.subject=r.principal_id::text
           AND o.type='com.rezics.library.hosted-reading.changed.v1' AND o.data->>'subjectId'=$6`,
        [partition, ownerId, kind, stored, kindId, subjectFive],
      )
    ).rows[0]!;
    const basis = { clientId: row.client_id, requestedBy: row.requested_by };
    const matches = (subject: string) =>
      matchesHostedReadingReceipt(kind, ownerId, basis, subject, row.revision, row.response, row.digest);
    expect(matches(subjectFive)).toBeTrue();
    expect(matches(subjectOne)).toBeFalse();
    const receipt = encodeLocator({
      artifactType: 'command-receipt/v1',
      partitionNo: partition,
      principalKind: 'account',
      principalId: ownerId,
      commandKindId: kindId,
      keyVersion: Number(version),
      keyToken: Buffer.from(token!, 'base64url').toString('hex'),
    });
    const event = encodeLocator({
      artifactType: 'outbox-event/v1',
      partitionNo: partition,
      position: BigInt(row.position),
      eventSeq: 0,
    });
    const inverse = await f.native.pool.query(
      `SELECT artifact_type FROM core.history_locator
       WHERE partition_no=$1 AND account_route=$2 AND account_id=$3 AND roles=$4 AND state='pending'
         AND ((artifact_type='command-receipt/v1' AND locator=$5) OR (artifact_type='outbox-event/v1' AND locator=$6))
       ORDER BY artifact_type LIMIT 3`,
      [
        partition,
        ownerRoute,
        ownerId,
        bits.owner | bits.actor | bits.principal | bits['acting-human'],
        Buffer.from(receipt),
        Buffer.from(event),
      ],
    );
    expect(inverse.rows).toEqual([{ artifact_type: 'command-receipt/v1' }, { artifact_type: 'outbox-event/v1' }]);
  }

  const readingPort = watchHostedReadingPort();
  try {
    const metadataPath = `/v1/libraryHostedReading/metadata?subjectId=${subjectOne}`;
    bodyReads.reset();
    readingPort.reset();
    const noneSubject = newId(ownerRoute);
    const none = await f.native.call('GET', `/v1/libraryHostedReading/metadata?subjectId=${noneSubject}`, undefined, {
      other: true,
    });
    expect(none.status).toBe(200);
    expect(none.value).toEqual({ state: 'none', subjectId: noneSubject, revision: '0' });
    expect(readingPort.counts()).toEqual({ metadata: 0, exact: 0 });

    const anonymous = await f.native.call('GET', metadataPath, undefined, { anonymous: true });
    expect(anonymous.status).toBe(401);
    const privateRead = await f.native.call('GET', metadataPath);
    expect(privateRead.status).toBe(200);
    expect(privateRead.value).toEqual({ state: 'none', subjectId: subjectOne, revision: '0' });
    expect(readingPort.counts()).toEqual({ metadata: 0, exact: 0 });

    const metadataRead = await f.native.call('GET', metadataPath, undefined, { other: true });
    expect(metadataRead.status).toBe(200);
    expect(metadataRead.value).toMatchObject({
      state: 'saved',
      subjectId: subjectOne,
      revision: savedOne.value.revision,
      address: savedOne.value.address,
      metadata: {
        availability: 'available',
        occurrenceId: firstOccurrence,
        position: 512,
        title: 'First chapter',
        target: firstTarget,
      },
    });
    expect(metadataRead.value).not.toHaveProperty('resume');
    expect(readingPort.counts()).toEqual({ metadata: 1, exact: 0 });
    expect(bodyReads.count()).toBe(0);
    expect(
      (
        await f.native.call(
          'GET',
          `/v1/libraryHostedReading/metadata?subjectId=${subjectOne}&subjectId=${subjectTwo}`,
          undefined,
          { other: true },
        )
      ).status,
    ).toBe(400);
  } finally {
    readingPort.restore();
  }

  {
    bodyReads.reset();
    const firstPage = await f.native.call('GET', '/v1/libraryHostedReading/checkpoints?limit=1', undefined, {
      other: true,
    });
    expect(firstPage.status).toBe(200);
    expect(firstPage.value.items).toHaveLength(1);
    expect(firstPage.value.items[0]).toMatchObject({
      subjectId: subjectFour,
      revision: '1',
      address: {
        catalogueId,
        publicationRevisionId: publication.value.revisionId,
        occurrenceId: secondOccurrence,
        targetRevisionId: secondTarget.revisionId,
        targetSha256: secondTarget.sha256,
      },
      metadata: {
        availability: 'available',
        title: 'Second chapter',
        target: secondTarget,
      },
    });
    expect(firstPage.value.nextCursor).toEqual(expect.any(String));
    const secondPage = await f.native.call(
      'GET',
      `/v1/libraryHostedReading/checkpoints?limit=1&cursor=${encodeURIComponent(firstPage.value.nextCursor)}`,
      undefined,
      { other: true },
    );
    expect(secondPage.status).toBe(200);
    expect(secondPage.value.items.map((item: { subjectId: string }) => item.subjectId)).toEqual([subjectThree]);
    expect(secondPage.value.items[0]).toMatchObject({
      subjectId: subjectThree,
      address: {
        catalogueId,
        publicationRevisionId: publication.value.revisionId,
        occurrenceId: firstOccurrence,
        targetRevisionId: firstTarget.revisionId,
        targetSha256: firstTarget.sha256,
      },
      metadata: { availability: 'available', position: 512, title: 'First chapter', target: firstTarget },
    });
    expect(secondPage.value.nextCursor).toEqual(expect.any(String));
    const thirdPage = await f.native.call(
      'GET',
      `/v1/libraryHostedReading/checkpoints?limit=1&cursor=${encodeURIComponent(secondPage.value.nextCursor)}`,
      undefined,
      { other: true },
    );
    expect(thirdPage.status).toBe(200);
    expect(thirdPage.value.items.map((item: { subjectId: string }) => item.subjectId)).toEqual([subjectTwo]);
    expect(thirdPage.value.nextCursor).toEqual(expect.any(String));
    const fourthPage = await f.native.call(
      'GET',
      `/v1/libraryHostedReading/checkpoints?limit=1&cursor=${encodeURIComponent(thirdPage.value.nextCursor)}`,
      undefined,
      { other: true },
    );
    expect(fourthPage.status).toBe(200);
    expect(fourthPage.value.items.map((item: { subjectId: string }) => item.subjectId)).toEqual([subjectOne]);
    const listed = [firstPage, secondPage, thirdPage, fourthPage].flatMap((page) =>
      page.value.items.map((item: { subjectId: string }) => item.subjectId),
    );
    const retained = subjects.filter((subject) => subject !== subjectFive);
    expect(listed).toEqual(retained.toReversed());
    expect(new Set(listed).size).toBe(retained.length);
    expect(listed).not.toContain(subjectFive);
    expect(fourthPage.value.nextCursor).toBeNull();
    const laterPageSubjectId = fourthPage.value.items[0].subjectId;
    const laterPageAddress = fourthPage.value.items[0].address;
    expect(laterPageAddress).toEqual(savedOne.value.address);
    expect(bodyReads.count()).toBe(0);
    const opened = await f.native.call('GET', `/v1/libraryHostedReading?subjectId=${laterPageSubjectId}`, undefined, {
      other: true,
    });
    expect(opened.status).toBe(200);
    const exactBytes = Buffer.from(serializeDocument(firstDocument), 'utf8');
    expect(opened.value).toMatchObject({
      state: 'saved',
      address: laterPageAddress,
      resume: {
        availability: 'available',
        position: 512,
        target: firstTarget,
        document: {
          canonicalBytes: exactBytes.toString('base64'),
          sha256: createHash('sha256').update(exactBytes).digest('hex'),
        },
      },
    });
    expect(bodyReads.count()).toBeGreaterThan(0);
    expect(
      (
        await f.native.call(
          'GET',
          `/v1/libraryHostedReading/checkpoints?limit=1&cursor=${encodeURIComponent(firstPage.value.nextCursor)}`,
          undefined,
          { anonymous: true },
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await f.native.call(
          'GET',
          `/v1/libraryHostedReading/checkpoints?limit=1&cursor=${encodeURIComponent(firstPage.value.nextCursor)}`,
        )
      ).status,
    ).toBe(400);

    const beforeRetry = await f.native.pool.query(
      `SELECT revision::text,activity_sequence::text,changed_at::text
       FROM library.hosted_reading WHERE route=$1 AND account_id=$2 AND subject_id=$3`,
      [ownerRoute, ownerId, subjectOne],
    );
    const retry = await f.native.call('PUT', '/v1/libraryHostedReading', saveOne, {
      other: true,
      key: 'hosted-reading-save-one',
    });
    expect(retry.value).toEqual(savedOne.value);
    const afterRetry = await f.native.pool.query(
      `SELECT revision::text,activity_sequence::text,changed_at::text
       FROM library.hosted_reading WHERE route=$1 AND account_id=$2 AND subject_id=$3`,
      [ownerRoute, ownerId, subjectOne],
    );
    expect(afterRetry.rows).toEqual(beforeRetry.rows);
  }

  const frozen = await f.native.revise(publishedOpening, { subjectIds: [subjectOne] });
  expect(frozen.status, JSON.stringify(frozen.value)).toBe(412);
  expect((await f.native.state(catalogueId)).head_revision_id).toBe(publishedOpening.revisionId);

  // A published opening cannot be rebound. Withdraw its public release through the owner's command.
  const retired = await f.native.call(
    'POST',
    `${cataloguePath}:publish`,
    {
      expectedRevisionId: structure.value.revisionId,
      expectedPublicationId: publication.value.revisionId,
      occurrenceIds: [],
    },
    { key: crypto.randomUUID() },
  );
  expect(retired.status, JSON.stringify(retired.value)).toBe(200);
  const beforeRetiredPublicationSave = await f.native.pool.query(
    `SELECT revision::text,activity_sequence::text,changed_at::text,publication_revision_id,occurrence_id
     FROM library.hosted_reading WHERE route=$1 AND account_id=$2 AND subject_id=$3`,
    [ownerRoute, ownerId, subjectTwo],
  );
  const retiredSave = await f.native.call(
    'PUT',
    '/v1/libraryHostedReading',
    {
      ...saveTwo,
      documentPosition: { blockId: 'withdrawn-publication', offset: 4 },
      expectedRevision: savedTwo.value.revision,
    },
    { other: true, key: crypto.randomUUID() },
  );
  expect(retiredSave.status).toBe(404);
  const afterRetiredPublicationSave = await f.native.pool.query(
    `SELECT revision::text,activity_sequence::text,changed_at::text,publication_revision_id,occurrence_id
     FROM library.hosted_reading WHERE route=$1 AND account_id=$2 AND subject_id=$3`,
    [ownerRoute, ownerId, subjectTwo],
  );
  expect(afterRetiredPublicationSave.rows).toEqual(beforeRetiredPublicationSave.rows);

  const moved = await f.native.call(
    'POST',
    `${cataloguePath}:revise`,
    {
      expectedRevisionId: structure.value.revisionId,
      placements: [
        {
          occurrenceId: secondOccurrence,
          parentId: null,
          position: 0,
          title: 'Second chapter moved first',
          kind: 'chapter',
          target: secondTarget,
        },
        {
          occurrenceId: firstOccurrence,
          parentId: null,
          position: 1,
          title: 'First chapter moved second',
          kind: 'chapter',
          target: firstTarget,
        },
      ],
    },
    { key: crypto.randomUUID() },
  );
  expect(moved.status).toBe(200);
  const laterPublication = await f.native.call(
    'POST',
    `${cataloguePath}:publish`,
    {
      expectedRevisionId: moved.value.revisionId,
      expectedPublicationId: retired.value.revisionId,
      occurrenceIds: [secondOccurrence, firstOccurrence],
    },
    { key: crypto.randomUUID() },
  );
  expect(laterPublication.status).toBe(200);
  const historicalSave = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    { ...saveOne, expectedRevision: savedOne.value.revision },
    crypto.randomUUID(),
  );
  expect(historicalSave.status, JSON.stringify(historicalSave.value)).toBe(200);
  expect(historicalSave.value.address.publicationRevisionId).toBe(publication.value.revisionId);

  const clearAKey = 'hosted-reading-clear-A';
  const clearAInput = { subjectId: subjectOne, expectedRevision: historicalSave.value.revision };
  const clearA = await ownerCall('POST', '/v1/libraryHostedReading:clear', clearAInput, clearAKey);
  expect(clearA.status).toBe(200);
  const emptyAfterClear = await ownerCall(
    'GET',
    `/v1/libraryHostedReading/metadata?subjectId=${subjectOne}`,
    undefined,
  );
  expect(emptyAfterClear.value).toEqual({ state: 'none', subjectId: subjectOne, revision: expect.any(String) });
  expect(BigInt(emptyAfterClear.value.revision)).toBeGreaterThan(BigInt(historicalSave.value.revision));

  // Two devices saw the first empty checkpoint. Only one save committed before the clear.
  const delayed = await ownerCall('PUT', '/v1/libraryHostedReading', saveOne, 'hosted-reading-delayed-first-save');
  expect(delayed.status).toBe(409);
  const replayedA = await ownerCall('PUT', '/v1/libraryHostedReading', saveOne, 'hosted-reading-save-one');
  expect(replayedA.value).toEqual(savedOne.value);
  const changedRetry = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    { ...saveOne, expectedRevision: emptyAfterClear.value.revision },
    'hosted-reading-save-one',
  );
  expect(changedRetry.status).toBe(422);
  expect((await ownerCall('GET', `/v1/libraryHostedReading?subjectId=${subjectOne}`, undefined)).value).toEqual(
    emptyAfterClear.value,
  );

  const saveBInput = {
    ...saveOne,
    documentPosition: { blockId: 'new-checkpoint', offset: 73 },
    expectedRevision: emptyAfterClear.value.revision,
  };
  const savedB = await ownerCall('PUT', '/v1/libraryHostedReading', saveBInput, 'hosted-reading-save-B');
  expect(BigInt(savedB.value.revision)).toBeGreaterThan(BigInt(emptyAfterClear.value.revision));

  const staleUpdate = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    {
      ...saveOne,
      documentPosition: { blockId: 'delayed-old-position', offset: 19 },
      expectedRevision: historicalSave.value.revision,
    },
    'hosted-reading-stale-update-A',
  );
  expect(staleUpdate.status).toBe(409);
  const staleClear = await ownerCall(
    'POST',
    '/v1/libraryHostedReading:clear',
    clearAInput,
    'hosted-reading-stale-clear-A',
  );
  expect(staleClear.status).toBe(409);

  const replayedClearA = await ownerCall('POST', '/v1/libraryHostedReading:clear', clearAInput, clearAKey);
  expect(replayedClearA.value).toEqual(clearA.value);
  const afterOldReplays = await ownerCall('GET', `/v1/libraryHostedReading?subjectId=${subjectOne}`, undefined);
  expect(afterOldReplays.value).toMatchObject({
    state: 'saved',
    revision: savedB.value.revision,
    address: savedB.value.address,
    resume: { availability: 'available', occurrenceId: firstOccurrence, target: firstTarget },
  });

  const currentWrite = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    {
      ...saveBInput,
      documentPosition: { blockId: 'current-checkpoint', offset: 88 },
      expectedRevision: savedB.value.revision,
    },
    'hosted-reading-current-fence-write',
  );
  expect(currentWrite.status, JSON.stringify(currentWrite.value)).toBe(200);
  const withdrawn = await f.native.call(
    'POST',
    `${cataloguePath}:publish`,
    {
      expectedRevisionId: moved.value.revisionId,
      expectedPublicationId: laterPublication.value.revisionId,
      occurrenceIds: [],
    },
    { key: crypto.randomUUID() },
  );
  expect(withdrawn.status).toBe(200);

  // Withdrawal closes new writes even while the Thread projection and exact history survive.
  expect(await projectedThreads(subjectTwo)).toHaveLength(1);
  const storedCheckpoint = async () =>
    (
      await f.native.pool.query(
        `SELECT revision::text,activity_sequence::text,changed_at::text,publication_revision_id,occurrence_id,
                document_block_id,document_offset
         FROM library.hosted_reading WHERE route=$1 AND account_id=$2 AND subject_id=$3`,
        [ownerRoute, ownerId, subjectTwo],
      )
    ).rows;
  const beforeRejectedSave = await storedCheckpoint();
  expect(beforeRejectedSave).toHaveLength(1);
  const withdrawnSave = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    {
      ...saveTwo,
      documentPosition: { blockId: 'withdrawn-catalogue', offset: 4 },
      expectedRevision: savedTwo.value.revision,
    },
    crypto.randomUUID(),
  );
  expect(withdrawnSave.status, JSON.stringify(withdrawnSave.value)).toBe(404);
  const priorReceipt = await ownerCall('PUT', '/v1/libraryHostedReading', saveTwo, 'hosted-reading-save-two');
  expect(priorReceipt.value).toEqual(savedTwo.value);
  expect(await storedCheckpoint()).toEqual(beforeRejectedSave);

  {
    bodyReads.reset();
    const current = await f.native.call('GET', '/v1/libraryHostedReading/checkpoints', undefined, { other: true });
    const historical = current.value.items.find((item: { subjectId: string }) => item.subjectId === subjectOne);
    expect(historical).toMatchObject({
      revision: currentWrite.value.revision,
      address: {
        publicationRevisionId: publication.value.revisionId,
        occurrenceId: firstOccurrence,
        documentPosition: { blockId: 'current-checkpoint', offset: 88 },
      },
      metadata: { availability: 'available', position: 512, title: 'First chapter', target: firstTarget },
    });
    expect(historical.address).toEqual(currentWrite.value.address);
    expect(current.value.items.find((item: { subjectId: string }) => item.subjectId === subjectTwo)).toMatchObject({
      subjectId: subjectTwo,
      revision: savedTwo.value.revision,
      address: savedTwo.value.address,
    });
    expect(bodyReads.count()).toBe(0);
    const opened = await f.native.call('GET', `/v1/libraryHostedReading?subjectId=${subjectOne}`, undefined, {
      other: true,
    });
    const exactBytes = Buffer.from(serializeDocument(firstDocument), 'utf8');
    expect(opened.value).toMatchObject({
      state: 'saved',
      revision: currentWrite.value.revision,
      address: historical.address,
      resume: {
        availability: 'available',
        position: 512,
        target: firstTarget,
        document: {
          canonicalBytes: exactBytes.toString('base64'),
          sha256: createHash('sha256').update(exactBytes).digest('hex'),
        },
      },
    });
    expect(bodyReads.count()).toBeGreaterThan(0);
  }
  restorePositionProjection?.();
  restorePositionProjection = undefined;

  const cleared = await f.native.call(
    'POST',
    '/v1/libraryHostedReading:clear',
    { subjectId: subjectTwo, expectedRevision: savedTwo.value.revision },
    { other: true, key: crypto.randomUUID() },
  );
  expect(cleared.status).toBe(200);
  const clearedThree = await f.native.call(
    'POST',
    '/v1/libraryHostedReading:clear',
    { subjectId: subjectThree, expectedRevision: savedThree.value.revision },
    { other: true, key: crypto.randomUUID() },
  );
  expect(clearedThree.status).toBe(200);
  const clearedFour = await f.native.call(
    'POST',
    '/v1/libraryHostedReading:clear',
    { subjectId: subjectFour, expectedRevision: savedFour.value.revision },
    { other: true, key: crypto.randomUUID() },
  );
  expect(clearedFour.status).toBe(200);
  const afterClear = await f.native.call('GET', '/v1/libraryHostedReading/checkpoints', undefined, { other: true });
  expect(afterClear.value.items.map((item: { subjectId: string }) => item.subjectId)).toEqual([subjectOne]);

  await f.native.command(`/v1/posts/${firstTarget.postId}`, undefined, 204, 'DELETE');
  const unavailablePort = watchHostedReadingPort();
  try {
    unavailablePort.reset();
    bodyReads.reset();
    const unavailable = await f.native.call(
      'GET',
      `/v1/libraryHostedReading/metadata?subjectId=${subjectOne}`,
      undefined,
      { other: true },
    );
    expect(unavailable.status).toBe(200);
    expect(unavailable.value).toMatchObject({
      state: 'saved',
      subjectId: subjectOne,
      revision: currentWrite.value.revision,
      address: currentWrite.value.address,
      metadata: { availability: 'unavailable', occurrenceId: firstOccurrence, kind: 'chapter' },
    });
    expect(unavailablePort.counts()).toEqual({ metadata: 1, exact: 0 });
    expect(bodyReads.count()).toBe(0);
  } finally {
    unavailablePort.restore();
  }
  const concealedPage = await f.native.call('GET', '/v1/libraryHostedReading/checkpoints', undefined, { other: true });
  const concealed = concealedPage.value.items[0];
  expect(concealed.address).toMatchObject({
    targetPostId: firstTarget.postId,
    targetRevisionId: firstTarget.revisionId,
    targetSha256: firstTarget.sha256,
  });
  expect(concealed.metadata).toEqual({
    availability: 'unavailable',
    occurrenceId: firstOccurrence,
    kind: 'chapter',
  });
  expect(concealed.metadata).not.toHaveProperty('title');
  expect(concealed.metadata).not.toHaveProperty('target');
  const concealedOpen = await f.native.call('GET', `/v1/libraryHostedReading?subjectId=${subjectOne}`, undefined, {
    other: true,
  });
  expect(concealedOpen.value.resume).toEqual({
    availability: 'unavailable',
    occurrenceId: firstOccurrence,
    kind: 'chapter',
  });

  const clearCurrent = await ownerCall(
    'POST',
    '/v1/libraryHostedReading:clear',
    { subjectId: subjectOne, expectedRevision: currentWrite.value.revision },
    'hosted-reading-current-fence-clear',
  );
  expect(clearCurrent.status, JSON.stringify(clearCurrent.value)).toBe(200);
  expect((await ownerCall('GET', `/v1/libraryHostedReading?subjectId=${subjectOne}`, undefined)).value).toEqual({
    state: 'none',
    subjectId: subjectOne,
    revision: String(BigInt(currentWrite.value.revision) + 1n),
  });
  const absentPage = await ownerCall('GET', '/v1/libraryHostedReading/checkpoints', undefined);
  expect(absentPage.value).toEqual({ items: [], nextCursor: null });
  const exported = await readHostedReadingExportPage(
    f.native.pool,
    ownerRoute,
    ownerId,
    '00000000-0000-0000-0000-000000000000',
    100,
  );
  expect(exported.map((item: { subject_id: string }) => item.subject_id)).not.toContain(subjectOne);
}

test('checkpoint languages retain the exact published body and advance the existing owner source fence', async () => {
  const opening = await f.native.thread('draft', fromPlainText('Language catalogue'));
  const catalogueId = opening.firstPost.id;
  const subjectId = await f.subjectOnRoute(routeOf(catalogueId)!);
  const canonical = await f.native.thread('published', fromPlainText('Canonical chapter'));
  const alternative = await f.native.thread('published', fromPlainText('Published alternate chapter'));
  const canonicalTarget = f.target(canonical);
  const alternativeTarget = f.target(alternative);
  const occurrenceId = f.newOccurrenceIdFor(catalogueId);
  const path = `/v1/hostedCatalogues/${catalogueId}`;
  const created = await f.native.call('POST', '/v1/hostedCatalogues', {
    postId: catalogueId,
    threadId: opening.id,
    placements: [],
  });
  expect(created.status, JSON.stringify(created.value)).toBe(201);
  await f.publishOpening(opening.firstPost, [subjectId]);
  const inserted = await f.native.call('POST', `${path}:insertDraftPoint`, {
    expectedRevisionId: created.value.revisionId,
    occurrenceId,
    parentId: null,
    beforeOccurrenceId: null,
    title: 'Canonical chapter',
    placement: { kind: 'chapter', target: canonicalTarget },
  });
  expect(inserted.status, JSON.stringify(inserted.value)).toBe(200);
  const english = await f.native.call('POST', `${path}/occurrences/${occurrenceId}:bindLanguage`, {
    expectedRevisionId: inserted.value.revisionId,
    language: 'en',
    title: 'Canonical chapter',
    target: canonicalTarget,
    makeDefault: true,
  });
  expect(english.status, JSON.stringify(english.value)).toBe(200);
  const chinese = await f.native.call('POST', `${path}/occurrences/${occurrenceId}:bindLanguage`, {
    expectedRevisionId: english.value.revisionId,
    language: 'zh-Hans',
    title: 'Published alternate title',
    target: alternativeTarget,
  });
  expect(chinese.status, JSON.stringify(chinese.value)).toBe(200);
  const publication = await f.native.call('POST', `${path}:publish`, {
    expectedRevisionId: chinese.value.revisionId,
    expectedPublicationId: null,
    occurrenceIds: [occurrenceId],
  });
  expect(publication.status, JSON.stringify(publication.value)).toBe(200);
  const ownerId = f.native.system.actors.other.actor.accountId;
  const sourceFence = async () => {
    const result = await f.native.pool.query<{ generation: string }>(
      `SELECT generation::text FROM library.native_source_fence WHERE route=$1 AND kind='account' AND owner_id=$2`,
      [routeOf(ownerId), ownerId],
    );
    return BigInt(result.rows[0]?.generation ?? '0');
  };
  const before = await sourceFence();
  const input = {
    subjectId,
    catalogueId,
    publicationRevisionId: publication.value.revisionId,
    occurrenceId,
    bodyLanguage: 'zh-Hans',
    targetPostId: alternativeTarget.postId,
    targetRevisionId: alternativeTarget.revisionId,
    targetSha256: alternativeTarget.sha256,
    documentPosition: { blockId: 'alternate-block', offset: 9 },
    expectedRevision: '0',
  };
  const { documentPosition, expectedRevision: _revision, ...selection } = input;
  const { subjectId: _subject, ...chapter } = selection;
  const port = peekHostedReadingPort();
  if (!port) throw new Error('Hosted reading Content port is not composed');
  const mutable = port as { validateSelection: HostedReadingPort['validateSelection'] };
  const validate = port.validateSelection;
  let injected = false;
  mutable.validateSelection = async (...args) => {
    expect(args[1]).toStrictEqual(selection);
    const result = await validate(...args);
    if (!result.ok) return result;
    expect(result.address).toStrictEqual(chapter);
    // An extra field returned by a faulty adapter must never replace the reader's own position.
    injected = true;
    return { ok: true, address: { ...result.address, documentPosition: { blockId: 'other', offset: 99 } } };
  };
  const saved = await ownerCall('PUT', '/v1/libraryHostedReading', input, crypto.randomUUID()).finally(() => {
    mutable.validateSelection = validate;
  });
  expect(saved.status, JSON.stringify(saved.value)).toBe(200);
  expect(injected).toBe(true);
  expect(saved.value.address).toStrictEqual({ ...chapter, documentPosition });
  const afterSave = await sourceFence();
  expect(afterSave > before).toBe(true);
  const laterRevision = await f.native.revise(alternative.firstPost, {
    body: fromPlainText('Later unselected alternate'),
  });
  expect(laterRevision.status, JSON.stringify(laterRevision.value)).toBe(200);
  const resumed = await ownerCall('GET', `/v1/libraryHostedReading?subjectId=${subjectId}`, undefined);
  expect(resumed.status, JSON.stringify(resumed.value)).toBe(200);
  expect(resumed.value.address).toEqual(saved.value.address);
  expect(resumed.value.resume).toMatchObject({
    availability: 'available',
    bodyLanguage: 'zh-Hans',
    title: 'Published alternate title',
    target: alternativeTarget,
    document: { sha256: alternativeTarget.sha256 },
  });
  const metadata = await ownerCall('GET', `/v1/libraryHostedReading/metadata?subjectId=${subjectId}`, undefined);
  expect(metadata.value.metadata).toMatchObject({ bodyLanguage: 'zh-Hans', target: alternativeTarget });
  expect(metadata.value.metadata).not.toHaveProperty('document');
  const exported = await readHostedReadingExportPage(
    f.native.pool,
    routeOf(ownerId)!,
    ownerId,
    '00000000-0000-0000-0000-000000000000',
    100,
  );
  expect(exported.find((row) => row.subject_id === subjectId)).toMatchObject({
    target_post_id: alternativeTarget.postId,
    bodyLanguage: 'zh-Hans',
    document_block_id: documentPosition.blockId,
    document_offset: documentPosition.offset,
  });
  const page = await ownerCall('GET', '/v1/libraryHostedReading/checkpoints', undefined);
  expect(page.value.items.find((item: { subjectId: string }) => item.subjectId === subjectId)).toMatchObject({
    address: saved.value.address,
    metadata: { bodyLanguage: 'zh-Hans', target: alternativeTarget },
  });
  const beforeRejectedWrites = await sourceFence();
  const invalid = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    {
      ...input,
      expectedRevision: saved.value.revision,
      bodyLanguage: 'en',
      documentPosition: null,
    },
    crypto.randomUUID(),
  );
  expect(invalid.status).toBe(404);
  // A Post and revision on different routes cannot form an address.
  const malformed = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    {
      ...input,
      expectedRevision: saved.value.revision,
      targetPostId: newId(routeOf(alternativeTarget.postId)! ^ 0x10),
    },
    crypto.randomUUID(),
  );
  expect(malformed.status).toBe(400);
  // This exact Post exists, but the selected language points to a different chapter.
  const wrongPost = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    {
      ...input,
      expectedRevision: saved.value.revision,
      targetPostId: canonicalTarget.postId,
      targetRevisionId: canonicalTarget.revisionId,
      targetSha256: canonicalTarget.sha256,
    },
    crypto.randomUUID(),
  );
  expect(wrongPost.status).toBe(404);
  expect(await sourceFence()).toBe(beforeRejectedWrites);
  const unchanged = await ownerCall('GET', `/v1/libraryHostedReading?subjectId=${subjectId}`, undefined);
  expect(unchanged.value).toMatchObject({ revision: saved.value.revision, address: saved.value.address });
  const updated = await ownerCall(
    'PUT',
    '/v1/libraryHostedReading',
    {
      ...input,
      bodyLanguage: undefined,
      targetPostId: canonicalTarget.postId,
      targetRevisionId: canonicalTarget.revisionId,
      targetSha256: canonicalTarget.sha256,
      expectedRevision: saved.value.revision,
      documentPosition: null,
    },
    crypto.randomUUID(),
  );
  expect(updated.status, JSON.stringify(updated.value)).toBe(200);
  expect(updated.value.address).not.toHaveProperty('bodyLanguage');
  expect(updated.value.address.documentPosition).toBeNull();
  const afterUpdate = await sourceFence();
  expect(afterUpdate > afterSave).toBe(true);
  const cleared = await ownerCall(
    'POST',
    '/v1/libraryHostedReading:clear',
    {
      subjectId,
      expectedRevision: updated.value.revision,
    },
    crypto.randomUUID(),
  );
  expect(cleared.status, JSON.stringify(cleared.value)).toBe(200);
  expect((await sourceFence()) > afterUpdate).toBe(true);
});
