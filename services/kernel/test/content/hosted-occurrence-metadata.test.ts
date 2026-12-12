import { expect, setDefaultTimeout, test } from 'bun:test';
import { SESSION_HEADER } from '@rezics/operations/protocol';
import { createHash } from 'node:crypto';
import readChain from '../../src/content/read-chain.sql';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);

test('mounted occurrence metadata preserves selection and disclosure without body reads; exact opening keeps bytes', async () => {
  const f = await hostedChaptersFixture();
  const observer = observeSql(f.native.pool);
  try {
    const target = f.target(await f.native.thread());
    const protectedTarget = await f.protectedChapter();
    const ids = Array.from({ length: 3 }, () => f.newOccurrenceId());
    const path = `/v1/hostedCatalogues/${f.catalogueId}`;
    const created = await f.native.command('/v1/hostedCatalogues', {
      postId: f.catalogueId,
      threadId: f.threadId,
      placements: ids.map((occurrenceId, position) => ({
        occurrenceId,
        parentId: null,
        position,
        title: `Slot ${position}`,
        ...(position === 2 ? { kind: 'part' } : { kind: 'chapter', target: position ? protectedTarget : target }),
      })),
    });
    const published = await f.native.command(
      `${path}:publish`,
      {
        expectedRevisionId: created.revisionId,
        expectedPublicationId: null,
        occurrenceIds: ids,
      },
      200,
    );
    const get = (id: string, query = '', anonymous = true) =>
      f.native.call('GET', `${path}/occurrences/${id}/metadata${query}`, undefined, { anonymous });
    const start = observer.records.length;
    for (const [query, revisionId, kind, sourceRevisionId, anonymous] of [
      ['', published.revisionId, 'publication', created.revisionId, true],
      [
        `?revisionId=${published.revisionId}&kind=publication`,
        published.revisionId,
        'publication',
        created.revisionId,
        true,
      ],
      ['?kind=structure', created.revisionId, 'structure', null, false],
    ] as const) {
      const result = await get(ids[0]!, query, anonymous);
      expect(result.status).toBe(200);
      expect(result.value).toEqual({
        catalogueId: f.catalogueId,
        revisionId,
        kind,
        sourceRevisionId,
        occurrence: {
          occurrenceId: ids[0],
          parentId: null,
          position: 0,
          kind: 'chapter',
          availability: 'available',
          title: 'Slot 0',
          target,
        },
      });
    }
    expect((await get(ids[1]!)).value.occurrence).toEqual({
      occurrenceId: ids[1],
      parentId: null,
      position: 1,
      kind: 'chapter',
      availability: 'unavailable',
    });
    expect((await get(ids[2]!)).value.occurrence).toEqual({
      occurrenceId: ids[2],
      parentId: null,
      position: 2,
      kind: 'part',
      availability: 'available',
      title: 'Slot 2',
      target: null,
    });
    for (const [id, query, status] of [
      [ids[0]!, '?kind=structure', 404],
      [ids[0]!, `?revisionId=${published.revisionId}&kind=structure`, 404],
      [f.newOccurrenceId(), '', 404],
      [ids[0]!, '?kind=invalid', 400],
      [ids[0]!, '?revisionId=invalid', 400],
      [ids[0]!, '?document=true', 400],
    ] as const)
      expect((await get(id, query)).status).toBe(status);
    const response = await f.native.system.kernel.handle(
      new Request(`https://content.test${path}/occurrences/${ids[0]}/metadata`),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get(SESSION_HEADER)).toEqual(expect.any(String));
    await response.json();
    await f.native.command(
      `${path}:publish`,
      {
        expectedRevisionId: created.revisionId,
        expectedPublicationId: published.revisionId,
        occurrenceIds: [],
      },
      200,
    );
    expect((await get(ids[0]!)).status).toBe(404);
    const historical = await get(ids[0]!, `?revisionId=${published.revisionId}`);
    expect(historical.status).toBe(200);
    expect(historical.value.occurrence.target).toEqual(target);
    const bodyProbes = (from: number) =>
      observer.records
        .slice(from)
        .filter(
          (row) => row.statement === readChain.sql && row.parameters[readChain.params.indexOf('include_body')] === true,
        );
    expect(bodyProbes(start)).toHaveLength(0);
    const beforeOpen = observer.records.length;
    const opened = await f.native.call(
      'GET',
      `${path}/occurrences/${ids[0]}?revisionId=${published.revisionId}`,
      undefined,
      { anonymous: true },
    );
    expect(opened.status).toBe(200);
    expect(opened.value.occurrence).toEqual(historical.value.occurrence);
    expect(createHash('sha256').update(Buffer.from(opened.value.document.canonicalBytes, 'base64')).digest('hex')).toBe(
      target.sha256,
    );
    expect(bodyProbes(beforeOpen)).toHaveLength(1);
    const revisions = observer.records
      .slice(beforeOpen)
      .filter(
        ({ statement, parameters }) =>
          statement === readChain.sql && parameters[readChain.params.indexOf('id')] === target.revisionId,
      );
    // Observe the original, prepare the current grant, read one body, then
    // close that original with fresh byte-free metadata.
    expect(revisions.map(({ parameters }) => parameters[readChain.params.indexOf('include_body')])).toEqual([
      false,
      false,
      true,
      false,
    ]);
    const descriptors = observer.records
      .slice(beforeOpen)
      .filter(
        ({ statement, parameters }) =>
          statement.includes('content.hosted_structure_revision') &&
          statement.includes('content.hosted_version_revision') &&
          parameters.includes(published.revisionId),
      );
    expect(descriptors).toHaveLength(1);

    // Remove the parent after the exact public descriptor is chosen, before any body can escape.
    const held = observer.hold({ statement: descriptors[0]!.statement }, 'after');
    const pending = f.native.call(
      'GET',
      `${path}/occurrences/${ids[0]}/body?kind=publication&revisionId=${published.revisionId}`,
      undefined,
      { anonymous: true },
    );
    try {
      await Promise.race([
        held.entered,
        pending.then(() => {
          throw new Error('The exact publication was never selected');
        }),
      ]);
      const removed = await f.native.system.kernel.handle(
        new Request(`https://content.test/v1/posts/${f.catalogueId}`, {
          method: 'DELETE',
          headers: {
            authorization: `Bearer ${f.native.author.bearer}`,
            'idempotency-key': JSON.stringify(crypto.randomUUID()),
          },
        }),
      );
      expect(removed.status).toBe(204);
    } finally {
      held.release();
    }
    const hidden = await pending;
    expect(hidden.status).toBe(404);
    expect(hidden.value).not.toHaveProperty('document');
    expect((await get(ids[0]!, `?revisionId=${published.revisionId}`)).status).toBe(404);
  } finally {
    await observer.close();
    await f.close();
  }
});

