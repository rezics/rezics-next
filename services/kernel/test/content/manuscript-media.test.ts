import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { createManuscriptErasureEffect } from '../../src/content/manuscript-protection-erasure.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import type { ManuscriptMediaSelection } from '../../src/content/manuscript-media-selection.ts';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { createKnowledgeMediaDriver, currentMediaUploadScenario } from './media-driver.ts';

setDefaultTimeout(240_000);
// The existing document upload fixture provides real Auth, storage and image
// processing without provisioning a Post, a Thread or a Knowledge destination.
let driver: Awaited<ReturnType<typeof createKnowledgeMediaDriver>>;
beforeEach(async () => {
  driver = await createKnowledgeMediaDriver();
});
afterEach(async () => {
  await driver?.close();
});

type Viewer = 'author' | 'other' | 'anonymous';
async function call(
  method: string,
  path: string,
  body?: unknown,
  viewer: Viewer = 'author',
  head?: string,
  key = crypto.randomUUID(),
) {
  const { system } = currentMediaUploadScenario();
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        ...(viewer === 'anonymous' ? {} : { authorization: `Bearer ${system.actors[viewer].bearer}` }),
        ...(head ? { 'if-match': JSON.stringify(head) } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(key) }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  return { status: response.status, value: await response.json() };
}

function input(...ids: string[]) {
  const body = ids.length
    ? normalizeDocument({
        version: 'rezics-document-v1',
        profile: 'blocks',
        doc: {
          type: 'doc',
          content: [
            { type: 'paragraph', attrs: { id: 'caption' }, content: [{ type: 'text', text: 'Map' }] },
            ...ids.map((src, i) => ({ type: 'image', attrs: { id: `map-${i}`, src, alt: 'Map' } })),
          ],
        },
      })
    : fromPlainText('Opening');
  return { title: 'Private working title', body, licence: 'MIT', subjectIds: [] };
}

async function book(viewer: Viewer = 'author'): Promise<HostedDocumentTarget> {
  const response = await call('POST', '/v1/manuscripts', input(), viewer);
  expect(response.status, JSON.stringify(response.value)).toBe(201);
  return response.value;
}

async function upload(catalogueId: string) {
  const source = await driver.source('tiny');
  const reservation = {
    requestId: crypto.randomUUID(),
    purpose: 'manuscript-image',
    containerId: catalogueId,
    type: source.type,
    length: source.bytes.length,
    sha256: source.sha256,
  };
  const result = await driver.reserve('author', reservation);
  if (result.outcome !== 'permitted') throw new Error('Manuscript reservation refused');
  const id = result.media.id;
  expect(result.media).toMatchObject({ purpose: 'manuscript-image', containerId: catalogueId, claimedAt: null });
  await driver.placeOriginal(id, source.bytes);
  const completion = {
    requestId: crypto.randomUUID(),
    reservationRequestId: reservation.requestId,
    containerId: catalogueId,
    byteCount: source.bytes.length,
    sha256: source.sha256,
  };
  expect(await driver.complete('other-worker', completion)).toBe('denied');
  expect(await driver.complete('worker', completion)).toBe('permitted');
  expect(await driver.process('job', id)).toBe('permitted');
  const derivative = (await driver.derivatives(id))[0]!;
  const decoded = await driver.decode(derivative.bytes);
  return { id, variant: `${decoded.format}-${decoded.width}` };
}

function download(
  { id, variant }: { id: string; variant: string },
  selection?: ManuscriptMediaSelection,
  viewer: Viewer = 'anonymous',
) {
  const query = new URLSearchParams({ variant });
  for (const [name, value] of Object.entries(selection ?? {}))
    query.set(`manuscript${name[0]!.toUpperCase()}${name.slice(1)}`, String(value));
  return call('GET', `/v1/media/${id}:authorizeDownload?${query}`, undefined, viewer);
}

