import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { createKnowledgeDiscoverySource } from '../../src/content/index.ts';
import {
  createKnowledgeDiscoveryStore,
  createKnowledgeDiscoveryDelivery,
} from '../../src/search/knowledge-discovery-native.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';
import { nativeOperator } from '../content/support/native-system.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof postPublicationFixture>>;
beforeAll(async () => {
  f = await postPublicationFixture();
});
afterAll(async () => {
  await f?.close();
});

const document = (title: string) => ({ title, body: fromPlainText(title), licence: 'MIT', subjectIds: [] });
async function operator(path: string, body?: unknown) {
  const response = await f.system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${nativeOperator(f.system).bearer}`,
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const value = await response.json();
  expect(response.status, JSON.stringify(value)).toBe(200);
  return value;
}
async function selectionEvent(documentId: string): Promise<CloudEvent> {
  const row = (
    await f.pool.query<{ data: unknown; id: string; position: string }>(
      `SELECT id,position::text,data FROM core.outbox AS event
     WHERE type='com.rezics.content.knowledge.publication.changed.v1' AND subject=$1
     ORDER BY event.position DESC,event_seq DESC LIMIT 1`,
      [documentId],
    )
  ).rows[0]!;
  return {
    specversion: '1.0',
    id: row.id,
    source: '/kernel',
    type: 'com.rezics.content.knowledge.publication.changed.v1',
    subject: documentId,
    time: new Date().toISOString(),
    datacontenttype: 'application/json',
    sequence: row.position,
    data: row.data,
  };
}

type Delivery = ReturnType<typeof createKnowledgeDiscoveryDelivery>;

async function admit(delivery: Delivery, event: CloudEvent) {
  const client = await f.pool.connect();
  try {
    await delivery.effect.admit(client, event);
  } finally {
    client.release();
  }
}

function receiver(source: ReturnType<typeof createKnowledgeDiscoverySource>) {
  const delivery = createKnowledgeDiscoveryDelivery({ pool: f.pool, source: () => source, deadlineNow: Date.now });
  return async (event: CloudEvent) => {
    await admit(delivery, event);
    expect(await delivery.advance()).toBe(true);
  };
}

test('a public Subject lists only current Knowledge with Search closed, even during paused-index withdrawal', async () => {
  const { subject } = await f.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Public Knowledge discovery' },
  });
  const { subject: shared } = await f.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Also discussed in the published chapter' },
  });
  const { subject: later } = await f.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Only selected in the later revision' },
  });
  const forViewer = async (id: string) => {
    const page = await f.call('GET', `/v1/subjects/${id}/knowledgeDocuments`, undefined, { other: true });
    expect(page.status, JSON.stringify(page.value)).toBe(200);
    return page.value.documents;
  };
  const notebook = await f.command('/v1/knowledge/notebooks', {
    subjectId: subject.id,
    title: 'Private outline title',
  });
  const parent = await f.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...document('Private parent'),
    expectedStructureRevisionId: notebook.structureRevisionId,
    parentPlacementId: null,
  });
  const selected = await f.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...document('Published title'),
    expectedStructureRevisionId: parent.structureRevisionId,
    parentPlacementId: parent.placementId,
    subjectIds: [subject.id, shared.id],
  });
  const selectPath = `/v1/knowledge/documents/${selected.documentId}/publication:select`;
  const publication = await f.selectKnowledgePublication(notebook.notebookId, selected.documentId, {
    expectedHeadRevisionId: selected.revisionId,
    expectedPublicationId: null,
    revisionId: selected.revisionId,
  });
  const oldEvent = await selectionEvent(selected.documentId);
  const source = createKnowledgeDiscoverySource({ pool: f.pool, access: f.system.access });
  const deliver = receiver(source);
  const intermediate = await f.command(
    `/v1/knowledge/documents/${selected.documentId}/revisions:revise`,
    { ...document('Intermediate selection'), expectedHeadRevisionId: selected.revisionId },
    200,
  );
  const select = (revisionId: string, expectedPublicationId: string) =>
    f.selectKnowledgePublication(notebook.notebookId, selected.documentId, {
      expectedHeadRevisionId: intermediate.revisionId,
      expectedPublicationId,
      revisionId,
    });
  const temporary = await select(intermediate.revisionId, publication.publicationId);
  const delayed = await selectionEvent(selected.documentId);
  expect(delayed.data).toMatchObject({ publicationId: temporary.publicationId });

  // Interleave A -> B -> A after the first worker observes B but before it finishes A.
  let reselected = false;
  const delivery: Delivery = createKnowledgeDiscoveryDelivery({
    pool: f.pool,
    deadlineNow: Date.now,
    source: () => ({
      ...source,
      async selected(id, publicationId, context) {
        const value = await source.selected(id, publicationId, context);
        if (!reselected) {
          expect(publicationId).toBe(publication.publicationId);
          expect(value).toBeNull();
          expect((await select(selected.revisionId, temporary.publicationId)).publicationId).toBe(publicationId);
          const current = await selectionEvent(id);
          expect(current.id).not.toBe(oldEvent.id);
          expect(current.data).toMatchObject({ publicationId });
          await admit(delivery, current);
          reselected = true;
        }
        return value;
      },
    }),
  });
  await admit(delivery, oldEvent);
  expect(await delivery.advance()).toBe(true);
  expect(reselected).toBe(true);
  expect(await delivery.advance()).toBe(true);
  expect(await delivery.advance()).toBe(false);
  const store = createKnowledgeDiscoveryStore(f.pool);
  expect(await store.cut(subject.id)).toBe('1');
  expect(await store.cut(shared.id)).toBe('1');
  await deliver(delayed);
  await deliver(oldEvent);
  expect(await store.cut(subject.id)).toBe('1');
  expect(await store.cut(shared.id)).toBe('1');

  // A private working-head change cannot change the public list title, revision or ordering time.
  const privateHead = await f.command(
    `/v1/knowledge/documents/${selected.documentId}/revisions:revise`,
    {
      ...document('Private later head'),
      subjectIds: [later.id],
      expectedHeadRevisionId: intermediate.revisionId,
    },
    200,
  );
  const path = `/v1/subjects/${subject.id}/knowledgeDocuments`;
  expect((await f.call('GET', '/v1/trendingSearches?language=en', undefined, { anonymous: true })).status).toBe(403);
  expect((await f.call('POST', '/v1/subjects:search', { text: 'Knowledge' }, { anonymous: true })).status).toBe(403);
  const listed = await f.call('GET', path, undefined, { anonymous: true });
  expect(listed.status, JSON.stringify(listed.value)).toBe(200);
  const response = await f.system.kernel.handle(new Request(`https://content.test${path}`));
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(listed.value.documents).toHaveLength(1);
  expect(listed.value.documents[0]).toMatchObject({
    subjectId: subject.id,
    documentId: selected.documentId,
    revisionId: selected.revisionId,
    publicationId: publication.publicationId,
    title: 'Published title',
  });
  expect(listed.value).toMatchObject({ state: 'ready', next: null });
  expect(await forViewer(shared.id)).toEqual([{ ...listed.value.documents[0], subjectId: shared.id }]);
  expect(await forViewer(later.id)).toEqual([]);
  for (const privateValue of [notebook.notebookId, 'Private outline title', parent.documentId, 'Private later head'])
    expect(JSON.stringify(listed.value)).not.toContain(privateValue);
  for (const key of ['canonicalBytes', 'authorId', 'notebookId', 'subjectIds', 'total'])
    expect(JSON.stringify(listed.value)).not.toContain(`"${key}"`);
  const exact = await f.call(
    'GET',
    `/v1/knowledge/documents/${selected.documentId}?revisionId=${listed.value.documents[0].revisionId}`,
    undefined,
    { anonymous: true },
  );
  expect(exact.status).toBe(200);
  expect(exact.value.document.publicationId).toBe(publication.publicationId);
  expect((await f.call('GET', `${path}?limit=21`, undefined, { anonymous: true })).status).toBe(400);
  expect((await f.call('GET', `${path}?cursor=invalid`, undefined, { anonymous: true })).status).toBe(400);

  const replacement = await f.selectKnowledgePublication(notebook.notebookId, selected.documentId, {
    expectedHeadRevisionId: privateHead.revisionId,
    expectedPublicationId: publication.publicationId,
    revisionId: privateHead.revisionId,
  });
  // No effect applied: only the old association is indexed. It must not disclose the replaced selection.
  expect((await f.call('GET', path, undefined, { anonymous: true })).value.documents).toEqual([]);
  expect(await forViewer(shared.id)).toEqual([]);
  expect(await forViewer(later.id)).toEqual([]);
  await deliver(oldEvent); // a delayed old add cannot resurrect that row
  const replacementEvent = await selectionEvent(selected.documentId);
  await deliver(replacementEvent);
  expect(await store.cut(subject.id)).toBe('2');
  const firstKey = (await store.page(subject.id, null, 1))[0]!;
  const secondKey = (await store.page(subject.id, firstKey, 1))[0]!;
  expect(new Set([firstKey.publicationId, secondKey.publicationId])).toEqual(
    new Set([publication.publicationId, replacement.publicationId]),
  );
  expect(await store.page(subject.id, secondKey, 1)).toEqual([]);
  const replaced = await f.call('GET', path, undefined, { anonymous: true });
  expect(replaced.status).toBe(200);
  expect(replaced.value.documents).toHaveLength(1);
  expect(replaced.value.documents[0]).toMatchObject({
    publicationId: replacement.publicationId,
    revisionId: privateHead.revisionId,
    title: 'Private later head',
  });
  expect(await forViewer(later.id)).toEqual([{ ...replaced.value.documents[0], subjectId: later.id }]);
  expect(await forViewer(shared.id)).toEqual([]);
  await f.command(
    selectPath,
    {
      expectedHeadRevisionId: privateHead.revisionId,
      expectedPublicationId: replacement.publicationId,
      revisionId: null,
    },
    200,
  );
  await deliver(replacementEvent);
  expect(await forViewer(later.id)).toEqual([]);
  const withdrawn = await f.call('GET', path, undefined, { anonymous: true });
  expect(withdrawn.status).toBe(200);
  expect(withdrawn.value).toEqual({ state: 'ready', documents: [], next: null });
  expect(
    (await f.call('GET', `/v1/knowledge/documents/${selected.documentId}`, undefined, { anonymous: true })).status,
  ).toBe(404);
});