test('a target removed after byte selection cannot escape its final chapter check', async () => {
  const f = await hostedChaptersFixture();
  const observer = observeSql(f.native.pool);
  try {
    const target = f.target(await f.native.thread());
    const occurrenceId = f.newOccurrenceId();
    const path = '/v1/hostedCatalogues/' + f.catalogueId;
    const structure = await f.native.command('/v1/hostedCatalogues', {
      postId: f.catalogueId,
      threadId: f.threadId,
      placements: [{ occurrenceId, parentId: null, position: 0, title: 'Retained bytes', kind: 'chapter', target }],
    });
    const published = await f.native.command(
      path + ':publish',
      {
        expectedRevisionId: structure.revisionId,
        expectedPublicationId: null,
        occurrenceIds: [occurrenceId],
      },
      200,
    );
    const read = () =>
      f.native.call(
        'GET',
        path + '/occurrences/' + occurrenceId + '/body?kind=publication&revisionId=' + published.revisionId,
        undefined,
        { anonymous: true },
      );
    const from = observer.records.length;
    const initial = await read();
    expect(initial.status).toBe(200);
    expect(initial.value.document.sha256).toBe(target.sha256);
    const body = (record: (typeof observer.records)[number]) =>
      record.parameters[readChain.params.indexOf('include_body')] === true &&
      record.parameters[readChain.params.indexOf('id')] === target.revisionId;
    const reads = observer.records.slice(from).filter((r) => r.statement === readChain.sql);
    const occurrence = reads.findIndex(body) + 1;
    expect(occurrence).toBeGreaterThan(0);
    const held = observer.hold({ statement: readChain.sql, occurrence }, 'after');
    const pending = read();
    try {
      const selected = await Promise.race([
        held.entered,
        pending.then(() => {
          throw new Error('Opening did not select the target body');
        }),
      ]);
      expect(body(selected)).toBe(true);
      const removed = await f.native.system.kernel.handle(
        new Request('https://content.test/v1/posts/' + target.postId, {
          method: 'DELETE',
          headers: {
            authorization: 'Bearer ' + f.native.author.bearer,
            'idempotency-key': JSON.stringify(crypto.randomUUID()),
          },
        }),
      );
      expect(removed.status).toBe(204);
    } finally {
      held.release();
    }
    const hidden = await pending;
    expect(hidden.status).toBe(200);
    expect(hidden.value.document).toBeNull();
    expect(hidden.value.occurrence).toEqual({
      kind: 'chapter',
      occurrenceId,
      parentId: null,
      position: 0,
      availability: 'unavailable',
    });
  } finally {
    await observer.close();
    await f.close();
  }
});