test('a manuscript image cannot cross principals, books on the same route, or sibling documents', async () => {
  const a = await book();
  const b = await book();
  const other = await book('other');
  expect(routeOf(a.catalogueId)).toBe(routeOf(b.catalogueId));
  const reservation = await driver.reserve('other', {
    requestId: crypto.randomUUID(),
    purpose: 'manuscript-image',
    containerId: a.catalogueId,
    type: 'image/png',
    length: 24,
  });
  expect(reservation.outcome).toBe('denied');
  const image = await upload(a.catalogueId);
  const second = await upload(b.catalogueId);
  const { system } = currentMediaUploadScenario();
  const { pool } = system.database;
  const inventory = async () =>
    (
      await pool.query(
        `SELECT i.resources AS books,COALESCE(u.files,0) AS files
         FROM content.file_inventory i LEFT JOIN content.file_usage u USING(owner_kind,owner_id,category,stripe)
         WHERE i.owner_kind='account' AND i.owner_id=$1 AND i.category='book' AND i.stripe=0`,
        [system.actors.author.actor.accountId],
      )
    ).rows;
  expect(await inventory()).toEqual([{ books: '2', files: '0' }]);
  const original = { ...image, variant: 'original' };
  expect((await download(original, undefined, 'author')).status).toBe(200);
  expect((await download(original, undefined, 'other')).status).toBe(404);
  expect((await download(image, undefined, 'author')).status).toBe(404);

  const chapters = (id: string) => `/v1/manuscripts/${id}/documents`;
  const foreign = await call('POST', chapters(other.catalogueId), input(image.id), 'other');
  const mixed = await call('POST', chapters(b.catalogueId), input(second.id, image.id));
  for (const failure of [foreign, mixed]) {
    expect(failure.status, JSON.stringify(failure.value)).toBe(409);
    expect(failure.value.code).toBe('media_unavailable');
  }
  expect((await call('GET', chapters(b.catalogueId))).value.items).toEqual([]);
  expect((await driver.inspect()).media.find((row) => row.id === second.id)?.claimedAt).toBeNull();
  const key = crypto.randomUUID();
  const create = () => call('POST', chapters(a.catalogueId), input(image.id, image.id), 'author', undefined, key);
  const first = await create();
  expect(first.status, JSON.stringify(first.value)).toBe(201);
  expect((await create()).value).toEqual(first.value);
  // Repeated references, a new chapter and a receipt replay keep one file on the book.
  expect(await inventory()).toEqual([{ books: '2', files: '1' }]);
  expect((await call('POST', chapters(a.catalogueId), input(image.id))).status).toBe(409);
  expect((await download(image, first.value, 'other')).status).toBe(404);
  expect((await download(image, first.value, 'author')).status).toBe(200);
  expect((await download(original, undefined, 'author')).status).toBe(404);
  expect((await download(original, first.value, 'author')).status).toBe(200);
  const erased = await call(
    'POST',
    chapters(a.catalogueId) + '/' + first.value.documentId + ':erase',
    {},
    'author',
    first.value.revisionId,
  );
  expect(erased.status, JSON.stringify(erased.value)).toBe(200);
  expect((await download(image, first.value, 'author')).status).toBe(404);
  expect((await download(original, first.value, 'author')).status).toBe(404);

  const partition = partitionOf(routeOf(image.id)!);
  const request = await pool.query<CloudEvent>(
    `SELECT '1.0' AS specversion,id,'urn:rezics:log:'||partition_no||'.'||epoch AS source,type,subject,
            lpad(position::text,19,'0') AS sequence,'application/json' AS datacontenttype,recorded_at::text AS time,data
     FROM core.outbox WHERE partition_no=$1 AND type='com.rezics.content.manuscript.erasure-requested.v1'
       AND subject=$2`,
    [partition, first.value.documentId],
  );
  expect(request.rows).toHaveLength(1);
  const event = request.rows[0]!;
  const effect = createManuscriptErasureEffect(pool);
  const delivery = { ...event, time: new Date(event.time).toISOString() };
  await effect.run(delivery);
  await effect.run(delivery);
  const purges = await pool.query(
    `SELECT data FROM core.outbox WHERE partition_no=$1 AND type='com.rezics.content.media.erased.v1'
       AND data->>'mediaId'=$2`,
    [partition, image.id],
  );
  expect(purges.rows).toEqual([{ data: { mediaId: image.id, containerId: a.catalogueId } }]);
  expect(await inventory()).toEqual([{ books: '2', files: '0' }]);
  expect((await driver.inspect()).media.find((row) => row.id === image.id)?.erased).toBe(true);
  expect((await download({ ...second, variant: 'original' }, undefined, 'author')).status).toBe(200);
});