test('a selected revision referencing a now-hidden Subject is omitted even for its signed-in owner', async () => {
  const { subject } = await f.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Knowledge target authority' },
  });
  const { subject: reference } = await f.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Referenced public Subject' },
  });
  const notebook = await f.command('/v1/knowledge/notebooks', { subjectId: subject.id, title: 'Authority notebook' });
  const selected = await f.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...document('Requires both public Subjects'),
    subjectIds: [reference.id],
    expectedStructureRevisionId: notebook.structureRevisionId,
    parentPlacementId: null,
  });
  const publication = await f.selectKnowledgePublication(notebook.notebookId, selected.documentId, {
    expectedHeadRevisionId: selected.revisionId,
    expectedPublicationId: null,
    revisionId: selected.revisionId,
  });
  const source = createKnowledgeDiscoverySource({ pool: f.pool, access: f.system.access });
  const selection = await source.selected(selected.documentId, publication.publicationId, {
    deadline: Date.now() + 30_000,
  });
  const { subjectIds, ...identity } = selection!;
  expect(subjectIds).toEqual([subject.id, reference.id]);
  const current = (subjectId: string) => source.current({ ...identity, subjectId }, { deadline: Date.now() + 30_000 });
  expect(await current(crypto.randomUUID())).toEqual({ status: 'ready', value: null });
  await receiver(source)(await selectionEvent(selected.documentId));
  await operator(`/v1/subjects/${reference.id}:hide`, { reason: 'Knowledge reference admission' });
  const hidden = await f.call('GET', `/v1/subjects/${reference.id}/knowledgeDocuments`, undefined, { anonymous: true });
  expect(hidden.status).toBe(404);
  expect(await current(subject.id)).toEqual({ status: 'ready', value: null });
  expect(await current(reference.id)).toEqual({ status: 'ready', value: null });
  const path = `/v1/subjects/${subject.id}/knowledgeDocuments`;
  for (const anonymous of [true, false]) {
    const listed = await f.call('GET', path, undefined, { anonymous });
    expect(listed.status, JSON.stringify(listed.value)).toBe(200);
    expect(listed.value.documents).toEqual([]);
  }
});