test('a current description detects withdrawal and replacement while an exact release remains readable', async () => {
  const f = await hostedChaptersFixture();
  const observer = observeSql(f.native.pool);
  try {
    const path = '/v1/hostedCatalogues/' + f.catalogueId;
    const occurrenceId = f.newOccurrenceId();
    const target = f.target(await f.native.thread());
    const created = await f.native.command('/v1/hostedCatalogues', {
      postId: f.catalogueId,
      threadId: f.threadId,
      placements: [{ occurrenceId, parentId: null, position: 0, title: 'Chapter', kind: 'chapter', target }],
    });
    const publish = (expectedPublicationId: string | null, occurrenceIds: string[]) =>
      f.native.command(path + ':publish', {
        expectedRevisionId: created.revisionId, expectedPublicationId, occurrenceIds,
      }, 200);
    const get = (query: string) => f.native.call('GET', path + query, undefined, { anonymous: true });
    const first = await publish(null, [occurrenceId]);
    const head = '?kind=publication';
    const frozen = head + '&revisionId=' + first.revisionId;
    const start = observer.records.length;
    expect((await get(head)).value.revisionId).toBe(first.revisionId);
    const descriptor = observer.records.slice(start).find(({ statement, parameters }) =>
      statement.includes('content.hosted_structure_revision') && statement.includes('content.hosted_version_revision') &&
      parameters.includes(first.revisionId),
    );
    if (!descriptor) throw new Error('Missing immutable descriptor');
    let current = first.revisionId;
    // Every publication uses the same source draft. The release pointer alone changes.
    for (const [query, expected, next] of [
      [head, 412, []],
      [frozen, 200, [occurrenceId]],
      [head + '&includeTitle=1', 412, []],
      ['', 412, [occurrenceId]],
    ] as const) {
      const held = observer.hold({ statement: descriptor.statement }, 'after');
      const pending = get(query);
      try {
        const row = await Promise.race([
          held.entered,
          pending.then(() => { throw new Error('The requested release was never selected'); }),
        ]);
        expect(row.parameters).toContain(query === frozen ? first.revisionId : current);
        const replacement = await publish(current, [...next]);
        expect(replacement.revisionId).not.toBe(current);
        current = replacement.revisionId;
      } finally {
        held.release();
      }
      const observed = await pending;
      expect(observed.status).toBe(expected);
      if (expected === 200) expect(observed.value.revisionId).toBe(first.revisionId);
      else {
        expect(observed.value).not.toHaveProperty('revisionId');
        expect(observed.value).toMatchObject({ status: 412, code: 'precondition_failed', title: 'Precondition Failed' });
        expect(observed.value).not.toHaveProperty('sourceRevisionId');
      }
      const fresh = await get(head);
      expect(fresh.status).toBe(200);
      expect(fresh.value.revisionId).toBe(current);
      expect(fresh.value.sourceRevisionId).toBe(created.revisionId);
      const exact = await get('/occurrences/' + occurrenceId + '/metadata' + frozen);
      expect(exact.status).toBe(200);
      expect(exact.value.occurrence.target).toEqual(target);
    }
  } finally {
    await observer.close();
    await f.close();
  }
});

