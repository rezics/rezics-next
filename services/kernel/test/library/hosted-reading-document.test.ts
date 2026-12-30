import { expect, test } from 'bun:test';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import type { HostedReadingPort } from '../../src/library/contract/hosted-reading.ts';
import { readHostedReadingExportPage } from '../../src/library/hosted-reading.ts';
import { requireHostedReadingPort } from '../../src/library/hosted-reading-bind.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { hostedReadingFixture } from './support/hosted-reading-fixture.ts';

test('a manuscript checkpoint, Progress source and passage stay bound to the selected Book and current reader', async () => {
  const fixture = await hostedReadingFixture();
  const { native } = fixture;
  try {
    const { subject } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'The river' },
    });
    const subjectId = subject.id as string;
    const opening = await native.command('/v1/manuscripts', {
      title: 'The river',
      licence: 'MIT',
      subjectIds: [subjectId],
      body: fromPlainText('An original Book'),
    });
    const catalogueId = opening.catalogueId as string;
    const book = `/v1/manuscripts/${catalogueId}`;
    const catalogue = `/v1/hostedCatalogues/${catalogueId}`;
    const blockId = 'landing';
    const target = await native.command(`${book}/documents`, {
      title: 'Private working title',
      licence: 'MIT',
      subjectIds: [],
      body: normalizeDocument({
        version: 'rezics-document-v1',
        profile: 'text',
        doc: {
          type: 'doc',
          content: [{ type: 'paragraph', attrs: { id: blockId }, content: [{ type: 'text', text: 'At the river.' }] }],
        },
      }),
    });
    const head = await native.command(`${catalogue}?kind=structure`, undefined, 200, 'GET');
    const occurrenceId = fixture.newOccurrenceIdFor(catalogueId);
    const placement = { occurrenceId, parentId: null, position: 0, title: 'A ferry', kind: 'chapter', target };
    const draft = await native.command(
      `${catalogue}:revise`,
      { expectedRevisionId: head.revisionId, placements: [placement] },
      200,
    );
    const visible = await native.command(
      `${book}/visibility`,
      { visibility: 'published' },
      200,
      'PUT',
      opening.revisionId,
    );
    const release = await native.command(
      `${catalogue}:publish`,
      {
        expectedRevisionId: draft.revisionId,
        expectedPublicationId: null,
        occurrenceIds: [occurrenceId],
      },
      200,
    );
    const edition = { catalogueId, publicationRevisionId: release.revisionId as string };
    const source = {
      ...edition,
      occurrenceId,
      targetDocumentId: target.documentId as string,
      targetRevisionId: target.revisionId as string,
      targetSha256: target.sha256 as string,
    };
    const documentPosition = { blockId, offset: 3 };
    const address = { ...source, documentPosition };
    const save = { ...address, subjectId, expectedRevision: '0' };
    const start = { subjectId, mode: 'scalar_amount', unit: 'page', hostedSource: source };
    const passage = { ...source, documentPosition: { blockId, offset: 0 } };
    const reader = { other: true };
    const path = '/v1/libraryHostedReading';
    const get = (path: string) => native.call('GET', path, undefined, reader);
    const point = `${path}?subjectId=${subjectId}`;
    const metadata = `${path}/metadata?subjectId=${subjectId}`;
    const bookmarks = '/v1/libraryPassageBookmarks';
    const progress = '/v1/progressSessions';
    const { targetDocumentId, ...incomplete } = source;
    const hybrid = { ...source, targetPostId: targetDocumentId };
    for (const invalid of [hybrid, incomplete]) {
      expect((await native.call('PUT', path, { ...invalid, subjectId, expectedRevision: '0' }, reader)).status).toBe(
        400,
      );
      expect((await native.call('POST', progress, { ...start, hostedSource: invalid }, reader)).status).toBe(400);
      expect(
        (
          await native.call(
            'POST',
            bookmarks,
            {
              name: 'Ferry',
              address: { ...invalid, documentPosition: passage.documentPosition },
            },
            reader,
          )
        ).status,
      ).toBe(400);
    }

    const key = crypto.randomUUID();
    const saved = await native.call('PUT', path, save, { ...reader, key });
    expect(saved.status, JSON.stringify(saved.value)).toBe(200);
    expect(saved.value.address).toStrictEqual(address);
    expect((await native.call('PUT', path, save, { ...reader, key })).value).toEqual(saved.value);
    expect((await get(point)).value.resume).toMatchObject({ availability: 'available', title: 'A ferry', target });
    expect((await get(metadata)).value.metadata.target).toStrictEqual(target);
    expect((await get(`${path}/checkpoints`)).value.items[0]).toMatchObject({
      subjectId,
      address,
      metadata: { target },
    });
    expect((await native.call('GET', point)).value).toEqual({ state: 'none', subjectId, revision: '0' });

    const session = await native.call('POST', progress, start, reader);
    expect(session.status, JSON.stringify(session.value)).toBe(201);
    const detail = `${progress}/${session.value.progressSession.id}?view=FULL&presentation=FULL`;
    expect((await get(detail)).value.progressSession.hostedSource).toStrictEqual(source);
    expect((await native.call('POST', bookmarks, { name: 'Ferry', address: passage }, reader)).status).toBe(200);
    expect((await get(`${bookmarks}?${new URLSearchParams(edition)}`)).value.rows[0].address).toStrictEqual(passage);
    expect((await get('/v1/libraryPassageNotebook')).value.notebook.rows[0].address).toStrictEqual(passage);

    const actor = native.system.actors.other.actor;
    const route = routeOf(actor.accountId)!;
    const exported = await readHostedReadingExportPage(
      native.pool,
      route,
      actor.accountId,
      '00000000-0000-0000-0000-000000000000',
      10,
    );
    expect(exported[0]).toMatchObject({
      target_document_id: target.documentId,
      document_block_id: blockId,
      document_offset: 3,
    });
    expect(exported[0]).not.toHaveProperty('target_post_id');

    const port = requireHostedReadingPort() as { resolveExact: HostedReadingPort['resolveExact'] };
    const resolveExact = port.resolveExact;
    try {
      // Keep all other fields identical, including the route, to exercise catalogue equality.
      const otherCatalogue = newId(routeOf(catalogueId)!);
      port.resolveExact = async (...args) => {
        expect(args[1]).toStrictEqual(source);
        const value = await resolveExact(...args);
        if (value.availability !== 'available' || !('documentId' in value.target))
          throw new Error('Expected a readable manuscript');
        return { ...value, target: { ...value.target, catalogueId: otherCatalogue } };
      };
      expect((await get(point)).value.resume).toStrictEqual({
        availability: 'unavailable',
        kind: 'unknown',
        occurrenceId,
      });
      expect((await native.call('POST', bookmarks, { name: 'Wrong Book', address: passage }, reader)).status).toBe(404);
    } finally {
      port.resolveExact = resolveExact;
    }

    const withdrawn = await native.command(
      `${book}/visibility`,
      { visibility: 'draft' },
      200,
      'PUT',
      visible.revisionId,
    );
    const withheld = await get(point);
    expect(withheld.value.address).toStrictEqual(address);
    expect(withheld.value.resume.availability).toBe('unavailable');
    expect(withheld.value.resume).not.toHaveProperty('title');
    expect(withheld.value.resume).not.toHaveProperty('document');
    expect((await get(detail)).value.progressSession).not.toHaveProperty('hostedSource');

    await native.command(`${book}/visibility`, { visibility: 'published' }, 200, 'PUT', withdrawn.revisionId);
    const current = await native.system.auth.issue({
      accountId: actor.accountId,
      clientId: native.system.auth.ordinaryClient.id,
      scopes: native.system.auth.ordinaryScopes,
    });
    expect(current.actor.accountId).toBe(actor.accountId);
    const readCurrent = async () => {
      const response = await native.system.kernel.handle(
        new Request(`https://content.test${point}`, { headers: { authorization: `Bearer ${current.bearer}` } }),
      );
      return { status: response.status, value: await response.json() };
    };
    const reopened = await readCurrent();
    expect(reopened.status).toBe(200);
    expect(reopened.value).toMatchObject({
      address,
      revision: saved.value.revision,
      resume: { availability: 'available', target },
    });

    // Invalidate this reader only after Content has resolved the exact readable chapter.
    // This is the final transition for the isolated account. Its authentication floor never decreases.
    let advanced = false;
    try {
      port.resolveExact = async (...args) => {
        const value = await resolveExact(...args);
        expect(value).toMatchObject({ availability: 'available', target });
        await fixture.invalidateReader(current.actor.authnEpoch);
        advanced = true;
        return value;
      };
      const stale = await readCurrent();
      expect(advanced).toBe(true);
      expect(stale.status).toBe(403);
      expect(stale.value).not.toHaveProperty('address');
      expect(stale.value).not.toHaveProperty('resume');
    } finally {
      port.resolveExact = resolveExact;
    }
  } finally {
    await fixture.close();
  }
}, 180_000);