test('only the published opening and exact released chapter can disclose their own images', async () => {
  const opening = await book();
  const { catalogueId } = opening;
  const path = `/v1/manuscripts/${catalogueId}`;
  const cover = await upload(catalogueId);
  const image = await upload(catalogueId);
  const later = await upload(catalogueId);
  const edit = await call('PUT', `${path}/documents/${catalogueId}`, input(cover.id), 'author', opening.revisionId);
  expect(edit.status).toBe(200);
  expect((await download(cover, edit.value)).status).toBe(404);
  const chapter = await call('POST', `${path}/documents`, input(image.id));
  expect(chapter.status).toBe(201);
  const published = await call(
    'PUT',
    `${path}/visibility`,
    { visibility: 'published' },
    'author',
    edit.value.revisionId,
  );
  expect(published.status).toBe(200);
  expect((await download(cover, published.value)).status).toBe(200);
  expect((await download(cover, edit.value)).status).toBe(404);
  expect((await download(image, chapter.value)).status).toBe(404);
  const catalogue = `/v1/hostedCatalogues/${catalogueId}`;
  const structure = await call('GET', `${catalogue}?kind=structure`);
  expect(structure.status).toBe(200);
  const occurrenceId = newId(routeOf(catalogueId)!);
  const appended = await call('POST', `${catalogue}:appendRootChapter`, {
    expectedRevisionId: structure.value.revisionId,
    occurrenceId,
    title: 'Map',
    target: chapter.value,
  });
  expect(appended.status, JSON.stringify(appended.value)).toBe(200);
  const selection = { ...chapter.value, occurrenceId, publicationId: appended.value.revisionId };
  expect((await download(image, selection)).status).toBe(404);
  const released = await call('POST', `${catalogue}:publish`, {
    expectedRevisionId: appended.value.revisionId,
    expectedPublicationId: null,
    occurrenceIds: [occurrenceId],
  });
  expect(released.status, JSON.stringify(released.value)).toBe(200);
  const exact = { ...selection, publicationId: released.value.revisionId };
  expect((await download(image, exact)).status).toBe(200);
  expect((await download(image)).status).toBe(404);
  expect((await download({ ...image, variant: 'original' }, exact)).status).toBe(404);
  for (const changed of [
    { sha256: '0'.repeat(64) },
    { occurrenceId: newId(routeOf(catalogueId)!) },
    { language: 'fr' },
  ])
    expect((await download(image, { ...exact, ...changed })).status).toBe(404);

  const next = await call(
    'PUT',
    `${path}/documents/${chapter.value.documentId}`,
    input(image.id, later.id),
    'author',
    chapter.value.revisionId,
  );
  expect(next.status).toBe(200);
  expect((await download(later, next.value, 'author')).status).toBe(200);
  expect((await download(later, { ...exact, ...next.value })).status).toBe(404);
  expect((await download(later, exact)).status).toBe(404);
  const presentations = () =>
    call(
      'POST',
      '/v1/media/presentations',
      {
        ids: [image.id, later.id, cover.id],
        manuscript: exact,
      },
      'anonymous',
    );
  expect((await presentations()).value.images.map((entry: { id: string }) => entry.id)).toEqual([image.id]);
  expect((await download(image, exact)).status).toBe(200);

  await currentMediaUploadScenario().system.database.pool.query(
    'UPDATE content.media SET taken_down=true,security_revision=security_revision+1 WHERE route=$1 AND media_id=$2',
    [routeOf(cover.id), cover.id],
  );
  expect((await download(cover, published.value)).status).toBe(404);
  expect(
    (await call('PUT', `${path}/visibility`, { visibility: 'draft' }, 'author', published.value.revisionId)).status,
  ).toBe(200);
  expect((await download(image, exact)).status).toBe(404);
  expect((await download(image, exact, 'author')).status).toBe(404);
  expect((await presentations()).value.images).toEqual([]);
});