test('public Post descriptions close the retained opening once after selecting the exact release', async () => {
  const f = await hostedChaptersFixture();
  const observer = observeSql(f.native.pool);
  try {
    const path = `/v1/hostedCatalogues/${f.catalogueId}`;
    const occurrenceId = f.newOccurrenceId();
    const target = f.target(await f.native.thread());
    const created = await f.native.command('/v1/hostedCatalogues', {
      postId: f.catalogueId,
      threadId: f.threadId,
      placements: [{ occurrenceId, parentId: null, position: 0, title: 'Chapter', kind: 'chapter', target }],
    });
    const published = await f.native.command(
      `${path}:publish`,
      { expectedRevisionId: created.revisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
      200,
    );
    const exact = `${path}?kind=publication&revisionId=${published.revisionId}`;
    const current = `${path}?kind=publication&includeTitle=1`;
    let descriptor: string | undefined;
    for (const [url, anonymous] of [
      [current, true],
      [exact, false],
    ] as const) {
      const start = observer.records.length;
      const result = await f.native.call('GET', url, undefined, { anonymous });
      expect(result.status).toBe(200);
      expect(result.value).toEqual({
        catalogueId: f.catalogueId,
        revisionId: published.revisionId,
        sourceRevisionId: created.revisionId,
        kind: 'publication',
        ...(url === current ? { title: 'Publication' } : {}),
      });
      const rows = observer.records.slice(start);
      const index = rows.findIndex(
        ({ statement, parameters }) =>
          statement.includes('content.hosted_structure_revision') &&
          statement.includes('content.hosted_version_revision') &&
          parameters.includes(published.revisionId),
      );
      expect(index).toBeGreaterThan(0);
      descriptor = rows[index]!.statement;
      const openings = rows.flatMap(({ statement, parameters }, i) =>
        statement === readChain.sql &&
        parameters[readChain.params.indexOf('kind')] === 'thread_post' &&
        parameters[readChain.params.indexOf('id')] === f.catalogueId
          ? [i]
          : [],
      );
      // Original chain and initial authorized projection, then the closing projection.
      expect(openings.filter((i) => i < index)).toHaveLength(2);
      expect(openings.filter((i) => i > index)).toHaveLength(1);
      expect(
        rows.some(
          ({ statement, parameters }) =>
            statement === readChain.sql && parameters[readChain.params.indexOf('include_body')] === true,
        ),
      ).toBe(false);
    }

    const held = observer.hold({ statement: descriptor! }, 'after');
    const pending = f.native.call('GET', current, undefined, { anonymous: true });
    try {
      await Promise.race([
        held.entered,
        pending.then(() => {
          throw new Error('The current release was never selected');
        }),
      ]);
      const removed = await f.native.system.kernel.handle(
        new Request(`https://content.test/v1/posts/${f.catalogueId}`, {
          method: 'DELETE',
          headers: {
            authorization: `Bearer ${f.native.author.bearer}`,
            'idempotency-key': JSON.stringify(crypto.randomUUID()),
          },
        }),
      );
      expect(removed.status).toBe(204);
    } finally {
      held.release();
    }
    const hidden = await pending;
    expect(hidden.status).toBe(404);
    expect(hidden.value).toMatchObject({ status: 404, code: 'not_found', title: 'Not Found' });
    expect(hidden.value).not.toHaveProperty('revisionId');
    expect(hidden.value).not.toHaveProperty('sourceRevisionId');
    expect((await f.native.call('GET', exact, undefined, { anonymous: true })).status).toBe(404);
  } finally {
    await observer.close();
    await f.close();
  }
});
